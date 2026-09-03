# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-03 (exactitud legal/hardware + degradación silenciosa / claude-code)

## Hecho en este turno

Cuatro commits sobre lo que dejó Cursor. Nada se reescribió: la arquitectura
(dominio puro en `escuela/dominio/` + servicios Nest) se respetó tal cual.

**Correcciones de exactitud** (lo que estaba mal):

- **Reloj ARCO en días hábiles.** Contaba naturales con prórroga de 10. La ley
  define «Días: Días hábiles» (art. 2 fr. VIII) y la prórroga es «por un
  periodo igual» (art. 31). Una solicitud del 1-mar vencía el 21-mar, en
  domingo; ahora vence el 27-mar. Festivos no se descuentan, anotado en el
  módulo. Se actualizaron `privacidad.service`, el panel y el contrato.
- **Hardware.** El BOM cotizaba el speed gate DS-K3B801SX en ~$249,612 (fuente
  única, agotada). Va el trípode DS-K3G411LXR ($12,896-$15,278, dos fuentes) +
  terminal DS-K1T343MWX ($2,018-$3,158). **Carril: $15,421-$19,251.**
- **Free tier HCT.** Decía que 400 alumnos caben en el plan gratuito de
  personas. Son 100 usuarios y 10 puertas (blog SYSCOM 7-ago-2026); el plantel
  ronda 1,200 personas. Las fichas dicen «1 puerta, 50,000 personas» — sin
  confirmar, es lo que hay que preguntar a SYSCOM.
- **Competencia.** Skolable **ya vende facial + avisos a padres**. El análisis
  medía contra plataformas sin hardware. Rango real del mercado: $15.60 a $90
  por alumno/año. La cuota no es deducible (solo colegiatura con IEDU).

**Huecos cerrados:**

- **ADR-0010 evacuación**: salir nunca se niega; la liberación es del hardware
  cableado a la alarma de incendio; no existe método de cierre en el cliente
  HCT (comentario anclado en `api.ts` donde alguien lo agregaría). Runbook con
  prueba de evacuación que **bloquea la recepción del carril**.
- **Re-enrolamiento por ciclo**: `Persona.rostroEnroladoEn` / `rostroCicloId`
  (fecha y referencia, nunca plantilla). Motor niega facial de ciclo anterior;
  `GET /tenants/:id/reenrolamiento-pendiente`; aviso en `/acceso`.
- **Motor de acceso**: jornada (entrada vs retardo), anti-passback lógico,
  credencial vencida, y la regla de salida libre. Con datos incompletos no
  inventa retardos.
- **Salud de puertas** (`dominio/salud-puertas.ts`): infiere lector mudo
  comparando puertas del mismo sitio. Si el plantel entero está en calma no
  alerta — evita el falso positivo nocturno que haría ignorar la alerta.
  `GET /plataforma/salud-puertas` + aviso rojo en `/acceso`.
- **docs/OBJECIONES.md**: Nueva York, el caso sueco de consentimiento viciado
  por relación de dependencia, la ONU 2024, precisión en rostros infantiles y
  el robo de la base — cada una con respuesta, más el precedente de Guadalajara
  avalado por el ITEI en dic-2022.

**Verificado en vivo, no solo en tests**: seed + API + web levantadas, login,
ambos endpoints nuevos con datos reales (la puerta sin eventos sale SIN_DATOS y
la otra no da falso positivo por ser de noche), avisos visibles en `/acceso`, y
una solicitud ARCO real creada y borrada que vence el 1-oct (con naturales
habría sido el 23-sep).

- Tests: **169** (32 nuevos), typecheck limpio, migración aditiva aplicada.

## A medias - CUIDADO

- HCT sin AK/SK reales; `JWT_SECRET` sigue en el valor de ejemplo.
- La migración `20260903200649_rostro_ciclo_enrolamiento` ya está aplicada en la
  BD local. Es aditiva (2 columnas nulables + índice + FK con SET NULL).
- `prisma generate` da EPERM en Windows si hay un `nest --watch` abierto; el
  cliente se regenera igual, solo falla el rename del motor.
- Si dejaste `npm run dev:api` / `dev:web` corriendo de este turno, ciérralos.

## Siguiente paso

- Cuenta HCT México + cotización SYSCOM (ahora con el SKU correcto: trípode
  DS-K3G411LXR, no el speed gate). Preguntar si la licencia por puerta libera
  el tope de 100 personas.
- Conectar el motor de acceso extendido al flujo real de eventos: hoy
  `evaluarAccesoEscolar` está probado pero nadie lo llama en producción.
- Pendiente de negocio: Expo, CFDI/IEDU, webhook HCT. Sin cambios.

## No tocar

- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010). Ni «para probar».
- No dar Bitácora/Usuarios a DIRECTOR salvo decisión explícita.
- Los plazos ARCO son hábiles: no volver a naturales sin leer el art. 2 fr. VIII.
