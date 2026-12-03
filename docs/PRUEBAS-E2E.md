# Pruebas de punta a punta (API real + base real)

Las pruebas unitarias simulan Prisma. Estas no: levantan la API compilada contra
un Postgres real y recorren los flujos por papel como los vive el colegio.
Encuentran lo que una simulación no puede: migraciones que no aplican, consultas
que Prisma rechaza, índices únicos, carreras de doble toque, fugas entre planteles
y una API compilada que no arranca.

## Cómo correrlas (Windows, sin Docker)

1. **Base desechable propia** (Postgres 17 de `C:\Program Files\PostgreSQL\17`):
   ```bash
   PG="/c/Program Files/PostgreSQL/17/bin"; DIR=/c/dev/temporal/pg-e2e-escuelas; PUERTO=55477
   netstat -ano | grep ":$PUERTO "            # debe estar libre
   "$PG/initdb" -D "$DIR" -U hik --auth=trust -E UTF8 --locale=C
   "$PG/pg_ctl" -D "$DIR" -o "-p $PUERTO -c listen_addresses=127.0.0.1" -l "$DIR.log" start
   "$PG/psql" -h 127.0.0.1 -p $PUERTO -U hik -d postgres -Atc "show data_directory"   # ¡debe ser $DIR!
   "$PG/createdb" -h 127.0.0.1 -p $PUERTO -U hik escuelas_e2e
   ```
2. **Esquema y semilla**:
   ```bash
   export DATABASE_URL="postgresql://hik@127.0.0.1:55477/escuelas_e2e?schema=public"
   npx prisma migrate deploy --schema apps/api/prisma/schema.prisma
   SEED_ADMIN_EMAIL=admin@e2e.test SEED_ADMIN_PASSWORD='<una contraseña>' npx prisma db seed --schema apps/api/prisma/schema.prisma
   node scripts/e2e/otro-plantel.cjs      # segundo plantel para el aislamiento; imprime sus ids
   ```
3. **API compilada** (`npm run build --workspace=packages/dominio && npm run build --workspace=packages/hct-client && (cd apps/api && npx nest build)`),
   arrancada con `DATABASE_URL`, `JWT_SECRET`, `API_PORT=3477`, `ALMACEN=disco`,
   `ALMACEN_DIR`, `ARCHIVOS_CLAVE`, `PAGOS_CLAVE`, `PAGOS_SIMULACION=1`, `CORREO_PROVEEDOR=bitacora`.
4. **Pruebas**:
   ```bash
   E2E_API=http://127.0.0.1:3477/api E2E_PASSWORD='<la de la semilla>' E2E_OTRO='<json de otro-plantel>' node scripts/e2e/flujos.mjs
   ```
   El login permite 10 intentos por minuto: entre dos corridas espera un minuto.

## Qué cubren (148 comprobaciones al 03-12-2026)

- Cuenta del alumno con consentimiento del tutor.
- Tarea programada: ni el alumno ni la familia ven enunciado, rúbrica ni material antes de `abreEn`; el maestro sí.
- Tarea de un intento: entrega con archivo y texto, recibo, descarga exacta del archivo, devolución (exige motivo, no se deshace al corregir), corrección como intento 2, tercer envío rechazado, nota que cuenta, libro.
- Cuestionario: no filtra respuestas, califica solo, no cuenta dos veces, se congela con envíos.
- Colegiaturas: emisión sin duplicar, estado de cuenta en centavos, caja, doble cobro rechazado, recibo.
- Pase de lista a mano: idempotente y con motivo.
- Ficha médica: el tutor la llena; el maestro la ve sin póliza ni médico y no la cambia; recepción no la ve; dirección solo captura con la firma «Ficha médica»; versión vieja o guardados simultáneos dan 409; la bitácora no copia datos de salud.
- Incidencias: el maestro reporta solo a sus alumnos; la familia no ve nada hasta que la escuela le avisa (una sola vez, sin la descripción); seguimiento, «Enterado», cierre con explicación y sin notas después; la bitácora no copia lo que pasó.
- Horario: altas simultáneas del mismo hueco (entra una), choques de grupo con la frase de con qué, bordes que se tocan sin chocar; cada papel ve lo suyo. Pase por clase: idempotente, sin días futuros, el maestro hasta 7 días atrás, solo alumnos del grupo; faltas por materia para la familia.
- Material con archivo (filtro de tipo y antivirus, sin exponer la llave, descarga idéntica) y comentarios privados alumno–maestro (la familia los ve, el grupo no).
- Notas en borrador: el maestro califica sin que el alumno ni la familia lo vean (ni nota, ni comentario, ni rúbrica); publica una vez; no se apaga el borrador con notas pendientes.
- Permisos por papel y **aislamiento entre planteles** (incluido usar el id de otro plantel en la ruta propia).
- **Carreras**: 6 envíos simultáneos con un intento → entra uno; 4 cobros simultáneos del mismo cargo → se cobra una vez; 5 aperturas del cuestionario → un solo reloj; 4 envíos → cuenta uno. Ninguno revienta con 500.

## Recorrido de pantallas por papel

Con la web apuntando a la API real (`NEXT_PUBLIC_API_URL=http://127.0.0.1:3477/api NEXT_DIST_DIR=.next-e2e npx next dev -p 3478`
y `CORS_ORIGENES=http://localhost:3478` en la API):

```bash
E2E_WEB=http://localhost:3478 E2E_PASSWORD='<la de la semilla>' E2E_ALUMNO='<correo del alumno que crea flujos.mjs>' node scripts/e2e/pantallas.cjs
```

Entra por el formulario como administración, dirección, maestro, tutor, recepción y alumno, y abre sus pantallas
(41 al 02-12-2026). Falla si una pantalla truena, pinta un error o la API contesta 5xx o un 4xx que no sea de permisos.
Los 403/404 salen aparte: una pantalla que pide algo que su papel no puede ver es un hueco entre la matriz y la API.
El primer recorrido encontró cuatro (marca del alumno, panel del alumno, ciclos del maestro, salud de lectores en
recepción); quedaron cerrados y `packages/dominio/src/contrato-api.spec.ts` cruza ahora la matriz con los `@Roles`.
Único 403 esperado: el alumno de primaria en `colegiaturas/estado-de-cuenta` (paga su familia; la pantalla lo explica).
