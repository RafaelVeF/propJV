#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Restauration d'une sauvegarde faite par backup.sh (PRA).
#
#   bash deploy/backup/restore.sh /home/propjv/backups/2026-12-01_0317            # TiDB + Mongo
#   bash deploy/backup/restore.sh /home/propjv/backups/2026-12-01_0317 --tidb     # TiDB seul
#   bash deploy/backup/restore.sh /home/propjv/backups/2026-12-01_0317 --mongo    # Mongo seul
#
# ATTENTION : remplace les données actuelles. Pour un test de restauration,
# pointer backup.env vers une base de TEST (DB_DATABASE=propjv_test), jamais la production.
# ---------------------------------------------------------------------------
set -euo pipefail

SOURCE="${1:?Dossier de sauvegarde attendu}"
ONLY="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="${BACKUP_ENV:-$SCRIPT_DIR/backup.env}"
set -a; source "$ENV_FILE"; set +a

( cd "$SOURCE" && sha256sum -c SHA256SUMS ) || { echo "[restore] Empreintes incorrectes : sauvegarde abîmée." >&2; exit 1; }

read -r -p "Restaurer $SOURCE vers la base '${DB_DATABASE}' ? Tapez OUI : " answer
[[ "$answer" == "OUI" ]] || { echo "Annulé."; exit 1; }

if [[ "$ONLY" != "--mongo" ]]; then
    MYSQL_CNF="$(mktemp)"; trap 'rm -f "$MYSQL_CNF"' EXIT; chmod 600 "$MYSQL_CNF"
    printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\n' \
        "$DB_HOST" "${DB_PORT:-4000}" "$DB_USERNAME" "$DB_PASSWORD" > "$MYSQL_CNF"
    ssl=(--ssl); mysql --help 2>/dev/null | grep -q -- '--ssl-mode' && ssl=(--ssl-mode=REQUIRED)
    gunzip -c "$SOURCE"/tidb_*.sql.gz | mysql --defaults-extra-file="$MYSQL_CNF" "${ssl[@]}" "$DB_DATABASE"
    echo "[restore] TiDB restaurée."
fi

if [[ "$ONLY" != "--tidb" && -n "${MONGO_URI:-}" && -f "$SOURCE/mongo.archive.gz" ]]; then
    mongorestore --uri="$MONGO_URI" --archive="$SOURCE/mongo.archive.gz" --gzip --drop
    echo "[restore] MongoDB restaurée."
fi
