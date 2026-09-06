#!/usr/bin/env bash
# Respaldo de Postgres del contenedor acceso-escuelas-db (o el que diga DB_CONTAINER).
# Uso:
#   bash scripts/backup-postgres.sh
#   bash scripts/backup-postgres.sh /ruta/a/backups
#
# Restore (ensayo documentado): scripts/RESTORE-POSTGRES.md
#   gunzip -c backups/acceso-escuelas-YYYYMMDD-HHMM.sql.gz \
#     | docker exec -i acceso-escuelas-db psql -U hik -d acceso-escuelas-restore-test
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(dirname "$AQUI")"
CONTENEDOR="${DB_CONTAINER:-acceso-escuelas-db}"
USUARIO="${POSTGRES_USER:-hik}"
BASE="${POSTGRES_DB:-acceso-escuelas}"
DESTINO="${1:-$RAIZ/backups}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
ARCHIVO="$DESTINO/acceso-escuelas-$STAMP.sql.gz"

mkdir -p "$DESTINO"
docker exec "$CONTENEDOR" pg_dump -U "$USUARIO" -d "$BASE" --no-owner --no-acl \
  | gzip -c > "$ARCHIVO"

# Retención: 14 días por omisión.
RETENER="${BACKUP_RETENER_DIAS:-14}"
find "$DESTINO" -name 'acceso-escuelas-*.sql.gz' -mtime "+$RETENER" -delete 2>/dev/null || true

echo "Respaldo: $ARCHIVO ($(du -h "$ARCHIVO" | cut -f1))"
