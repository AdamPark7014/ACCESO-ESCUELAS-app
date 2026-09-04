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
  media: { fontSize: 14, espaciado: 8, objetivo: 40, radio: 10, control: 'small', tabla: 'compact' },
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
      error: { main: n('--marca-peligro'), contrastText: '#ffffff' },
      warning: { main: n('--marca-aviso'), contrastText: '#ffffff' },
      info: { main: n('--marca-info'), contrastText: '#ffffff' },
      success: { main: n('--marca-exito'), contrastText: '#ffffff' },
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
      h1: { fontSize: '2.25rem', fontWeight: 700, lineHeight: 1.15, letterSpacing: '-0.02em' },
      h2: { fontSize: '1.75rem', fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.015em' },
      h3: { fontSize: '1.5rem', fontWeight: 700, lineHeight: 1.25 },
      h4: { fontSize: '1.375rem', fontWeight: 600, lineHeight: 1.3 },
      h5: { fontSize: '1.125rem', fontWeight: 600, lineHeight: 1.35 },
      h6: { fontSize: '1rem', fontWeight: 600, lineHeight: 1.4 },
      button: { textTransform: 'none', fontWeight: 600 },
      overline: {
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        fontWeight: 600,
        fontSize: '0.6875rem',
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
          root: { minHeight: m.objetivo, paddingInline: m.espaciado * 1.75 },
          sizeSmall: { minHeight: Math.max(32, m.objetivo - 8) },
          sizeLarge: { minHeight: m.objetivo + 8 },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          // Un icono de 24 px con 8 px de padding es un objetivo de 40: por
          // debajo del mínimo táctil. Se sube el área, no el icono.
          root: { minWidth: m.objetivo, minHeight: m.objetivo },
        },
      },

      MuiTextField: { defaultProps: { size: m.control, fullWidth: true } },
      MuiSelect: { defaultProps: { size: m.control } },
      MuiFormControl: { defaultProps: { size: m.control } },
      MuiOutlinedInput: {
        styleOverrides: {
          root: { minHeight: m.objetivo, backgroundColor: 'var(--ae-superficie)' },
        },
      },

      MuiChip: {
        styleOverrides: {
          root: { fontWeight: 600 },
          sizeSmall: { height: 'auto', paddingBlock: 2 },
        },
      },

      MuiAlert: {
        defaultProps: { variant: 'outlined' },
        styleOverrides: {
          root: { alignItems: 'flex-start', backgroundColor: 'var(--ae-superficie)' },
        },
      },

      MuiTooltip: { defaultProps: { arrow: true } },

      MuiDialog: { defaultProps: { fullWidth: true, maxWidth: 'sm' } },
      MuiDialogTitle: { styleOverrides: { root: { fontSize: '1.125rem', fontWeight: 700 } } },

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
