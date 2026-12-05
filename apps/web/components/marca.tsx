'use client';

import * as React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { useMarcaColegio } from './contexto-marca';

/**
 * La marca que se ve arriba a la izquierda: el escudo del colegio si lo subió,
 * y si no el símbolo de QuillSlate.
 *
 * El monograma son dos barras y un dintel: un torniquete visto de frente, que
 * es literalmente lo que hay en la puerta del colegio. Se dibuja en SVG y
 * hereda `currentColor`, así que sigue al color de marca del tema.
 *
 * El escudo del colegio se pinta **siempre con `<img>`**, nunca inyectando el
 * SVG en el documento. Es una imagen que sube un cliente: un SVG en línea
 * puede traer `<script>`, y estaría corriendo dentro de la sesión del director.
 *
 * Antes de que haya sesión —la pantalla de entrada— no se sabe de qué colegio
 * se trata, así que ahí sale el monograma. Es lo correcto: el login es del
 * producto todavía, no del plantel.
 */
export function Marca({
  tamano = 32,
  conNombre = false,
  nombre,
  sobreOscuro = false,
}: {
  tamano?: number;
  conNombre?: boolean;
  /** Se pasa solo para forzar un rótulo; por omisión manda el del colegio. */
  nombre?: string;
  /**
   * La marca va sobre la pizarra del menú. El escudo de un colegio es un archivo que
   * sube el cliente y puede ser azul marino o negro: sobre `--ae-menu-fondo` se
   * perdería, así que se asienta en un cuadro blanco de bordes redondeados. El
   * símbolo de QuillSlate ya trae su propio cuadro y no lo necesita.
   */
  sobreOscuro?: boolean;
}) {
  const { marca } = useMarcaColegio();
  const rotulo = nombre ?? marca?.nombre ?? 'QuillSlate';

  // Sobre la pizarra el escudo lleva 3 px de cuadro blanco por lado: el cuadro mide `tamano` en total.
  const lado = sobreOscuro ? tamano - 6 : tamano;
  // `<img>` nativa y no `<Box component="img">`: `Box` toma `width`/`height` como estilo y no los deja
  // en el HTML, y sin esos atributos el navegador no reserva el hueco antes de que baje la imagen
  // (la pantalla de entrada brincaba al cargar el escudo).
  const escudo = marca?.logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={marca.logo}
      // Con el nombre al lado el escudo es decoración y un `alt` vacío evita
      // que el lector lo diga dos veces. Suelto, el escudo ES la marca.
      width={lado}
      height={lado}
      alt={conNombre ? '' : rotulo}
      style={{
        width: lado,
        height: lado,
        flexShrink: 0,
        // Escudos que llegan cuadrados, apaisados o con margen propio: se
        // encajan sin recortar. Un escudo deformado se ve peor que uno chico.
        objectFit: 'contain',
      }}
    />
  ) : null;

  const icono = escudo ? (
    sobreOscuro ? (
      <Box
        component="span"
        sx={{
          display: 'inline-flex',
          flexShrink: 0,
          p: '3px',
          bgcolor: 'var(--ae-superficie)',
          borderRadius: '8px',
        }}
      >
        {escudo}
      </Box>
    ) : (
      escudo
    )
  ) : (
    // El símbolo de QuillSlate (marca/logo/final): un archivo propio y estático,
    // no una imagen subida por un cliente, así que es seguro como <img>.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/quillslate-simbolo.svg"
      width={tamano}
      height={tamano}
      alt={conNombre ? '' : rotulo}
      style={{ width: tamano, height: tamano, flexShrink: 0 }}
    />
  );

  if (!conNombre) return icono;

  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
      {icono}
      <Box sx={{ minWidth: 0 }}>
        <Typography
          component="span"
          sx={{
            display: 'block',
            fontWeight: 700,
            lineHeight: 1.1,
            fontSize: Math.max(14, tamano * 0.38),
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
          title={typeof rotulo === 'string' ? rotulo : undefined}
        >
          {rotulo}
        </Typography>
      </Box>
    </Stack>
  );
}
