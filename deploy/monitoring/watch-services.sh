#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Journal d'exploitation vers le salon de logs Discord, à lancer chaque minute par cron :
#  - redémarrage automatique d'un service (plantage rattrapé par systemd) ;
#  - nouvelles lignes d'erreur dans les journaux des services.
#
# Variables (fichier ~/.config/propjv/health.env) :
#   DISCORD_LOG_WEBHOOK=https://discord.com/api/webhooks/...
#   WATCH_SERVICES="propjv-api"          (VM1)  ou  "propjv-game"  (VM2)
#
#   * * * * * set -a; . $HOME/.config/propjv/health.env; bash /opt/propjv/deploy/monitoring/watch-services.sh >> $HOME/watch.log 2>&1
# ---------------------------------------------------------------------------
set -uo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
STATE_DIR="${STATE_DIR:-$HOME/.propjv-health}"
mkdir -p "$STATE_DIR"
HOST="$(hostname -s)"
# Motifs d'erreur à remonter (journaux en français et en anglais)
ERROR_PATTERN="${ERROR_PATTERN:-ERREUR|Erreur|Error|error:|Échec|Rollback|\[Sécurité\]|Uncaught|FATAL}"
MAX_LINES=8

for svc in ${WATCH_SERVICES:-}; do
    # 1. Redémarrages automatiques (compteur NRestarts de systemd)
    restarts="$(systemctl show -p NRestarts --value "$svc" 2>/dev/null || echo 0)"
    prev_file="$STATE_DIR/$svc.restarts"
    prev="$(cat "$prev_file" 2>/dev/null || echo "$restarts")"
    if [[ "$restarts" =~ ^[0-9]+$ && "$prev" =~ ^[0-9]+$ && "$restarts" -gt "$prev" ]]; then
        bash "$DIR/discord-log.sh" "🔁 **$svc** ($HOST) a planté et a été redémarré automatiquement (total : $restarts redémarrage(s) depuis son lancement)."
    fi
    echo "$restarts" > "$prev_file"

    # 2. Nouvelles erreurs dans le journal depuis le dernier passage
    cursor_file="$STATE_DIR/$svc.cursor"
    if [[ -s "$cursor_file" ]]; then
        out="$(journalctl -u "$svc" --after-cursor="$(cat "$cursor_file")" --no-pager -o cat --show-cursor 2>/dev/null)"
    else
        out="$(journalctl -u "$svc" --since "-1min" --no-pager -o cat --show-cursor 2>/dev/null)"
    fi
    cursor="$(printf '%s\n' "$out" | sed -n 's/^-- cursor: //p' | tail -1)"
    [[ -n "$cursor" ]] && echo "$cursor" > "$cursor_file"

    errors="$(printf '%s\n' "$out" | grep -v '^-- cursor: ' | grep -E "$ERROR_PATTERN" || true)"
    if [[ -n "$errors" ]]; then
        count="$(printf '%s\n' "$errors" | wc -l)"
        excerpt="$(printf '%s\n' "$errors" | tail -n "$MAX_LINES" | cut -c1-300)"
        more=""
        (( count > MAX_LINES )) && more=" (les $MAX_LINES dernières sur $count)"
        bash "$DIR/discord-log.sh" "⚠️ **$svc** ($HOST) : $count ligne(s) d'erreur$more
\`\`\`
$excerpt
\`\`\`"
    fi
done
