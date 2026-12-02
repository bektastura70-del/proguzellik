/**
 * Deneme başvurusunun kaynağı (reklam ölçümü). Tarayıcı, sayfa açılışındaki utm_* parametrelerini, fbclid'in VARLIĞINI
 * (değerini değil), yönlendiren sitenin alan adını ve ilk açılan yolu gönderir. Kişisel veri değildir; yine de:
 * - Değerler kısaltılır (en fazla 100 karakter), denetim karakterleri atılır.
 * - "@" içeren değerler (e-posta gibi görünen) saklanmaz.
 * - Geçersiz alanlar başvuruyu reddettirmez, yalnızca boş bırakılır (ölçüm başvuruyu engellememeli).
 */
export const SOURCE_MAX = 100;

export interface TrialSource {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  fbclidPresent: boolean | null;
  referrerHost: string | null;
  landingPath: string | null;
}

export const EMPTY_SOURCE: TrialSource = { utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, fbclidPresent: null, referrerHost: null, landingPath: null };

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
const HOST = /^(?=.{1,100}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

function text(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(CONTROL, "").trim().slice(0, SOURCE_MAX).trim();
  if (!s || s.includes("@")) return null;
  return s;
}

function host(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const h = v.trim().toLowerCase().replace(/\.$/, "");
  return HOST.test(h) ? h : null;
}

function path(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const p = v.replace(CONTROL, "").trim().split(/[?#]/)[0];
  if (!p.startsWith("/") || p.startsWith("//") || p.includes("@")) return null;
  return p.slice(0, SOURCE_MAX);
}

/** İstemciden gelen kaynak nesnesini temizler; hiçbir zaman hata atmaz. */
export function cleanTrialSource(raw: unknown): TrialSource {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_SOURCE };
  const r = raw as Record<string, unknown>;
  return {
    utmSource: text(r.utmSource),
    utmMedium: text(r.utmMedium),
    utmCampaign: text(r.utmCampaign),
    utmContent: text(r.utmContent),
    fbclidPresent: typeof r.fbclidPresent === "boolean" ? r.fbclidPresent : null,
    referrerHost: host(r.referrerHost),
    landingPath: path(r.landingPath),
  };
}
