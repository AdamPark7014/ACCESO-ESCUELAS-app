'use client';

import * as React from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import type { ComentarioConAutor } from '@escuela/dominio';
import { Iniciales } from '../../../components/ui';

/**
 * El hilo de comentarios de una tarea.
 *
 * ── Qué había ──
 *
 * Nombre en negrita, cuerpo debajo, fecha en gris, repetido. Todos los
 * mensajes exactamente iguales, sin forma de ver de un vistazo quién habla:
 * en un hilo entre la maestra y cuatro mamás, saber si el mensaje de arriba lo
 * escribió el colegio o una familia es la mitad de la información.
 *
 * ── Qué hace este ──
 *
 * Cada mensaje lleva el círculo de `Iniciales` —el mismo color para el mismo
 * nombre siempre, así que la conversación se reconoce por la columna
 * izquierda— y una etiqueta que dice de qué lado del mostrador está quien
 * escribe. Los mensajes del propio usuario van marcados: en un hilo largo se
 * pierde el rastro de lo que uno mismo ya contestó.
 *
 * No hay fotos y no las va a haber: `Iniciales` no tiene por dónde recibir una
 * imagen, y el porqué está escrito en su propio archivo (ADR-0005).
 */

export interface PropsHilo {
  comentarios: readonly ComentarioConAutor[];
  /** Para marcar «tú» sin tener que comparar nombres. */
  usuarioId?: string;
  tutorId?: string | null;
}

// El mismo formato que la fecha y hora del resto del aula: 24 h y con año.
const RELOJ = new Intl.DateTimeFormat('es-MX', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function nombreDe(c: ComentarioConAutor): string {
  return c.autorUsuario?.nombre ?? c.autorTutor?.nombre ?? 'Autor desconocido';
}

/**
 * Quién escribe. El rol del `autorUsuario` viene del API; si el autor es un
 * tutor no hay rol que leer y se deduce de que exista `autorTutor`.
 */
function papelDe(c: ComentarioConAutor): string {
  if (c.autorTutor) return 'Familia';
  switch (c.autorUsuario?.rol) {
    case 'DOCENTE':
      return 'Docente';
    case 'DIRECTOR':
      return 'Dirección';
    case 'ADMIN':
    case 'SUPER_ADMIN':
      return 'Administración';
    default:
      return 'Colegio';
  }
}

export function Hilo({ comentarios, usuarioId, tutorId }: PropsHilo) {
  return (
    <Stack component="ol" spacing={2} sx={{ listStyle: 'none', m: 0, p: 0 }}>
      {comentarios.map((c) => {
        const nombre = nombreDe(c);
        const mio =
          (c.autorUsuarioId != null && c.autorUsuarioId === usuarioId) ||
          (c.autorTutorId != null && c.autorTutorId === tutorId);

        return (
          <Stack key={c.id} component="li" direction="row" spacing={1.5} sx={{ minWidth: 0 }}>
            <Iniciales nombre={nombre} tamano={32} sx={{ mt: 0.25 }} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Stack
                direction="row"
                spacing={1}
                alignItems="baseline"
                sx={{ flexWrap: 'wrap', gap: 0.5 }}
              >
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {nombre}
                </Typography>
                <Chip size="small" variant="outlined" label={papelDe(c)} />
                {mio && <Chip size="small" color="primary" variant="outlined" label="Tú" />}
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                  {RELOJ.format(new Date(c.creadoEn))}
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {c.cuerpo}
              </Typography>
            </Box>
          </Stack>
        );
      })}
    </Stack>
  );
}
