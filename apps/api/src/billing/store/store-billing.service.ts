import { ConflictException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { BillingCycle, Prisma, Subscription, SubscriptionStatus, TenantStatus } from "@prisma/client";
import { timingSafeEqual } from "node:crypto";
import { AuditService } from "../../audit/audit.service";
import { TenantInfo } from "../../common/decorators";
import { loadEnv } from "../../config/env";
import { PrismaService } from "../../prisma/prisma.service";
import { IYZICO, IyzicoBillingService } from "../iyzico/iyzico-billing.service";
import { StoreClient, StorePlatform, StoreState } from "./store.client";

/** Abonelik sağlayıcı adları. "_sandbox": mağaza test satın alması; gelir sayılmaz, ödeme kaydı yazılmaz. */
export const STORE_PROVIDERS = ["apple", "apple_sandbox", "google", "google_sandbox"];
export const isStoreProvider = (p: string) => STORE_PROVIDERS.includes(p);
const providerOf = (s: StoreState) => `${s.platform === "ios" ? "apple" : "google"}${s.sandbox ? "_sandbox" : ""}`;
const platformOf = (provider: string): StorePlatform => (provider.startsWith("apple") ? "ios" : "android");

/** Ürün kimliği kuralı: <uygulama kimliği>.<paket kodu küçük harf>.<monthly|yearly> */
export const storeProductId = (planCode: string, cycle: BillingCycle) => `${loadEnv().STORE_APP_ID}.${planCode.toLowerCase()}.${cycle === "YEARLY" ? "yearly" : "monthly"}`;
export function parseStoreProduct(productId: string): { planCode: string; cycle: BillingCycle } | null {
  const prefix = `${loadEnv().STORE_APP_ID}.`;
  if (!productId.startsWith(prefix)) return null;
  const m = /^([a-z][a-z0-9_]{1,31})\.(monthly|yearly)$/.exec(productId.slice(prefix.length));
  return m ? { planCode: m[1].toUpperCase(), cycle: m[2] === "yearly" ? "YEARLY" : "MONTHLY" } : null;
}

/** Test satın alması yalnız listedeki işletmelerde paket açar ("*" yalnız test sunucusu içindir). */
const sandboxAllowed = (tenantId: string) => {
  const list = (loadEnv().STORE_SANDBOX_TENANTS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes("*") || list.includes(tenantId.toLowerCase());
};

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

@Injectable()
export class StoreBillingService {
  private readonly logger = new Logger("StoreBilling");

  constructor(
    private readonly prisma: PrismaService,
    private readonly client: StoreClient,
    private readonly iyzico: IyzicoBillingService,
    private readonly audit: AuditService,
  ) {}

  enabled(platform: StorePlatform) {
    return loadEnv().STORE_BILLING_ENABLED === "1" && this.client.configured(platform);
  }

  /** Uygulamadaki abonelik ekranının ihtiyacı. Fiyatlar mağazadan okunur; burada tutar verilmez. */
  async options(t: TenantInfo, platform: StorePlatform) {
    const db = this.prisma.platform;
    const [plans, activeStaff, active] = await Promise.all([
      db.plan.findMany({ where: { isActive: true, isPublic: true }, orderBy: { sortOrder: "asc" } }),
      db.staffMember.count({ where: { tenantId: t.tenantId, isActive: true } }),
      db.subscription.findFirst({ where: { tenantId: t.tenantId, status: { in: ["ACTIVE", "PAST_DUE"] } }, orderBy: { createdAt: "desc" } }),
    ]);
    // Başka kanaldan süren abonelik varsa mağazada ikinci kez ödeme alınmaz.
    // Süresi dolmuş manuel paket (PAST_DUE) satın almayı engellemez; kartlı abonelikte yeniden tahsilat denenebileceği için engellenir.
    const otherChannel = !!active && !isStoreProvider(active.provider) && !(active.source === "MANUAL" && active.status !== "ACTIVE");
    // Diğer mağazadan alınmış abonelik de aynı şekilde engellenir.
    const otherStore = !!active && isStoreProvider(active.provider) && platformOf(active.provider) !== platform;
    return {
      enabled: this.enabled(platform),
      blocked: otherChannel ? "OTHER_CHANNEL" : otherStore ? "OTHER_STORE" : null,
      accountToken: t.tenantId,
      currentProductId: active && isStoreProvider(active.provider) ? storeProductId(active.planCode, active.billingCycle) : null,
      currentToken: active && active.provider.startsWith("google") ? active.providerRef : null,
      products: plans
        .filter((p) => activeStaff <= p.maxStaff)
        .flatMap((p) => (["MONTHLY", "YEARLY"] as const).map((cycle) => ({ productId: storeProductId(p.code, cycle), planCode: p.code, planName: p.name, maxStaff: p.maxStaff, cycle }))),
    };
  }

  /** Uygulamanın bildirdiği satın almayı mağazadan doğrular ve bu işletmeye tanımlar. */
  async verify(t: TenantInfo, platform: StorePlatform, token: string) {
    if (!this.enabled(platform)) throw new ServiceUnavailableException("Uygulama içi satın alma henüz aktif değil");
    const state = await this.client.fetch(platform, token);
    if (!state) throw new NotFoundException("Satın alma mağazada bulunamadı");
    if (state.accountToken !== t.tenantId.toLowerCase()) {
      throw new ForbiddenException("Bu mağaza aboneliği başka bir işletme hesabına ait");
    }
    if (state.state === "pending") throw new ConflictException("Ödeme mağazada henüz tamamlanmadı");
    return this.apply(state, t.tenantId, t.userId);
  }

  /** Mağazadaki durumu veritabanına işler. Aynı durum tekrar işlense de sonuç ve ödeme kaydı tekrarlanmaz. */
  async apply(state: StoreState, tenantId: string, actorId: string | null) {
    const product = parseStoreProduct(state.productId);
    const db = this.prisma.platform;
    const plan = product && (await db.plan.findUnique({ where: { code: product.planCode } }));
    if (!product || !plan) throw new ConflictException("Bu mağaza ürünü hiçbir pakete karşılık gelmiyor");
    if (state.sandbox && !sandboxAllowed(tenantId)) throw new ForbiddenException("Test satın alması bu sunucuda kabul edilmiyor");
    const provider = providerOf(state);
    const entitled = (state.state === "active" || state.state === "grace") && state.expiresAt > new Date();
    const subStatus: SubscriptionStatus = entitled ? "ACTIVE" : state.state === "retry" ? "PAST_DUE" : "CANCELLED";

    const replaced: Subscription[] = [];
    const result = await db.$transaction(async (tx) => {
      // Aynı satın alma için eşzamanlı istekler (doğrulama + bildirim) sıraya girer.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`store:${state.ref}`}))`;
      const existing = await tx.subscription.findFirst({ where: { provider, providerRef: state.ref } });
      if (existing && existing.tenantId !== tenantId) throw new ForbiddenException("Bu mağaza aboneliği başka bir işletme hesabına ait");
      const wasLive = !!existing && existing.status !== "CANCELLED";
      const data = { planCode: plan.code, billingCycle: product.cycle, status: subStatus, currentPeriodStart: state.periodStart, currentPeriodEnd: state.expiresAt, cancelAtPeriodEnd: !state.autoRenew };

      if (entitled) {
        const others = await tx.subscription.findMany({ where: { tenantId, status: { in: ["ACTIVE", "PAST_DUE"] }, NOT: { provider, providerRef: state.ref } } });
        replaced.push(...others);
        if (others.length) await tx.subscription.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { status: "CANCELLED" } });
      }
      // Süresi geçmiş, hiç tanımlanmamış bir satın alma işletmenin durumunu değiştirmez.
      if (!existing && !entitled) return null;
      const sub = existing
        ? await tx.subscription.update({ where: { id: existing.id }, data })
        : await tx.subscription.create({ data: { ...data, tenantId, provider, providerRef: state.ref } });

      if (state.transactionId) {
        const key = `${provider}:${state.transactionId}`;
        const paid = await tx.subscriptionPayment.findUnique({ where: { idempotencyKey: key } });
        if (state.state === "revoked" && paid) {
          await tx.subscriptionPayment.update({ where: { id: paid.id }, data: { status: "REFUNDED" } });
        } else if (entitled && !paid && !state.sandbox && state.amount && state.currency === "TRY") {
          await tx.subscriptionPayment.create({ data: { tenantId, subscriptionId: sub.id, amount: new Prisma.Decimal(state.amount), status: "PAID", provider, providerRef: state.transactionId, description: `${plan.name} paketi (mağaza aboneliği)`, idempotencyKey: key } });
        }
      }

      // Kapanan mağaza aboneliği, başka kanaldan ödeyen işletmeyi kilitlemez.
      const paidElsewhere = !entitled && !!(await tx.subscription.findFirst({ where: { tenantId, status: "ACTIVE", NOT: { id: sub.id } }, select: { id: true } }));
      if (entitled || (wasLive && !paidElsewhere)) {
        const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: tenantId } });
        const status: TenantStatus = entitled ? "ACTIVE" : subStatus === "PAST_DUE" ? "PAST_DUE" : "CANCELLED";
        const pastDueSince = status === "PAST_DUE" ? (tenant.pastDueSince ?? state.expiresAt) : null;
        // Askıya alınmış işletme satın almayla açılmaz; askı kalkınca bu duruma döner.
        await tx.tenant.update({
          where: { id: tenantId },
          data: { ...(tenant.status === "SUSPENDED" ? { suspendedFromStatus: status } : { status }), pastDueSince, ...(entitled ? { planCode: plan.code, limitExceededAt: null } : {}) },
        });
      }
      return sub;
    });

    // Eski kanal otomatik çekime devam etmesin.
    for (const old of replaced) if (old.provider === IYZICO) await this.iyzico.cancelAfterLapse(old);
    await this.audit.logPlatform({ tenantId, actorId: actorId ?? undefined, action: "subscription.store_synced", metadata: { provider, plan: plan.code, state: state.state } });
    if (entitled) await this.client.acknowledge(state).catch((e) => this.logger.error(`Onay yapılamadı: ${(e as Error).message}`));
    return { status: subStatus, planCode: plan.code, currentPeriodEnd: state.expiresAt, entitled: entitled && !!result };
  }

  /** Günlük iş: aboneliğin güncel durumu mağazadan yeniden okunur. */
  async sync(sub: Pick<Subscription, "id" | "tenantId" | "provider" | "providerRef">) {
    if (!sub.providerRef) return null;
    const platform = platformOf(sub.provider);
    // Anahtar eksikse abonelik iptal edilmez; günlük işin hata listesinde görünür.
    if (!this.client.configured(platform)) throw new Error("Mağaza anahtarları tanımlı değil; abonelik denetlenemedi");
    const state = await this.client.fetch(platform, sub.providerRef);
    if (state) return this.apply(state, sub.tenantId, null);
    // Mağaza "böyle bir satın alma yok" dedi: abonelik açık kalmaz.
    await this.end(sub);
    return null;
  }

  private async end(sub: Pick<Subscription, "id" | "tenantId">) {
    const db = this.prisma.platform;
    const u = await db.subscription.updateMany({ where: { id: sub.id, status: { in: ["ACTIVE", "PAST_DUE"] } }, data: { status: "CANCELLED" } });
    if (!u.count) return;
    if (await db.subscription.findFirst({ where: { tenantId: sub.tenantId, status: "ACTIVE" }, select: { id: true } })) return;
    await db.tenant.updateMany({ where: { id: sub.tenantId, status: { in: ["ACTIVE", "PAST_DUE"] } }, data: { status: "CANCELLED", pastDueSince: null } });
    await db.tenant.updateMany({ where: { id: sub.tenantId, status: "SUSPENDED" }, data: { suspendedFromStatus: "CANCELLED" } });
    await this.audit.logPlatform({ tenantId: sub.tenantId, action: "subscription.store_missing" });
  }

  /**
   * Mağaza bildirimi. Gövdeye GÜVENİLMEZ: yalnız satın alma kimliği alınır, durum mağazanın API'sinden okunur.
   */
  async notified(platform: StorePlatform, token: string) {
    if (!this.client.configured(platform)) return { ignored: true };
    const state = await this.client.fetch(platform, token);
    if (!state) return { ignored: true };
    const refs = [state.ref, ...(state.replacesRef ? [state.replacesRef] : [])];
    const known = await this.prisma.platform.subscription.findFirst({ where: { provider: { in: STORE_PROVIDERS }, providerRef: { in: refs } }, orderBy: { createdAt: "desc" } });
    const tenantId = known?.tenantId ?? (await this.tenantIdOf(state.accountToken));
    if (!tenantId) return { ignored: true };
    await this.apply(state, tenantId, null);
    return { ok: true };
  }

  private async tenantIdOf(token: string | null) {
    if (!token || !/^[0-9a-f-]{36}$/.test(token)) return null;
    return (await this.prisma.platform.tenant.findUnique({ where: { id: token }, select: { id: true } }))?.id ?? null;
  }

  assertGooglePushToken(token: string | undefined) {
    const expected = loadEnv().STORE_GOOGLE_PUSH_TOKEN;
    if (!expected || !token || !same(token, expected)) throw new ForbiddenException();
  }
}
