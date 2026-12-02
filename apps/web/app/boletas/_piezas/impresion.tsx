'use client';

import * as React from 'react';
import { Box, GlobalStyles, Stack, Typography } from '@mui/material';
import type { BoletaConSnapshot, MarcaColegio } from '@escuela/dominio';
import { fechaMedia } from '../../../lib/reloj';
import { comoCalificacion, entradasDe, esAprobatoria, periodoLegible, promedioDe } from './escala';

/**
 * La boleta en papel.
 *
 * ── Por qué esto es parte del producto y no un extra ──
 *
 * Una boleta que no se puede imprimir no es una boleta. El papá la lleva a la
 * inscripción del año siguiente, la escuela la archiva firmada, y el trámite
 * de una beca la pide en papel. Hasta hoy la pantalla enseñaba las 404 boletas
 * sembradas como tarjetas y no había forma de sacar ninguna: `Ctrl+P` imprimía
 * el menú lateral, la barra superior y las cuatrocientas tres boletas de los
 * demás alumnos.
 *
 * Es lo único de exportación que entra en esta oleada —el plan deja fuera PDF
 * y Excel— justamente por eso: no es un informe que se querría tener, es el
 * documento sin el cual el módulo no sirve.
 *
 * ── Cómo funciona ──
 *
 * No hay ruta aparte ni ventana nueva. La pantalla entra en «modo hoja»: pinta
 * `<HojaDeBoleta>` con el aspecto del papel y `window.print()` usa el mismo
 * documento. Lo que sobra se marca con `.ae-solo-pantalla` y desaparece en
 * `@media print`; una ruta separada no habría evitado nada de eso, porque el
 * chasis (menú, barra, avisos) envuelve a todas las rutas por igual.
 */

/**
 * Las reglas de impresión. Van montadas solo mientras hay una boleta abierta:
 * son globales y no deben afectar a nadie más si alguien imprime otra cosa.
 *
 * Se apoyan en la estructura real del chasis (`components/navegacion.tsx`):
 * el menú y la barra inferior son `<nav>`, la barra superior es un `AppBar`,
 * y el contenido va en `<main id="contenido">` con un ancho máximo y relleno
 * que en papel sobran.
 */
export function EstilosDeImpresion() {
  return (
    <GlobalStyles
      styles={{
        '@media print': {
          // Márgenes de la hoja. Sin esto el navegador mete su cabecera con la
          // URL y la fecha justo encima del escudo del colegio.
          //
          // CARTA, no A4. En México el papel de oficina es carta (216 × 279 mm)
          // y es lo que hay cargado en la impresora del colegio. Con `A4` el
          // navegador maqueta para una hoja que es 6 mm más estrecha y 18 mm
          // más alta que la de verdad, y al imprimir sobre carta la reescala:
          // el membrete se encoge y los márgenes dejan de ser los 14 mm que
          // dice esta regla. La boleta se archiva en una carpeta con el resto
          // de papelería del expediente, así que tiene que medir lo mismo.
          '@page': { size: 'letter portrait', margin: '14mm' },

          // El chasis entero: menú lateral, barra superior, barra inferior del
          // móvil, el enlace de salto y cualquier aviso que esté en pantalla.
          'nav, header, .MuiAppBar-root, .MuiDrawer-root, .MuiSnackbar-root, .ae-saltar, .ae-solo-pantalla':
            { display: 'none !important' },

          // El contenido ocupa la hoja: sin ancho máximo de escritorio y sin
          // el relleno que reservaba hueco para las barras.
          '#contenido': {
            maxWidth: 'none !important',
            padding: '0 !important',
            margin: '0 !important',
          },

          body: {
            background: 'var(--ae-superficie)',
            // El texto de la boleta se lee en papel, no en un monitor: la
            // escala del panel es demasiado grande para una hoja A4.
            fontSize: '11pt',
          },

          // La hoja no es una tarjeta: ni sombra, ni borde redondeado, ni
          // fondo distinto del papel.
          '.ae-hoja': {
            boxShadow: 'none !important',
            border: 'none !important',
            borderRadius: '0 !important',
            padding: '0 !important',
            maxWidth: 'none !important',
          },

          // Una fila de materia partida entre dos hojas es ilegible.
          'tr, .ae-no-partir': { breakInside: 'avoid' },
        },
      }}
    />
  );
}

export interface PropsHoja {
  boleta: BoletaConSnapshot;
  marca: MarcaColegio | null;
  /** El grupo no viene en `GET /boletas`; lo resuelve la pantalla si lo sabe. */
  grupo?: string | null;
}

/*
 * «4 de septiembre de 2026», desde `lib/reloj.ts`. Aquí se formateaba con la
 * zona del navegador: una boleta impresa desde fuera de México podía llevar la
 * fecha de publicación del día siguiente, y la boleta es un documento que se
 * archiva y se firma.
 */
const fechaLarga = fechaMedia;

export function HojaDeBoleta({ boleta, marca, grupo }: PropsHoja) {
  const entradas = entradasDe(boleta);
  const media = promedioDe(entradas);
  const colegio = marca?.marcaNombreCorto?.trim() || marca?.nombre?.trim() || 'Colegio';

  return (
    <Box
      className="ae-hoja"
      component="article"
      // `216mm` es el ancho de una hoja carta, que es la que se usa en México
      // y la que declara el `@page` de arriba: en pantalla la vista previa mide
      // lo que va a medir en papel, así que lo que se ve encaja de verdad.
      sx={{
        maxWidth: '216mm',
        mx: 'auto',
        p: { xs: 3, sm: 6 },
        bgcolor: 'var(--ae-superficie)',
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-md)',
        color: 'var(--ae-texto)',
      }}
    >
      {/* ── Membrete ─────────────────────────────────────────────────────── */}
      <Stack
        direction="row"
        spacing={2}
        alignItems="center"
        className="ae-no-partir"
        sx={{ pb: 2, borderBottom: '2px solid var(--ae-texto)' }}
      >
        {marca?.marcaLogoUrl && (
          // Como imagen y nunca inyectando el SVG: el logo es un dato que
          // escribe el colegio y `marcaLogoUrl` puede ser un data URI (lo dice
          // el propio tipo en `@escuela/dominio`).
          <Box
            component="img"
            src={marca.marcaLogoUrl}
            alt=""
            sx={{ width: 56, height: 56, objectFit: 'contain', flexShrink: 0 }}
          />
        )}
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="h4" component="h2" sx={{ lineHeight: 1.15 }}>
            {colegio}
          </Typography>
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Boleta de calificaciones · {periodoLegible(boleta.periodo)} · Ciclo{' '}
            {boleta.ciclo.nombre}
          </Typography>
        </Box>
      </Stack>

      {/* ── Quién ────────────────────────────────────────────────────────── */}
      <Box
        className="ae-no-partir"
        sx={{
          mt: 3,
          display: 'grid',
          gap: 1.5,
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' },
        }}
      >
        <Dato etiqueta="Alumno" valor={boleta.alumno.persona.nombre} />
        <Dato etiqueta="Grupo" valor={grupo ?? '—'} />
        <Dato etiqueta="Nivel" valor={nivelLegible(boleta.alumno.nivel)} />
      </Box>

      {/* ── Materias ─────────────────────────────────────────────────────── */}
      <Box
        component="table"
        sx={{
          width: '100%',
          mt: 3,
          borderCollapse: 'collapse',
          '& th, & td': {
            textAlign: 'left',
            padding: '8px 10px',
            borderBottom: '1px solid var(--ae-borde)',
            verticalAlign: 'top',
          },
          '& th': {
            fontSize: '0.75rem',
            letterSpacing: 'var(--ae-tracking-ancho)',
            textTransform: 'uppercase',
            color: 'var(--ae-texto-suave)',
            borderBottom: '1px solid var(--ae-texto)',
          },
          '& td.cifra, & th.cifra': { textAlign: 'right', whiteSpace: 'nowrap' },
        }}
      >
        <thead>
          <tr>
            <th scope="col">Materia</th>
            <th scope="col" className="cifra">
              Calificación
            </th>
            <th scope="col">Observaciones</th>
          </tr>
        </thead>
        <tbody>
          {entradas.map((e) => (
            <tr key={e.cursoId}>
              <td>{e.cursoNombre}</td>
              <td className="cifra ae-cifras" style={{ fontWeight: 700 }}>
                {comoCalificacion(e.valor)}
                {!esAprobatoria(e.valor) && (
                  // En papel el color no se puede dar por hecho: muchas
                  // impresoras de oficina son monocromas y el navegador
                  // descarta los fondos por omisión. La palabra sí llega.
                  <Box component="span" sx={{ display: 'block', fontSize: '0.7rem', fontWeight: 600 }}>
                    a recuperar
                  </Box>
                )}
              </td>
              <td style={{ color: 'var(--ae-texto-suave)' }}>{e.comentario || '—'}</td>
            </tr>
          ))}
          {entradas.length === 0 && (
            <tr>
              <td colSpan={3} style={{ color: 'var(--ae-texto-suave)' }}>
                Esta boleta se publicó sin ninguna calificación capturada para el periodo.
              </td>
            </tr>
          )}
        </tbody>
        {media !== null && (
          <tfoot>
            <tr>
              <td style={{ fontWeight: 700 }}>Promedio del periodo</td>
              <td className="cifra ae-cifras" style={{ fontWeight: 700 }}>
                {comoCalificacion(media)}
              </td>
              <td />
            </tr>
          </tfoot>
        )}
      </Box>

      {/* ── Pie ──────────────────────────────────────────────────────────── */}
      <Stack spacing={2} sx={{ mt: 4 }} className="ae-no-partir">
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
          {boleta.publicada && boleta.publicadaEn
            ? `Publicada el ${fechaLarga(boleta.publicadaEn)}.`
            : 'Documento sin publicar: es un borrador de trabajo interno.'}{' '}
          Documento informativo del colegio. No afirma certificación ni formato oficial SEP.
        </Typography>

        {/* Las firmas solo tienen sentido sobre papel. En pantalla ocupan
            espacio y no significan nada. */}
        <Box
          sx={{
            pt: 6,
            display: 'none',
            '@media print': {
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '24mm',
            },
          }}
        >
          <LineaFirma etiqueta="Docente titular" />
          <LineaFirma etiqueta="Padre, madre o tutor" />
        </Box>
      </Stack>
    </Box>
  );
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography
        variant="caption"
        component="p"
        sx={{
          color: 'var(--ae-texto-suave)',
          textTransform: 'uppercase',
          letterSpacing: 'var(--ae-tracking-ancho)',
        }}
      >
        {etiqueta}
      </Typography>
      <Typography sx={{ fontWeight: 600, wordBreak: 'break-word' }}>{valor}</Typography>
    </Box>
  );
}

function LineaFirma({ etiqueta }: { etiqueta: string }) {
  return (
    <Box sx={{ textAlign: 'center' }}>
      <Box sx={{ borderTop: '1px solid var(--ae-texto)', pt: 0.5 }}>
        <Typography variant="caption">{etiqueta}</Typography>
      </Box>
    </Box>
  );
}

/** `PREESCOLAR` en la pantalla es vocabulario de base de datos. */
export function nivelLegible(nivel: string): string {
  const mapa: Record<string, string> = {
    PREESCOLAR: 'Preescolar',
    PRIMARIA: 'Primaria',
    SECUNDARIA: 'Secundaria',
    PREPARATORIA: 'Preparatoria',
    UNIVERSIDAD: 'Universidad',
  };
  return mapa[nivel] ?? nivel;
}
