/** Mağaza uygulamasını tarayıcı kimliğinden tanır (middleware ve sunucu sayfaları için; "use client" değildir). */
export const NATIVE_UA = /ProGuzellikApp\/\d/;

/** Deneme başvurusu ve mağaza aboneliği 1.2.0 ile açılır; mağazada onaylı eski sürümlerin davranışı değişmez. */
export function supportsInAppSignup(ua: string): boolean {
  const m = /ProGuzellikApp\/(\d+)\.(\d+)/.exec(ua);
  return !!m && (Number(m[1]) > 1 || (Number(m[1]) === 1 && Number(m[2]) >= 2));
}
