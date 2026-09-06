# Ensayo de restore Postgres

Respaldo en producción (Docker + Traefik):

```bash
bash deploy/acceso-escuelas.sh backup          # omisión: ./backups/
bash deploy/acceso-escuelas.sh backup /ruta    # directorio custom
```

Scripts directos (mismo `pg_dump`, sin orquestador): `scripts/backup-postgres.ps1` o `scripts/backup-postgres.sh`.

**Antes de `up`, `rebuild` o `migrate` en prod**, corre `backup` y guarda el `.sql.gz` fuera del servidor.

## Regla

Nunca restaurar encima de la base de producción sin snapshot previo.
El ensayo usa una base **aparte** (`acceso-escuelas-restore-test`).

## Ensayo (Windows / Docker)

```powershell
# 1. Crear base vacía en el mismo contenedor
docker exec -i acceso-escuelas-db psql -U hik -d postgres -c "CREATE DATABASE \"acceso-escuelas-restore-test\";"

# 2. Restaurar el dump (ajusta la ruta del .sql o .sql.gz)
# Sin gzip:
Get-Content .\backups\acceso-escuelas-YYYYMMDD-HHMMSS.sql -Raw |
  docker exec -i acceso-escuelas-db psql -U hik -d acceso-escuelas-restore-test

# Con gzip (si tienes gunzip / Git Bash):
# gunzip -c backups/….sql.gz | docker exec -i acceso-escuelas-db psql -U hik -d acceso-escuelas-restore-test

# 3. Humo
docker exec -i acceso-escuelas-db psql -U hik -d acceso-escuelas-restore-test -c "SELECT count(*) FROM \"Alumno\";"

# 4. Limpiar
docker exec -i acceso-escuelas-db psql -U hik -d postgres -c "DROP DATABASE \"acceso-escuelas-restore-test\";"
```

## Ensayo (bash)

```bash
docker exec -i acceso-escuelas-db psql -U hik -d postgres \
  -c 'CREATE DATABASE "acceso-escuelas-restore-test";'
gunzip -c backups/acceso-escuelas-YYYYMMDD-HHMMSS.sql.gz \
  | docker exec -i acceso-escuelas-db psql -U hik -d acceso-escuelas-restore-test
docker exec -i acceso-escuelas-db psql -U hik -d acceso-escuelas-restore-test \
  -c 'SELECT count(*) FROM "Alumno";'
docker exec -i acceso-escuelas-db psql -U hik -d postgres \
  -c 'DROP DATABASE "acceso-escuelas-restore-test";'
```

Si el conteo de alumnos (u otra tabla crítica) cuadra con el origen, el backup es usable.
