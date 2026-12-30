-- Deneme başvurusu kaynak takibi (reklam ölçümü). Yalnızca boş bırakılabilir kolon ekler; mevcut veri değişmez.
-- Geri alma (gerekirse): ALTER TABLE "TrialApplication" DROP COLUMN "utmSource", DROP COLUMN "utmMedium", DROP COLUMN "utmCampaign",
--   DROP COLUMN "utmContent", DROP COLUMN "fbclidPresent", DROP COLUMN "referrerHost", DROP COLUMN "landingPath";
-- Eski sürüm bu kolonları kullanmaz; geri dönüşte silmek gerekmez.
ALTER TABLE "TrialApplication" ADD COLUMN "utmSource" TEXT;
ALTER TABLE "TrialApplication" ADD COLUMN "utmMedium" TEXT;
ALTER TABLE "TrialApplication" ADD COLUMN "utmCampaign" TEXT;
ALTER TABLE "TrialApplication" ADD COLUMN "utmContent" TEXT;
ALTER TABLE "TrialApplication" ADD COLUMN "fbclidPresent" BOOLEAN;
ALTER TABLE "TrialApplication" ADD COLUMN "referrerHost" TEXT;
ALTER TABLE "TrialApplication" ADD COLUMN "landingPath" TEXT;
