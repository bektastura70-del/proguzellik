#!/usr/bin/env bash
# Pro Güzellik: yalnız web güncellemesi 64b5325 → 743b374 (davet kabulünde çift dokunuş hatası).
# API/worker kodu ve veritabanı değişmez: api imajı yeniden etiketlenir (içerik aynı), migration yok, yalnız web yeniden başlar.
# .env'de yalnız APP_VERSION değişir. Sağlık/duman testi başarısız olursa otomatik olarak eski sürüme döner.
# Ön koşul: proguzellik-web:743b374 (linux/amd64; 64b5325 imajı üzerine yeni .next) sunucuda yüklü olmalı.
# Kullanım (sunucuda): bash /opt/proguzellik/infra/production/deploy-web-743b374.sh
OLD=64b5325 NEW=743b374
API=7884a01  # api/worker imaj içeriği (değişmez)
set -Eeuo pipefail
cd /opt/proguzellik/infra/production
STAMP=$(date +%Y%m%d-%H%M%S)
CHANGED=0 STARTED=0
env_get() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- ; }
log() { printf '\n[%s] %s\n' "$(date '+%H:%M:%S')" "$*"; }
health() { docker inspect -f '{{.State.Health.Status}}' "proguzellik-prod-$1" 2>/dev/null || echo yok; }
wait_web() { for _ in $(seq 1 24); do [[ "$(health web)" == healthy ]] && return 0; sleep 5; done; return 1; }
back() { cp -p ".env.bak-$STAMP-$NEW" .env; docker compose up -d --no-deps web; }
fail() {
  trap - ERR
  printf '\n*** DURDU: %s ***\n' "$*" >&2
  if (( STARTED == 1 )); then
    printf 'Otomatik geri dönüş: web %s\n' "$OLD" >&2
    if back && wait_web; then printf 'Eski web sağlıklı.\n' >&2; else printf 'Geri dönüş BAŞARISIZ; elle: cp -p .env.bak-%s-%s .env && ./rollback.sh %s\n' "$STAMP" "$NEW" "$OLD" >&2; fi
  elif (( CHANGED == 1 )); then cp -p ".env.bak-$STAMP-$NEW" .env; fi
  exit 1
}
trap 'fail "satır $LINENO başarısız oldu"' ERR

log "1/6 Ön kontrol"
grep -q "^APP_VERSION=$OLD$" .env || fail "Çalışan sürüm $OLD değil"
docker image inspect "proguzellik-web:$NEW" "proguzellik-web:$OLD" "proguzellik-api:$OLD" "proguzellik-api:$API" >/dev/null || fail "Gerekli imajlardan biri yok"
[[ "$(docker image inspect -f '{{.Architecture}}' "proguzellik-web:$NEW")" == amd64 ]] || fail "Web imajı amd64 değil"
cmp -s docker-compose.yml "docker-compose.yml.$OLD" || fail "docker-compose.yml $OLD sürümünden farklı"
api_id=$(docker inspect -f '{{.Id}}' proguzellik-prod-api); worker_id=$(docker inspect -f '{{.Id}}' proguzellik-prod-worker)

log "2/6 Yedek + geri yükleme testi"
bout="/opt/proguzellik/backups/deploy-$STAMP-$NEW.log"
RESTORE_TEST_WEEKDAY=$(date +%u) ./backup.sh 2>&1 | tee "$bout"
grep -q " OK " /opt/proguzellik/backups/last-status || fail "Yedek başarısız"
grep -q "Doğrulama başarılı" "$bout" || fail "Geri yükleme testi başarısız"

log "3/6 Çalışan sürümü arşivle (eski arşivler silinmez)"
a="/opt/proguzellik/images/proguzellik-$OLD.tar.gz"
if [[ ! -f "$a" ]]; then
  docker save "proguzellik-api:$API" "proguzellik-web:$OLD" | gzip -1 > "$a.partial"; mv "$a.partial" "$a"
  (cd "$(dirname "$a")" && sha256sum "$(basename "$a")" > "$(basename "$a").sha256")
fi
ls -lh "$a"

log "4/6 Sürümü güncelle, bekleyen migration olmadığını doğrula"
cp -p .env ".env.bak-$STAMP-$NEW"; chmod 600 ".env.bak-$STAMP-$NEW"; CHANGED=1
cp -p docker-compose.yml "docker-compose.yml.$NEW"
docker tag "proguzellik-api:$API" "proguzellik-api:$NEW"
sed -i "s/^APP_VERSION=.*/APP_VERSION=$NEW/" .env; chmod 600 .env
status=$(docker compose run --rm --no-deps migrate node dist/cli/migrate.js status 2>&1 || true)
grep -q "up to date" <<<"$status" || fail "Bekleyen migration var ya da durum okunamadı"

log "5/6 Yalnız web'i başlat"
STARTED=1
docker compose up -d --no-deps web
wait_web || fail "Web 2 dakikada sağlıklı olmadı"
[[ "$(docker inspect -f '{{.Config.Image}}' proguzellik-prod-web)" == "proguzellik-web:$NEW" ]] || fail "Web yeni imajda değil"
[[ "$(docker inspect -f '{{.Id}}' proguzellik-prod-api)" == "$api_id" && "$(docker inspect -f '{{.Id}}' proguzellik-prod-worker)" == "$worker_id" ]] || fail "api/worker beklenmedik şekilde değişti"

log "6/6 Duman testleri"
for p in / /fiyatlar /kvkk /giris /davet /salonlar /r/demo-salon/uygulama; do
  c=$(curl -s -m 20 -o /dev/null -w '%{http_code}' "https://proguzellik.com$p" || echo hata); [[ "$c" == 200 ]] || fail "$p $c"; echo "$p: 200"
done
docker exec proguzellik-prod-web sh -c 'grep -rlq "Hesabınız oluşturuldu" /app/.next/static/chunks/app/davet' || fail "yeni davet sayfası imajda yok"; echo "davet düzeltmesi: var"
html=$(curl -s -m 20 https://proguzellik.com/salonlar); [[ "$html" == *viewport-fit=cover* ]] || fail "viewport-fit=cover canlıda yok"; echo "viewport-fit=cover: var"
c=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' https://proguzellik.com/api/webhooks/meta || echo hata); [[ "$c" == 403 ]] || fail "webhook imzasız isteğe $c döndü"; echo "webhook imzasız: 403"
docker compose ps --format '{{.Name}} {{.Image}} {{.Status}}'
trap - ERR
log "TAMAM: web $NEW çalışıyor (api/worker yeniden başlamadı)."
echo "Geri dönüş: cd /opt/proguzellik/infra/production && cp -p .env.bak-$STAMP-$NEW .env && docker compose up -d --no-deps web"
