#!/bin/sh
# Builds the image and checks what only shows up in the real container: a disk owned by root,
# running without root, sign-in, and data that survives a replacement container.
set -eu
IMAGE=campaign-platform-test NAME=campaign-platform-test VOL=campaign-platform-test PORT=${TEST_PORT:-3999} URL=http://127.0.0.1:${TEST_PORT:-3999}
clean() { docker rm -f "$NAME" >/dev/null 2>&1 || true; docker volume rm "$VOL" >/dev/null 2>&1 || true; }
trap 'code=$?; [ $code = 0 ] || docker logs "$NAME" 2>&1 | tail -20; clean; exit $code' EXIT
clean
docker build -q -t "$IMAGE" . >/dev/null
docker run --rm --user 0 -v "$VOL:/data" --entrypoint sh "$IMAGE" -c 'chown 0:0 /data && chmod 755 /data'
start() {
  docker run -d --name "$NAME" -p "127.0.0.1:$PORT:3000" -v "$VOL:/data" -e ADMIN_EMAIL=boss@example.com -e ADMIN_PASSWORD=first-password-1 "$IMAGE" >/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do curl -fs "$URL/healthz" >/dev/null 2>&1 && return; sleep 1; done
  echo 'The app did not become healthy'; exit 1
}
sign_in() { curl -s -i -H 'Content-Type: application/json' -d "{\"email\":\"boss@example.com\",\"password\":\"$1\",\"portal\":\"team\"}" "$URL/api/auth/login"; }
start
[ "$(docker exec "$NAME" sh -c "awk '/^Uid/{print \$2\$3\$4}' /proc/1/status")" = 100010001000 ] || { echo 'Still running as root'; exit 1; }
RESPONSE=$(sign_in first-password-1); echo "$RESPONSE" | grep -qi 'set-cookie: platform_session=.*HttpOnly; SameSite=Strict.*; Secure' || { echo 'Sign-in failed'; exit 1; }
COOKIE=$(echo "$RESPONSE" | sed -n 's/^[Ss]et-[Cc]ookie: \(platform_session=[0-9a-f]*\).*/\1/p')
curl -fs -H "Cookie: $COOKIE" -H 'Content-Type: application/json' -d '{"current":"first-password-1","next":"second-password-2"}' "$URL/api/auth/password" >/dev/null
docker stop "$NAME" >/dev/null; [ "$(docker inspect -f '{{.State.ExitCode}}' "$NAME")" = 0 ] || { echo 'Did not stop cleanly'; exit 1; }
docker rm "$NAME" >/dev/null; start
sign_in second-password-2 | grep -q ' 200 ' || { echo 'Data did not survive'; exit 1; }
sign_in first-password-1 | grep -q ' 401 ' || { echo 'The first password came back'; exit 1; }
docker exec "$NAME" ls /data/backups | grep -q '^platform-.*\.db$' || { echo 'No backup was written'; exit 1; }
echo 'Container checks passed'
