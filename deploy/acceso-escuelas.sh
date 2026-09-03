#!/usr/bin/env bash
# Orquestador de despliegue de acceso-escuelas.
#   bash deploy/acceso-escuelas.sh <comando>
set -euo pipefail

AQUI="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RAIZ="$(dirname "$AQUI")"
COMPOSE="$AQUI/docker-compose.acceso-escuelas.yml"
PROY="acceso-escuelas"

dc() { docker compose -p "$PROY" -f "$COMPOSE" --env-file "$RAIZ/.env" "$@"; }

validar() {
  [ -f "$RAIZ/.env" ] || { echo "Falta $RAIZ/.env"; exit 1; }
  local faltan=()
  for v in HCT_APP_KEY HCT_SECRET_KEY POSTGRES_PASSWORD API_HOST WEB_HOST; do
    grep -qE "^${v}=.+" "$RAIZ/.env" || faltan+=("$v")
  done
  if [ ${#faltan[@]} -gt 0 ]; then
    echo "Variables sin valor en .env: ${faltan[*]}"; exit 1
  fi
  docker network inspect proxy >/dev/null 2>&1 || {
    echo "Falta la red externa 'proxy' de Traefik: docker network create proxy"; exit 1; }
  echo "Configuración válida."
}

case "${1:-ayuda}" in
  validate) validar ;;
  up)       validar; dc up -d --build ;;
  up:fast)  dc up -d ;;
  rebuild)  validar; dc build --no-cache && dc up -d ;;
  migrate)  dc exec api npx prisma migrate deploy --schema apps/api/prisma/schema.prisma ;;
  seed)     dc exec api node apps/api/dist/../prisma/seed.js || \
            dc exec api npx prisma db seed --schema apps/api/prisma/schema.prisma ;;
  doctor)   dc exec api node -e "require('./apps/api/dist/main.js')" >/dev/null 2>&1 || true
            dc exec api sh -lc 'node apps/api/dist/main.js --version' 2>/dev/null || \
            echo "Usa: npm run hik:doctor en la máquina de desarrollo" ;;
  ps)       dc ps ;;
  logs)     dc logs -f --tail=200 "${2:-}" ;;
  restart)  dc restart "${2:-}" ;;
  down)     dc down ;;
  *)
    cat <<AYUDA
Uso: bash deploy/acceso-escuelas.sh <comando>

  validate   Revisa .env y la red de Traefik antes de tocar nada
  up         Construye y levanta todo
  up:fast    Levanta sin reconstruir
  rebuild    Reconstruye desde cero
  migrate    Aplica migraciones de Prisma
  seed       Corre el seed
  ps         Estado de los contenedores
  logs [svc] Sigue los logs
  restart    Reinicia
  down       Baja todo
AYUDA
    ;;
esac
