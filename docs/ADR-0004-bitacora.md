# ADR-0004 — Bitácora de acciones del panel

**Estado:** aceptado · **Fecha:** al crear el proyecto

## Contexto

Hikvision registra que una puerta se abrió. No registra que la abrió Marisol
desde el panel a las 3:04 AM con el token de su sesión. Esa segunda pregunta es
la que te van a hacer cuando algo salga mal, y no se puede responder después
del hecho: o quedó grabado, o no existe.

## Decisión

**1. Se audita por omisión todo lo que muta** (POST/PUT/PATCH/DELETE) mediante
un interceptor global. Los GET no, porque llenarían la tabla de ruido — salvo
los que se marquen con `@Auditar()`, como leer la clave Bluetooth: llevarse esa
clave es llevarse la llave del edificio, aunque técnicamente sea una lectura.

**2. Se graba el intento y el resultado.** Un 403 de alguien tratando de abrir
una puerta que no le toca es más interesante que un 200. El campo `exito` y el
`codigo` HTTP van siempre.

**3. Los rechazos de los guards se graban con un filtro aparte**
(`AccesoDenegadoFilter`). Los guards corren *antes* que los interceptores, así
que sin ese filtro un 403 del `TenantGuard` no dejaba rastro — justo el evento
que más importa.

**4. El `tenantId` de la bitácora es el de QUIEN actúa, no el que pidió.** Es
una llave foránea: guardar ahí el tenant objetivo hacía fallar el insert cuando
el objetivo no existía, que es exactamente el caso de un intento malicioso. El
tenant solicitado va en `detalle.tenantSolicitado`.

**5. Si el insert falla, se reintenta sin las relaciones.** Una bitácora de
seguridad que pierde registros en silencio es peor que no tenerla: preferimos
una entrada huérfana a un hueco. Y registrar nunca tumba la operación auditada.

**6. Nada de credenciales, a ninguna profundidad.** `BitacoraService.sanear()`
reemplaza por `[oculto]` todo campo cuyo nombre coincida con la lista de
prohibidos — contraseñas, tokens, `secretKey`, la clave BLE, el PIN de respaldo
y el `code` del QR (que **es** una credencial de acceso). Verificado: dar de
alta un usuario deja el body en la bitácora con `"password": "[oculto]"`.

**7. El login se audita en `AuthService`, no en el interceptor.** En una ruta
pública `request.usuario` todavía no existe, así que el interceptor grababa el
evento sin tenant y ningún ADMIN podía verlo. Los intentos **fallidos** llevan
motivo (`usuario-inexistente`, `password-incorrecta`, `cuenta-inactiva`): ahí es
donde se ve un ataque de fuerza bruta.

**8. Un ADMIN solo ve la bitácora de su tenant**, lo pida o no. Un SUPER_ADMIN
ve todo si no filtra.

## Consecuencias

- Una escritura extra por operación que muta. Es asíncrona y no bloquea la
  respuesta. La tabla se purga sola: `BITACORA_RETENCION_DIAS` (365 por
  omisión) y un cron diario a las 3 AM. **La purga se registra a sí misma** —
  una limpieza silenciosa en una bitácora de seguridad es indistinguible de
  alguien borrando sus huellas. Con `0` se desactiva.
- `usuarioEmail` y `usuarioRol` están desnormalizados a propósito, para que
  borrar un usuario no borre la evidencia de lo que hizo. Por eso también los
  usuarios se **desactivan**, no se borran.
- La bitácora no cubre lecturas normales. Si algún día hace falta auditar
  quién consultó qué video, se marca esa ruta con `@Auditar()` y ya.
