# ACCESO-ESCUELAS

Plataforma K-12 (México): **torniquete + reconocimiento facial (Hik-Connect for Teams)**,
asistencia, aula propia y cobro **$300 MXN / alumno / año** (la escuela decide quién paga).

El navegador nunca habla con Hikvision: el `secretKey` vive en la API (límite 5 req/s).
**No guardamos plantillas de rostro.** Plan: [docs/PLAN.md](docs/PLAN.md). Investigación:
[docs/INVESTIGACION.md](docs/INVESTIGACION.md).

```
apps/api        NestJS 10 + Prisma — auth, bitácora, HCT, dominio escolar
apps/web        Next 14 + MUI — panel, alumnos, asistencia, aula, visitas
packages/hct-client   Cliente HCT (token, límite, errores)
deploy/         Docker / Traefik
docs/           ADRs 0001–0008 + investigación
```

## Arrancar

```bash
npm install
cp .env.example .env          # llena HCT_APP_KEY y HCT_SECRET_KEY
docker compose up -d          # Postgres en el puerto de DB_PORT (55432)
npm run local:setup           # cliente + prisma + migración + seed
npm run hik:doctor            # ¿conecta con Hikvision? ¿cuánta licencia queda?
npm run dev                   # api :3001 · web :3000
```

- Swagger: http://localhost:3001/api/docs (con botón **Authorize**)
- Panel: http://localhost:3000

El seed crea un `ADMIN`. Define `SEED_ADMIN_PASSWORD` en el `.env` antes de
correr `local:setup`, o usará una de ejemplo y te lo dirá a gritos.

```bash
curl -X POST http://localhost:3001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@tu-proyecto.mx","password":"la-que-definiste"}'
```

El token va como `Authorization: Bearer <token>` en todo lo demás.

**`npm run hik:doctor` es lo primero que se corre cuando algo "no jala":** dice
si autenticas, qué `areaDomain` te tocó, cuánta licencia queda y cuántas áreas
ves. Sin levantar nada.

## Autenticación

**El guard de JWT es global: todo exige token salvo `@Publico()`.** Solo son
públicas `GET /api/health` y el webhook de Hikvision (que se autentica con su
firma HMAC, no con nuestro token). Ver [ADR-0003](docs/ADR-0003-autenticacion.md).

| Rol | Puede |
| --- | --- |
| `SUPER_ADMIN` | Todo, en todos los tenants |
| `ADMIN` | Todo en su colegio: HCT, usuarios, cobro, enrolamiento |
| `DIRECTOR` | Académico + consentimientos + cobro; no crea SUPER_ADMIN |
| `DOCENTE` | Cursos, tareas, ver asistencia |
| `OPERADOR` | Abrir puertas, ver eventos y video |
| `RECEPCION` | Solo visitas |

Dos cosas que ya están resueltas y conviene no deshacer:

- **`TenantGuard`** compara el `:tenantId` de la URL contra el del token. Sin
  esto, un token válido de un cliente abre las puertas de otro cambiando un id.
- **El token se revalida contra la base en cada request**, así desactivar a un
  usuario lo saca al instante en vez de esperar a que expire su token.

Con `NODE_ENV=production` y el `JWT_SECRET` de ejemplo, la API **no arranca**.
Genera uno de verdad:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Bitácora y usuarios

**Todo lo que muta queda registrado con quién lo hizo.** Interceptor global +
un filtro que atrapa los rechazos de los guards (que corren antes y si no, no
dejarían rastro). Ver [ADR-0004](docs/ADR-0004-bitacora.md).

```
auth.login-fallido            401  -                    password-incorrecta
auth.login                    200  admin@cliente.mx
seguridad.acceso-denegado     403  admin@cliente.mx     [objetivo: OTRO-TENANT]
accesos.abrir                 200  operador@cliente.mx
accesos.leer-clave-bluetooth  200  admin@cliente.mx
```

Tres cosas que conviene no deshacer:

- **Nunca entran credenciales.** `sanear()` oculta contraseñas, tokens, el PIN
  de respaldo y el `code` del QR — que es una credencial de acceso, no un dato.
- **Los intentos fallidos importan más que los exitosos.** El login fallido
  guarda el motivo; ahí se ve la fuerza bruta.
- **Los usuarios se desactivan, no se borran**, para que la bitácora no quede
  con huecos.

El ABM de usuarios trae barandillas contra dejarse fuera del sistema: no puedes
desactivarte a ti mismo, ni bajarte tu propio rol, ni quitarle ADMIN al último
administrador activo del tenant, ni crear un SUPER_ADMIN si no lo eres. Está en
la API y en el panel (`/usuarios`, solo para ADMIN).

**La bitácora se purga sola.** `BITACORA_RETENCION_DIAS` (365 por omisión) y un
cron diario a las 3 AM; con `0` se desactiva. La purga deja su propio registro:
una limpieza silenciosa en una bitácora de seguridad es indistinguible de
alguien borrando sus huellas.

## El módulo Hikvision

`apps/api/src/hikvision/` — lo que ya está resuelto:

| Pieza | Qué hace |
| --- | --- |
| `services/hct.service.ts` | Dueño **único** del cliente. Singleton a propósito: el límite de 5 req/s es de la cuenta, así que todo el proceso comparte limitador |
| `services/sincronizacion.service.ts` | Espeja áreas y puertas a Postgres cada hora. Las pantallas leen de la BD, no de Hikvision |
| `services/eventos.service.ts` | Worker de sondeo cada 500 ms con confirmación de mensajes e idempotencia por `hctEventId` |
| `services/visitas.service.ts` | Pase de visitante: sanea el nombre, pide el QR a HCT, revoca al cancelar |
| `controllers/webhook.controller.ts` | Push con verificación de firma HMAC. Apagado por defecto — ver ADR-0001 |
| `common/filters/hct-exception.filter.ts` | Un error de Hikvision es **502**, no un 500 nuestro |

## Rutas

| Método | Ruta | Rol | Para qué |
| --- | --- | --- | --- |
| POST | `/api/auth/login` | público | Devuelve el JWT |
| GET | `/api/auth/yo` | cualquiera | Quién soy y si sigo activo |
| GET | `/api/health` | público | Vida del servicio (no toca Hikvision) |
| GET | `/api/health/escuela` | autenticado | Recuentos del tenant (consentimiento facial, avisos, cargos) |
| GET | `/api/plataforma/conexion` | cualquiera | Autentica y devuelve el `areaDomain` |
| GET | `/api/plataforma/paquete` | ADMIN | Licencias contratadas vs consumidas |
| GET | `/api/plataforma/sitios` | cualquiera | Inventario local (rápido, sin gastar cuota) |
| POST | `/api/plataforma/sitios/:tenantId/sincronizar` | ADMIN | Trae áreas y puertas de HCT |
| POST | `/api/accesos/abrir` | ADMIN · OPERADOR | Apertura remota |
| GET | `/api/accesos/registros?desde=&hasta=` | cualquiera | Marcajes directo de HCT |
| GET | `/api/accesos/eventos` | cualquiera | Eventos ya ingeridos por el worker |
| GET | `/api/accesos/bluetooth` | ADMIN | Clave AES para abrir por BLE desde la app |
| POST | `/api/tenants/:tenantId/visitas` | ADMIN · OPERADOR · RECEPCION | Crea visita → QR + PIN de respaldo |
| DELETE | `/api/tenants/:tenantId/visitas/:id` | ADMIN · OPERADOR · RECEPCION | Cancela y revoca el pase en HCT |
| GET | `/api/video/token` · `/api/video/en-vivo` | ADMIN · OPERADOR | Streaming sin exponer el SK |
| GET | `/api/bitacora` | ADMIN | Quién hizo qué (filtros: `accion`, `desde`, `hasta`, `soloFallos`) |
| GET · POST | `/api/tenants/:tenantId/usuarios` | ADMIN | Lista y alta de usuarios del panel |
| PATCH · DELETE | `/api/tenants/:tenantId/usuarios/:id` | ADMIN | Cambia rol/estado · desactiva |
| POST | `/api/tenants/:tenantId/usuarios/:id/password` | ADMIN | Restablece contraseña ajena |
| POST | `/api/auth/cambiar-password` | cualquiera | Cambia la propia (exige la actual) |

## Desplegar

```bash
npm run deploy:up        # valida .env y red proxy, construye y levanta
npm run deploy:migrate
npm run deploy:logs
```

Necesita la red externa `proxy` de Traefik y, en el `.env`: `POSTGRES_PASSWORD`,
`API_HOST`, `WEB_HOST`. `deploy:up` se niega a correr si falta alguna.

## Antes de agregar un endpoint

**No lo inventes.** Búscalo en
`HIKVISION-apps/docs/API-DOCS/HIKVISION/HikConnect-Team/README.md` — la
referencia en español, que es más completa que el `llms-full.txt` (a ese le
falta, por ejemplo, la clave Bluetooth). Agrégalo primero a
`packages/hct-client/src/api.ts` con su tabla de parámetros a la vista.

## Trampas que ya te van a morder

- **Webhook y sondeo son excluyentes** y cambiar de modo requiere soporte
  técnico de Hikvision. Ver [ADR-0001](docs/ADR-0001-modo-de-eventos.md).
- **Fechas siempre en ISO 8601 con offset local** (`2026-08-19T10:00:00-06:00`).
  Mandar `Z` a secas devuelve listas vacías sin error.
- **EZOPEN no lo abre VLC ni `<video>`**: necesita el JS SDK con headers
  COEP/COOP/CORP (usa SharedArrayBuffer). HLS/RTMP solo H.264, sin playback en
  RTMP, y fallan si el equipo trae cifrado de stream.
- **Huella y tarjeta se capturan en el equipo físico.** La API no las genera.
- **Las habitaciones del videoportero solo se crean desde el portal.**
- El `name` de un pase temporal solo admite letras, números y guion bajo.
- **Nunca guardes biométricos** en esta base. Ver
  [ADR-0002](docs/ADR-0002-tenancy-y-datos-personales.md).
- Si agregas un campo sensible nuevo, mételo a la lista `PROHIBIDOS` de
  `bitacora.service.ts` **antes** de que pase por un endpoint.
- **Prisma se corre desde la raíz**, no desde `apps/api`: el `.env` vive en la
  raíz y desde el workspace no lo encuentra (`P1012`).
- Si `prisma migrate` dice que no alcanza la base recién levantada, dale unos
  segundos: el proxy de puertos de Docker tarda en quedar listo.
