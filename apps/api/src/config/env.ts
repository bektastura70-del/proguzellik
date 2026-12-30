import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

/** Compose `${X:-}` boş dize verir: boş = tanımsız. */
const blankToUndef = <T extends z.ZodTypeAny>(t: T) => z.preprocess((v) => (v === "" ? undefined : v), t);

const schema = z.object({
  APP_DATABASE_URL: z.string().url(),
  PLATFORM_DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().default("redis://127.0.0.1:6381"),
  JWT_SECRET: z.string().min(32, "JWT_SECRET en az 32 karakter olmalı"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  API_PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().default("http://localhost:3000"),
  NODE_ENV: z.string().default("development"),
  QUEUE_PREFIX: z.string().default("proguzellik"),
  NOTIFICATIONS_WORKER: z.enum(["0", "1"]).default("1"),
  // WhatsApp: varsayılan "mock" (mesaj gönderilmez). "cloud" yalnızca gerçek hesap bilgileriyle açılmalı.
  WHATSAPP_MODE: z.enum(["mock", "cloud"]).default("mock"),
  WHATSAPP_API_VERSION: z.string().default("v21.0"),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_ACCESS_TOKEN: z.string().optional(),
  WHATSAPP_APP_SECRET: z.string().optional(),
  WHATSAPP_VERIFY_TOKEN: z.string().optional(),
  // İşletmelerin kendi Meta (WhatsApp/Instagram) hesapları: "mock" Meta'ya hiç istek atmaz (yerelde sahte doğrulama/gönderim,
  // canlıda tamamen kapalı). "live" gerçek Graph API çağrıları yapar; API konteynerinin internete çıkışı gerekir.
  META_MODE: z.enum(["mock", "live"]).default("mock"),
  META_GRAPH_VERSION: z.string().default("v21.0"),
  INSTAGRAM_GRAPH_VERSION: z.string().default("v26.0"),
  // ProGüzellik'in kendi Meta uygulaması (Tech Provider): salonlar numaralarını Embedded Signup ile bağlar.
  // Dördü birden tanımlı değilse "WhatsApp'ı bağla" düğmesi kapalıdır; elle kurulum çalışmaya devam eder.
  META_APP_ID: blankToUndef(z.string().regex(/^\d{5,25}$/).optional()),
  META_APP_SECRET: blankToUndef(z.string().regex(/^[0-9a-f]{32}$/i).optional()),
  META_ES_CONFIG_ID: blankToUndef(z.string().regex(/^\d{5,25}$/).optional()),
  META_WEBHOOK_VERIFY_TOKEN: blankToUndef(z.string().min(16).optional()),
  // "Instagram'ı bağla" (Instagram API with Unified Login): ayrı bir Facebook Login for Business yapılandırması
  // (instagram_basic + instagram_manage_messages). Tanımsızsa düğme kapalıdır; elle kurulum çalışmaya devam eder.
  META_IG_CONFIG_ID: blankToUndef(z.string().regex(/^\d{5,25}$/).optional()),
  // Toplu kampanya (ticari ileti) gönderimi. Tanımsızsa canlıda kapalı: İYS entegrasyonu yok.
  MARKETING_MESSAGES: z.enum(["0", "1"]).optional(),
  // Yapay zekâ asistanı: varsayılan "mock" (kural tabanlı). "anthropic" Claude API kullanır.
  AI_MODE: z.enum(["mock", "anthropic", "openai"]).default("mock"),
  // AI_MODE=openai: gelen mesajları OpenAI (Chat Completions) yanıtlar. Model adı bilerek varsayılansız: resmi belgeden seçilir.
  OPENAI_API_KEY: blankToUndef(z.string().min(20).optional()),
  OPENAI_MODEL: blankToUndef(z.string().min(1).optional()),
  // Akıl yürütme düzeyi (modele göre desteklenen değerler değişir). Boşsa "low".
  OPENAI_REASONING_EFFORT: blankToUndef(z.enum(["none", "minimal", "low", "medium", "high", "xhigh", "max"]).optional()),
  // AI_MODE=anthropic için ZORUNLU model adı (ör. claude-haiku-5-5). Varsayılan bilerek yok: pahalı bir modele sessizce düşülmesin.
  AI_MODEL: blankToUndef(z.string().min(1).optional()),
  // Sahip asistanı (Sorular): salon sohbetinden ayrı açılır. Varsayılan "mock" (kural tabanlı, dış servis yok).
  ASSISTANT_AI_MODE: z.enum(["mock", "anthropic"]).default("mock"),
  // Yapay zekâ kullanım hakkı (kota): off = düşüm yok; shadow = düşülür ve kaydedilir ama engellemez; enforce = hak bitince personele devir.
  AI_QUOTA_MODE: z.enum(["off", "shadow", "enforce"]).default("off"),
  // Canlıda (NODE_ENV=production) gerçek yapay zekâ yalnız bu işletme kısa adlarında (slug, virgülle) çalışır; "*" = hepsi. Boşsa canlıda kapalı.
  AI_PILOT_TENANTS: blankToUndef(z.string().optional()),
  /** TCMB kur adresi (yalnız test/özel durum; varsayılan resmî today.xml) */
  TCMB_FX_URL: blankToUndef(z.string().url().optional()),
  // Acil durdurma: 1 ise tüm salonlarda yapay zekâ yanıtı durur, konuşmalar personele düşer.
  AI_GLOBAL_PAUSE: z.enum(["0", "1"]).default("0"),
  // Bilinmeyen model için fiyat (USD / milyon token): "giriş,çıkış,önbellek_okuma,önbellek_yazma". Tabloda olan modelde kullanılmaz.
  AI_PRICE_USD_PER_MTOK: blankToUndef(z.string().regex(/^\d+(\.\d+)?(,\d+(\.\d+)?){3}$/).optional()),
  // Ek konuşma paketi (tek seferlik iyzico ödemesi). Tanımsızsa canlıda kapalı, diğer ortamlarda açık.
  AI_TOPUP_ENABLED: z.enum(["0", "1"]).optional(),
  // Kimlik doğrulama / oturum
  MFA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, "MFA_ENCRYPTION_KEY 64 karakter hex olmalı"),
  MFA_ENFORCE_PLATFORM: z.enum(["0", "1"]).default("1"),
  SESSION_TTL_HOURS: z.coerce.number().min(1).max(72).default(8),
  SESSION_IDLE_MINUTES: z.coerce.number().min(5).max(1440).default(120),
  // E-posta: "mock" gönderim yapmaz (kayıt + log); "smtp" SMTP_URL ile gönderir.
  EMAIL_MODE: z.enum(["mock", "smtp"]).default("mock"),
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default("ProGüzellik <no-reply@proguzellik.local>"),
  APP_URL: z.string().optional(),
  // Ödeme: yalnızca test sağlayıcısı uygulanmıştır; canlıda (NODE_ENV=production) online ödeme her zaman kapalıdır.
  // "iyzico": iyzico Abonelik + ödeme formu. Bu sürümde yalnız SANDBOX adresine izin verilir; canlıda (NODE_ENV=production) yine kapalıdır.
  PAYMENT_MODE: z.enum(["mock", "iyzico"]).default("mock"),
  IYZICO_API_KEY: z.string().optional(),
  IYZICO_SECRET_KEY: z.string().optional(),
  IYZICO_BASE_URL: z.string().default("https://sandbox-api.iyzipay.com"),
  /** Bildirim (webhook) imzası doğrulaması için iyzico üye işyeri numarası */
  IYZICO_MERCHANT_ID: z.string().optional(),
  /** Ödeme sonucu iyzico'nun döneceği API adresi (ör. https://alanadi/api). Tanımsızsa APP_URL + /api kullanılır. */
  IYZICO_CALLBACK_BASE: z.string().optional(),
  /**
   * Canlı sunucuda (NODE_ENV=production) iyzico SANDBOX pilotu: yalnız bu işletme kimliklerinde (virgülle) ödeme ekranı açılır.
   * Boşsa canlıda online ödeme kapalıdır. Sandbox'ta gerçek para çekilmez.
   */
  IYZICO_PILOT_TENANTS: z.string().optional(),
  // e-Fatura/e-Arşiv: yetkili entegratör bağlanana kadar "none" (fatura yalnızca taslak/kayıt olarak tutulur).
  EINVOICE_PROVIDER: z.enum(["none"]).default("none"),
  // Zamanlanmış görevler
  JOBS_ENABLED: z.enum(["0", "1"]).default("1"),
  JOBS_CRON: z.string().default("0 3 * * *"),
  BILLING_GRACE_DAYS: z.coerce.number().min(0).max(60).default(7),
  TRUST_PROXY: z.enum(["0", "1"]).default("1"),
  // Yeni işletme kaydı. Tanımsızsa: canlıda (NODE_ENV=production) kapalı, diğer ortamlarda açık.
  REGISTRATION_ENABLED: z.enum(["0", "1"]).optional(),
  /**
   * Kayıt kapalıyken sitede deneme BAŞVURU formu (SaaS sahibi onaylayınca işletme açılır).
   * Tanımsızsa: canlıda kapalı (sayfa eskisi gibi yalnız iletişim bilgisi gösterir), diğer ortamlarda açık.
   */
  TRIAL_APPLICATIONS_ENABLED: z.enum(["0", "1"]).optional(),
  /**
   * Siteden denemesiz doğrudan paket satın alma (e-posta doğrulama + iyzico ödemesi; işletme ödeme başarılı olunca açılır).
   * Tanımsızsa: canlıda kapalı, diğer ortamlarda açık. Deneme başvuru formunu ve genel kaydı etkilemez.
   */
  PURCHASE_ENABLED: z.enum(["0", "1"]).optional(),
  /**
   * Tanımsız/boş (önerilen): SaaS sahibinin onayladığı fiyatlar sitede ve işletme panelinde görünür; canlıda online satın alma kapalı.
   * 1 = ayrıca online satın alma ve otomatik yenileme açık. 0 = acil durum: onaylı olsa bile tüm tutarlar gizlenir.
   */
  PRICING_PUBLIC: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["0", "1"]).optional()),
  /**
   * PWA V1.0 ana anahtarı (müşteri portalı, salon PWA'sı, işletme PWA'sı, Web Push). Tanımsızsa canlıda kapalı, diğer ortamlarda açık.
   * Açık olsa bile her özellik işletme başına ayrıca (SaaS sahibi panelinden) açılmalıdır; varsayılan kapalıdır.
   */
  PWA_ENABLED: z.enum(["0", "1"]).optional(),
  /** Web Push gönderimi: off = gönderilmez; mock = ağ isteği yok, gönderildi sayılır (yerel/test); live = VAPID ile gerçek gönderim. Tanımsızsa canlıda off, diğer ortamlarda mock. */
  WEB_PUSH_MODE: z.enum(["off", "mock", "live"]).optional(),
  /**
   * Mağaza incelemesi (App Store / Google Play) için müşteri girişi. ÜÇÜ BİRDEN tanımlı değilse KAPALI.
   * Yalnızca REVIEW_LOGIN_SLUG işletmesinde ve yalnızca REVIEW_LOGIN_EMAIL adresinde: e-posta gönderilmez, kod sabittir.
   * Yalnızca gerçek verisi olmayan demo salon için kullanılır; inceleme bitince kaldırılabilir.
   */
  REVIEW_LOGIN_SLUG: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^[a-z0-9-]{2,60}$/).optional()),
  REVIEW_LOGIN_EMAIL: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().toLowerCase().email().optional()),
  REVIEW_LOGIN_CODE: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\d{6}$/).optional()),
  /**
   * Mağaza (App Store / Google Play) abonelikleri. Varsayılan KAPALI. Ürün kimlikleri:
   * <STORE_APP_ID>.<paket kodu küçük harf>.<monthly|yearly>
   */
  STORE_BILLING_ENABLED: z.enum(["0", "1"]).default("0"),
  STORE_APP_ID: z.string().default("com.proguzellik.app"),
  /** Mağaza test (sandbox) satın almasının paket açabileceği işletme kimlikleri (virgülle); ör. mağaza incelemesi için demo salon. */
  STORE_SANDBOX_TENANTS: z.string().optional(),
  STORE_APPLE_ISSUER_ID: z.string().optional(),
  STORE_APPLE_KEY_ID: z.string().optional(),
  STORE_APPLE_PRIVATE_KEY: z.string().optional(),
  STORE_GOOGLE_CLIENT_EMAIL: z.string().optional(),
  STORE_GOOGLE_PRIVATE_KEY: z.string().optional(),
  STORE_GOOGLE_PUSH_TOKEN: z.string().min(24).optional().or(z.literal("")),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  /**
   * Yenilenme hatırlatması ana anahtarı: hizmetin tekrar süresi dolmadan müşteriye uygulama bildirimi + e-posta.
   * Tanımsızsa her ortamda KAPALI. Açık olsa bile işletme kendi ayarından ayrıca açmalıdır.
   */
  RENEWAL_REMINDERS: z.enum(["0", "1"]).optional(),
  /** İşletmelerin abonelik/ödeme için yazacağı kurumsal adres (şirket ayarlarında e-posta girilmişse o kullanılır) */
  SUPPORT_EMAIL: z.string().email().default("info@proguzellik.com"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** apps/api/.env dosyasını (varsa) yükler ve ortam değişkenlerini doğrular. */
export function loadEnv(): Env {
  if (cached) return cached;
  const file = resolve(__dirname, "../../.env");
  if (!process.env.SKIP_ENV_FILE && existsSync(file)) {
    process.loadEnvFile(file);
  }
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Geçersiz ortam değişkenleri: ${parsed.error.message}`);
  }
  cached = parsed.data;
  return cached;
}

/**
 * Acil durum anahtarı: PRICING_PUBLIC=0 ise herkese açık yanıtlarda hiçbir tutar gösterilmez.
 * Tanımsızken tutar gösterimi paket başına SaaS sahibinin onayladığı fiyat sürümüne bağlıdır.
 */
export const pricesHidden = (env: Pick<Env, "PRICING_PUBLIC">) => env.PRICING_PUBLIC === "0";

/** Online satın alma/otomatik yenileme açık mı? Canlıda yalnızca PRICING_PUBLIC=1 ile; kapalıyken satın alma ve otomatik tahsilat yapılamaz. */
export const pricingPublic = (env: Pick<Env, "PRICING_PUBLIC" | "NODE_ENV">) =>
  env.PRICING_PUBLIC ? env.PRICING_PUBLIC === "1" : env.NODE_ENV !== "production";

/** Herkese açık işletme kaydı açık mı? Canlıda yalnızca REGISTRATION_ENABLED=1 ile açılır. */
export const registrationEnabled = (env: Pick<Env, "REGISTRATION_ENABLED" | "NODE_ENV">) =>
  env.REGISTRATION_ENABLED ? env.REGISTRATION_ENABLED === "1" : env.NODE_ENV !== "production";

/** Deneme başvuru formu açık mı? Canlıda yalnızca TRIAL_APPLICATIONS_ENABLED=1 ile. Kayıt açıkken form yerine kendi kendine kayıt kullanılır. */
export const trialApplicationsEnabled = (env: Pick<Env, "TRIAL_APPLICATIONS_ENABLED" | "REGISTRATION_ENABLED" | "NODE_ENV">) =>
  !registrationEnabled(env) && (env.TRIAL_APPLICATIONS_ENABLED ? env.TRIAL_APPLICATIONS_ENABLED === "1" : env.NODE_ENV !== "production");

/** Siteden doğrudan satın alma açık mı? Canlıda yalnızca PURCHASE_ENABLED=1 ile (ödeme ve fiyat koşulları ayrıca aranır). */
export const purchaseEnabled = (env: Pick<Env, "PURCHASE_ENABLED" | "NODE_ENV">) =>
  env.PURCHASE_ENABLED ? env.PURCHASE_ENABLED === "1" : env.NODE_ENV !== "production";

/**
 * Davet e-postası gerçekten iletilebilir mi? Canlıda yalnızca SMTP ile. Aksi hâlde davet "teslim bekliyor"
 * durumunda kalır ve bağlantı (belirteç) hiç üretilmez.
 */
export const inviteDeliveryEnabled = (env: Pick<Env, "EMAIL_MODE" | "NODE_ENV">) => env.EMAIL_MODE === "smtp" || env.NODE_ENV !== "production";

/** ProGüzellik Meta uygulaması (Embedded Signup + ortak webhook) ayarları; eksikse null (özellik kapalı). */
export function metaApp(env: Pick<Env, "META_APP_ID" | "META_APP_SECRET" | "META_ES_CONFIG_ID" | "META_WEBHOOK_VERIFY_TOKEN">) {
  const { META_APP_ID: appId, META_APP_SECRET: appSecret, META_ES_CONFIG_ID: configId, META_WEBHOOK_VERIFY_TOKEN: verifyToken } = env;
  return appId && appSecret && configId && verifyToken ? { appId, appSecret, configId, verifyToken } : null;
}

/** "Instagram'ı bağla" için ProGüzellik Meta uygulaması + Instagram yapılandırması; eksikse null (özellik kapalı). */
export function metaIgApp(env: Pick<Env, "META_APP_ID" | "META_APP_SECRET" | "META_ES_CONFIG_ID" | "META_WEBHOOK_VERIFY_TOKEN" | "META_IG_CONFIG_ID">) {
  const app = metaApp(env);
  return app && env.META_IG_CONFIG_ID ? { ...app, igConfigId: env.META_IG_CONFIG_ID } : null;
}

/** Mağaza inceleme girişi: üç değer birden tanımlıysa { slug, email, code }, değilse null (kapalı). */
export const reviewLogin = (env: Pick<Env, "REVIEW_LOGIN_SLUG" | "REVIEW_LOGIN_EMAIL" | "REVIEW_LOGIN_CODE">) =>
  env.REVIEW_LOGIN_SLUG && env.REVIEW_LOGIN_EMAIL && env.REVIEW_LOGIN_CODE
    ? { slug: env.REVIEW_LOGIN_SLUG, email: env.REVIEW_LOGIN_EMAIL, code: env.REVIEW_LOGIN_CODE }
    : null;

/** PWA V1.0 özellikleri bu ortamda açılabilir mi? Canlıda yalnızca PWA_ENABLED=1 ile. */
export const pwaEnabled = (env: Pick<Env, "PWA_ENABLED" | "NODE_ENV">) =>
  env.PWA_ENABLED ? env.PWA_ENABLED === "1" : env.NODE_ENV !== "production";

/** Yenilenme hatırlatması bu ortamda açık mı? Yalnızca RENEWAL_REMINDERS=1 ile (varsayılan kapalı). */
export const renewalRemindersOn = (env: Pick<Env, "RENEWAL_REMINDERS">) => env.RENEWAL_REMINDERS === "1";

/** Bu işletme yenilenme hatırlatmasını kullanabilir mi: ortam açık + SaaS sahibi izin vermiş (pilot). */
export const renewalAvailable = (t: { renewalRemindersAllowed: boolean }) => renewalRemindersOn(loadEnv()) && t.renewalRemindersAllowed;

/** Etkin Web Push kipi. Canlıda açıkça "live" seçilmedikçe ve VAPID anahtarları yoksa gönderim yapılmaz. */
export const webPushMode = (env: Pick<Env, "WEB_PUSH_MODE" | "NODE_ENV" | "VAPID_PUBLIC_KEY" | "VAPID_PRIVATE_KEY" | "VAPID_SUBJECT">): "off" | "mock" | "live" => {
  const mode = env.WEB_PUSH_MODE ?? (env.NODE_ENV === "production" ? "off" : "mock");
  if (mode === "live" && !(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT)) return "off";
  // Test sağlayıcısı canlıda sahte "gönderildi" kaydı üretmesin.
  if (mode === "mock" && env.NODE_ENV === "production") return "off";
  return mode;
};

/** Canlıda iyzico pilotu açık işletmeler (geçerli UUID'ler). */
/** IYZICO_PILOT_TENANTS="*": canlıda tüm işletmelerde online ödeme açık. */
export const iyzicoAllTenants = (env: Pick<Env, "IYZICO_PILOT_TENANTS">) => (env.IYZICO_PILOT_TENANTS ?? "").trim() === "*";
export const iyzicoPilotTenants = (env: Pick<Env, "IYZICO_PILOT_TENANTS">) =>
  (env.IYZICO_PILOT_TENANTS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => /^[0-9a-f-]{36}$/.test(s));

/** AI_PILOT_TENANTS: işletme kısa adları (slug) ya da "*". */
export const aiPilotTenants = (env: Pick<Env, "AI_PILOT_TENANTS">) =>
  (env.AI_PILOT_TENANTS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => s === "*" || /^[a-z0-9-]{2,60}$/.test(s));

/** Bu işletmede gerçek yapay zekâ çalışabilir mi? Canlı dışı ortamlarda her zaman; canlıda yalnız pilot listesinde. */
export const aiAllowedForTenant = (env: Pick<Env, "AI_PILOT_TENANTS" | "NODE_ENV">, slug: string) => {
  if (env.NODE_ENV !== "production") return true;
  const p = aiPilotTenants(env);
  return p.includes("*") || p.includes(slug.toLowerCase());
};

/** Ek yapay zekâ kullanım paketi satışı açık mı? Canlıda yalnızca AI_TOPUP_ENABLED=1 ile. */
export const aiTopupEnabled = (env: Pick<Env, "AI_TOPUP_ENABLED" | "NODE_ENV">) =>
  env.AI_TOPUP_ENABLED ? env.AI_TOPUP_ENABLED === "1" : env.NODE_ENV !== "production";

export const appUrl = (env: Env) => (env.APP_URL ?? env.WEB_ORIGIN.split(",")[0]).replace(/\/$/, "");

/**
 * Canlı ortam kontrolleri. "error" olanlar uygulamanın açılmasını engeller.
 */
export function productionIssues(env: Env, raw: NodeJS.ProcessEnv = process.env) {
  const issues: { level: "error" | "warn"; message: string }[] = [];
  const err = (message: string) => issues.push({ level: "error", message });
  const warn = (message: string) => issues.push({ level: "warn", message });
  if (/^(e2e|test|dev|change)/i.test(env.JWT_SECRET) || new Set(env.JWT_SECRET).size < 12) err("JWT_SECRET zayıf görünüyor; `openssl rand -hex 32` ile üretin");
  for (const k of ["APP_DATABASE_URL", "PLATFORM_DATABASE_URL"] as const) {
    if (/_dev@|:postgres@|proguzellik_dev/.test(env[k])) err(`${k} geliştirme parolası içeriyor`);
    if (/127\.0\.0\.1|localhost/.test(env[k])) warn(`${k} yerel bir veritabanını gösteriyor`);
  }
  if (raw.DATABASE_URL) warn("DATABASE_URL (migration sahibi) uygulama sürecinde tanımlı olmamalı; yalnızca migration adımında verin");
  for (const o of env.WEB_ORIGIN.split(",")) if (!o.startsWith("https://")) err(`WEB_ORIGIN https olmalı: ${o}`);
  if (env.APP_URL && !env.APP_URL.startsWith("https://")) err("APP_URL https olmalı");
  if (env.MFA_ENFORCE_PLATFORM !== "1") err("MFA_ENFORCE_PLATFORM=1 olmalı (SaaS sahibi hesapları için 2FA zorunlu)");
  if (env.EMAIL_MODE === "mock") warn("EMAIL_MODE=mock: parola sıfırlama ve doğrulama e-postaları gönderilmez");
  if (env.EMAIL_MODE === "smtp" && !env.SMTP_URL) err("EMAIL_MODE=smtp için SMTP_URL gerekli");
  if (env.WHATSAPP_MODE === "mock") warn("WHATSAPP_MODE=mock: WhatsApp mesajları gönderilmez");
  if (env.WHATSAPP_MODE === "cloud") {
    for (const k of ["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN", "WHATSAPP_APP_SECRET", "WHATSAPP_VERIFY_TOKEN"] as const) if (!env[k]) err(`${k} gerekli`);
  }
  if (env.PAYMENT_MODE === "iyzico") {
    const pilots = iyzicoPilotTenants(env);
    const live = (() => { try { return new URL(env.IYZICO_BASE_URL).host === "api.iyzipay.com"; } catch { return false; } })();
    const where = iyzicoAllTenants(env) ? "TÜM işletmelerde" : pilots.length ? `yalnız ${pilots.length} işletmede` : null;
    if (where) warn(live ? `PAYMENT_MODE=iyzico: CANLI ödeme ${where} açık (GERÇEK para çekilir)` : `PAYMENT_MODE=iyzico: iyzico SANDBOX ${where} açık (gerçek para çekilmez)`);
    else warn("PAYMENT_MODE=iyzico ama IYZICO_PILOT_TENANTS boş: canlıda online ödeme kapalı");
    if (!env.IYZICO_API_KEY || !env.IYZICO_SECRET_KEY) err("PAYMENT_MODE=iyzico için IYZICO_API_KEY ve IYZICO_SECRET_KEY gerekli");
    if (!env.IYZICO_MERCHANT_ID) warn("IYZICO_MERCHANT_ID yok: iyzico bildirimleri (webhook) reddedilir; günlük görev durumu yine eşitler");
  }
  if (env.PAYMENT_MODE === "mock") warn("PAYMENT_MODE=mock: canlıda online ödeme kapalı; abonelikler yalnızca SaaS sahibi panelinden manuel tanımlanır");
  if (env.MARKETING_MESSAGES === "1") warn("MARKETING_MESSAGES=1: işletmeler toplu kampanya mesajı gönderebilir (İYS kaydı işletmelerin sorumluluğunda)");
  if (env.META_MODE === "mock") warn("META_MODE=mock: işletmelerin WhatsApp/Instagram bağlantıları doğrulanamaz, mesaj alınıp gönderilmez");
  if (env.META_MODE === "live" && env.AI_MODE === "mock") warn("META_MODE=live, AI_MODE=mock: gelen mesajlara yapay zekâ yanıt vermez, tümü personel gelen kutusuna düşer");
  if (env.AI_MODE === "anthropic" && !raw.ANTHROPIC_API_KEY) err("AI_MODE=anthropic için ANTHROPIC_API_KEY gerekli");
  if (env.AI_MODE === "anthropic" && !env.AI_MODEL) err("AI_MODE=anthropic için AI_MODEL gerekli (ör. claude-haiku-5-5)");
  if (env.ASSISTANT_AI_MODE === "anthropic" && (!raw.ANTHROPIC_API_KEY || !env.AI_MODEL)) err("ASSISTANT_AI_MODE=anthropic için ANTHROPIC_API_KEY ve AI_MODEL gerekli");
  if (env.AI_MODE !== "mock") {
    const pilots = aiPilotTenants(env);
    warn(pilots.includes("*") ? `AI_MODE=${env.AI_MODE}: yapay zekâ yanıtı TÜM işletmelerde açılabilir` : pilots.length ? `AI_MODE=${env.AI_MODE}: yapay zekâ yalnız ${pilots.join(", ")} işletmesinde` : `AI_MODE=${env.AI_MODE} ama AI_PILOT_TENANTS boş: canlıda yapay zekâ yanıtı kapalı`);
    if (env.AI_QUOTA_MODE !== "enforce") warn(`AI_QUOTA_MODE=${env.AI_QUOTA_MODE}: kullanım hakkı bitince yapay zekâ DURMAZ`);
  }
  if (env.AI_GLOBAL_PAUSE === "1") warn("AI_GLOBAL_PAUSE=1: tüm salonlarda yapay zekâ yanıtı durduruldu");
  if (env.AI_TOPUP_ENABLED === "1") warn("AI_TOPUP_ENABLED=1: salonlar ek yapay zekâ kullanım paketi satın alabilir");
  if (env.AI_MODE === "openai" && (!env.OPENAI_API_KEY || !env.OPENAI_MODEL)) err("AI_MODE=openai için OPENAI_API_KEY ve OPENAI_MODEL gerekli");
  if (env.AI_MODE === "openai") warn("AI_MODE=openai: müşteri mesajları OpenAI'a (ABD) gönderilir; işletme onayı ve KVKK aydınlatması gerekir. Sahip asistanı (Sorular) kural tabanlı kalır");
  if (env.JOBS_ENABLED !== "1") warn("JOBS_ENABLED=0: günlük abonelik görevi bu süreçte çalışmaz (başka bir süreçte çalıştığından emin olun)");
  if (env.PRICING_PUBLIC === "1") warn("PRICING_PUBLIC=1: paket fiyatları herkese açık ve satışta kullanılır");
  if (env.PRICING_PUBLIC === "0") warn("PRICING_PUBLIC=0: onaylı paket fiyatları dahil tüm tutarlar sitede ve işletme panelinde gizli");
  if (env.REGISTRATION_ENABLED === "1") warn("REGISTRATION_ENABLED=1: herkese açık işletme kaydı açık");
  if (raw.DISABLE_RATE_LIMIT === "1") err("DISABLE_RATE_LIMIT canlıda kullanılamaz");
  if (env.TRIAL_APPLICATIONS_ENABLED === "1") warn("TRIAL_APPLICATIONS_ENABLED=1: sitede deneme başvuru formu açık (onay SaaS sahibinde)");
  if (env.PURCHASE_ENABLED === "1") {
    warn("PURCHASE_ENABLED=1: siteden doğrudan paket satın alma açık (işletme ödeme başarılı olunca açılır)");
    if (env.PAYMENT_MODE !== "iyzico") warn("PURCHASE_ENABLED=1 ama PAYMENT_MODE iyzico değil: satın alma formu kapalı görünür");
    if (env.EMAIL_MODE !== "smtp") warn("PURCHASE_ENABLED=1 ama EMAIL_MODE smtp değil: doğrulama e-postası gönderilemez, satın alma alınmaz");
  }
  if (reviewLogin(env)) warn(`Mağaza inceleme girişi AÇIK: yalnızca /r/${env.REVIEW_LOGIN_SLUG} işletmesinde, tek adres için sabit kod`);
  else if (env.REVIEW_LOGIN_SLUG || env.REVIEW_LOGIN_EMAIL || env.REVIEW_LOGIN_CODE) warn("REVIEW_LOGIN_* eksik: mağaza inceleme girişi KAPALI (üçü birden gerekir)");
  if (env.PWA_ENABLED === "1") warn("PWA_ENABLED=1: PWA özellikleri SaaS sahibi panelinden işletme başına açılabilir");
  if (env.WEB_PUSH_MODE === "live") {
    for (const k of ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"] as const) if (!env[k]) err(`WEB_PUSH_MODE=live için ${k} gerekli`);
    if (env.VAPID_SUBJECT && !/^(mailto:|https:\/\/)/.test(env.VAPID_SUBJECT)) err("VAPID_SUBJECT mailto: veya https:// ile başlamalı");
    warn("WEB_PUSH_MODE=live: Web Push bildirimleri gerçek cihazlara gönderilir (API/işçi konteynerinin internete çıkışı gerekir)");
  }
  if (env.RENEWAL_REMINDERS === "1") warn("RENEWAL_REMINDERS=1: işletmeler yenilenme hatırlatmasını açabilir (müşteriye ticari ileti izni olanlara uygulama bildirimi + e-posta)");
  if (env.WEB_PUSH_MODE === "mock") warn("WEB_PUSH_MODE=mock canlıda geçersizdir; Web Push gönderilmez");
  return issues;
}
