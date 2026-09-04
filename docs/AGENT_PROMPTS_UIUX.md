# Oleada de interfaz — ACCESO-ESCUELAS

Repo: `C:\dev\apps\ACCESO-ESCUELAS-app`
Plan completo: el del turno de claude-code del 2026-09-04.

El producto funciona: 169 pruebas verdes, dominio escolar completo. Lo que falta es
la **interfaz de un producto**. Hoy son 16 páginas de MUI por defecto sobre un tema
de una línea, sin iconos, sin componentes compartidos, con 86 `any` y una barra de
navegación que desborda en el teléfono.

## Decisiones que rigen la oleada

| Tema | Decisión |
| --- | --- |
| Stack | MUI 6 con tema profundo. No se migra a Tailwind. |
| Marca | White-label por colegio: cada escuela con su logo y su color. |
| Alcance extra | App instalable para papás. |
| Fuera | Modo oscuro, gráficas de series de tiempo, exportar a PDF/Excel. |

## Los cinco principios

1. **El color de la marca no toca la semántica de seguridad.** Permitido es verde y
   denegado es rojo aunque el colegio sea rojo.
2. **Tres densidades.** Caseta se lee de pie y a distancia; dirección trabaja sentada
   con mucha información; el papá usa el pulgar.
3. **Nada de vocabulario de programador en pantalla.** Ni `photoData`, ni
   `EventoAcceso`, ni rutas REST, ni identificadores a mano.
4. **Toda acción destructiva se confirma y dice qué va a pasar.**
5. **No hay fotos de menores.** Nunca se guardan (ADR-0005). Se usan iniciales sobre
   color derivado del nombre. Nadie debe intentar pintar una foto que no existe.

## Ownership (no pisarse)

### Tanda 0 — fundación

| Agente | Archivos | Prohibido |
| --- | --- | --- |
| F1-SISTEMA | `apps/web/components/**`, `app/layout.tsx`, `app/globals.css`, `app/manifest.ts`, `app/estilo/`, `app/{error,not-found,loading}.tsx`, `apps/web/public/**`, `packages/diseno/**`, `apps/web/package.json` | páginas de pantalla, `apps/api`, prisma |
| F2-DATOS | `apps/api/**`, `prisma/**`, `packages/dominio/**` | todo `apps/web` |

### Tanda 1 — pantallas

| Agente | Archivos | Prohibido |
| --- | --- | --- |
| P1-PANEL | `app/page.tsx` | el resto de pantallas |
| P2-CASETA | `app/caseta/**` (nueva), `app/visitas/**` | enrolamiento |
| P3-ACCESO | `app/acceso/**` | portal familia |
| P4-ASISTENCIA | `app/asistencia/**` | aula |
| P5-FAMILIA | `app/familia/**` | pantallas de staff |
| P6-AULA | `app/aula/**`, `app/boletas/**`, `app/calendario/**` | cobranza |
| P7-DINERO | `app/cobranza/**` | privacidad |
| P8-GOBIERNO | `app/privacidad/**`, `app/bitacora/**`, `app/usuarios/**`, `app/onboarding/**`, `app/alumnos/**`, `app/familias/**` | caseta |

### Tanda 2 — cierre

C1-ACCESIBILIDAD y C2-COHERENCIA revisan todo; no crean pantallas.

## Reglas de convivencia

- **Solo F1 instala dependencias.** Nadie más toca `package.json` ni el archivo de
  bloqueo, o se convierten en un campo de conflictos.
- **`apps/web/lib/api.ts` es compartido.** Cada agente añade dentro de su propio
  espacio de nombres con un comentario de dueño (`// P4-ASISTENCIA`) y tipa solo los
  métodos que usa, importando de `@escuela/dominio`. **No se reescribe el archivo.**
- **Nadie toca el esquema de Prisma después de la tanda 0.** Si falta un dato, se
  anota y se resuelve en otro turno.
- **Los agentes no hacen commit.** El turno commitea al cerrar cada tanda, con el
  trailer del protocolo de relevo.
- Todo en español: identificadores, comentarios y textos de interfaz.

## Qué copiar

`app/estilo` es la guía viva que deja F1. Es la referencia canónica: antes de
inventar un componente, mira si ya está ahí.

### Del portafolio (revisado el 2026-09-04)

**No existe ningún tema de MUI que copiar en todo `C:\dev\apps`.** `createTheme`
aparece dos veces y las dos son la misma plantilla de Hikvision. NEXARA declara MUI
en su `package.json` pero no lo importa en ninguna parte. El tema hay que escribirlo.

Lo que sí vale, con ruta exacta:

| Qué | Dónde | Cómo usarlo |
| --- | --- | --- |
| **White-label completo en runtime** | `BOLETERA-app`: modelo `TenantTheme` en `packages/database/prisma/schema.prisma`, resolución por host en `apps/api/src/modules/tenant/tenant.service.ts`, inyección en `apps/web/lib/tenant.ts` y `apps/web/app/layout.tsx` | Es el patrón entero y ya está probado: subdominio o dominio propio, `cache()` de React para no pedirlo dos veces por request, fallback cuando el API cae, y un proveedor para que los componentes cliente lean el logo. Nosotros cambiamos una cosa: donde ellos pisan dos variables CSS, nosotros pasamos el color a `createTheme`. |
| **Catálogo de componentes** | `BOLETERA-app/packages/ui/src/` | No copies el SCSS, vamos a MUI. Copia las **firmas**: `DataTable` con su `SortState` y `sortValue`, `createPanelState`, `ToastProvider`/`useToast`, `FilterBar`. Los hooks (`useFocusTrap`, `useEscapeKey`, `useRovingIndex`, `useLockBodyScroll`) y los formateadores es-MX/MXN son portables sin tocar una línea. |
| **Guardián de contraste** | `PADEL-DEL-ARTE-app/packages/design/src/contraste.ts` y `scripts/check-contraste.mjs` | Declarar los pares texto/fondo como especificación verificada en CI. Es lo más valioso del portafolio en accesibilidad y es agnóstico del framework. |
| **Matriz de acceso declarativa** | `NEXARA-app/apps/web/lib/access-matrix.ts` y `lib/user-access.ts`; versión ligera en `BOLETERA-app/apps/admin/components/shell/nav-config.ts` | Una sola fuente decide qué rol ve qué ruta, y de ahí comen el menú, los guardias y la búsqueda. Copia la arquitectura, escribe nuestra matriz: hoy la nuestra está dispersa en JSX en 15 de 16 páginas. |
| **Service worker sin cachear el API** | `BOLETERA-app/apps/taquilla/public/sw.js` | 78 líneas con la lección ya aprendida a golpes: nunca cachear respuestas del API, o una pantalla muestra disponibilidad de hace horas. |

Lo que **no** sirve: los `packages/ui` de ClinicOS y de Pádel (nueve componentes
triviales con hex sueltos, MUI los da mejores), el `packages/ui` de Zynoratek
(retirado por su propio autor con nota de no reintroducirlo), y
`NEXARA/components/PageState.tsx` (452 líneas de estilos en línea, ya superado por
`components/ui/` en su mismo repo).

## Verificación que exige cada agente

```bash
npm run typecheck && npm test
```

Y después, mirar la pantalla de verdad en el navegador a 1280px y a 375px de ancho.
Una pantalla que desborda en el teléfono no está terminada.

### Cada agente, su propio directorio de compilación

Varios `next dev` sobre el mismo árbol comparten `.next` y se pisan los
manifiestos: salen 404 en rutas que existen y, peor, `NEXT_PUBLIC_API_URL` queda
horneada por el último que compiló, así que tu pantalla acaba hablando con la API
de otro agente. Los tres agentes de la primera tanda lo sufrieron.

Ya está resuelto: exporta tu propio directorio antes de levantar nada.

```bash
export NEXT_DIST_DIR=.next/<tu-agente>     # p. ej. .next/p6
```

Sin la variable, todo sigue funcionando en `.next` como siempre.
