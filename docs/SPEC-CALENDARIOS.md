# Spec: un calendario por grupo de niveles

Estado: **propuesta, sin construir.** Decisión de Adam del 05-12-2026 (tarjeta «Cada calendario por separado»):
básica y prepa llevan su ciclo SEP anual; universidad sus semestres o cuatrimestres; cada uno con sus fechas,
periodos, cierre, boletas y cargos. Debe servir también para guardería.

## Qué hay hoy (main `7edefe2`)

- `CicloEscolar` es **uno vigente por plantel** (candado de plantel al crear, activar y cerrar). No sabe de niveles.
- Cuelgan de `cicloId`: `GrupoEscolar`, `PeriodoEvaluacion`, `Boleta` (vía periodo), `CargoPlataforma`
  (único por alumno y ciclo), `CargoFamilia`, `PlanCobro` (único por ciclo y nivel), `PeriodoLectivo`, la promoción
  de alumnos y `rostroCicloId`.
- Universidad (bloque 5) ya tiene `NivelDeEscuela.periodicidad` (ANUAL, SEMESTRAL, CUATRIMESTRAL) y
  `PeriodoLectivo` por nivel, pero **dentro del ciclo del plantel**. Es justo la opción que Adam no eligió: el
  semestre o cuatrimestre queda amarrado a las fechas del ciclo SEP. Un cuatrimestre mayo–agosto cruza el fin del
  ciclo SEP (julio) y no cabe; las boletas de universidad comparten los periodos de evaluación de básica.
- 23 archivos de la API buscan el ciclo con `vigente: true` por plantel.

## Propuesta

1. **Enum `Calendario`**: `ESCOLAR_SEP` (preescolar a prepa), `SUPERIOR` (universidad), `GUARDERIA`
   (lactantes y maternal, anual o continuo). Se agrega a `CicloEscolar.calendario` y se deriva del nivel con una
   función pura en `packages/dominio` (`calendarioDeNivel(nivel)`), no con listas copiadas.
2. **Un ciclo vigente por plantel y calendario.** El candado y la validación de traslape pasan a ser por
   `(tenantId, calendario)`. Dos calendarios sí pueden traslaparse en fechas.
3. **Un solo punto de entrada** `cicloVigente(tenantId, nivel)` en la API, que reemplaza los 23 `vigente: true`.
   Lo que es de todo el plantel (panel, reportes) recibe la lista de ciclos vigentes, uno por calendario.
4. **Superior**: su ciclo es el año académico de la universidad (por ejemplo «2026–2027» de agosto a julio, o
   «2027» de enero a diciembre si es cuatrimestral). Sus `PeriodoLectivo` y sus `PeriodoEvaluacion` cuelgan de su
   propio ciclo, con sus propias fechas y cierre. La boleta universitaria sale de sus periodos, no de los de básica.
5. **Cobros**: `PlanCobro` ya es por ciclo y nivel, así que basta con que el plan de universidad apunte al ciclo
   SUPERIOR. `CargoPlataforma` (único por alumno y ciclo) no cambia: cada alumno vive en un solo calendario.
6. **Guardería**: mismo mecanismo con `GUARDERIA`. Su spec propio (bitácora del bebé, persona autorizada a
   recoger, niveles lactante y maternal) va después de este.
7. **Pantallas**: «Ciclos y grupos» muestra una pestaña por calendario que el colegio tenga; el alta del colegio
   crea un ciclo por calendario según los niveles marcados. La dirección de universidad maneja solo su calendario.

## Migración (una sola, con respaldo previo)

1. Agregar `calendario` con valor por omisión `ESCOLAR_SEP`: todos los ciclos actuales quedan ahí.
2. Para cada plantel con `NivelDeEscuela` UNIVERSIDAD: crear un ciclo `SUPERIOR` con las mismas fechas que su
   ciclo vigente y mover ahí, en una transacción por plantel, los grupos y alumnos de universidad, sus
   `PeriodoLectivo`, el `PlanCobro` de nivel UNIVERSIDAD y los cargos de esos alumnos. Copiar los periodos de
   evaluación para que la universidad tenga los suyos.
3. Verificar con conteos antes y después (alumnos inscritos, cargos, pólizas, boletas) y con la simulación
   (`colegio-simulado`), igual que la verificación de 1,124 inscripciones del despliegue del 10-12.

## Riesgos y qué no cambia

- No cambia nada para un colegio que solo tiene básica: un calendario, un ciclo, como hoy.
- Lo delicado es el paso 2 en producción: el colegio demo ya tiene el nivel Universidad pero sin periodos ni
  oferta, así que hoy no hay datos reales que mover. Conviene construirlo antes de que alguien cree un periodo.
- Requiere liberar disco en el servidor antes de desplegar (está al 92 %).

## Esfuerzo estimado

Esquema y migración: M. Refactor de los 23 accesos al ciclo: M. Pantallas de ciclos y alta: S. Pruebas de
contrato y e2e de dos calendarios: M.
