import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import { createSign } from "node:crypto";
import { loadEnv } from "../../config/env";

export type StorePlatform = "ios" | "android";

/** Mağazanın kendi sunucusundan okunan abonelik durumu. İstemcinin gönderdiği hiçbir alan buraya kopyalanmaz. */
export interface StoreState {
  platform: StorePlatform;
  /** Aboneliğin kalıcı kimliği: Apple originalTransactionId, Google purchaseToken */
  ref: string;
  productId: string;
  /** Satın alma sırasında uygulamanın verdiği hesap kimliği (işletme kimliği) */
  accountToken: string | null;
  periodStart: Date;
  expiresAt: Date;
  autoRenew: boolean;
  state: "active" | "grace" | "retry" | "expired" | "revoked" | "pending";
  transactionId: string | null;
  /** Mağazanın bildirdiği dönem tutarı (KDV dahil); bildirilmezse null */
  amount: string | null;
  currency: string | null;
  sandbox: boolean;
  /** Google: yükseltmede yerini aldığı önceki satın alma */
  replacesRef: string | null;
}

export abstract class StoreClient {
  abstract configured(platform: StorePlatform): boolean;
  abstract fetch(platform: StorePlatform, token: string): Promise<StoreState | null>;
  /** Google satın almayı 3 gün içinde onaylanmazsa iade eder. */
  abstract acknowledge(state: StoreState): Promise<void>;
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
const decodeJws = <T>(jws: string): T => JSON.parse(Buffer.from(jws.split(".")[1] ?? "", "base64url").toString("utf8")) as T;
/** .env tek satırında yazılan PEM anahtarı ("\n" kaçışlı) */
const pem = (k: string) => k.replace(/\\n/g, "\n");

export function signJwt(header: Record<string, unknown>, payload: Record<string, unknown>, key: string) {
  const data = `${b64(header)}.${b64(payload)}`;
  const sig = createSign("SHA256").update(data).sign(header.alg === "ES256" ? { key: pem(key), dsaEncoding: "ieee-p1363" } : pem(key));
  return `${data}.${sig.toString("base64url")}`;
}

interface AppleTx { transactionId: string; originalTransactionId: string; bundleId: string; productId: string; purchaseDate: number; expiresDate: number; appAccountToken?: string; revocationDate?: number; environment: string; price?: number; currency?: string }
interface AppleRenewal { autoRenewStatus?: number; gracePeriodExpiresDate?: number }
export interface AppleStatusResponse { bundleId: string; data: { lastTransactions: { originalTransactionId: string; status: number; signedTransactionInfo: string; signedRenewalInfo: string }[] }[] }

const APPLE_STATE: Record<number, StoreState["state"]> = { 1: "active", 2: "expired", 3: "retry", 4: "grace", 5: "revoked" };

/** Apple yanıtı doğrudan Apple sunucusundan TLS ile alındığı için içindeki JWS'ler güvenilir kaynaktır. */
export function appleState(res: AppleStatusResponse, bundleId: string): StoreState | null {
  if (res.bundleId !== bundleId) return null;
  const all = res.data.flatMap((g) => g.lastTransactions).map((l) => ({ status: l.status, tx: decodeJws<AppleTx>(l.signedTransactionInfo), renewal: decodeJws<AppleRenewal>(l.signedRenewalInfo) }));
  // Birden çok abonelik grubu olursa en geç biteni geçerlidir.
  const best = all.sort((a, b) => b.tx.expiresDate - a.tx.expiresDate)[0];
  if (!best || best.tx.bundleId !== bundleId) return null;
  const { tx, renewal } = best;
  const state = tx.revocationDate ? "revoked" : (APPLE_STATE[best.status] ?? "expired");
  return {
    platform: "ios",
    ref: tx.originalTransactionId,
    productId: tx.productId,
    accountToken: tx.appAccountToken?.toLowerCase() ?? null,
    periodStart: new Date(tx.purchaseDate),
    expiresAt: new Date(state === "grace" && renewal.gracePeriodExpiresDate ? renewal.gracePeriodExpiresDate : tx.expiresDate),
    autoRenew: renewal.autoRenewStatus === 1,
    state,
    transactionId: tx.transactionId,
    // Apple tutarı binde bir birimle verir.
    amount: tx.price != null ? (tx.price / 1000).toFixed(2) : null,
    currency: tx.currency ?? null,
    sandbox: tx.environment !== "Production",
    replacesRef: null,
  };
}

export interface GoogleSubscription {
  subscriptionState: string;
  startTime?: string;
  latestOrderId?: string;
  linkedPurchaseToken?: string;
  testPurchase?: object;
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
  lineItems?: { productId: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean; recurringPrice?: { currencyCode?: string; units?: string; nanos?: number } } }[];
}

const GOOGLE_STATE: Record<string, StoreState["state"]> = {
  SUBSCRIPTION_STATE_ACTIVE: "active",
  // İptal edilmiş ama süresi dolmamış abonelik dönem sonuna kadar geçerlidir.
  SUBSCRIPTION_STATE_CANCELED: "active",
  SUBSCRIPTION_STATE_IN_GRACE_PERIOD: "grace",
  SUBSCRIPTION_STATE_ON_HOLD: "retry",
  SUBSCRIPTION_STATE_PAUSED: "retry",
  SUBSCRIPTION_STATE_EXPIRED: "expired",
  SUBSCRIPTION_STATE_PENDING: "pending",
};

export function googleState(s: GoogleSubscription, token: string, now = new Date()): StoreState | null {
  const item = [...(s.lineItems ?? [])].sort((a, b) => Date.parse(b.expiryTime ?? "") - Date.parse(a.expiryTime ?? ""))[0];
  if (!item) return null;
  const expiresAt = item.expiryTime ? new Date(item.expiryTime) : now;
  let state = GOOGLE_STATE[s.subscriptionState] ?? "expired";
  if (s.subscriptionState === "SUBSCRIPTION_STATE_CANCELED" && expiresAt <= now) state = "expired";
  const price = item.autoRenewingPlan?.recurringPrice;
  return {
    platform: "android",
    ref: token,
    productId: item.productId,
    accountToken: s.externalAccountIdentifiers?.obfuscatedExternalAccountId?.toLowerCase() ?? null,
    periodStart: s.startTime ? new Date(s.startTime) : now,
    expiresAt,
    autoRenew: !!item.autoRenewingPlan?.autoRenewEnabled && s.subscriptionState !== "SUBSCRIPTION_STATE_CANCELED",
    state,
    transactionId: s.latestOrderId ?? null,
    amount: price ? (Number(price.units ?? 0) + (price.nanos ?? 0) / 1e9).toFixed(2) : null,
    currency: price?.currencyCode ?? null,
    sandbox: !!s.testPurchase,
    replacesRef: s.linkedPurchaseToken ?? null,
  };
}

const TIMEOUT = 15_000;

@Injectable()
export class HttpStoreClient extends StoreClient {
  private googleToken: { value: string; until: number } | null = null;

  configured(platform: StorePlatform) {
    const e = loadEnv();
    return platform === "ios"
      ? !!(e.STORE_APPLE_ISSUER_ID && e.STORE_APPLE_KEY_ID && e.STORE_APPLE_PRIVATE_KEY)
      : !!(e.STORE_GOOGLE_CLIENT_EMAIL && e.STORE_GOOGLE_PRIVATE_KEY);
  }

  async fetch(platform: StorePlatform, token: string): Promise<StoreState | null> {
    if (!this.configured(platform)) throw new ServiceUnavailableException("Mağaza bağlantısı yapılandırılmamış");
    return platform === "ios" ? this.apple(token) : this.google(token);
  }

  private async apple(transactionId: string) {
    const e = loadEnv();
    const now = Math.floor(Date.now() / 1000);
    const jwt = signJwt(
      { alg: "ES256", kid: e.STORE_APPLE_KEY_ID, typ: "JWT" },
      { iss: e.STORE_APPLE_ISSUER_ID, iat: now, exp: now + 300, aud: "appstoreconnect-v1", bid: e.STORE_APP_ID },
      e.STORE_APPLE_PRIVATE_KEY!,
    );
    // Önce canlı; bulunamazsa test (sandbox) ortamı (Apple'ın önerdiği sıra).
    for (const host of ["api.storekit.itunes.apple.com", "api.storekit-sandbox.itunes.apple.com"]) {
      const res = await fetch(`https://${host}/inApps/v1/subscriptions/${encodeURIComponent(transactionId)}`, { headers: { Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(TIMEOUT) });
      if (res.ok) {
        const state = appleState((await res.json()) as AppleStatusResponse, e.STORE_APP_ID);
        // Okunamayan yanıt "yok" sayılmaz (abonelik iptaline yol açardı).
        if (!state) throw new Error("Apple yanıtı bu uygulamaya ait değil");
        return state;
      }
      if (res.status !== 404) throw new Error(`Apple API ${res.status}`);
    }
    return null;
  }

  private async googleAccessToken() {
    if (this.googleToken && this.googleToken.until > Date.now()) return this.googleToken.value;
    const e = loadEnv();
    const now = Math.floor(Date.now() / 1000);
    const assertion = signJwt(
      { alg: "RS256", typ: "JWT" },
      { iss: e.STORE_GOOGLE_CLIENT_EMAIL, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 },
      e.STORE_GOOGLE_PRIVATE_KEY!,
    );
    const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) throw new Error(`Google OAuth ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.googleToken = { value: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
    return body.access_token;
  }

  private googleUrl(path: string) {
    return `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${loadEnv().STORE_APP_ID}/purchases/${path}`;
  }

  private async google(token: string) {
    const res = await fetch(this.googleUrl(`subscriptionsv2/tokens/${encodeURIComponent(token)}`), { headers: { Authorization: `Bearer ${await this.googleAccessToken()}` }, signal: AbortSignal.timeout(TIMEOUT) });
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new Error(`Google API ${res.status}`);
    const state = googleState((await res.json()) as GoogleSubscription, token);
    if (!state) throw new Error("Google yanıtında abonelik kalemi yok");
    return state;
  }

  async acknowledge(s: StoreState) {
    if (s.platform !== "android") return;
    const res = await fetch(this.googleUrl(`subscriptions/${encodeURIComponent(s.productId)}/tokens/${encodeURIComponent(s.ref)}:acknowledge`), {
      method: "POST",
      headers: { Authorization: `Bearer ${await this.googleAccessToken()}`, "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    // 400: zaten onaylanmış
    if (!res.ok && res.status !== 400) throw new Error(`Google onayı ${res.status}`);
  }
}
