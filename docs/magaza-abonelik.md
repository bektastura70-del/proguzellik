# Mağaza uygulaması 1.2.0 ve abonelik

## Karar (30.12.2026): 1.2.0'da uygulama içi satın alma YOK
- Uygulama: deneme başvurusu ve giriş. Paket, fiyat, abonelik ve ödeme sayfaları kapalı; web'e yönlendirme de yok.
- Satın alma web sitesinden, iyzico ile.
- Yayın sırası: önce web güncellemesi (abonelik sayfasını uygulamada kapatan), sonra 1.2.0 mağazalara, en son reklam.
- Sunucudaki mağaza doğrulama kodu duruyor ama kapalı (`STORE_BILLING_ENABLED=0`). Uygulama ekranı ve satın alma eklentisi
  çıkarıldı; gerekirse `72db4ba` commit'inden alınır.
- Sonraki aşama (isteğe bağlı, yalnız Android): Google Play "billing choice" ile Play ödemesi + iyzico seçeneği.

Aşağısı yalnız mağaza ödemesi ileride açılırsa geçerlidir.

## Mağaza ödemesi (kapalı)
- Ödeme yalnız App Store / Google Play ile; uygulamada iyzico ve web ödeme sayfaları kapalıdır.
- Sunucu her satın almayı mağazanın API'sinden doğrular; istemcinin ve bildirimlerin gövdesine güvenmez.
- `STORE_BILLING_ENABLED=0` (varsayılan) iken satın alma kapalıdır.

## Yayın sırası (değiştirmeyin)
Uygulama canlı siteyi yükler; 1.2.0'ın deneme ve abonelik sayfalarını sunucu açar.
1. Sunucuyu yayınlayın (deneme başvuruları açık). `docker-compose.yml` değişti ve bir migration var (`20261202120000_trial_application_source`, henüz canlıda değilse): "migration ve compose değişikliği yok" diyen betik kalıbı kullanılamaz.
2. Mağaza ürünlerini ve anahtarları tanımlayın, `STORE_BILLING_ENABLED=1` yapın, demo salonu `STORE_SANDBOX_TENANTS`'a ekleyin.
3. 1.2.0'ı incelemeye gönderin. Reklamları ancak iki mağazada yayına girince başlatın.

Sunucudan önce 1.2.0 yayınlanırsa deneme düğmesi "uygulamada yok" sayfasına düşer (incelemede de).

## Sizin yapacaklarınız
1. **Sözleşmeler:** App Store Connect > Business: ücretli uygulama sözleşmesi, banka ve vergi bilgileri.
   Play Console: ödeme profili.
2. **Ürünler** (kimlikler birebir): `com.proguzellik.app.<paket>.<monthly|yearly>`,
   ör. `com.proguzellik.app.starter.monthly`, `...professional.yearly`, `...smart.monthly`.
   - Apple: tek abonelik grubu içinde. Fiyatı mağazada siz belirlersiniz.
   - Google: her kimlik ayrı abonelik, içinde bir temel plan.
   - Google ürün kimliği en çok 40 karakterdir ve sonradan değiştirilemez: paket kodu 12 karakteri geçmemeli.
3. **Sunucu anahtarları** (`.env`; depoya yazılmaz):
   - `STORE_APPLE_ISSUER_ID`, `STORE_APPLE_KEY_ID`, `STORE_APPLE_PRIVATE_KEY` (App Store Connect > Integrations > In-App Purchase anahtarı)
   - `STORE_GOOGLE_CLIENT_EMAIL`, `STORE_GOOGLE_PRIVATE_KEY` (Play Console'da yetki verilmiş servis hesabı)
   - `STORE_GOOGLE_PUSH_TOKEN` (en az 24 karakter rastgele)
   - `STORE_BILLING_ENABLED=1`; mağaza incelemesi için `STORE_SANDBOX_TENANTS=<demo salonun işletme kimliği>`
4. **Bildirim adresleri**
   - Apple (Server Notifications V2): `https://proguzellik.com/api/p/billing/store/apple`
   - Google (Pub/Sub push): `https://proguzellik.com/api/p/billing/store/google?token=<STORE_GOOGLE_PUSH_TOKEN>`
   - Yayından önce bu adreslerin dışarıdan ulaşılabildiğini doğrulayın (web vekili `/api/p/...`).

## Göndermeden önce kalanlar
- Gerçek cihazda sandbox satın alma, geri yükleme, iptal, iade.
- iOS dosyaları `App.entitlements`, `PrivacyInfo.xcprivacy`, `scripts/build-ios.sh` ana klasörde commit edilmemiş; bu dala eklenmeli.
- App Privacy / Veri güvenliği formuna satın alma verisi; mağaza açıklaması ve gizlilik metni güncellemesi.
- İnceleme notu ve demo işletme hesabı.
- İşletme hesabı için uygulama içinden hesap silme talebi (Apple 5.1.1(v)) değerlendirilmeli.
- Android paketi bu Mac'te derlenmedi (Java yok).
