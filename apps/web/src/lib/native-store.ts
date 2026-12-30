"use client";

/**
 * Mağaza uygulamasındaki satın alma eklentisi (NativePurchases) ile köprü. Kart bilgisi hiçbir zaman siteye gelmez;
 * ödeme App Store / Google Play ekranında yapılır. Sunucu her satın almayı mağazadan ayrıca doğrular.
 */
export type StorePlatform = "ios" | "android";

type Cap = { getPlatform?: () => string; nativePromise: <T>(plugin: string, method: string, options?: unknown) => Promise<T> };
const cap = () => (window as unknown as { Capacitor?: Cap }).Capacitor;
const call = <T,>(method: string, options?: unknown) => cap()!.nativePromise<T>("NativePurchases", method, options ?? {});

export function storePlatform(): StorePlatform | null {
  const p = typeof window !== "undefined" ? cap()?.getPlatform?.() : null;
  return p === "ios" || p === "android" ? p : null;
}

export type StoreProduct = { productId: string; basePlanId: string | null; price: string };
type RawProduct = { identifier: string; planIdentifier?: string; priceString: string };
export type StorePurchase = { transactionId?: string; purchaseToken?: string; appAccountToken?: string | null; productIdentifier?: string };

/** Mağazada tanımlı olan ürünler; fiyatı mağaza belirler. */
export async function storeProducts(platform: StorePlatform, ids: string[]): Promise<StoreProduct[]> {
  const res = await call<{ products: RawProduct[] }>("getProducts", { productIdentifiers: ids, productType: "subs" });
  // Android: identifier = temel plan, planIdentifier = ürün. iOS: identifier = ürün.
  const list = res.products.map((p) =>
    platform === "android" ? { productId: p.planIdentifier ?? "", basePlanId: p.identifier, price: p.priceString } : { productId: p.identifier, basePlanId: null, price: p.priceString },
  );
  return list.filter((p, i) => ids.includes(p.productId) && list.findIndex((x) => x.productId === p.productId) === i);
}

export const purchaseStore = (platform: StorePlatform, product: StoreProduct, accountToken: string, old: { token: string; productId: string } | null) =>
  call<StorePurchase>("purchaseProduct", {
    productIdentifier: product.productId,
    productType: "subs",
    appAccountToken: accountToken,
    ...(platform === "android" ? { planIdentifier: product.basePlanId, ...(old ? { oldPurchaseToken: old.token, oldProductIdentifier: old.productId } : {}) } : {}),
  });

export const purchaseRef = (platform: StorePlatform, p: StorePurchase) => (platform === "ios" ? p.transactionId : p.purchaseToken) ?? null;

export async function storePurchases(restore = false): Promise<StorePurchase[]> {
  if (restore) await call("restorePurchases");
  return (await call<{ purchases: StorePurchase[] }>("getPurchases", { productType: "subs" })).purchases;
}

export const manageStoreSubscriptions = () => call("manageSubscriptions");
