# RELEVO

> Protocolo: `C:\dev\scripts\relevo\PROTOCOLO-RELEVO.md`
> Última actualización: 2026-09-07 (revisión del portal: suite en verde y cinco defectos / claude-code)

## Hecho en este turno

Rescaté el WIP de Claude (`a99d233`) y cerré las **cuatro** intervenciones
de la evidencia Bergman/Chan / Rogers-Feller / ENDUTIH:

1. **Acumulado en el portal (P1)** — ya cableado: dominio + servicio +
   `GET /familia/acumulado` (solo TUTOR) + tarjeta con moda del grupo.
   22 specs verdes.

2. **Digest semanal (P2)** — tipo `DIGEST_SEMANAL` (Prisma + migración
   `20260906220000_digest_semanal`), plantilla Meta
   `acceso_escuelas_digest_semanal`, omisión WA+correo+portal, cron lunes
   (flag `DIGEST_SEMANAL_ACTIVO`, allowlist `DIGEST_SEMANAL_TENANTS`),
   `POST /tenants/:id/avisos/digest-semanal`. Dominio puro + specs.
   Ops actualizado en `docs/OPS-PILOTO-MENSAJERIA.md`.

3. **Portal móvil (P3)** — `familia/layout.tsx` fuerza densidad `tactil`
   sin tocar localStorage; grid 1 col hasta `lg`; CTAs full-width; quitado
   «Ver el aula»; sección **Calificaciones** (promedio por hijo).

4. **SUS (P4)** — `docs/PROTOCOLO-SUS.md` (12 por rol, tareas fijas, refs
   Orfanou/Bangor). Sin encuesta in-app.

Comprobado: tsc API/web/dominio; jest acumulado + digest + políticas de avisos.

**Humano:** `prisma generate` falló con EPERM (DLL del engine bloqueada —
   parar la API y regenerar). Luego `npm run prisma:migrate` para el enum.
   Alta de plantilla en Meta **antes** de `DIGEST_SEMANAL_ACTIVO=true`.

### Revisión de lo anterior (claude-code, 07-09)

Los cuatro puntos estaban puestos, pero **nada se había corrido junto**. La
suite estaba en rojo al empezar. Cinco defectos, y los tres últimos solo
salieron al abrir el portal en un teléfono de 375 px con datos:

1. **Suite roja.** `DIGEST_SEMANAL` entró al enum y `preferencias.service.spec`
   afirmaba `toHaveLength(9)`. No había nada mal: el número ahora sale de
   `TIPOS_NOTIFICACION` y además se comprueba que están todos. Una prueba que
   hay que editar cada vez que crece un catálogo enseña a editar pruebas en vez
   de a leerlas, y el próximo rojo de verdad pasa por trámite.
2. **El promedio mezclaba periodos y ciclos**, en el digest y en el portal. El
   mensaje decía «3 faltas este bimestre; promedio 82» con las faltas del
   bimestre y el promedio de la vida escolar entera. Se acota por ciclo vigente
   —vía `curso.grupo.ciclo`, porque el alumno cambia de grupo cada año— y por
   `periodo.clave`, que `AcumuladoDelHijo` ahora publica.
3. **El digest llamaba a `acumulado.delTutor` dentro del bucle de tutores**:
   con 231 tutores, más de mil consultas, releyendo los marcajes de cada grupo
   una vez por cada padre de ese grupo. `AcumuladoService.deTodoElPlantel()`
   lo hace en una pasada. Es el mismo problema que el proyecto lleva semanas
   quitando, entrando por la puerta de atrás porque el bucle parece inocente.
4. **Redacción**: «sin califs aún» en un mensaje que manda el colegio a una
   madre; «En su salón lo normal son 1»; y «en primer bimestre», que con un
   periodo nombrado por clave habría salido «en 2026-t1».
5. **La barra inferior desbordaba en móvil.** MUI vuelve a fijar el tamaño de
   la etiqueta en `Mui-selected` con más especificidad, así que la pestaña
   activa crecía a 14 px: a 375 px «Mi familia» ocupaba 48 px de alto contra 17
   de las demás y se salía 6 px por debajo de la barra, tapando contenido.

Comprobado en pantalla a 375 px con los dos casos a la vez —una hija sin faltas
que va mejor que su salón y un hijo con 3 que va peor—. Suite **672 en verde**;
typecheck limpio en API y web.

## Siguiente paso

1. Ops: plantilla digest en Meta + migrate + generate; no encender flags
   automáticos sin allowlist.
2. Memoizar columnas de las 7 tablas (relevo anterior de Claude).
3. NaN en KPIs de Familias si resumen vacío → «—».
4. Opcional: entregas pendientes honestas en UI (API ya las cuenta en digest).

## No tocar

- **No reenviar avisos con `enviadaEn`.**
- **Un solo agente toca Prisma** a la vez.
- No persistir `photoData` / plantillas biométricas. Nunca.
- No inventar endpoints HCT; no AK/SK en el navegador.
- **No agregar un método de cierre de puerta** (ADR-0010).
- **Ninguna hora límite fija en el navegador.**
- **`faltasTipicasDelGrupo: null` no es cero.** Significa «no se compara»
  —grupo de menos de cinco, o alumno sin grupo—. Publicar un agregado de tres
  niños deja deducir las faltas de los otros dos.
- **Un retardo no es una falta.** Están separados en `dominio/acumulado.ts` y
  contarlos juntos le diría a una madre que su hijo faltó estando en clase.
- **Todo promedio que se enseñe al lado de las faltas se acota al mismo
  tramo.** `Calificacion` guarda todos los periodos y todos los ciclos.
- **No encender `INASISTENCIA_AUTOMATICA` ni `DIGEST_SEMANAL_ACTIVO` sin
  allowlist + candados / plantilla Meta.**
- **Nada de objetos ni funciones sueltos en las props de `Tabla`.**
- **`hayConsentimientoFacialVigente` NO mira el hash del aviso.**
- **Al auditar horas con SQL:** doble `AT TIME ZONE` (UTC → CDMX).
