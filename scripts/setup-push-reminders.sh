#!/usr/bin/env bash
#
# SkinSight AI — setup ng push reminders.
#
#   bash scripts/setup-push-reminders.sh              # gumawa ng keys -> .env.vapid
#   bash scripts/setup-push-reminders.sh --vercel     # ...tapos itulak sa Vercel
#   bash scripts/setup-push-reminders.sh --test <url> # subukan ang /api/push/remind
#
set -euo pipefail

OUT=".env.vapid"
MODE="generate"
TEST_URL=""
FORCE=0

usage() {
  cat <<'TXT'
Gamit:
  bash scripts/setup-push-reminders.sh [--force]      Gumawa ng VAPID keys at CRON_SECRET
  bash scripts/setup-push-reminders.sh --vercel       Idagdag din sa Vercel (production)
  bash scripts/setup-push-reminders.sh --test <url>   Subukan ang /api/push/remind

Ang --force ay kailangan kung may .env.vapid na — ang bagong key pair ay
gagawing invalid ang lahat ng existing subscription.
TXT
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --vercel) MODE="vercel" ;;
    --test)
      MODE="test"
      TEST_URL="${2:-}"
      shift
      ;;
    --force) FORCE=1 ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Hindi kilalang option: $1" >&2
      usage
      exit 1
      ;;
  esac
  shift
done

read_env() {
  grep -m1 "^$1=" "$OUT" | cut -d= -f2-
}

case "$MODE" in
  test)
    [[ -n "$TEST_URL" ]] || { echo "Kulang ang URL. Halimbawa: --test https://app.vercel.app" >&2; exit 1; }
    [[ -f "$OUT" ]] || { echo "Walang $OUT. Patakbuhin muna nang walang --test." >&2; exit 1; }

    SECRET="$(read_env CRON_SECRET)"
    echo "→ Sinusubukan ang ${TEST_URL%/}/api/push/remind"
    curl -sS -w '\nHTTP %{http_code}\n' -H "Authorization: Bearer $SECRET" "${TEST_URL%/}/api/push/remind"
    ;;

  generate | vercel)
    command -v node >/dev/null 2>&1 || { echo "Kailangan ng Node.js (>=18)." >&2; exit 1; }
    command -v npx >/dev/null 2>&1 || { echo "Kailangan ng npx." >&2; exit 1; }

    if [[ -f "$OUT" && $FORCE -eq 0 ]]; then
      cat >&2 <<'TXT'
May .env.vapid na.

Ang bagong key pair ay gagawing INVALID ang lahat ng existing subscription —
kailangan nilang i-off/on ang toggle sa Settings para makakuha ng bagong
subscription. Kung talagang kailangan, gamitin ang --force.
TXT
      exit 1
    fi

    echo "→ Gumagawa ng VAPID keys..."
    JSON="$(npx --yes web-push generate-vapid-keys --json)"
    PUB="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).publicKey)' "$JSON")"
    PRIV="$(node -e 'process.stdout.write(JSON.parse(process.argv[1]).privateKey)' "$JSON")"
    CRON="$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')"

    printf 'Email para sa VAPID_SUBJECT [hello@example.com]: '
    read -r EMAIL || true
    EMAIL="${EMAIL:-hello@example.com}"

    umask 077
    cat > "$OUT" <<EOF
NEXT_PUBLIC_VAPID_PUBLIC_KEY=$PUB
VAPID_PUBLIC_KEY=$PUB
VAPID_PRIVATE_KEY=$PRIV
VAPID_SUBJECT=mailto:$EMAIL
CRON_SECRET=$CRON
EOF

    echo "✓ Nakasulat sa $OUT (mode 600, sakop ng .gitignore)"
    echo
    echo "Public key (ligtas ipakita):"
    echo "  $PUB"
    echo
    echo "Susunod:"
    echo "  1. Ilagay ang limang value sa Vercel → Settings → Environment Variables"
    echo "  2. Redeploy (build-time ang NEXT_PUBLIC_VAPID_PUBLIC_KEY)"
    echo "  3. I-run ang supabase/migrations/0004, 0005, 0006 at 0007 sa Supabase SQL Editor"
    echo "  4. Burahin pagkatapos makopya: rm $OUT"

    if [[ "$MODE" == "vercel" ]]; then
      command -v vercel >/dev/null 2>&1 || {
        echo "Walang vercel CLI. I-install: npm i -g vercel" >&2
        exit 1
      }

      echo
      echo "→ Idinadagdag sa Vercel (production)..."
      while IFS= read -r line; do
        [[ -z "$line" || "$line" == \#* ]] && continue
        KEY="${line%%=*}"
        VALUE="${line#*=}"
        vercel env rm "$KEY" production --yes >/dev/null 2>&1 || true
        printf '%s' "$VALUE" | vercel env add "$KEY" production >/dev/null
        echo "  ✓ $KEY"
      done < "$OUT"
      echo
      echo "Tapos na. I-redeploy: vercel --prod"
    fi
    ;;
esac
