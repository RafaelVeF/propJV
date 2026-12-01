#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Supervision minimale : vérifie /health de l'API et du serveur de jeu, et
# prévient sur Discord (webhook) quand un service tombe ou revient.
# À lancer depuis une AUTRE machine que celles surveillées (sinon une VM éteinte
# ne peut pas prévenir de sa propre panne).
#
#   crontab -e
#   * * * * * API_URL=http://IP_VM1/api/health GAME_URL=http://IP_VM2:8080/health DISCORD_WEBHOOK=https://discord.com/api/webhooks/... /chemin/check-health.sh
#
# Alternative plus complète : Uptime Kuma (interface web, historique, alertes mail/Discord).
# ---------------------------------------------------------------------------
set -uo pipefail
STATE_DIR="${STATE_DIR:-$HOME/.propjv-health}"
mkdir -p "$STATE_DIR"

notify() {
    echo "$(date -Is) $1"
    if [[ -n "${DISCORD_WEBHOOK:-}" ]]; then
        curl -fsS -m 10 -H 'Content-Type: application/json' \
            -d "{\"content\": \"$1\"}" "$DISCORD_WEBHOOK" > /dev/null || true
    fi
}

check() {
    local name="$1" url="$2" state_file="$STATE_DIR/$1"
    [[ -z "$url" ]] && return
    local previous; previous="$(cat "$state_file" 2>/dev/null || echo up)"
    if curl -fsS -m 5 "$url" | grep -q '"status":"ok"'; then
        [[ "$previous" == "down" ]] && notify "✅ $name de nouveau en ligne ($url)"
        echo up > "$state_file"
    else
        [[ "$previous" == "up" ]] && notify "🔴 $name ne répond plus ($url)"
        echo down > "$state_file"
    fi
}

check "API" "${API_URL:-}"
check "Serveur de jeu" "${GAME_URL:-}"
