/**
 * Deneme başvurusu kaynak takibi (reklam ölçümü). Çerez kullanılmaz: bilgi yalnızca bu sekmenin oturum deposunda
 * (sessionStorage) tutulur, sekme kapanınca silinir. Kişisel veri yoktur: utm_* parametreleri, fbclid'in yalnızca
 * VARLIĞI (değeri değil), yönlendiren sitenin yalnızca alan adı ve ilk açılan sayfanın yolu.
 */
export type Attribution = {
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  fbclidPresent?: boolean;
  referrerHost?: string;
  landingPath?: string;
};

const KEY = "pg_basvuru_kaynak";
const MAX = 100;
const OWN_HOSTS = /(^|\.)proguzellik\.com$|^localhost$|^127\.0\.0\.1$/;

const clip = (v: string | null) => {
  const s = v?.trim().slice(0, MAX);
  return s && !s.includes("@") ? s : undefined;
};

/** Sayfa adresi ve document.referrer'dan kaynak bilgisini çıkarır (saf işlev; test edilebilir). */
export function parseAttribution(href: string, referrer: string): Attribution {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return {};
  }
  const q = url.searchParams;
  const a: Attribution = {
    utmSource: clip(q.get("utm_source")),
    utmMedium: clip(q.get("utm_medium")),
    utmCampaign: clip(q.get("utm_campaign")),
    utmContent: clip(q.get("utm_content")),
    landingPath: url.pathname.slice(0, MAX),
  };
  if (q.has("fbclid")) a.fbclidPresent = true;
  try {
    const host = referrer ? new URL(referrer).hostname.toLowerCase() : "";
    if (host && !OWN_HOSTS.test(host)) a.referrerHost = host.slice(0, MAX);
  } catch {
    /* geçersiz referrer: yok sayılır */
  }
  return Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as Attribution;
}

/** Reklam ya da dış bağlantı işareti taşıyor mu (yeni bir ziyaret kaynağı)? */
const hasCampaign = (a: Attribution) => Boolean(a.utmSource || a.utmMedium || a.utmCampaign || a.utmContent || a.fbclidPresent || a.referrerHost);

/**
 * Sayfa açılışında çağrılır. Yeni bir kampanya/dış kaynak işareti varsa kaydı günceller; yoksa oturumdaki ilk kaydı korur
 * (ör. ziyaretçi site içinde gezip forma döndüğünde reklam bilgisi kaybolmaz).
 */
export function captureAttribution(): void {
  try {
    const a = parseAttribution(window.location.href, document.referrer);
    if (hasCampaign(a) || !sessionStorage.getItem(KEY)) sessionStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    /* sessionStorage kapalı (gizli mod vb.): ölçüm yapılmaz, form etkilenmez */
  }
}

/** Form gönderiminde API'ye eklenecek kaynak bilgisi. */
export function readAttribution(): Attribution | undefined {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Attribution) : undefined;
  } catch {
    return undefined;
  }
}
