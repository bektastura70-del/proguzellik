# App Store Connect girişleri (sürüm 1.2.0, yapı 10200)

Hazırlandı: 23.12.2026. Hiçbiri App Store Connect'e girilmedi. Reklam kararı (kullanıcı, 23.12.2026): ilk sürüm reklamsız.

| Alan | Değer |
|---|---|
| Bundle ID | `com.proguzellik.app` |
| SKU | `proguzellik-ios` |
| Birincil dil | Türkçe |
| Fiyat | Ücretsiz, uygulama içi satın alma yok |
| Kategori | Yaşam Tarzı; ikincil: İş |
| Destek URL'si | https://proguzellik.com/iletisim |
| Pazarlama URL'si | https://proguzellik.com |
| Gizlilik politikası | https://proguzellik.com/gizlilik-politikasi |
| Telif | 2026 BEKTAŞ TURA REKLAM MEDYA VE BİLGİ TEKNOLOJİLERİ LİMİTED ŞİRKETİ |
| İnceleme iletişim e-postası | info@bektastura.com |

## Metinler

**Ad (30):**
```name
Pro Güzellik
```
**Alt başlık (30):**
```subtitle
Salon randevunuz cebinizde
```
**Tanıtım metni (170):**
```promo
Salonunuzun QR kodunu okutun, uygun saati seçin, randevunuzu alın. Yaklaşan randevunuzu telefonunuz size hatırlatsın.
```
**Anahtar kelimeler (100 bayt):**
```keywords
randevu,kuaför,cilt bakımı,epilasyon,manikür,berber,estetik,kaş,saç,oje,spa,bakım
```
**Açıklama (4000):**
```description
Pro Güzellik ile güzellik salonunuzdan dakikalar içinde randevu alın.

MÜŞTERİLER İÇİN
• Salonunuzun QR kodunu okutun, kodunu yazın ya da listelenen salonlar arasından seçin
• Hizmeti, uzmanı ve size uygun saati seçin
• E-posta adresinize gelen kodla parolasız giriş yapın
• Randevularınızı görün; salonun izin verdiği sürede değiştirin veya iptal edin
• Paketlerinizi ve kalan seanslarınızı takip edin (salon açtıysa)
• Randevunuzdan 1 gün ve 2 saat önce telefonunuz size hatırlatsın

İŞLETMELER İÇİN
Salonunuz için uygulamadan 7 günlük ücretsiz deneme başvurusu yapabilirsiniz. Pro Güzellik kullanan salonların sahipleri, yöneticileri ve personeli aynı uygulamadan panellerine girer: günün randevuları, takvim, müşteriler ve kasa yanınızda.

Uygulama, Pro Güzellik altyapısını kullanan salonlarda çalışır. Müşteri hesabınızı istediğiniz zaman uygulama içinden silebilirsiniz. Konumunuz kullanılmaz.
```

## Gizlilik beyanı (App Privacy), TASLAK

Koddan çıkarıldı; sorumluluğu şirkettedir. `PrivacyInfo.xcprivacy` ile aynı tutulmalı. Hepsi kullanıcıyla ilişkili, amaç yalnız "App Functionality", izleme (tracking) **yok**.

| Apple türü | Karşılığı |
|---|---|
| Name, Email Address, Phone Number | Hesap ve randevu |
| User ID | Hesap kimliği |
| Purchase History | Paketler, seanslar, salon satışları |
| Other Financial Info | İşletmenin kasa kayıtları |
| Emails or Text Messages | Panelden yapılan WhatsApp/Instagram yazışmaları |
| Other User Content | Randevu ve müşteri notları |
| Other Data Types | Salonun girdiği doğum tarihi ve cinsiyet, IP ve oturum kayıtları |

Karar gerektiren nokta: müşteri notlarına sağlık bilgisi (ör. alerji) yazılabilir. Bunun için ayrı alan yok, bu yüzden "Health" işaretlenmedi.
İşletme panelindeki WhatsApp/Instagram bağlama sayfaları Meta'nın giriş kodunu yükler; yalnız o sayfalarda, işletme bağlantı kurarken.

## Yaş derecelendirmesi
Şiddet, cinsellik, kumar, uyuşturucu, tıbbi bilgi: yok. Reklam: yok. Kısıtsız web erişimi: yok (yalnız proguzellik.com açılır).
Mesajlaşma sorusu: panelde salon, kendi müşterileriyle WhatsApp/Instagram üzerinden yazışabilir. Soru buna göre yanıtlanmalı.

## İnceleme notu (App Review Information > Notes)
```review
Pro Güzellik is an appointment app for beauty salons in Turkey, used by salon customers and by salon staff.

CUSTOMER: on the first screen type the salon code "demo-salon" and tap "Aç". Book a service, or open "Hesabım" to sign in. Enter the customer e-mail given below, tap the send-code button ONCE, then type the fixed 6-digit code given below (no e-mail is sent for this account). Account deletion: Hesabım > Hesabımı sil.

SALON STAFF: on the first screen tap "Panele giriş yap" and use the user name and password in the Sign-In Information fields.

PAYMENTS: the app sells nothing. Salon services are real-world services paid at the salon. The salon software subscription is sold to businesses on our website and is neither offered nor linked in the app.

NEW IN 1.2.0: a salon owner can apply for a free 7-day trial from the first screen. It is an application form only (no payment, no price, no plan purchase); our team reviews it and creates the account.

CAMERA is used only to scan a salon's QR code, on the device. NOTIFICATIONS are local appointment reminders. No ads, no tracking, no location.

Demo salon data is fictional.
```
Oturum bilgileri: işletme `demo-isletme@proguzellik.com`, müşteri `demo-musteri@proguzellik.com`. Parola ve kod bu dosyaya YAZILMAZ; yeri `docs/mobil-uygulama.md` bölüm 6.3'te.
İşletme girişini "Sign-In Information" alanlarına, müşteri e-postası ile kodu nota **hesap sahibi kendisi** girer.

## Ekran görüntüleri
- iPhone 6,9" (1320×2868): `ekran-goruntuleri/yeni/` içindeki `01-baslangic.png` 1.0 sürümünden kalma (salon bul düğmesi yok), yeniden çekilmeli. Hepsi 1.1.0 ile `scripts/screenshots.sh ios` kullanılarak yenilenmeli.
- iPad 13" (2064×2752): proje iPad'i de desteklediği için zorunlu, hiç çekilmedi. iPad görünümü de hiç denenmedi.
- Girişli ekranlar (Randevularım, panel) için demo hesaplarla girişi hesap sahibi yapar.

## Göndermeden önce
1. **Salon rehberi canlıda boş (23.12.2026 kontrolü).** Yayın betiklerine göre demo salon Karaman › Merkez'de listelenmişti, şimdi görünmüyor. Boş liste incelemede eksik özellik sayılabilir; demo salon paneli > Ayarlar'dan yeniden listelenmeli.
2. `https://proguzellik.com/.well-known/apple-app-site-association` 404 veriyor: sunucuya `APPLE_TEAM_ID` girilmeli (yalnız salon bağlantılarının doğrudan uygulamada açılması için; incelemeyi engellemez).
3. Gerçek iPhone'da QR tarama ve hatırlatma denenmeli (TestFlight).
4. İmzalı paket: `APPLE_TEAM_ID=... bash scripts/build-ios.sh`. Betik ve yeni imza ayarı henüz Mac'te çalıştırılmadı.
