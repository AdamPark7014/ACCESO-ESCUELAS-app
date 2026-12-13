#!/usr/bin/env bash
# Orquestador de despliegue de QuillSlate (proyecto de Compose «quillslate»).
#   bash deploy/acceso-escuelas.sh <comando>
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(dirname "$AQUI")"
COMPOSE="$AQUI/docker-compose.acceso-escuelas.yml"
PROY="quillslate"

dc() { docker compose -p "$PROY" -f "$COMPOSE" --env-file "$RAIZ/.env" "$@"; }

validar() {
  [ -f "$RAIZ/.env" ] || { echo "Falta $RAIZ/.env"; exit 1; }
  local faltan=()
  for v in HCT_APP_KEY HCT_SECRET_KEY POSTGRES_PASSWORD API_HOST WEB_HOST JWT_SECRET; do
    grep -qE "^${v}=.+" "$RAIZ/.env" || faltan+=("$v")
  done
  if [ ${#faltan[@]} -gt 0 ]; then
    echo "Variables sin valor en .env: ${faltan[*]}"; exit 1
  fi
  if grep -qE '^JWT_SECRET=cambia-esto-en-produccion' "$RAIZ/.env"; then
    echo "JWT_SECRET sigue en el valor de ejemplo — cámbialo antes de desplegar."; exit 1
  fi
  docker network inspect proxy >/dev/null 2>&1 || {
    echo "Falta la red externa 'proxy' de Traefik: docker network create proxy"; exit 1; }
  echo "Configuración válida."
}

case "${1:-ayuda}" in
  validate) validar ;;
  up)
    validar
    dc up -d --build
    echo "Aplicando migraciones…"
    dc exec -T api npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
    echo "Tip: respaldo antes de cada deploy → bash deploy/acceso-escuelas.sh backup"
    echo "     restore de ensayo → scripts/RESTORE-POSTGRES.md"
    ;;
  up:fast)
    dc up -d
    dc exec -T api npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
    ;;
  rebuild)  validar; dc build --no-cache && dc up -d
            dc exec -T api npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
            ;;
  migrate)
    echo "Tip: haz backup antes de migrar en prod → bash deploy/acceso-escuelas.sh backup"
    dc exec -T api npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
    ;;
  seed)     dc exec api node apps/api/dist/../prisma/seed.js || \
            dc exec api npx prisma db seed --schema apps/api/prisma/schema.prisma ;;
  backup)
    bash "$RAIZ/scripts/backup-postgres.sh" "${2:-}"
    echo "Restore de ensayo: scripts/RESTORE-POSTGRES.md"
    ;;
  doctor)   dc exec api npm run hik:doctor --workspace=apps/api 2>/dev/null || \
            echo "En el contenedor: cd /app && npm run hik:doctor --workspace=apps/api" ;;
  ps)       dc ps ;;
  logs)     dc logs -f --tail=200 "${2:-}" ;;
  restart)  dc restart "${2:-}" ;;
  down)     dc down ;;
  *)
    cat <<AYUDA
Uso: bash deploy/acceso-escuelas.sh <comando>

  validate   Revisa .env y la red de Traefik antes de tocar nada
  up         Construye, levanta y aplica migraciones
  up:fast    Levanta sin reconstruir + migraciones
  rebuild    Reconstruye desde cero + migraciones
  migrate    Aplica migraciones de Prisma (backup antes en prod)
  backup [dir]  pg_dump.gz → scripts/RESTORE-POSTGRES.md para ensayo
  seed       Corre el seed
  doctor     Intenta hik:doctor dentro del contenedor
  ps         Estado de los contenedores
  logs [svc] Sigue los logs
  restart    Reinicia
  down       Baja todo

  Piloto WhatsApp/correo: docs/OPS-PILOTO-MENSAJERIA.md
AYUDA
    ;;
esac
