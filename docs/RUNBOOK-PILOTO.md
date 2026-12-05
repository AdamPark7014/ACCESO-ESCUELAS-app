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
