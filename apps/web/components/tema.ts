/**
 * El tema de MUI. Una sola función, tres densidades, la marca del colegio
 * corregida antes de entrar.
 *
 * Antes de esto el tema entero era cuatro líneas: `primary.main` y un radio.
 * Todo lo demás se decidía en cada pantalla con `sx`, y por eso había 40
 * `<Card variant="outlined">` escritos a mano y tres formas distintas de
 * enseñar un error.
 *
 * ── Lo que decide este archivo y las pantallas ya no ──
 *
 * - Qué color es cada cosa (incluido el semáforo de acceso, que NO es marca).
 * - Cómo de grande es todo, según quién esté mirando (ver `Densidad`).
 * - Que una tarjeta se ve con borde y no con sombra.
 * - Que el foco se ve. Siempre. En todo.
 */

import { createTheme, type Theme } from '@mui/material/styles';
import { COLORES_ACCESO, MARCA_BASE, paletaDeMarca, type TonoAcceso } from '@escuela/diseno';

/**
 * Tres tamaños, porque son tres personas distintas mirando tres pantallas
 * distintas, no tres gustos.
 *
 * - `comoda`: la caseta. El operador está de pie, a metro y medio del monitor,
 *   y lo que necesita saber es si el niño pasa o no pasa. Todo grande.
 * - `media`: el escritorio de dirección. Se consultan tablas largas y cabe
 *   más información por pantalla que contexto por dato.
 * - `tactil`: el móvil del papá. Se usa con una mano, en la fila de la salida,
 *   sin mirar del todo. Nada pulsable baja de 44 px (WCAG 2.5.5).
 */
export type Densidad = 'comoda' | 'media' | 'tactil';

/** Los cuatro tonos del semáforo de acceso, ya resueltos a hex. */
export type TonosAcceso = Record<TonoAcceso, string>;

declare module '@mui/material/styles' {
  interface Theme {
    /**
     * Semáforo de acceso. `theme.acceso.permitido` es verde aunque el colegio
     * sea rojo — es vocabulario del negocio, no decoración. Úsalo en vez de
     * `palette.success` cuando hables de una persona cruzando una puerta.
     */
    acceso: TonosAcceso;
    /** La densidad activa, por si un componente necesita ramificar. */
    densidad: Densidad;
  }
  interface ThemeOptions {
    acceso?: TonosAcceso;
    densidad?: Densidad;
  }
}

interface Metricas {
  /** Base tipográfica de MUI. La escala entera se deriva de aquí. */
  fontSize: number;
  /** Unidad de `spacing`: `sx={{ p: 2 }}` son dos de estas. */
  espaciado: number;
  /** Altura mínima de cualquier cosa pulsable. */
  objetivo: number;
  /** Radio base. La caseta redondea más porque los botones son enormes. */
  radio: number;
  /** Tamaño que se pasa a los controles de MUI. */
  control: 'small' | 'medium';
  /** Densidad equivalente en el DataGrid. */
  tabla: 'compact' | 'standard' | 'comfortable';
}

const METRICAS: Record<Densidad, Metricas> = {
  comoda: { fontSize: 18, espaciado: 10, objetivo: 56, radio: 14, control: 'medium', tabla: 'comfortable' },
  // 36 y no 40: el canon de un ERP de escritorio es 28–36 px (Odoo, ERPNext; capataz, 02-12-2026).
  media: { fontSize: 14, espaciado: 8, objetivo: 36, radio: 10, control: 'small', tabla: 'compact' },
  tactil: { fontSize: 16, espaciado: 8, objetivo: 44, radio: 12, control: 'medium', tabla: 'standard' },
};

export interface MarcaColegio {
  /** Color institucional en hex. Se corrige si no se lee; ver `paletaDeMarca`. */
  color?: string;
  /** Ruta del logo. Si no llega, el chasis dibuja el monograma del producto. */
  logo?: string;
  /** Nombre visible en la cabecera del menú. */
  nombre?: string;
}

const n = (tono: keyof typeof MARCA_BASE) => MARCA_BASE[tono];

export function crearTema(densidad: Densidad = 'media', marca?: MarcaColegio): Theme {
  const m = METRICAS[densidad];

  // El único sitio donde se decide el color de marca. Si el colegio subió un
  // amarillo, aquí sale un amarillo de relleno y un mostaza de tinta; si no
  // subió nada, sale el azul institucional sin tocar.
  const primario = paletaDeMarca(marca?.color ?? n('--marca-primario'));
  const secundario = paletaDeMarca(n('--marca-secundario'));

  return createTheme({
    // Emite la paleta como variables CSS (`--mui-palette-*`), para que el
    // chasis y la guía de estilo puedan pintar desde CSS puro sin pasar por
    // `sx` — y para que convivan sin pelearse con las `--ae-*` del paquete.
    cssVariables: true,

    densidad,
    acceso: { ...COLORES_ACCESO },

    palette: {
      mode: 'light',
      primary: {
        main: primario.relleno,
        light: primario.claro,
        dark: primario.oscuro,
        contrastText: primario.contraste,
      },
      secondary: {
        main: secundario.relleno,
        light: secundario.claro,
        dark: secundario.oscuro,
        contrastText: secundario.contraste,
      },
      // `n('--marca-neutro-0')` y no `'#ffffff'`: es el mismo valor, pero
      // escrito como literal era el único hex suelto que quedaba en el tema, y
      // los cuatro colores de estado ya se leen contra el blanco de la paleta.
      error: { main: n('--marca-peligro'), contrastText: n('--marca-neutro-0') },
      warning: { main: n('--marca-aviso'), contrastText: n('--marca-neutro-0') },
      info: { main: n('--marca-info'), contrastText: n('--marca-neutro-0') },
      success: { main: n('--marca-exito'), contrastText: n('--marca-neutro-0') },
      background: { default: n('--marca-neutro-50'), paper: n('--marca-neutro-0') },
      text: {
        primary: n('--marca-neutro-950'),
        secondary: n('--marca-neutro-700'),
        // MUI usa `disabled` también para los placeholder. El 500 cumple
        // AA-grande y se lee; el 400 por omisión de MUI, no.
        disabled: n('--marca-neutro-500'),
      },
      divider: n('--marca-neutro-200'),
      grey: {
        50: n('--marca-neutro-50'),
        100: n('--marca-neutro-100'),
        200: n('--marca-neutro-200'),
        300: n('--marca-neutro-300'),
        400: n('--marca-neutro-400'),
        500: n('--marca-neutro-500'),
        600: n('--marca-neutro-600'),
        700: n('--marca-neutro-700'),
        800: n('--marca-neutro-800'),
        900: n('--marca-neutro-900'),
      },
    },

    shape: { borderRadius: m.radio },
    spacing: m.espaciado,

    typography: {
      // `--ae-fuente-next` la inyecta next/font desde el layout; el resto es
      // el respaldo del sistema para el primer pintado y para si no llega.
      fontFamily: 'var(--ae-fuente-next), ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
      fontSize: m.fontSize,

      /**
       * La escalera de encabezados. Los TAMAÑOS salen de los tokens; el resto
       * del ritmo se define aquí, y es a propósito.
       *
       * Antes cada `fontSize` era un `rem` escrito a mano que resultaba ser,
       * dígito por dígito, un peldaño de `tokens.base.css`. Dos fuentes de
       * verdad para la misma escala: cambiar el tamaño en el CSS dejaba al tema
       * pintando el viejo, sin que nada avisara. Ahora el tema CONSUME la
       * escala en vez de repetirla.
       *
       * Dónde está la frontera, para que no se discuta cada vez: los tokens
       * publican los PELDAÑOS reutilizables (tamaños, tres interlíneas de texto
       * corrido, un tracking ancho). El emparejamiento de cada peldaño con su
       * interlínea y su tracking —que un título grande necesita menos aire
       * relativo y algo de tracking negativo, y uno pequeño lo contrario— es
       * una rampa continua propia de esta jerarquía y no se reutiliza en ningún
       * otro sitio. Sacarla a seis tokens más no la haría compartible: la haría
       * más difícil de leer entera, que es como única se entiende.
       */
      h1: {
        fontSize: 'var(--ae-texto-3xl)',
        fontWeight: 700,
        lineHeight: 'var(--ae-interlinea-apretada)',
        letterSpacing: '-0.02em',
      },
      h2: { fontSize: 'var(--ae-texto-2xl)', fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.015em' },
      h3: { fontSize: 'var(--ae-texto-xl-alto)', fontWeight: 700, lineHeight: 1.25 },
      h4: { fontSize: 'var(--ae-texto-xl)', fontWeight: 600, lineHeight: 1.3 },
      // 16 y no 18: la escala son cinco peldaños (12, 14, 16, 22 y la cifra) y el 18 de los títulos de estado vacío,
      // del panel del día y de algunas cifras era el sexto tamaño de cada pantalla (capataz `canon-tamanos`).
      h5: { fontSize: 'var(--ae-texto-base)', fontWeight: 700, lineHeight: 1.35 },
      h6: { fontSize: 'var(--ae-texto-base)', fontWeight: 600, lineHeight: 1.4 },
      button: { textTransform: 'none', fontWeight: 600 },
      // El texto corrido también sale de la escala, no de multiplicar `fontSize`:
      // con táctil (16) MUI daba cuerpo de 18.5 y leyendas de 13.5, fuera de los
      // peldaños (capataz, 02-12-2026). Cómoda sí escala: es la de letra grande.
      ...(densidad === 'comoda'
        ? {}
        : {
            body1: { fontSize: 'var(--ae-texto-base)' },
            body2: { fontSize: 'var(--ae-texto-sm)' },
            subtitle1: { fontSize: 'var(--ae-texto-base)' },
            subtitle2: { fontSize: 'var(--ae-texto-sm)' },
            // Al tacto la leyenda sube a 14: en el teléfono y la tablet las ayudas, fechas y «Sobre 100»
            // de cada fila eran el texto que más se leía y quedaba en 12 (capataz, 03-12-2026: cuerpo
            // de 12 px, el canon pide 14–16). La jerarquía la da el color suave, no dos puntos menos.
            caption: { fontSize: densidad === 'tactil' ? 'var(--ae-texto-sm)' : 'var(--ae-texto-xs)' },
          }),
      overline: {
        textTransform: 'uppercase',
        letterSpacing: 'var(--ae-tracking-ancho)',
        fontWeight: 600,
        fontSize: 'var(--ae-texto-2xs)',
        lineHeight: 1.6,
      },
    },

    components: {
      MuiCssBaseline: {
        styleOverrides: {
          // Cifras de ancho fijo en todo lo que se compara en columna. Sin
          // esto, una lista de importes no se puede leer en diagonal y el
          // reloj de la caseta baila cada segundo.
          'table, .MuiDataGrid-root, .ae-cifras, input[type="number"]': {
            fontVariantNumeric: 'tabular-nums',
            fontFeatureSettings: '"tnum"',
          },
        },
      },

      // El foco. Lo más importante de este bloque. Recepción trabaja con las
      // dos manos ocupadas y navega con Tab; si el anillo no se ve, no puede.
      MuiButtonBase: {
        defaultProps: { disableRipple: false },
        styleOverrides: {
          root: {
            '&:focus-visible': {
              outline: 'var(--ae-foco-grosor) solid var(--ae-foco)',
              outlineOffset: 'var(--ae-foco-separacion)',
            },
            // En el teléfono el toque tiene que notarse (capataz, 02-12-2026).
            // `prefers-reduced-motion` ya apaga transiciones en globals.
            transition: 'transform var(--ae-dur-rapida) var(--ae-curva)',
            '&:active:not(:disabled)': { transform: 'scale(0.98)' },
          },
        },
      },

      // Antes se escribía `variant="outlined"` a mano en unos 40 sitios, y en
      // los que se olvidaba salía una sombra que no pega con nada.
      MuiCard: {
        defaultProps: { variant: 'outlined' },
        styleOverrides: {
          root: { borderColor: 'var(--ae-borde)', backgroundImage: 'none' },
        },
      },
      MuiCardContent: {
        styleOverrides: {
          root: { '&:last-child': { paddingBottom: undefined } },
        },
      },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },

      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          // `paddingBlock: 0`: el alto lo pone `minHeight`; con el padding de MUI
          // salían 36.5 px y el canon de escritorio es 28–36 (capataz).
          // Lados de 12 (en la rejilla de 4; antes 14, capataz 03-12-2026).
          root: { minHeight: m.objetivo, paddingInline: m.espaciado * 1.5, paddingBlock: 0 },
          /**
           * `size="small"` NO baja del mínimo táctil cuando se está en el móvil.
           *
           * Esto era `Math.max(32, m.objetivo - 8)` para las tres densidades, y
           * en `tactil` daba 36 px: por debajo de los 44 que promete el
           * comentario de `Densidad` cuatro pantallas más arriba y que declara
           * `--ae-tactil-min`. Medido en el panel a 375 px, cinco botones de
           * acción de las alertas —«Revisar el acceso», «Ver la lista», «Abrir
           * privacidad», «Ir a onboarding», «Cambiar mi contraseña»— salían a
           * 36 px de alto. Son exactamente los que se pulsan con el pulgar.
           *
           * En escritorio `small` sigue siendo pequeño de verdad (32 px en
           * `media`): ahí se apunta con el ratón y la compacidad es la razón de
           * que exista el tamaño.
           */
          sizeSmall: {
            minHeight: densidad === 'tactil' ? m.objetivo : Math.max(32, m.objetivo - 8),
            // MUI le pone 13 px (14.9 al tacto): fuera de la escala de cinco tamaños (capataz, 04-12-2026).
            fontSize: 'var(--ae-texto-sm)',
          },
          // El botón grande sube de alto, no de letra: con la de MUI (15 → 17 al tacto) sumaba un tamaño más a la escala.
          sizeLarge: { minHeight: m.objetivo + 8, fontSize: 'var(--ae-texto-base)' },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          // Un icono de 24 px con 8 px de padding es un objetivo de 40: por
          // debajo del mínimo táctil. Se sube el área, no el icono.
          // El padding cuadra el icono de 24 al objetivo exacto (36 en escritorio,
          // 44 al tacto): con el de MUI salían 40 en escritorio (capataz).
          // El relleno se redondea abajo a la rejilla de 4 (44 → 8, 36 → 4): el alto y el ancho
          // del objetivo los garantiza `minWidth`/`minHeight` y el icono queda centrado igual.
          root: {
            minWidth: m.objetivo,
            minHeight: m.objetivo,
            padding: Math.floor((m.objetivo - 24) / 8) * 4,
            // Responde al pasar el ratón y al tocar: sin esto el icono de una tabla no avisaba que era un botón.
            '&:hover': { backgroundColor: 'var(--ae-superficie-hundida)' },
            '&:active': { backgroundColor: 'var(--ae-borde)' },
          },
          sizeSmall: { padding: 4 },
        },
      },

      MuiTextField: { defaultProps: { size: m.control, fullWidth: true } },
      MuiSelect: { defaultProps: { size: m.control } },
      MuiFormControl: { defaultProps: { size: m.control } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: { minHeight: m.objetivo, backgroundColor: 'var(--ae-superficie)' },
          // Al tacto, el campo mismo (no solo su caja) mide 44: 12 + 20 de línea + 12, en la
          // rejilla de 4 (antes 10.5 + 23 + 10.5). El capataz medía el <input> chico en 40 px.
          input: {
            '@media (pointer: coarse)': { paddingTop: 12, paddingBottom: 12, '&:not(textarea)': { height: 20 } },
          },
          // El área de varias líneas: 12 arriba y abajo en vez de los 8.5 / 16.5 de MUI.
          multiline: { paddingTop: 12, paddingBottom: 12 },
          // El hueco del contorno alrededor de la etiqueta: 4 px por lado en vez de 5.
          notchedOutline: {
            borderColor: 'var(--ae-borde-control)',
            // Solo si hay etiqueta: el campo sin etiqueta lleva un «span.notranslate» vacío y con relleno abría un hueco
            // en el borde de arriba (revisión a ojo del asistente, 07-12-2026).
            '& legend > span:not(.notranslate)': { paddingInline: 4 },
            // El hueco se mide con la letra de la leyenda: MUI la pone a 0.75 del campo (14 px → 10.5), pero la
            // etiqueta encogida es 0.75 de 16 px (12). Con 10.5 el borde tachaba el final de las etiquetas largas
            // («Monto de cada una», revisión a ojo del paso Cobro, 07-12-2026).
            '& legend': { fontSize: '0.75rem' },
          },
          // En escritorio el campo chico mide lo mismo que el botón (36), no 40.
          ...(densidad === 'media'
            ? { inputSizeSmall: { paddingTop: 6.5, paddingBottom: 6.5 } }
            : {}),
        },
      },
      MuiTabs: { styleOverrides: { root: { minHeight: m.objetivo } } },
      // Casilla con el padding que cuadra su objetivo y cae en la rejilla (MUI: 9).
      MuiCheckbox: { styleOverrides: { root: { padding: (m.objetivo - 24) / 2 } } },
      // El paginador de las tablas: su selector de «filas por página» medía 32 px.
      MuiTablePagination: {
        styleOverrides: {
          select: {
            minHeight: m.objetivo - 8,
            display: 'flex',
            alignItems: 'center',
            '@media (pointer: coarse)': { minHeight: 44, boxSizing: 'border-box' },
          },
        },
      },
      // Al tacto, chips pulsables, botones de alternar y autocompletados medían 32-42 px (capataz).
      // Sin `color` MUI lo pinta con `rgba(0,0,0,.54)`: sobre el papel cálido llega a 4.49:1 y no pasa los 4.5 (capataz:
      // «Abiertas», «Semana», «Todos»). El texto del botón sin marcar es el texto suave del sistema.
      MuiToggleButton: {
        styleOverrides: {
          root: { color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-sm)', '@media (pointer: coarse)': { minHeight: 44 } },
        },
      },
      // El <input> del autocompletado al tacto mide 44 él mismo: va en `globals.css` (`.MuiAutocomplete-input`), porque las
      // reglas de MUI cuelgan de `.MuiAutocomplete-root .MuiOutlinedInput-root` y desde aquí no se les gana.
      // Lo deshabilitado sigue siendo texto que se lee (4.5:1): se nota por el fondo y el cursor, no por apagar la letra.
      MuiFormLabel: { styleOverrides: { root: { '&.Mui-disabled': { color: 'var(--ae-texto-tenue)' } } } },
      MuiFormHelperText: { styleOverrides: { root: { '&.Mui-disabled': { color: 'var(--ae-texto-tenue)' } } } },
      // El paginador numerado (1 2 3 …): al tacto medía 32 px (capataz).
      MuiPaginationItem: {
        styleOverrides: {
          root: { '@media (pointer: coarse)': { minWidth: 44, height: 44, borderRadius: 22 } },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            minHeight: m.objetivo,
            // Sin padding vertical: el alto lo da `minHeight` (MUI dejaba 42–48 px).
            paddingBlock: 0,
            paddingInline: 16,
            '&:hover': { backgroundColor: 'var(--ae-superficie-hundida)' },
          },
        },
      },

      MuiChip: {
        styleOverrides: {
          // Al tacto MUI escalaba los 13 px del chip a 14.86 (fuera de la escala): va al peldaño de 14.
          root: {
            fontWeight: 600,
            maxWidth: '100%',
            // 14, no los 13 de MUI (ni los 14.86 que da al tacto): el peldaño de la escala.
            fontSize: 'var(--ae-texto-sm)',
          },
          sizeMedium: { height: 'auto', minHeight: 32 },
          // Rejilla de 4 px: 4 arriba y abajo, 8 a los lados (MUI ponía 2 y 7).
          sizeSmall: { height: 'auto', paddingBlock: 4, fontSize: densidad === 'tactil' ? 'var(--ae-texto-sm)' : 'var(--ae-texto-xs)' },
          labelSmall: { paddingInline: 8 },
          // Una etiqueta larga («Entregada a la familia el 19 de octubre…») se parte en dos líneas
          // en vez de cortarse con «…» sin forma de leerla (capataz, 03-12-2026).
          label: { whiteSpace: 'normal', overflowWrap: 'anywhere' },
          // Al tacto, un chip pulsable (filtros rápidos) mide 44 px.
          clickable: { '@media (pointer: coarse)': { height: 'auto', minHeight: 44, borderRadius: 22 } },
          // El filtro marcado es un tinte de la marca con su contorno, no un relleno saturado: un botón relleno es
          // «el botón primario» de la pantalla (capataz `canon-primarios`: 2 por pantalla) y un filtro no lo es.
          filledPrimary: {
            backgroundColor: 'var(--ae-primario-fondo)',
            // Un punto más oscuro que la marca: sobre su propio tinte daba 6.99:1 y el mínimo del capataz es 7.
            color: 'color-mix(in srgb, var(--ae-primario-texto) 85%, var(--ae-texto))',
            boxShadow: 'inset 0 0 0 1px var(--ae-primario)',
            '&.MuiChip-clickable:hover, &.MuiChip-clickable:focus': {
              backgroundColor: 'color-mix(in srgb, var(--ae-primario) 16%, var(--ae-superficie))',
            },
          },
          colorError: {
            '&.MuiChip-filled': {
              backgroundColor: 'var(--ae-peligro-fondo)',
              color: 'var(--ae-peligro)',
              boxShadow: 'inset 0 0 0 1px var(--ae-peligro)',
              '&.MuiChip-clickable:hover, &.MuiChip-clickable:focus': {
                backgroundColor: 'color-mix(in srgb, var(--ae-peligro) 16%, var(--ae-superficie))',
              },
            },
          },
        },
      },

      /**
       * El aviso, y por qué por omisión es `status` y no `alert`.
       *
       * MUI pinta todo `<Alert>` con `role="alert"`, que es una región viva
       * ASERTIVA: interrumpe al lector de pantalla a media frase. Está pensado
       * para «se cayó la conexión», no para texto informativo.
       *
       * En este panel casi todos los avisos son informativos y se montan
       * cuando llegan los datos. El resultado era una ráfaga: el panel inserta
       * hasta cinco a la vez al resolverse su `Promise.all`, y cada uno cortaba
       * al anterior, así que quien usa lector no oía ninguno entero — ni el
       * aviso, ni lo que estuviera leyendo antes.
       *
       * Con `status` se encolan y se anuncian en cuanto hay un hueco. Lo que de
       * verdad es urgente lo declara en su sitio: `ui/estado-error.tsx` y el
       * error de `/cuenta` ponen `role="alert"` a mano, y un prop explícito
       * gana siempre a este valor por omisión. Cambiar aquí el criterio no
       * toca la firma de nada: ninguna pantalla tiene que enterarse.
       */
      MuiAlert: {
        defaultProps: { variant: 'outlined', role: 'status' },
        styleOverrides: {
          // Relleno de 8 y 16 (MUI da 6 y 16): la rejilla es de 4 px y el capataz la cuenta.
          root: { alignItems: 'flex-start', backgroundColor: 'var(--ae-superficie)', paddingBlock: 8 },
          // El icono ocupa 24 px (MUI da 22): el texto del aviso cae en la misma columna que el rótulo de los
          // indicadores y el nombre de las filas de la lista del teléfono (capataz: «bordes casi alineados»).
          icon: { minWidth: 24, paddingBlock: 8 },
          message: { paddingBlock: 8 },
        },
      },
      MuiAlertTitle: { styleOverrides: { root: { marginBottom: 4 } } },

      MuiTooltip: { defaultProps: { arrow: true } },

      MuiDialog: { defaultProps: { fullWidth: true, maxWidth: 'sm' } },
      MuiDialogTitle: {
        styleOverrides: { root: { fontSize: 'var(--ae-texto-lg)', fontWeight: 700 } },
      },

      MuiTableCell: {
        styleOverrides: {
          head: { fontWeight: 700, whiteSpace: 'nowrap', color: 'var(--ae-texto-suave)' },
        },
      },

      MuiListItemButton: {
        styleOverrides: {
          root: {
            minHeight: m.objetivo,
            borderRadius: m.radio,
            '&.Mui-selected': { fontWeight: 700 },
          },
        },
      },

      MuiLink: { defaultProps: { underline: 'hover' } },

      MuiAppBar: {
        defaultProps: { elevation: 0, color: 'inherit' },
        styleOverrides: {
          root: {
            backgroundColor: 'var(--ae-superficie)',
            color: 'var(--ae-texto)',
            borderBottom: '1px solid var(--ae-borde)',
          },
        },
      },

      MuiDrawer: {
        styleOverrides: {
          paper: { backgroundColor: 'var(--ae-superficie)', borderColor: 'var(--ae-borde)' },
        },
      },

      MuiSkeleton: { defaultProps: { animation: 'wave' } },
    },
  });
}
