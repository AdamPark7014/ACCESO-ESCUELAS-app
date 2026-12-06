# Runbook — día 1 del piloto (un plantel)

Checklist operativo para el primer día en un colegio. Complementa [PLAN.md](./PLAN.md) F1 y [ADR-0009](./ADR-0009-cuenta-hct-por-colegio.md).  
**No** enciendas webhook HCT “para probar” (ADR-0001).

---

## Antes de llegar al plantel

- [ ] Cuenta **HCT región México** creada vía SYSCOM; AK/SK solo en `.env` del servidor (nunca en el browser).
- [ ] Una cuenta HCT **de este colegio** (no reutilizar AK/SK de otro tenant en producción).
- [ ] Cotización SYSCOM: terminales, torniquetes si aplica, extras `HCT-ACCESO-1P-1A` si se superan 10 puertas / cupo gratis.
- [ ] Aviso de privacidad v1 del colegio + plantilla de consentimiento tutor (ADR-0005).
- [ ] Contrato de encargo revisado por abogado: [CONTRATO-ENCARGO.md](./CONTRATO-ENCARGO.md) es plantilla, no asesoría.
- [ ] `docker compose up -d`, `npm run local:setup`, seed del ciclo/grupo.
- [ ] Red del plantel: nodo LAN estable si aplica (p. ej. GL.iNet / ruta acordada); la laptop no es el puente definitivo.

---

## Mañana — conectividad y doctor

1. [ ] Verificar LAN: ping/ruta al MinMoe / controlador según topología del sitio.
2. [ ] En el repo: `npm run hik:doctor` → **verde** (token, región, licencia restante).
3. [ ] Confirmar `HCT_MODO_EVENTOS=polling` y worker consumiendo/confirmando mensajes.
4. [ ] Mapear puertas reales → `Sitio` / `Puerta` (`hctAreaId` correcto).
5. [ ] Espejo local de niveles de acceso por turno/edificio + prueba de apertura controlada (una puerta de prueba).

---

## Evacuación — antes de dar el carril por recibido

No es opcional y no se hace al final del día: si esto falla, el carril no entra en
operación. Ver [ADR-0010](./ADR-0010-evacuacion-y-fail-safe.md).

1. [ ] Confirmar que **cada** torniquete tiene su entrada de alarma de incendio cableada a
       la alarma del plantel. Sin esto, el carril no se instala.
2. [ ] Disparar la alarma con el responsable de protección civil del colegio y comprobar
       que **los brazos caen y el paso queda libre**.
3. [ ] Repetir la prueba con la API apagada y con la red del plantel desconectada. La
       liberación no puede depender de la nube, de nuestro servidor ni de los lectores.
4. [ ] Comprobar que en sentido de salida nadie queda retenido, tenga o no credencial
       vigente.
5. [ ] Dejar constancia firmada por la dirección del plantel. Es lo que responde la
       pregunta «¿y si se incendia?» en la junta de padres.

---

## Mediodía — personas y consentimiento

6. [ ] Alta de tutores y alumnos de la cohorte piloto (sin foto todavía).
7. [ ] Tutor firma consentimiento **FACIAL_BIOMETRICO** (portal o flujo staff) con aviso versionado.
8. [ ] **Solo después:** enrolamiento con foto vía `EnrolamientoService` / UI (único camino a `persons/quick/add`).
9. [ ] Verificar que **no** quedó `photoData` ni plantilla en Postgres.
10. [ ] Prueba de paso en terminal (primaria+). Anotar altura / falcos.

### Preescolar

11. [ ] Si la estatura o el falso rechazo lo impiden: activar **`credencialAlterna`** (QR tutor u otra credencial acordada).
12. [ ] Ensayar flujo QR en la puerta de preescolar; documentar procedimiento para maestras.

---

## Tarde — familia, cobro DEMO, avisos

13. [ ] Portal familia (rol `TUTOR`): login, ver hijo(s), consentimiento si faltaba.
14. [ ] Cobranza: emitir cargo de prueba → **pago DEMO** (sin keys de Stripe/MP el sistema cae a DEMO a propósito). Confirmar estado `PAGADO` e idempotencia.
15. [ ] No prometer CFDI/IEDU en el piloto.
16. [ ] Avisos: confirmar INAPP tras un evento de acceso de prueba.
17. [ ] **WhatsApp opcional:** solo si existen `WHATSAPP_TOKEN` y `WHATSAPP_PHONE_NUMBER_ID`. Sin ellos el canal se omite (fail-open); no bloquear el día 1.
18. [ ] SMS: stub/log — no depender de SMS real en día 1.

---

## Cierre del día

- [ ] Lista de incidencias (altura, red, consentimientos pendientes, puertas sin nivel).
- [ ] Confirmar con dirección: quién es contacto ARCO / privacidad.
- [ ] Backup de que AK/SK no se compartieron ni se pegaron en tickets/chat.
- [ ] Dejar `hik:doctor` y un pase real grabados como evidencia del piloto.

---

## Encender la verificación en dos pasos (administración y dirección)

La API ya sabe pedir el código de la aplicación (TOTP) al entrar y la web lo ofrece desde «Mi cuenta» (`/cuenta/dos-pasos`).
**Obligar** a los roles que la llevan (la lista vive en `ROLES_CON_2FA`, `apps/api/src/auth/auth.service.ts`: administración,
rectoría, direcciones, control escolar, caja y soporte) depende de la bandera `DOS_PASOS_OBLIGATORIO`, que viene **apagada** (con ella apagada nadie queda fuera: quien la
activó por gusto sigue pasando por el código y los demás entran como siempre).

**Adam ya lo decidió (06-12-2026 19:46 UTC): obligatoria para esos roles.** Se enciende en el siguiente despliegue a
producción, siguiendo estos pasos; no se puso fija en `deploy/docker-compose.acceso-escuelas.yml` para no saltarse los
pasos 0, 2 y 3. Los demás roles la tienen opcional en «Mi cuenta», con su propia bandera (abajo, «Las apps móviles»).

Antes de encenderla, ya desplegada la versión que trae las pantallas (la migración `codigos_respaldo_dos_pasos` incluida):

0. **Publica primero las apps de Android e iOS que piden el segundo paso** (4c37fd2 en adelante). Una versión vieja de la app,
   con la bandera encendida, guarda la sesión de una cuenta obligada y luego recibe 403 en todo sin decir por qué; la nueva le
   dice que la active una vez desde una computadora.

1. **Prueba en un entorno de ensayo**, no en producción: con la bandera en `true`, entra con una cuenta de dirección sin
   verificación. Debe llevarte solo al alta guiada (3 pasos), mostrar los 10 códigos de respaldo y dejarte entrar al terminar.
2. **Avisa a administración y dirección** (unos 3 minutos por persona): necesitan un celular con *Google Authenticator* o
   *Microsoft Authenticator*. Que lo hagan **antes** de que se encienda, desde «Mi cuenta», para que el día del cambio nadie
   se enfrente al alta por sorpresa.
3. **Deja al menos dos personas de administración con la verificación activa** en cada plantel: una cuenta no restablece la
   suya, así que si la única administración pierde el celular y los códigos solo queda la sesión de soporte de la plataforma.
4. **Enciende la bandera:** `DOS_PASOS_OBLIGATORIO=true` en el `.env` del servidor (lo lee la API por `env_file` en
   `deploy/docker-compose.acceso-escuelas.yml`) y **reinicia la API**. La web no cambia ni se reconstruye.
5. **Comprueba:** una cuenta de administración sin verificación entra, ve el alta y no puede abrir otra pantalla hasta
   terminarla (la API contesta 403 `DOS_PASOS_REQUERIDO` a todo lo demás); con verificación entra pidiendo el código.
6. **Para apagarla** (si algo sale mal): `DOS_PASOS_OBLIGATORIO=false` y reiniciar la API. No borra nada: quien ya la tenía
   sigue con ella.

**Si alguien pierde el celular** y no guardó sus códigos de respaldo: otra persona de administración del plantel abre
*Usuarios*, pulsa «Restablecer la verificación en dos pasos» en esa cuenta y escribe el motivo (obligatorio, queda en la
bitácora con su nombre). Antes comprueba que es esa persona, en persona o por una llamada que ella marque. La persona entra
solo con su contraseña y vuelve a activarla. **Nadie restablece la suya**; la superadministración de la plataforma solo lo
hace desde la sesión de soporte que abre la consola para ese plantel. Cada intento (permitido o negado) aparece en la
bitácora como `usuarios.2fa-restablecido` o `usuarios.2fa-restablecer-negado`.

**Qué queda registrado** (bitácora del plantel, sin códigos ni claves): `auth.2fa-fallido` y `auth.2fa-respaldo-fallido`
(intentos malos; 5 seguidos bloquean la cuenta 15 minutos), `auth.2fa-respaldo-usado` (con cuántos códigos quedan),
`auth.2fa-respaldo-regenerar`, y los dos de restablecer de arriba.

**Las apps móviles** piden el segundo paso desde 4c37fd2. «Mi cuenta» se la ofrece como opcional a maestros, familias y
alumnos solo con `DOS_PASOS_PARA_TODOS=true` (apagada por omisión): enciéndela **después** de publicar esas versiones de
Android e iOS, porque una versión vieja de la app no sabe pedir el código y esa cuenta no podría entrar desde el teléfono.
Se enciende igual que la otra (`.env` del servidor y reiniciar la API). A una cuenta obligada que aún no la activa, la app le dice que lo haga
una vez desde una computadora (la app no hace el alta: habría que escanear el QR con el mismo teléfono).

---

## Comandos útiles

```bash
cd C:\dev\apps\ACCESO-ESCUELAS-app
docker compose up -d
npm run local:setup          # generate + migrate + seed
npm run hik:doctor           # sin AK/SK igual imprime conteos locales
npm run alcance:verificar --workspace=apps/api   # antes de desplegar: direcciones sin nivel ni carrera (solo lee; ver AUDITORIA-ROLES.md)
npm test
npm run smoke                # build + tests (+ health/login si API en :3001)
npm run dev
```

Credenciales demo del seed (misma password: `SEED_ADMIN_PASSWORD` o `CambiaEstaPassword.2026`):

| Rol | Email |
| --- | --- |
| ADMIN | `admin@acceso-escuelas.mx` |
| DIRECTOR | `director@acceso-escuelas.mx` |
| TUTOR | `tutor@acceso-escuelas.mx` |
| DOCENTE | `docente@acceso-escuelas.mx` |
| RECEPCION | `recepcion@acceso-escuelas.mx` |

- Panel: http://localhost:3000  
- Swagger: http://localhost:3001/api/docs  

---

## No hacer en día 1

- Enrolar menor sin consentimiento del tutor.
- Guardar fotos “por si el enrolamiento falla”.
- Activar webhook HCT.
- Usar la misma cuenta HCT / AK/SK que otro colegio.
- Cobrar en producción con pasarela sin keys y asumir que DEMO es cobro fiscal.
