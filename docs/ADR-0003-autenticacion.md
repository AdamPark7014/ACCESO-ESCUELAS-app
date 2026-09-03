# ADR-0003 — JWT con guard global y aislamiento por tenant

**Estado:** aceptado · **Fecha:** al crear el proyecto

## Contexto

Esta API abre puertas. Un endpoint desprotegido no filtra datos: deja entrar a
alguien a un edificio. Además, Hik-Connect for Teams **no es multi-tenant** —
una cuenta es de una empresa y no hay aislamiento por API. Si damos servicio a
varios clientes desde la misma cuenta HCT, el aislamiento es responsabilidad
nuestra al 100%.

## Decisión

**1. El guard de JWT es global, no opt-in.** Todo exige token salvo lo marcado
explícitamente con `@Publico()`. Al revés, un olvido deja un endpoint abierto;
así, un olvido cierra la puerta. Solo dos rutas son públicas:

- `GET /api/health` — prueba de vida, no toca Hikvision ni la BD.
- `POST /api/webhooks/hikvision` — quien llama es Hikvision, que no tiene
  nuestro JWT. Su autenticación es la firma HMAC (`HCT_WEBHOOK_SECRET`).

**2. El token se valida contra la base en cada request.** Sí, es una consulta
extra. Sin ella, desactivar a alguien no surte efecto hasta que su token expire
—hasta 8 horas— y un despido no puede esperar 8 horas. Probado: desactivar al
usuario devuelve 401 en la siguiente llamada con el mismo token.

**3. `TenantGuard` compara el `:tenantId` de la ruta contra el del token.** Es
el guard que de verdad importa: sin él, un token válido de un cliente abre las
puertas de otro con solo cambiar un id en la URL. `SUPER_ADMIN` lo salta —es el
rol de operación nuestra, no del cliente.

**4. Cuatro roles**, del más al menos privilegiado:

| Rol | Puede |
| --- | --- |
| `SUPER_ADMIN` | Todo, en todos los tenants. Sin `tenantId`. |
| `ADMIN` | Todo dentro de su tenant, incluida la clave BLE y las licencias |
| `OPERADOR` | Abrir puertas, ver eventos y video. No configura |
| `RECEPCION` | Solo dar de alta visitas |

La clave Bluetooth (`GET /api/accesos/bluetooth`) es solo de `ADMIN`: abre
puertas **sin pasar por esta API**, así que quien la tiene ya no está sujeto a
nuestros logs ni a nuestros permisos.

**5. `JWT_SECRET` de ejemplo aborta el arranque en producción.** Con
`NODE_ENV=production` y el valor por defecto, la API no levanta. En desarrollo
solo avisa.

**6. Mismo error y mismo costo para usuario inexistente y contraseña mala.** Se
compara siempre contra un hash (real o señuelo) para que el tiempo de respuesta
no delate qué correos están dados de alta.

## Consecuencias

- Una consulta a `Usuario` por request. Si algún día pesa, la salida es una
  caché corta en Redis con invalidación al desactivar — **no** quitar la
  verificación.
- El JWT no lleva permisos granulares, solo `rol` y `tid`. Cambiar el rol de
  alguien surte efecto inmediato porque el rol se relee de la BD.
- El front guarda el token en `localStorage`, lo cual es vulnerable a XSS. Es
  aceptable para un panel interno; si esto se abre a residentes por internet,
  hay que mover a cookie `httpOnly` + CSRF.
- Falta: refresh tokens, 2FA y bitácora de accesos al panel. Para un panel
  interno con sesión de 8 h no bloquean, pero hay que ponerlos antes de abrirlo
  a clientes finales.
