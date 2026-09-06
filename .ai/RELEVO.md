# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-06 (eficiencia tutores/cobranza/caseta / cursor)

## Hecho en este turno

Recogido lo que dejó Cursor y cerrados tres huecos suyos.

**La suite estaba en rojo y el relevo decía verde.** Cursor comprobó
`alumnos.service.spec` —un archivo— y commiteó con dos pruebas caídas en
`enrolamiento.flujo.spec`. La causa: `d7605fb` añadió a `enrolamiento.service`
el chequeo de idempotencia por ciclo, que lee `alumno.persona`, y no actualizó
el simulacro. `Alumno.persona` es obligatoria en el esquema, así que en
producción nunca falta: el simulacro mentía.

**Ese chequeo no tenía prueba, y es el que impide duplicar a un menor en la
nube de Hikvision.** `persons/quick/add` no es idempotente: dos POST son dos
personas con dos plantillas del mismo niño. Añadidas tres pruebas — ya enrolado
en el ciclo vigente no llama a HCT, enrolado en un ciclo anterior sí (ADR-0006),
y con id pero sin ciclo sellado también, porque no se supone lo que no consta.

**El buscador ciego a los acentos, que Cursor dejó anotado, cerrado en los tres
sitios que faltaban**: cobranza, familias y tutores. Ya existía la herramienta
(`dominio/busqueda.ts`, hecha para alumnos). Verificado contra datos reales:
antes `gomez` daba 0 y `Gómez` daba 10; ahora los cuatro buscadores devuelven
lo mismo con y sin tilde.

**Y una fuga que estuve a un paso de introducir.** En cobranza, el alcance del
tutor ya usa `alumnoId`, así que esparcir el filtro de búsqueda al mismo nivel
lo habría **sustituido**: un papá tecleando un apellido vería los cargos de
todo el colegio. Va dentro de `AND` para que los dos se sumen, con dos pruebas
que lo fijan — el typecheck no ve esa diferencia.

Pruebas: **636** (línea base de Cursor: 631, con 2 en rojo). Typecheck limpio
en los siete espacios.

## Siguiente paso

1. Ops mensajería / restore (humano).
2. Opcional: enrolamiento facial sin `GET /alumnos` entero; onboarding sin
   `gobiernoFamilias.listar` completo; `GET /asistencia/pase` agregado+paginado.
3. Cobranza: `q` con fold de acentos (hoy `contains` insensitive).
4. No encender `INASISTENCIA_AUTOMATICA` sin allowlist + candados.

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
