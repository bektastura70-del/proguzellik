"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/panel/session";
import { Alert, Badge, Button, Card, CardBody, PageHeader, Spinner, statusTone } from "@/components/ui";
import { api, ApiError, useApi } from "@/lib/api";
import { dateTr, STATUS_TR } from "@/lib/format";
import { manageStoreSubscriptions, purchaseRef, purchaseStore, storePlatform, storeProducts, storePurchases, type StorePlatform, type StoreProduct, type StorePurchase } from "@/lib/native-store";

type Options = {
  enabled: boolean;
  blocked: "OTHER_CHANNEL" | "OTHER_STORE" | null;
  accountToken: string;
  currentProductId: string | null;
  currentToken: string | null;
  products: { productId: string; planCode: string; planName: string; maxStaff: number; cycle: "MONTHLY" | "YEARLY" }[];
};
type Current = { status: string; trialDaysLeft: number | null; plan: { name: string }; subscription: { currentPeriodEnd: string; cancelAtPeriodEnd: boolean; status: string } | null };

const unavailable = "Abonelik işlemleri şu anda uygulamada yapılamıyor.";

/** Mağaza uygulamasındaki abonelik ekranı: yalnız App Store / Google Play ödemesi; web ödemesine bağlantı yoktur. */
export function StoreSubscription() {
  const { can, refresh } = useSession();
  const platform = storePlatform();
  if (!platform) return <Alert tone="amber">{unavailable}</Alert>;
  if (!can("OWNER")) return <Alert tone="amber">Abonelik işlemlerini yalnız işletme sahibi yapabilir.</Alert>;
  return <Inner platform={platform} onChange={refresh} />;
}

function Inner({ platform, onChange }: { platform: StorePlatform; onChange: () => void }) {
  const current = useApi<Current>("/subscription");
  const options = useApi<Options>(`/subscription/store?platform=${platform}`);
  const [products, setProducts] = useState<StoreProduct[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "green" | "amber"; text: string } | null>(null);
  const o = options.data;
  const { reload: reloadCurrent } = current;
  const { reload: reloadOptions } = options;

  const verify = useCallback(
    async (list: StorePurchase[]) => {
      let done = 0;
      let failure: unknown = null;
      for (const p of list) {
        const token = purchaseRef(platform, p);
        // Başka işletme için alınmış satın alma gönderilmez.
        if (!token || (p.appAccountToken && o && p.appAccountToken.toLowerCase() !== o.accountToken.toLowerCase())) continue;
        // Eski ya da geçersiz tek bir kayıt diğerlerinin doğrulanmasını durdurmaz.
        try {
          const r = await api<{ entitled: boolean }>("/subscription/store/verify", { method: "POST", body: { platform, token } });
          if (r.entitled) done++;
        } catch (e) {
          failure = e;
        }
      }
      reloadCurrent();
      reloadOptions();
      onChange();
      if (!done && failure) throw failure;
      return done;
    },
    [platform, o, reloadCurrent, reloadOptions, onChange],
  );

  const enabled = !!o?.enabled;
  const ids = o?.products.map((p) => p.productId).join(",") ?? "";
  useEffect(() => {
    if (!enabled || !ids) return;
    storeProducts(platform, ids.split(","))
      .then(setProducts)
      .catch(() => setProducts([]));
  }, [platform, enabled, ids]);

  if (!current.data || !o) return options.error || current.error ? <Alert>{(options.error ?? current.error)!.message}</Alert> : <Spinner />;
  const s = current.data;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      // Mağaza ekranında vazgeçme de hata olarak döner; eklentinin İngilizce metni gösterilmez.
      const text = e instanceof ApiError ? e.message : /cancel/i.test((e as Error).message ?? "") ? "Satın alma iptal edildi." : "İşlem tamamlanamadı. Lütfen tekrar deneyin.";
      setMessage({ tone: "amber", text });
    } finally {
      setBusy(null);
    }
  };

  const offers = (products ?? []).flatMap((p) => {
    const meta = o.products.find((m) => m.productId === p.productId);
    return meta ? [{ ...meta, store: p }] : [];
  });
  const storeName = platform === "ios" ? "App Store" : "Google Play";

  return (
    <>
      <PageHeader title="Abonelik" />
      {message && <div className="mb-4"><Alert tone={message.tone}>{message.text}</Alert></div>}
      <Card className="mb-4">
        <CardBody className="space-y-2 text-sm">
          <div className="text-xl font-semibold">{s.plan.name}</div>
          <Badge tone={statusTone(s.status)}>{STATUS_TR[s.status]}</Badge>
          {s.trialDaysLeft !== null && <p>Deneme süresinden <b>{s.trialDaysLeft} gün</b> kaldı.</p>}
          {s.subscription && s.subscription.status !== "CANCELLED" && <p>Dönem sonu: {dateTr(s.subscription.currentPeriodEnd)} {s.subscription.cancelAtPeriodEnd ? "(yenilenmeyecek)" : ""}</p>}
        </CardBody>
      </Card>

      {!o.enabled ? (
        <Alert tone="amber">{unavailable}</Alert>
      ) : o.blocked ? (
        <Alert tone="amber">Aboneliğiniz bu mağaza dışında tanımlı. Buradan ikinci bir ödeme alınmaz.</Alert>
      ) : !ids ? (
        <Alert tone="amber">Aktif personel sayınıza uygun bir paket yok. Personel listenizi kontrol edin.</Alert>
      ) : products === null ? (
        <Spinner />
      ) : offers.length === 0 ? (
        <Alert tone="amber">{storeName} üzerinde satışta bir paket bulunamadı.</Alert>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {offers.map((x) => (
            <Card key={x.productId} className={x.productId === o.currentProductId ? "border-brand-400" : ""}>
              <CardBody>
                <div className="font-semibold">{x.planName} · {x.cycle === "YEARLY" ? "Yıllık" : "Aylık"}</div>
                <div className="text-sm text-neutral-500">{x.maxStaff} personel</div>
                <div className="mt-2 text-xl font-semibold">{x.store.price}<span className="text-sm font-normal text-neutral-500">/{x.cycle === "YEARLY" ? "yıl" : "ay"}</span></div>
                <Button
                  className="mt-3 w-full"
                  disabled={busy !== null || x.productId === o.currentProductId}
                  onClick={() =>
                    run(x.productId, async () => {
                      const old = o.currentToken && o.currentProductId ? { token: o.currentToken, productId: o.currentProductId } : null;
                      const purchase = await purchaseStore(platform, x.store, o.accountToken, old);
                      const n = await verify([purchase]);
                      setMessage(n ? { tone: "green", text: "Aboneliğiniz başladı." } : { tone: "amber", text: "Satın alma henüz onaylanmadı. Birazdan “Satın alımları geri yükle”ye dokunun." });
                    })
                  }
                >
                  {x.productId === o.currentProductId ? "Mevcut paket" : busy === x.productId ? "Bekleyin…" : "Abone ol"}
                </Button>
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {o.enabled && !o.blocked && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={busy !== null}
            onClick={() =>
              run("restore", async () => {
                const n = await verify(await storePurchases(true));
                setMessage(n ? { tone: "green", text: "Aboneliğiniz geri yüklendi." } : { tone: "amber", text: "Geri yüklenecek aktif abonelik bulunamadı." });
              })
            }
          >
            Satın alımları geri yükle
          </Button>
          <Button variant="outline" disabled={busy !== null} onClick={() => run("manage", async () => void (await manageStoreSubscriptions()))}>
            Aboneliği yönet veya iptal et
          </Button>
        </div>
      )}
      <p className="mt-4 text-xs text-neutral-500">
        Ödeme {storeName} hesabınızdan alınır. Abonelik, dönem bitmeden en az 24 saat önce iptal edilmezse aynı süreyle otomatik yenilenir; iptal {storeName} abonelik ayarlarından yapılır.{" "}
        <Link href="/kullanim-kosullari" target="_blank" className="underline">Kullanım Koşulları</Link> ·{" "}
        <Link href="/gizlilik-politikasi" target="_blank" className="underline">Gizlilik Politikası</Link>
      </p>
    </>
  );
}
