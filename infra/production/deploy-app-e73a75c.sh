#!/usr/bin/env bash
# Pro Güzellik: 743b374 → e73a75c (api + worker + web). Bektaş Tura'nın ayrı onayıyla çalıştırılır.
# İçerik:
#  - Mobil uygulama 1.2.0 için deneme başvurusu ve abonelik sayfaları (1.1.0 ve tarayıcı davranışı değişmez).
#  - App Store / Google Play abonelik doğrulaması. KAPALI gelir (STORE_BILLING_ENABLED=0); açmak ayrı adımdır.
#  - Deneme başvurusu kaynak takibi (utm_*, fbclid varlığı, yönlendiren alan adı, ilk sayfa).
#  - 1 migration (yalnız boş bırakılabilir kolon ekler): 20261202120000_trial_application_source.
#  - docker-compose.yml DEĞİŞİR: yalnız STORE_* ortam değişkenleri eklenir. .env'de yalnız APP_VERSION değişir.
# Hazırlık (Mac'te, .worktrees/uygulama-satis klasöründe; V sürümünün kodu e73a75c olmalı):
#   V=e73a75c
#   git diff --quiet $V -- apps packages package.json pnpm-lock.yaml infra/production/docker-compose.yml && echo "kod $V ile aynı"
#   docker build --platform linux/amd64 -f apps/api/Dockerfile -t proguzellik-api:$V .
#   docker build --platform linux/amd64 -f apps/web/Dockerfile -t proguzellik-web:$V .
#   docker save proguzellik-api:$V proguzellik-web:$V | gzip -1 | ssh prososyalmedya 'gunzip | docker load'
#   scp infra/production/docker-compose.yml prososyalmedya:/opt/proguzellik/infra/production/docker-compose.yml.$V
#   scp infra/production/deploy-app-$V.sh prososyalmedya:/opt/proguzellik/infra/production/
# Kullanım: ssh -t prososyalmedya 'bash /opt/proguzellik/infra/production/deploy-app-e73a75c.sh'
# Sağlık/duman testi başarısız olursa otomatik olarak $OLD'a döner (yeni kolonlar kalır; eski sürüm onları okumaz).
set -Eeuo pipefail
cd /opt/proguzellik/infra/production
OLD=743b374 NEW=e73a75c
EXPECTED="20261202120000_trial_application_source "
STAMP=$(date +%Y%m%d-%H%M%S)
STARTED=0 MIGRATING=0 CHANGED=0
env_get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- || true; }
log() { printf '\n[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }
undo() { cp -p "docker-compose.yml.bak-$STAMP-$NEW" docker-compose.yml; cp -p ".env.bak-$STAMP-$NEW" .env; }
fail() {
  trap - ERR
  printf '\n*** DURDU: %s ***\n' "$*" >&2
  if (( MIGRATING == 1 )); then
    printf '\nMigration YARIDA kalmış olabilir. Veritabanına otomatik dokunulmaz. Claude ile inceleyin.\n' >&2
    printf 'Son yedek: %s\n' "$(cat /opt/proguzellik/backups/last-status 2>/dev/null)" >&2
  fi
  if (( STARTED == 1 )); then
    printf '\nOtomatik geri dönüş: %s\n' "$OLD" >&2
    undo || true
    ./rollback.sh "$OLD" || printf 'Geri dönüş BAŞARISIZ; elle: cp -p docker-compose.yml.bak-%s-%s docker-compose.yml && cp -p .env.bak-%s-%s .env && ./rollback.sh %s\n' "$STAMP" "$NEW" "$STAMP" "$NEW" "$OLD" >&2
  elif (( CHANGED == 1 )); then undo || true
  fi
  exit 1
}
trap 'fail "satır $LINENO başarısız oldu"' ERR
owner=$(env_get PG_OWNER_USER); db=$(env_get PG_DB)
q() { docker exec -i proguzellik-prod-postgres psql -X -tA -v ON_ERROR_STOP=1 -U "${owner:-proguzellik_owner}" -d "${db:-proguzellik}" -c "$1"; }
wait_healthy() {
  for _ in $(seq 1 36); do
    bad=0
    for c in "$@"; do
      [[ "$(docker inspect -f '{{.State.Health.Status}}' "proguzellik-prod-$c" 2>/dev/null || echo yok)" == healthy ]] || bad=1
    done
    (( bad == 0 )) && return 0
    sleep 5
  done
  return 1
}
SITE=https://proguzellik.com
code() { curl -s -m 20 -o /dev/null -w '%{http_code}' "$@" || echo hata; }
# Uygulama kimliğiyle istek: "kod yönlendirme-adresi"
native() { curl -s -m 20 -o /dev/null -w '%{http_code} %{redirect_url}' -A "Mozilla/5.0 (iPhone) Mobile ProGuzellikApp/$1" "$SITE$2" || echo hata; }

log "1/9 Ön kontrol (çalışan: $OLD → yeni: $NEW)"
grep -q "^APP_VERSION=$OLD$" .env || fail "Çalışan sürüm $OLD değil ($(env_get APP_VERSION))"
docker image inspect "proguzellik-api:$NEW" "proguzellik-web:$NEW" "proguzellik-api:$OLD" "proguzellik-web:$OLD" >/dev/null || fail "Gerekli imajlardan biri yok"
for s in api web; do [[ "$(docker image inspect -f '{{.Architecture}}' "proguzellik-$s:$NEW")" == amd64 ]] || fail "$s imajı amd64 değil"; done
[[ -f docker-compose.yml.$NEW && -f docker-compose.yml.$OLD ]] || fail "docker-compose.yml.$NEW / .$OLD bulunamadı"
cmp -s docker-compose.yml "docker-compose.yml.$OLD" || fail "Sunucudaki docker-compose.yml $OLD sürümünden farklı (elle değişiklik?); üzerine yazılmadı"
# Compose'ta STORE_ satırları ve açıklaması dışında fark olmamalı.
other=$(diff "docker-compose.yml.$OLD" "docker-compose.yml.$NEW" | grep -E '^[<>]' | grep -vE '^>\s+(STORE_[A-Z_]+:|# App Store / Google Play)' || true)
[[ -z "$other" ]] || fail "Compose dosyasında beklenmeyen fark var: $other"
[[ "$(env_get STORE_BILLING_ENABLED)" != 1 ]] || fail ".env'de STORE_BILLING_ENABLED=1; bu yayın satın alma kapalıyken yapılır"
if [[ "$(env_get TRIAL_APPLICATIONS_ENABLED)" == 1 ]]; then echo "Deneme başvuruları: açık"
else echo "UYARI: TRIAL_APPLICATIONS_ENABLED=1 değil; 1.2.0 uygulamasındaki deneme düğmesi başvuru alamaz"; fi

log "2/9 Yedek + geri yükleme testi (geçici veritabanına)"
bout="/opt/proguzellik/backups/deploy-$STAMP-$NEW.log"
RESTORE_TEST_WEEKDAY=$(date +%u) ./backup.sh 2>&1 | tee "$bout"
grep -q " OK " /opt/proguzellik/backups/last-status || fail "Yedek başarısız"
grep -q "Doğrulama başarılı" "$bout" || fail "Geri yükleme testi başarılı görünmüyor ($bout); migration'a geçilmedi"

log "3/9 Çalışan sürümün imajını arşivle"
./archive-image.sh "$OLD"

log "4/9 Ayar dosyalarını yedekle; compose ve sürümü güncelle"
cp -p .env ".env.bak-$STAMP-$NEW"; chmod 600 ".env.bak-$STAMP-$NEW"
cp -p docker-compose.yml "docker-compose.yml.bak-$STAMP-$NEW"
CHANGED=1
cp "docker-compose.yml.$NEW" docker-compose.yml
sed -i "s/^APP_VERSION=.*/APP_VERSION=$NEW/" .env
chmod 600 .env
diff <(grep -v '^APP_VERSION=' ".env.bak-$STAMP-$NEW") <(grep -v '^APP_VERSION=' .env) >/dev/null || fail ".env'de APP_VERSION dışında fark oluştu"
docker compose config -q || fail "Yeni compose dosyası geçersiz"

log "5/9 Bekleyen veritabanı değişiklikleri (yalnız $EXPECTED beklenir)"
status=$(docker compose run --rm migrate node dist/cli/migrate.js status 2>&1 || true)
echo "$status" | tail -4
pending=$(echo "$status" | { grep -oE '[0-9]{14}_[a-z0-9_]+' || true; } | sort -u | tr '\n' ' ')
[[ "$pending" == "$EXPECTED" ]] || fail "Bekleyen migration'lar beklenenden farklı ($pending)"
./preflight.sh || fail "Ön denetim başarısız"

log "6/9 Migration uygula"
before=$(q 'SELECT count(*) FROM "TrialApplication"')
STARTED=1 MIGRATING=1
docker compose run --rm migrate
MIGRATING=0
[[ "$(q "SELECT count(*) FROM information_schema.columns WHERE table_name = 'TrialApplication' AND column_name IN ('utmSource','utmMedium','utmCampaign','utmContent','fbclidPresent','referrerHost','landingPath')")" == 7 ]] || fail "Yeni kolonlar eksik"
[[ "$(q 'SELECT count(*) FROM "TrialApplication"')" -ge "$before" ]] || fail "Başvuru sayısı azaldı"

log "7/9 api/worker/web'i yeni sürümle başlat"
docker compose up -d api worker web

log "8/9 Sağlık kontrolü (en fazla 3 dk)"
wait_healthy api worker web || fail "Konteynerler 3 dakikada sağlıklı olmadı"
for c in api worker web; do
  [[ "$(docker inspect -f '{{.Config.Image}}' "proguzellik-prod-$c")" == *":$NEW" ]] || fail "$c yeni imajda değil"
done
[[ "$(docker exec proguzellik-prod-api printenv STORE_BILLING_ENABLED)" == 0 ]] || fail "Mağaza satın alma kapalı değil"

log "9/9 Duman testleri"
for p in / /fiyatlar /kvkk /giris /davet /salonlar /ucretsiz-deneme /r/demo-salon/uygulama; do
  c=$(code "$SITE$p"); [[ "$c" == 200 ]] || fail "$p $c"; echo "$p: 200"
done
r=$(native 1.2.0 /ucretsiz-deneme); [[ "$r" == 200* ]] || fail "1.2.0 deneme sayfası: $r"; echo "1.2.0 /ucretsiz-deneme: açık"
r=$(native 1.1.0 /ucretsiz-deneme); [[ "$r" == *uygulamada-yok* ]] || fail "1.1.0 davranışı değişti: $r"; echo "1.1.0 /ucretsiz-deneme: kapalı"
r=$(native 1.2.0 /panel/abonelik); [[ "$r" != *uygulamada-yok* && "$r" != hata ]] || fail "1.2.0 abonelik sayfası kapalı: $r"; echo "1.2.0 /panel/abonelik: açık (girişsiz: $r)"
r=$(native 1.2.0 /panel/abonelik/odeme); [[ "$r" == *uygulamada-yok* ]] || fail "Web ödemesi uygulamada açık: $r"; echo "1.2.0 web ödemesi: kapalı"
r=$(docker exec proguzellik-prod-api node -e "fetch('http://localhost:4000/subscription/store?platform=ios').then(r=>console.log(r.status)).catch(()=>console.log('hata'))")
[[ "$r" == 401 ]] || fail "/subscription/store girişsiz: $r"; echo "/subscription/store girişsiz: 401"
body=$(curl -s -m 20 -X POST -H 'Content-Type: application/json' -d '{"signedPayload":"aaaaaaaaaaaaaaaaaaaaaaaa"}' "$SITE/api/p/billing/store/apple")
[[ "$body" == *ignored* ]] || fail "Apple bildirim adresi: ${body:0:200}"; echo "Apple bildirim adresi: ulaşılıyor, kapalıyken yok sayıyor"
c=$(code -X POST -H 'Content-Type: application/json' -d '{"message":{"data":""}}' "$SITE/api/p/billing/store/google"); [[ "$c" == 4* ]] || fail "Google bildirim adresi anahtarsız: $c"; echo "Google bildirim adresi anahtarsız: $c"
c=$(code -X POST -H 'Content-Type: application/json' -d '{}' "$SITE/api/webhooks/meta"); [[ "$c" == 403 ]] || fail "webhook imzasız isteğe $c"; echo "webhook imzasız: 403"
docker compose ps --format '{{.Name}} {{.Image}} {{.Status}}'
trap - ERR
log "TAMAM: $NEW çalışıyor. Satın alma KAPALI."
echo "Geri dönüş: cd /opt/proguzellik/infra/production && cp -p docker-compose.yml.bak-$STAMP-$NEW docker-compose.yml && cp -p .env.bak-$STAMP-$NEW .env && ./rollback.sh $OLD"
echo "Bu çıktıyı Claude'a gönderin."
