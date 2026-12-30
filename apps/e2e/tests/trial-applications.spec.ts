import { expect, test } from "@playwright/test";
import { authFile, expectToast, uniq } from "./helpers";
import { lastEmail, sql } from "./totp";

const closed = process.env.REGISTRATION_ENABLED === "0";
/** İsteğe bağlı ekran görüntüleri (inceleme için): SHOT_DIR=/yol */
const shot = (p: import("@playwright/test").Page, name: string) => (process.env.SHOT_DIR ? p.screenshot({ path: `${process.env.SHOT_DIR}/${name}.png`, fullPage: true }) : Promise.resolve());

test.describe("Deneme başvurusu", () => {
  test("kayıt açıkken sayfa kendi kendine kayıt formunu gösterir; başvuru formu yoktur", async ({ page }) => {
    test.skip(closed, "Kayıt kapalı çalıştırmada geçerli değil");
    await page.goto("/ucretsiz-deneme");
    await expect(page.getByRole("button", { name: "Ücretsiz denemeyi başlat" })).toBeVisible();
    await expect(page.getByTestId("application-form")).toHaveCount(0);
  });

  test("kayıt kapalıyken: başvuru → e-posta doğrulama → SaaS sahibi önceden doldurulmuş kaydı onaylar", async ({ page, browser }) => {
    test.skip(!closed, "Yalnız REGISTRATION_ENABLED=0 ile çalışır");
    const salon = uniq("Başvuru Salon");
    const email = `${uniq("basvuru").replace(" ", "-")}@proguzellik.local`;

    // Reklam bağlantısıyla gelinir: kaynak (utm + fbclid varlığı) oturum deposuna yazılır, başvuruyla gider
    await page.goto("/ucretsiz-deneme?utm_source=meta&utm_medium=paid_social&utm_campaign=e2e_reels&fbclid=E2ETEST");
    await expect(page.getByRole("heading", { name: "7 gün ücretsiz deneme başvurusu" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("pg_basvuru_kaynak"))).toContain('"utmSource":"meta"');
    expect(await page.evaluate(() => document.cookie)).not.toContain("utm");
    await expect(page.getByTestId("registration-closed")).toHaveCount(0);
    await page.getByLabel("Salon adı").fill(salon);
    await page.getByLabel("Yetkili adı soyadı").fill("Başvuru Sahibi");
    await page.getByLabel("Telefon").fill(`05${String(Date.now()).slice(-9)}`);
    await page.getByLabel("E-posta").fill(email);
    await page.getByLabel("Şehir (isteğe bağlı)").fill("Bursa");
    await page.getByLabel("Personel sayısı (isteğe bağlı)").fill("3");
    await page.getByLabel("Notunuz (isteğe bağlı)").fill("Öğleden sonra arayın");
    await page.locator('input[name="kvkk"]').check();
    await page.locator('input[name="terms"]').check();
    await shot(page, "1-basvuru-formu");
    await page.getByRole("button", { name: "Deneme başvurusu gönder" }).click();
    await expect(page.getByTestId("application-sent")).toContainText(email);

    const link = /(\/ucretsiz-deneme\/basvuru-dogrula\?token=[A-Za-z0-9_-]+)/.exec(lastEmail(email, "Deneme başvurunuz için e-postanızı doğrulayın"))![1];
    await page.goto(link);
    await page.getByRole("button", { name: "E-postamı doğrula ve başvuruyu ilet" }).click();
    await expect(page.getByTestId("application-verified")).toBeVisible();

    const ctx = await browser.newContext({ storageState: authFile("platform") });
    const admin = await ctx.newPage();
    // Üst çubuktaki bildirim düğmesi bekleyen başvuruyu gösterir ve Başvurular sekmesini açar
    await admin.goto("/platform");
    await expect(admin.getByTestId("notifications-count")).toBeVisible();
    await admin.getByRole("button", { name: /^Bildirimler/ }).click();
    const bell = admin.getByRole("dialog", { name: "Bildirimler" });
    await expect(bell).toContainText(`Yeni deneme başvurusu: ${salon}`);
    await shot(admin, "0-bildirimler");
    await bell.getByRole("button", { name: "Tüm başvuruları gör" }).click();
    await expect(admin.getByRole("tab", { name: /Başvurular/ })).toHaveAttribute("aria-selected", "true");
    // E-postadaki bağlantı da doğrudan sekmeyi açar
    await admin.goto("/platform?sekme=basvurular");
    await expect(admin.getByRole("tab", { name: /Başvurular/ })).toHaveAttribute("aria-selected", "true");
    await expect(admin.getByTestId("pending-applications")).toBeVisible();
    const row = admin.getByTestId("application-row").filter({ hasText: salon });
    await expect(row).toContainText("Onay bekliyor");
    await expect(row.getByTestId("application-source")).toHaveText("meta / paid_social");
    await shot(admin, "2-basvurular-sekmesi");
    await row.getByRole("button", { name: "İncele" }).click();
    const dlg = admin.getByRole("dialog");
    await expect(dlg.getByLabel("İşletme adı")).toHaveValue(salon);
    await expect(dlg.getByLabel("Sahip adı soyadı")).toHaveValue("Başvuru Sahibi");
    await expect(dlg.getByLabel("Sahip e-postası")).toHaveValue(email);
    await expect(dlg.getByLabel("Deneme süresi (gün)")).toHaveValue("7");
    await expect(dlg).toContainText("Öğleden sonra arayın");
    await expect(dlg.getByTestId("application-source-detail")).toContainText("Kampanya: e2e_reels");
    expect(sql(`SELECT "utmSource" || ':' || "fbclidPresent" || ':' || "landingPath" FROM "TrialApplication" WHERE email = '${email}'`)).toBe("meta:true:/ucretsiz-deneme");
    await shot(admin, "3-onay-penceresi");
    await dlg.getByRole("button", { name: "Onayla ve davet gönder" }).click();
    await expectToast(admin, /açıldı; sahibine davet e-postası gönderildi/);

    expect(sql(`SELECT status FROM "Tenant" WHERE name = '${salon}'`)).toBe("TRIAL");
    expect(sql(`SELECT a.status || ':' || (a."tenantId" IS NOT NULL) FROM "TrialApplication" a WHERE a.email = '${email}'`)).toBe("APPROVED:true");
    expect(lastEmail(email, `${salon} – ProGüzellik davetiniz`)).toMatch(/\/davet\?token=/);
    // Yan menü: masaüstünde görünür; telefonda menü düğmesiyle açılır ve bölüm seçilince kapanır
    await admin.goto("/platform");
    await expect(admin.getByRole("tab", { name: "İşletmeler" })).toHaveAttribute("aria-selected", "true");
    await shot(admin, "4-isletmeler");
    await admin.setViewportSize({ width: 390, height: 844 });
    await expect(admin.getByRole("tab", { name: "Paketler" })).toBeHidden();
    await shot(admin, "5-mobil");
    await admin.getByRole("button", { name: "Menüyü aç" }).click();
    await shot(admin, "6-mobil-menu");
    await admin.getByRole("tab", { name: "Paketler" }).click();
    await expect(admin.getByRole("heading", { level: 1, name: "Paketler" })).toBeVisible();
    await expect(admin.getByRole("tab", { name: "Paketler" })).toBeHidden();
    await ctx.close();
  });
});

test.describe("Deneme başvurusu: mağaza uygulaması", () => {
  const app = (v: string) => `Mozilla/5.0 (iPhone) Mobile ProGuzellikApp/${v}`;

  test("1.1.0 sürümünde sayfa kapalı kalır", async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: app("1.1.0"), storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto("/ucretsiz-deneme");
    await expect(page).toHaveURL(/\/uygulamada-yok$/);
    await ctx.close();
  });

  test("1.2.0 sürümünde başvuru açılır; paket, satış kanalı ve site bağlantısı görünmez; fiyat ve satın alma kapalı", async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: app("1.2.0"), storageState: { cookies: [], origins: [] } });
    const page = await ctx.newPage();
    await page.goto("/ucretsiz-deneme");
    await expect(page).toHaveURL(/\/ucretsiz-deneme$/);
    await expect(page.getByTestId("demo-contact")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "ProGüzellik ana sayfa" })).toHaveCount(0);
    await expect(page.getByLabel("İlgilendiğiniz paket (isteğe bağlı)")).toHaveCount(0);
    if (closed) await expect(page.getByTestId("application-form")).toBeVisible();
    for (const path of ["/fiyatlar", "/satin-al"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/uygulamada-yok$/);
    }
    await ctx.close();
  });
});

test.describe("Abonelik: mağaza uygulaması", () => {
  test("1.2.0'da abonelik sayfası açılır; web ödeme adımı uygulamada kapalı kalır", async ({ browser }) => {
    const ctx = await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone) Mobile ProGuzellikApp/1.2.0", storageState: authFile("owner") });
    const page = await ctx.newPage();
    await page.goto("/panel/abonelik");
    await expect(page).toHaveURL(/\/panel\/abonelik$/);
    await expect(page.getByText("Abonelik işlemleri şu anda uygulamada yapılamıyor.")).toBeVisible();
    await page.goto("/panel/abonelik/odeme?paket=PROFESSIONAL");
    await expect(page).toHaveURL(/\/uygulamada-yok$/);
    await ctx.close();
  });
});
