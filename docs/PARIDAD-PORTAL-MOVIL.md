# Paridad del portal del papá en Android e iOS — el contrato

> Escrito el 2026-09-08 sobre `1440dc5`.

## Lo que hay hoy, sin adornos

Las dos apps tienen **una pantalla**: «¿llegó mi hijo?». El portal web tiene
**ocho secciones y tres subpáginas**. Eso no es paridad; es el cimiento.

Este documento es el contrato de lo que falta, y existe porque dos espejos que
se escriben por separado se separan. La regla de la casa ya la conocemos: en
NEXARA hay ~1 170 líneas copiadas a mano entre Kotlin y Swift, nada que las
compare, y dos incidentes en producción de factura.

---

## 1. El origen de la verdad

**No se inventa nada.** Cada sección de la app espeja una del portal web, y su
lógica pura ya existe y está probada en `apps/web/app/familia/_piezas/`:

| Pieza web | Qué decide | Ya probada |
|---|---|---|
| `dia-escolar.ts` | ¿llegó hoy? tres estados de puntualidad | sí — **y ya espejada** |
| `tareas.ts` | qué entregas vienen, ventana de 21 días | sí (485 líneas de spec) |
| `cargos.ts` | deuda por hijo, no lista plana | sí |
| `academico.ts` | materias del tramo, promedio, boletas, cierre de ciclo | sí |
| `calendario.ts` | eventos próximos y días sin clases del nivel | sí |
| `avisos.ts` | etiquetar por hijo, conteo, filtrar | sí (230 líneas) |
| `orden-hijos.ts` | orden estable: nivel, grupo, nombre | sí — **y ya espejada** |

Espejar significa **misma decisión, caso por caso**, no «algo parecido». Donde
la plataforma imponga otra cosa (Keychain frente a almacén cifrado, `URLSession`
frente a Retrofit), la diferencia es de mecanismo, nunca de resultado.

---

## 2. Las secciones, en el orden en que las lee un papá

El orden **no es negociable**: es el de las preguntas de alguien de pie, con una
mano, a las siete y media de la mañana. Está razonado en la cabecera de
`apps/web/app/familia/page.tsx`.

| # | Sección | Endpoint | Lo que no se puede equivocar |
|---|---|---|---|
| 1 | **Hoy** — ¿llegó? ¿a qué hora? | `familia/hijos`, `asistencia?fecha=`, `jornada` | **Hecho.** Tres estados de puntualidad; el día en zona del colegio. |
| 1b | **Avisar una ausencia** | `justificantes` (listar/registrar/quitar) | De 1 a 5 días, desde ayer. Los topes los pone el servidor: no los repitas. **El motivo es una categoría** (`ENFERMEDAD`, `CITA_MEDICA`, `OTRO`) más una nota reservada opcional, obligatoria con `OTRO` (`Ausencias.faltaEnElMotivo`); ya no hay texto libre de salud en el motivo. |
| 2 | **Avisos** | `familia/notificaciones`, `.../leer` | Etiquetados **por hijo** (`alumnoId`); con tres hijos, una bandeja indistinta no sirve. |
| 3 | **Pagos** | `colegiaturas/estado-de-cuenta`, `colegiaturas/pagar`, `colegiaturas/pagos/:id` | **Hecho (02-12-2026).** Por hijo, centavos enteros, lo vencido marcado, pasarela en el navegador (solo Stripe/Mercado Pago por https) y al volver se pregunta cómo quedó el pago. Fechas en la zona del colegio. |
| 4 | **Próximas entregas** | `cursos` | Ventana de 21 días. **No afirma que entregó**: el conteo del servidor es del grupo. |
| 4b | **Calificaciones** | `alumnos/:id/calificaciones` | Desglose por materia. **Acotado al periodo**, jamás a la vida escolar entera. |
| 4c | **Lo que viene** | `calendario`, `inasistencia/calendario` | Los días sin clases van **arriba** de los eventos, y solo los del nivel del hijo. |
| 5 | **Permisos** | `familia/consentimientos` | Firmar y revocar. Con tres hijos son 15 filas: no se apilan. |
| — | **Preferencias de aviso** | `avisos/preferencias` | Por tipo y canal. Vaciar todos = baja voluntaria, distinto de no haber elegido. |

---

## 3. Las trampas, que son el motivo de este documento

Todas vienen del «no tocar» de `.ai/RELEVO.md` y todas nacieron de un defecto
real. Un espejo que las incumpla está roto aunque compile.

1. **Un retardo no es una falta.** Contarlos juntos le dice a una madre que su
   hijo faltó estando sentado en clase.
2. **`faltasTipicasDelGrupo: null` no es cero.** Significa «no se compara»
   —grupo de menos de cinco—: publicar un agregado de tres niños deja deducir
   las faltas de los otros dos.
3. **Todo promedio que se enseñe al lado de las faltas se acota al mismo
   tramo.** `Calificacion` guarda todos los periodos y todos los ciclos.
   Mezclarlos ya produjo «3 faltas este bimestre; promedio 82» con el promedio
   de la vida escolar completa.
4. **Un marcaje `MANUAL` cuenta como asistencia, nunca como puntualidad**, y su
   hora no se imprime: es la hora en que alguien lo tecleó.
5. **Sin fotografía de menores** (ADR-0005). Iniciales sobre color derivado del
   nombre — y en Swift, **no** con `hashValue`: lleva semilla aleatoria por
   proceso y el color del mismo niño cambiaría en cada arranque.
6. **Ninguna hora límite fija en el cliente.** La publica `GET /jornada`.
7. **Con tres hijos nada se degrada en silencio.** El portal web ya pagó esto:
   cinco tareas para toda la familia en vez de cinco por hijo, y cargos
   truncados antes de nombrar al tercero.
8. **El color del semáforo de acceso no lo toca la marca del colegio.**

---

## 4. Cómo se comprueba que siguen juntos

`scripts/paridad/casos-dia-del-hijo.json` ya sujeta la sección 1: 16 casos que
leen los tres espejos, con su prueba en cada plataforma. **Cada sección nueva
necesita su tabla**, sacada de las pruebas que la web ya tiene.

El verificador (`npm run paridad:movil`) distingue tres cosas y hay que
mantener esa distinción: *cuadra*, *divergencia registrada con dueño*, y *no se
pudo medir*. Un verificador que confunde «no lo sé» con «está bien» es peor que
ninguno.

---

## 5. Lo que NO entra

- **Push.** El esquema está (`DispositivoPush`, `CanalNotificacion.PUSH`) y no
  hay endpoint de alta ni adaptador de envío. Sin eso, registrar un aparato
  desde la app no lleva a ninguna parte.
- **Modo sin conexión.** Merece su turno, con las tres defensas que la auditoría
  de NEXARA documenta: clave de caché por usuario, `Idempotency-Key` al encolar,
  y 401 en el reenvío que renueva en vez de descartar en silencio.
- **El menú desde el servidor.** `GET /me/navegacion` existe; que las apps lo
  consuman en vez de decidir en el cliente es el turno siguiente.
