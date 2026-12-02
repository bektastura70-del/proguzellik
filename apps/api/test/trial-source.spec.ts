import { cleanTrialSource, EMPTY_SOURCE } from "../src/platform/trial-source";

describe("cleanTrialSource: deneme başvurusu kaynak alanlarının temizlenmesi", () => {
  it("nesne değilse boş kaynak döner", () => {
    for (const v of [undefined, null, "meta", 5, ["meta"]]) expect(cleanTrialSource(v)).toEqual(EMPTY_SOURCE);
  });

  it("geçerli değerleri korur, alan adını küçük harfe çevirir, yoldan parametreleri atar", () => {
    expect(cleanTrialSource({ utmSource: " meta ", utmMedium: "paid_social", utmCampaign: "Kasım Reels", utmContent: "v1", fbclidPresent: true, referrerHost: "M.Facebook.com.", landingPath: "/ucretsiz-deneme?utm_source=meta#form" })).toEqual({
      utmSource: "meta", utmMedium: "paid_social", utmCampaign: "Kasım Reels", utmContent: "v1", fbclidPresent: true, referrerHost: "m.facebook.com", landingPath: "/ucretsiz-deneme",
    });
  });

  it("uzun değeri 100 karaktere kısaltır, denetim karakterlerini atar", () => {
    const r = cleanTrialSource({ utmCampaign: "a".repeat(300), utmSource: "me\u0000ta\n" });
    expect(r.utmCampaign).toHaveLength(100);
    expect(r.utmSource).toBe("meta");
  });

  it("e-posta benzeri, boş ya da yanlış türdeki değerleri saklamaz", () => {
    expect(cleanTrialSource({ utmSource: "ali@ornek.com", utmMedium: "   ", utmCampaign: 12, fbclidPresent: "true", referrerHost: "http://x.com/yol", landingPath: "//kotu.site" })).toEqual(EMPTY_SOURCE);
    expect(cleanTrialSource({ landingPath: "ucretsiz-deneme" }).landingPath).toBeNull();
    expect(cleanTrialSource({ referrerHost: `${"a".repeat(98)}.com` }).referrerHost).toBeNull();
  });
});
