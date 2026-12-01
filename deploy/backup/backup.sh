#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Sauvegarde nocturne : base TiDB (comptes, stats) + MongoDB (télémétrie).
#
# Pourquoi : l'offre gratuite de TiDB Cloud ne garde qu'une sauvegarde d'un jour,
# et MongoDB Atlas gratuit (M0) n'en fait aucune.
#
# Utilisation :
#   bash deploy/backup/backup.sh            # sauvegarde maintenant
# Cron (tous les jours à 3 h 17) :
#   crontab -e
#   17 3 * * * /home/propjv/propJV/deploy/backup/backup.sh >> /home/propjv/backups/backup.log 2>&1
#
# Prérequis : mysqldump (paquet mysql-client ou mariadb-client),
#             mongodump (paquet mongodb-database-tools) si MONGO_URI est renseigné.
# ---------------------------------------------------------------------------
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="${BACKUP_ENV:-$SCRIPT_DIR/backup.env}"
if [[ ! -f "$ENV_FILE" ]]; then
    echo "[backup] Fichier $ENV_FILE introuvable (copier backup.env.example)." >&2
    exit 1
fi
# shellcheck disable=SC1090
set -a; source "$ENV_FILE"; set +a

BACKUP_DIR="${BACKUP_DIR:-$HOME/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"
TARGET="$BACKUP_DIR/$STAMP"
mkdir -p "$TARGET"
chmod 700 "$BACKUP_DIR"
status=0

echo "[backup] $(date -Is) début -> $TARGET"

# --- 1. TiDB (MySQL) --------------------------------------------------------
if [[ -n "${DB_HOST:-}" && -n "${DB_DATABASE:-}" ]]; then
    MYSQL_CNF="$(mktemp)"
    trap 'rm -f "$MYSQL_CNF"' EXIT
    chmod 600 "$MYSQL_CNF"
    # Le mot de passe passe par un fichier temporaire, pas par la ligne de commande (visible dans ps)
    printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword=%s\n' \
        "$DB_HOST" "${DB_PORT:-4000}" "$DB_USERNAME" "$DB_PASSWORD" > "$MYSQL_CNF"

    extra=()
    # Client MySQL 8 : TiDB n'a pas la table COLUMN_STATISTICS ; TLS obligatoire chez TiDB Cloud
    if mysqldump --help 2>/dev/null | grep -q -- '--column-statistics'; then extra+=(--column-statistics=0); fi
    if mysqldump --help 2>/dev/null | grep -q -- '--ssl-mode'; then extra+=(--ssl-mode=REQUIRED); else extra+=(--ssl); fi
    if mysqldump --help 2>/dev/null | grep -q -- '--set-gtid-purged'; then extra+=(--set-gtid-purged=OFF); fi

    if mysqldump --defaults-extra-file="$MYSQL_CNF" "${extra[@]}" \
        --single-transaction --no-tablespaces --routines --triggers \
        "$DB_DATABASE" | gzip > "$TARGET/tidb_${DB_DATABASE}.sql.gz"; then
        echo "[backup] TiDB OK ($(du -h "$TARGET/tidb_${DB_DATABASE}.sql.gz" | cut -f1))"
    else
        echo "[backup] ERREUR : sauvegarde TiDB échouée" >&2
        status=1
    fi
else
    echo "[backup] TiDB ignoré (DB_HOST ou DB_DATABASE vide)"
fi

# --- 2. MongoDB ---------------------------------------------------------------
if [[ -n "${MONGO_URI:-}" ]]; then
    if mongodump --uri="$MONGO_URI" --archive="$TARGET/mongo.archive.gz" --gzip --quiet; then
        echo "[backup] MongoDB OK ($(du -h "$TARGET/mongo.archive.gz" | cut -f1))"
    else
        echo "[backup] ERREUR : sauvegarde MongoDB échouée" >&2
        status=1
    fi
else
    echo "[backup] MongoDB ignoré (MONGO_URI vide)"
fi

# --- 3. Empreintes (pour vérifier qu'une sauvegarde n'est pas abîmée) --------
( cd "$TARGET" && sha256sum ./* > SHA256SUMS ) || true

# --- 4. Copie hors de la machine ---------------------------------------------
if [[ -n "${BACKUP_REMOTE:-}" ]]; then
    if scp -q -r "$TARGET" "$BACKUP_REMOTE/"; then
        echo "[backup] Copie distante OK -> $BACKUP_REMOTE"
    else
        echo "[backup] ERREUR : copie distante échouée" >&2
        status=1
    fi
fi

# --- 5. Rotation ---------------------------------------------------------------
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -mtime +"$KEEP_DAYS" -exec rm -rf {} +

echo "[backup] $(date -Is) fin (code $status)"
exit "$status"
