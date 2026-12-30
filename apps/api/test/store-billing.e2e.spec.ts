import { INestApplication } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { createVerify, generateKeyPairSync } from "node:crypto";
import request from "supertest";
import { appleState, googleState, signJwt, StoreClient, StorePlatform, StoreState } from "../src/billing/store/store.client";
import { SubscriptionsService } from "../src/billing/subscriptions.service";
import { loadEnv } from "../src/config/env";
import { createApp, createTenantWithUser, login, owner, resetDb } from "./helpers";

const DAY = 86_400_000;
const jws = (p: object) => `x.${Buffer.from(JSON.stringify(p)).toString("base64url")}.y`;

class FakeStore extends StoreClient {
  states = new Map<string, StoreState>();
  acknowledged: string[] = [];
  configured() {
    return true;
  }
  async fetch(_p: StorePlatform, token: string) {
    return this.states.get(token) ?? null;
  }
  async acknowledge(s: StoreState) {
    this.acknowledged.push(s.ref);
  }
}

const state = (over: Partial<StoreState> & { ref: string; accountToken: string }): StoreState => ({
  platform: "ios",
  productId: "com.proguzellik.app.professional.monthly",
  periodStart: new Date(),
  expiresAt: new Date(Date.now() + 30 * DAY),
  autoRenew: true,
  state: "active",
  transactionId: `${over.ref}-1`,
  amount: "999.00",
  currency: "TRY",
  sandbox: false,
  replacesRef: null,
  ...over,
});

describe("mağaza abonelikleri (birim)", () => {
  it("JWT imzası ES256 ve RS256 ile doğrulanır", () => {
    for (const [alg, pair] of [
      ["ES256", generateKeyPairSync("ec", { namedCurve: "P-256" })],
      ["RS256", generateKeyPairSync("rsa", { modulusLength: 2048 })],
    ] as const) {
      const key = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString().replace(/\n/g, "\\n");
      const [h, p, s] = signJwt({ alg }, { a: 1 }, key).split(".");
      const ok = createVerify("SHA256").update(`${h}.${p}`).verify(alg === "ES256" ? { key: pair.publicKey, dsaEncoding: "ieee-p1363" } : pair.publicKey, Buffer.from(s, "base64url"));
      expect(ok).toBe(true);
    }
  });

  it("Apple durumu: iade edilmiş işlem hak vermez; başka uygulamanın yanıtı yok sayılır", () => {
    const tx = { transactionId: "2", originalTransactionId: "1", bundleId: "com.proguzellik.app", productId: "p", purchaseDate: 1, expiresDate: Date.now() + DAY, environment: "Sandbox", price: 999000, currency: "TRY", appAccountToken: "ABC" };
    const res = (t: object) => ({ bundleId: "com.proguzellik.app", data: [{ lastTransactions: [{ originalTransactionId: "1", status: 1, signedTransactionInfo: jws(t), signedRenewalInfo: jws({ autoRenewStatus: 1 }) }] }] });
    expect(appleState(res(tx), "com.proguzellik.app")).toMatchObject({ state: "active", amount: "999.00", sandbox: true, accountToken: "abc", autoRenew: true });
    expect(appleState(res({ ...tx, revocationDate: 5 }), "com.proguzellik.app")?.state).toBe("revoked");
    expect(appleState(res(tx), "com.baska.app")).toBeNull();
  });

  it("Google durumu: iptal edilen abonelik süresi dolana kadar geçerli, sonra değil", () => {
    const s = (expiry: number) => ({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED", lineItems: [{ productId: "p", expiryTime: new Date(expiry).toISOString(), autoRenewingPlan: { recurringPrice: { currencyCode: "TRY", units: "999", nanos: 500000000 } } }] });
    expect(googleState(s(Date.now() + DAY), "t")).toMatchObject({ state: "active", autoRenew: false, amount: "999.50" });
    expect(googleState(s(Date.now() - DAY), "t")?.state).toBe("expired");
  });
});

describe("mağaza abonelikleri (API)", () => {
  let app: INestApplication;
  let db: PrismaClient;
  const fake = new FakeStore();
  let tenantId: string;
  let otherId: string;
  let token: string;
  let otherToken: string;
  const env = loadEnv() as { STORE_BILLING_ENABLED: string; STORE_SANDBOX_TENANTS?: string; STORE_GOOGLE_PUSH_TOKEN?: string };

  beforeAll(async () => {
    db = owner();
    await resetDb(db);
    const a = await createTenantWithUser(db, { name: "Magaza Salon", email: "magaza@test.local", status: "TRIAL" });
    const b = await createTenantWithUser(db, { name: "Diger Salon", email: "diger@test.local", status: "TRIAL" });
    tenantId = a.tenant.id;
    otherId = b.tenant.id;
    app = await createApp((m) => m.overrideProvider(StoreClient).useValue(fake));
    token = await login(app, "magaza@test.local");
    otherToken = await login(app, "diger@test.local");
    env.STORE_GOOGLE_PUSH_TOKEN = "p".repeat(32);
  });
  afterAll(async () => {
    env.STORE_BILLING_ENABLED = "0";
    env.STORE_SANDBOX_TENANTS = undefined;
    await app.close();
    await db.$disconnect();
  });

  const http = () => request(app.getHttpServer());
  const as = (r: request.Test, t: string) => r.set("Authorization", `Bearer ${t}`).set("X-Tenant-Id", t === token ? tenantId : otherId);
  const verify = (t: string, purchase: string, platform = "ios") => as(http().post("/subscription/store/verify"), t).send({ platform, token: purchase });
  const tenant = (id = tenantId) => db.tenant.findUniqueOrThrow({ where: { id } });

  it("anahtar kapalıyken satın alma kabul edilmez", async () => {
    env.STORE_BILLING_ENABLED = "0";
    fake.states.set("100001", state({ ref: "100001", accountToken: tenantId }));
    await verify(token, "100001").expect(503);
    expect((await tenant()).status).toBe("TRIAL");
    env.STORE_BILLING_ENABLED = "1";
  });

  it("doğrulanan satın alma paketi açar; tekrar doğrulama ikinci kayıt ve ikinci ödeme yazmaz", async () => {
    await verify(token, "100001").expect(200);
    await verify(token, "100001").expect(200);
    expect(await tenant()).toMatchObject({ status: "ACTIVE", planCode: "PROFESSIONAL" });
    expect(await db.subscription.count({ where: { tenantId } })).toBe(1);
    expect(await db.subscriptionPayment.count({ where: { tenantId } })).toBe(1);
  });

  it("başka işletme aynı mağaza aboneliğini kullanamaz", async () => {
    await verify(otherToken, "100001").expect(403);
    expect((await tenant(otherId)).status).toBe("TRIAL");
  });

  it("mağaza aboneliği sürerken panelden iptal ve diğer mağazadan satın alma engellenir", async () => {
    await as(http().post("/subscription/cancel"), token).expect(409);
    const r = await as(http().get("/subscription/store?platform=android"), token).expect(200);
    expect(r.body.blocked).toBe("OTHER_STORE");
  });

  it("sandbox satın alma yalnız izin verilince kabul edilir ve gelir yazmaz", async () => {
    fake.states.set("200002", state({ ref: "200002", accountToken: otherId, sandbox: true }));
    await verify(otherToken, "200002").expect(403);
    env.STORE_SANDBOX_TENANTS = otherId;
    await verify(otherToken, "200002").expect(200);
    expect(await db.subscriptionPayment.count({ where: { tenantId: otherId } })).toBe(0);
  });

  it("Apple bildirimi gövdeye güvenmez: durum mağazadan okunur (iade → abonelik biter)", async () => {
    const signedPayload = jws({ data: { signedTransactionInfo: jws({ originalTransactionId: "100001" }) } });
    // Mağazada hâlâ aktifken "iade" diyen bildirim hiçbir şeyi değiştirmez.
    await http().post("/billing/store/apple").send({ signedPayload }).expect(200);
    expect((await tenant()).status).toBe("ACTIVE");
    fake.states.set("100001", state({ ref: "100001", accountToken: tenantId, state: "revoked" }));
    await http().post("/billing/store/apple").send({ signedPayload }).expect(200);
    expect((await tenant()).status).toBe("CANCELLED");
    expect((await db.subscriptionPayment.findFirstOrThrow({ where: { tenantId } })).status).toBe("REFUNDED");
  });

  it("Google bildirimi gizli anahtarsız reddedilir", async () => {
    await http().post("/billing/store/google?token=yanlis").send({ message: { data: "e30=" } }).expect(403);
  });

  it("günlük iş mağaza aboneliğini yeniden okur ve kartla çekim denemez", async () => {
    fake.states.set("200002", state({ ref: "200002", accountToken: otherId, sandbox: true, expiresAt: new Date(Date.now() + 60 * DAY), transactionId: "200002-2" }));
    await db.subscription.updateMany({ where: { tenantId: otherId }, data: { currentPeriodEnd: new Date(Date.now() - DAY) } });
    const r = await app.get(SubscriptionsService).runLifecycle();
    expect(r.errors).toEqual([]);
    const sub = await db.subscription.findFirstOrThrow({ where: { tenantId: otherId } });
    expect(sub.status).toBe("ACTIVE");
    expect(sub.currentPeriodEnd.getTime()).toBeGreaterThan(Date.now() + 50 * DAY);
  });

  it("süresi dolmuş manuel paket mağazadan satın almayı engellemez; aktif olan engeller", async () => {
    await db.subscription.deleteMany({ where: { tenantId } });
    const m = await db.subscription.create({ data: { tenantId, planCode: "STARTER", billingCycle: "MONTHLY", provider: "manual", source: "MANUAL", status: "ACTIVE", currentPeriodStart: new Date(), currentPeriodEnd: new Date(Date.now() + DAY) } });
    const get = () => as(http().get("/subscription/store?platform=ios"), token).expect(200);
    expect((await get()).body.blocked).toBe("OTHER_CHANNEL");
    await db.subscription.update({ where: { id: m.id }, data: { status: "PAST_DUE" } });
    expect((await get()).body.blocked).toBeNull();
  });

  it("mağazada artık bulunmayan abonelik günlük işte kapatılır", async () => {
    fake.states.delete("200002");
    await db.subscription.updateMany({ where: { tenantId: otherId }, data: { currentPeriodEnd: new Date(Date.now() - DAY) } });
    const r = await app.get(SubscriptionsService).runLifecycle();
    expect(r.errors).toEqual([]);
    expect((await db.subscription.findFirstOrThrow({ where: { tenantId: otherId } })).status).toBe("CANCELLED");
    expect((await tenant(otherId)).status).toBe("CANCELLED");
  });

  it("kapanan mağaza aboneliği, başka aktif aboneliği olan işletmeyi kapatmaz", async () => {
    await db.subscription.deleteMany({ where: { tenantId: otherId } });
    await db.tenant.update({ where: { id: otherId }, data: { status: "ACTIVE" } });
    const base = { tenantId: otherId, planCode: "STARTER", billingCycle: "MONTHLY" as const, currentPeriodStart: new Date(Date.now() - 40 * DAY) };
    await db.subscription.create({ data: { ...base, provider: "apple", providerRef: "300003", status: "PAST_DUE", currentPeriodEnd: new Date(Date.now() - DAY) } });
    await db.subscription.create({ data: { ...base, provider: "manual", source: "MANUAL", status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 30 * DAY) } });
    fake.states.delete("300003");
    await app.get(SubscriptionsService).runLifecycle();
    expect((await db.subscription.findFirstOrThrow({ where: { providerRef: "300003" } })).status).toBe("CANCELLED");
    expect((await tenant(otherId)).status).toBe("ACTIVE");
  });
});
