#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Envoie un message dans le salon de logs Discord (webhook DISCORD_LOG_WEBHOOK).
#   discord-log.sh "texte du message"
#   echo "texte" | discord-log.sh
# Sans DISCORD_LOG_WEBHOOK, ne fait rien (et ne fait jamais échouer l'appelant).
# ---------------------------------------------------------------------------
set -uo pipefail
[[ -z "${DISCORD_LOG_WEBHOOK:-}" ]] && exit 0

msg="${1:-$(cat)}"
# Discord limite un message à 2000 caractères
(( ${#msg} > 1900 )) && msg="${msg:0:1900}…"

# Échappement JSON (antislash, guillemets, retours à la ligne, tabulations, autres caractères de contrôle)
json=$(printf '%s' "$msg" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/\t/\\t/g' -e 's/\r//g' | tr -d '\000-\010\013\014\016-\037' | awk 'BEGIN{ORS="\\n"} {print}')
json="${json%\\n}"

curl -fsS -m 10 -H 'Content-Type: application/json' \
    -d "{\"content\":\"$json\",\"allowed_mentions\":{\"parse\":[]}}" \
    "$DISCORD_LOG_WEBHOOK" > /dev/null || true
