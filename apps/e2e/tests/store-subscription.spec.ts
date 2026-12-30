import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./helpers";

/** Mağaza uygulaması taklidi: eklenti köprüsü ve sunucunun mağaza uçları sahte; gerçek mağazaya çağrı yok. */
const ids = ["com.proguzellik.app.starter.monthly", "com.proguzellik.app.professional.yearly"];

async function open(page: Page, platform: "ios" | "android", opts: { blocked?: string; cancel?: boolean; owned?: boolean } = {}) {
  const verified: string[] = [];
  await page.addInitScript(
    ({ platform, ids, cancel, owned }) => {
      const calls: string[] = [];
      Object.assign(window, {
        __calls: calls,
        Capacitor: {
          isNativePlatform: () => true,
          getPlatform: () => platform,
          nativePromise: async (plugin: string, method: string, o: { productIdentifier?: string }) => {
            if (plugin !== "NativePurchases") return {};
            calls.push(method);
            if (method === "getProducts")
              return { products: ids.map((id, i) => (platform === "ios" ? { identifier: id, priceString: `₺${i + 1}99,99` } : { identifier: "standart", planIdentifier: id, priceString: `₺${i + 1}99,99` })) };
            if (method === "purchaseProduct") {
              if (cancel) throw new Error("User cancelled the purchase");
              return { transactionId: "2000000001", purchaseToken: "google-token-1", productIdentifier: o.productIdentifier };
            }
            if (method === "getPurchases") return { purchases: owned ? [{ transactionId: "2000000002", purchaseToken: "google-token-2" }] : [] };
            return {};
          },
        },
      });
    },
    { platform, ids, cancel: !!opts.cancel, owned: !!opts.owned },
  );
  await page.route("**/api/p/subscription/store?**", (r) =>
    r.fulfill({
      json: {
        enabled: true,
        blocked: opts.blocked ?? null,
        accountToken: "11111111-1111-4111-8111-111111111111",
        currentProductId: null,
        currentToken: null,
        products: [
          { productId: ids[0], planCode: "STARTER", planName: "Başlangıç", maxStaff: 3, cycle: "MONTHLY" },
          { productId: ids[1], planCode: "PROFESSIONAL", planName: "Profesyonel", maxStaff: 8, cycle: "YEARLY" },
        ],
      },
    }),
  );
  await page.route("**/api/p/subscription/store/verify", async (r) => {
    verified.push(r.request().postDataJSON().token);
    await r.fulfill({ json: { entitled: true } });
  });
  await page.goto("/panel/abonelik");
  return verified;
}

test.describe("Mağaza abonelik ekranı", () => {
  test.use({ storageState: authFile("owner"), viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (iPhone) Mobile ProGuzellikApp/1.2.0" });

  for (const platform of ["ios", "android"] as const) {
    test(`${platform}: fiyatlar mağazadan gelir; satın alma sunucuda doğrulanır`, async ({ page }) => {
      const verified = await open(page, platform);
      await expect(page.getByText("Başlangıç · Aylık")).toBeVisible();
      await expect(page.getByText("₺199,99")).toBeVisible();
      await expect(page.getByText("iyzico")).toHaveCount(0);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/abonelik-${platform}.png`, fullPage: true });
      await page.getByRole("button", { name: "Abone ol" }).first().click();
      await expect(page.getByText("Aboneliğiniz başladı.")).toBeVisible();
      expect(verified).toEqual([platform === "ios" ? "2000000001" : "google-token-1"]);
    });
  }

  test("vazgeçilen satın alma Türkçe bildirilir", async ({ page }) => {
    const verified = await open(page, "ios", { cancel: true });
    await page.getByRole("button", { name: "Abone ol" }).first().click();
    await expect(page.getByText("Satın alma iptal edildi.")).toBeVisible();
    expect(verified).toEqual([]);
  });

  test("geri yükleme", async ({ page }) => {
    const verified = await open(page, "ios", { owned: true });
    await page.getByRole("button", { name: "Satın alımları geri yükle" }).click();
    await expect(page.getByText("Aboneliğiniz geri yüklendi.")).toBeVisible();
    expect(verified).toEqual(["2000000002"]);
  });

  test("başka kanaldan abonelik varsa satın alma düğmesi yok", async ({ page }) => {
    await open(page, "ios", { blocked: "OTHER_CHANNEL" });
    await expect(page.getByText("Buradan ikinci bir ödeme alınmaz.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Abone ol" })).toHaveCount(0);
  });
});
