// Hukuki metinlerin künyesi. Kaynak: Bektaş Tura'nın 04.11.2026 tarihli belgesi (başlık bölümü).
// Adres ve vergi bilgisi kodda tutulmaz; SaaS sahibi panelindeki "Şirket ayarları"ndan gelir.
export const LEGAL_PROVIDER = "BEKTAŞ TURA REKLAM MEDYA VE BİLGİ TEKNOLOJİLERİ LİMİTED ŞİRKETİ";
export const LEGAL_BRAND = "Pro Güzellik";
export const LEGAL_WEBSITE = "https://proguzellik.com";
export const LEGAL_EMAIL = "info@proguzellik.com";
/** MERSİS numarası (Bektaş Tura'dan). Boşken künyede gösterilmez. */
export const LEGAL_MERSIS = "0162122755900001";
/**
 * Belge künyesindeki tarih ve sürüm (Bektaş Tura, 04.11.2026). Metin değiştiğinde güncellenir;
 * yürürlük tarihi değişirse api/src/auth/auth.service.ts içindeki KVKK_NOTICE_VERSION / TERMS_VERSION da güncellenmelidir.
 */
export const LEGAL_EFFECTIVE_DATE = "04.11.2026";
export const LEGAL_UPDATED_DATE = "20.11.2026";
export const LEGAL_DOC_VERSION = "1.1";
/** Mesafeli Satış Sözleşmesi, Teslimat ve İade Şartları ve Ön Bilgilendirme Formu künyesi (1.1: avukat onayı, 20.11.2026; 1.2: paket fiyatları KDV dahil, 30.12.2026). */
export const IYZICO_DOCS_DATES = { effective: "20.11.2026", updated: "30.12.2026", version: "1.2" };
/** AI Ek Paket Koşulları künyesi (metni değişmedi). */
export const AI_TOPUP_TERMS_DATES = { effective: "20.11.2026", updated: "20.11.2026", version: "1.1" };
/** Faturalandırma Politikası ve Kullanım Koşulları künyesi (1.2: paket fiyatları KDV dahil). */
export const PRICE_TERMS_DATES = { effective: "04.11.2026", updated: "30.12.2026", version: "1.2" };
