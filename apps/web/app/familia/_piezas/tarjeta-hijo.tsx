'use client';

import * as React from 'react';
import { Box, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import type { HijoPortalFamilia } from '@escuela/dominio';
import { EtiquetaAcceso, Iniciales } from '../../../components/ui';
import { HORA_LIMITE_ENTRADA } from '../../../lib/reloj';
import { nivelLegible } from '../../../lib/formato';
import type { EstadoDelDia, Puntualidad } from './dia-escolar';

/**
 * La tarjeta que contesta la pregunta por la que un papá abre esto.
 *
 * Va arriba del todo y una por hijo. El dato grande es la HORA, no el estado:
 * «entró» sin hora no le sirve a nadie que esté decidiendo si le da tiempo a
 * volver por él. El semáforo (`EtiquetaAcceso`) va debajo, pequeño, porque
 * matiza la hora — no la sustituye.
 *
 * ── Por qué no hay foto del niño ──
 *
 * Porque esta plataforma no guarda fotografías de menores, ni una (ADR-0005).
 * El círculo con las iniciales no es un hueco esperando la foto: es la
 * decisión. Se dice en voz alta debajo de las tarjetas, en la portada, para
 * que la familia sepa que es una garantía y no una carencia.
 */

/** El semáforo solo cubre lo que el torniquete sí sabe. Lo demás va en gris. */

/**
 * Cómo se dice cada una de las tres puntualidades.
 *
 * Son tres y no dos porque el sistema puede no haber juzgado un paso
 * (`clasificacion: null`). Decirle a una madre «llegó a tiempo» cuando nadie
 * lo ha comprobado es inventar; aquí se dice lo que hay.
 */
const COLOR_PUNTUALIDAD: Record<Puntualidad, string> = {
  retardo: 'var(--ae-acceso-retardo)',
  puntual: 'var(--ae-acceso-permitido)',
  'sin-juzgar': 'var(--ae-texto-suave)',
};

const FRASE_PUNTUALIDAD: Record<Puntualidad, string> = {
  retardo: 'con retardo',
  puntual: 'a tiempo',
  'sin-juzgar': 'a una hora que todavía no se ha revisado',
};

function EtiquetaDePuntualidad({ puntualidad }: { puntualidad: Puntualidad }) {
  if (puntualidad === 'retardo') {
    /* Ya no se nombra la hora límite. Era una constante de las 8:00 para los
       cuatro niveles, y en un colegio con horarios escalonados eso es falso
       para preescolar (8:45) y para secundaria (7:15). Quien decide es el
       servidor con la jornada del nivel; la pantalla solo lo repite. */
    return <EtiquetaAcceso estado="retardo" texto="Llegó después de su hora de entrada" />;
  }
  if (puntualidad === 'puntual') {
    return <EtiquetaAcceso estado="permitido" texto="Llegó a tiempo" />;
  }
  return (
    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
      Su entrada de hoy aún no se ha revisado contra el horario del colegio.
    </Typography>
  );
}

function Neutro({
  icono,
  texto,
}: {
  icono: React.ReactNode;
  texto: string;
}) {
  return (
    <Stack
      direction="row"
      alignItems="center"
      spacing={0.75}
      sx={{
        display: 'inline-flex',
        px: 1,
        py: 0.5,
        borderRadius: 'var(--ae-radio-pill)',
        bgcolor: 'var(--ae-superficie-hundida)',
        color: 'var(--ae-texto-suave)',
        border: '1px solid var(--ae-borde)',
        fontSize: 'var(--ae-texto-xs)',
        maxWidth: '100%',
      }}
    >
      <Box sx={{ display: 'flex', fontSize: 'var(--ae-texto-base)' }} aria-hidden>
        {icono}
      </Box>
      <Typography component="span" sx={{ fontWeight: 700, fontSize: 'inherit', lineHeight: 1.2 }}>
        {texto}
      </Typography>
    </Stack>
  );
}

/** El titular de la tarjeta: la hora, en grande, y su matiz debajo. */
function Estado({ estado }: { estado: EstadoDelDia }) {
  switch (estado.tipo) {
    case 'dentro':
      return (
        <Stack spacing={1}>
          <Typography
            variant="h4"
            component="p"
            className="ae-cifras"
            sx={{
              /* `retardo` ya NO es un booleano, son tres estados. Un
                 `estado.retardo ? ...` aquí pintaria de ambar hasta a los que
                 llegaron a tiempo, porque «puntual» tambien es una cadena con
                 contenido, y el typecheck no lo veria. */
              color: COLOR_PUNTUALIDAD[estado.retardo],
              lineHeight: 'var(--ae-interlinea-apretada)',
            }}
          >
            Entró a las {estado.entrada}
          </Typography>
          <EtiquetaDePuntualidad puntualidad={estado.retardo} />
          {/* Hoy no hay salidas hasta las dos de la tarde. Decir «sigue en la
              escuela» sería inventarse una prueba que no tenemos: lo único que
              consta es que entró y que nadie ha registrado su salida. */}
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Todavía no se registra su salida.
          </Typography>
        </Stack>
      );

    case 'salio':
      return (
        <Stack spacing={1}>
          <Typography
            variant="h4"
            component="p"
            className="ae-cifras"
            sx={{ color: 'var(--ae-acceso-permitido)', lineHeight: 'var(--ae-interlinea-apretada)' }}
          >
            Salió a las {estado.salida}
          </Typography>
          <EtiquetaAcceso estado="permitido" texto="Ya salió del plantel" />
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {/* Ojo con el orden de la frase: `hora()` devuelve «1:21 p.m.», que
                ya termina en punto. Si la hora va al final, el texto sale con
                dos puntos seguidos. */}
            {estado.entrada
              ? `Entró a las ${estado.entrada} ${FRASE_PUNTUALIDAD[estado.retardo]}.`
              : 'No quedó registro de su entrada de hoy, solo de la salida.'}
          </Typography>
        </Stack>
      );

    case 'paso-sin-sentido':
      return (
        <Stack spacing={1}>
          <Typography variant="h4" component="p" sx={{ lineHeight: 'var(--ae-interlinea-apretada)' }}>
            Pasó a las {estado.cuando}
          </Typography>
          <Neutro icono={<HelpOutlineIcon fontSize="inherit" />} texto="Sin dirección registrada" />
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            Esa puerta no tiene configurado si es de entrada o de salida, así que sabemos
            que cruzó pero no hacia dónde. La dirección del colegio puede corregirlo.
          </Typography>
        </Stack>
      );

    case 'sin-paso':
    default:
      return (
        <Stack spacing={1}>
          <Typography
            variant="h4"
            component="p"
            sx={{
              color: estado.esperado && !estado.finDeSemana
                ? 'var(--ae-aviso)'
                : 'var(--ae-texto-suave)',
              lineHeight: 'var(--ae-interlinea-apretada)',
            }}
          >
            {estado.esperado && !estado.finDeSemana
              ? 'Sin registro de entrada'
              : 'Todavía no llega'}
          </Typography>
          <Neutro icono={<ScheduleOutlinedIcon fontSize="inherit" />} texto="Hoy no ha cruzado" />
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {estado.finDeSemana
              ? 'Es fin de semana; hoy no esperamos registros.'
              : estado.esperado
                ? `La entrada cierra a las ${HORA_LIMITE_ENTRADA} y no lo hemos visto pasar. ` +
                  'Si sabes que sí está en la escuela, avísale a la dirección: puede que el ' +
                  'lector de su puerta esté fallando.'
                : 'En cuanto cruce el torniquete lo verás aquí y te llegará un aviso.'}
          </Typography>
        </Stack>
      );
  }
}

export function TarjetaHijo({
  hijo,
  estado,
}: {
  hijo: HijoPortalFamilia;
  estado: EstadoDelDia;
}) {
  const nombre = hijo.persona.nombre;
  // El parentesco solo se escribe cuando dice algo. La escuela graba
  // «madre/padre» en la mayoría de las altas, y «eres su madre/padre» no le
  // aporta nada a quien ya sabe quién es; «eres su abuela», en cambio, le
  // recuerda por qué no le salen los botones de autorizar más abajo.
  const parentescoCrudo = hijo.tutores[0]?.parentesco;
  const parentesco =
    parentescoCrudo && !parentescoCrudo.includes('/') ? parentescoCrudo : undefined;

  return (
    <Card component="article">
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Iniciales nombre={nombre} tamano={48} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h5" component="h3" sx={{ wordBreak: 'break-word' }}>
                {nombre}
              </Typography>
              <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                {hijo.grupo?.nombre ?? 'Sin grupo asignado'} · {nivelLegible(hijo.nivel)}
                {parentesco ? ` · eres su ${parentesco}` : ''}
              </Typography>
            </Box>
          </Stack>
          <Estado estado={estado} />
        </Stack>
      </CardContent>
    </Card>
  );
}

/** Mientras llega la asistencia. Reserva el hueco exacto de la tarjeta. */
export function TarjetaHijoEsqueleto() {
  return (
    <Card role="status" aria-busy aria-label="Cargando el día de tus hijos">
      <CardContent>
        <Stack spacing={2}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Skeleton variant="circular" width={48} height={48} />
            <Box sx={{ flex: 1 }}>
              <Skeleton variant="text" width="70%" sx={{ fontSize: 'var(--ae-texto-lg)' }} />
              <Skeleton variant="text" width="45%" />
            </Box>
          </Stack>
          <Skeleton variant="text" width="65%" sx={{ fontSize: 'var(--ae-texto-2xl)' }} />
          <Skeleton variant="rounded" width={160} height={28} />
        </Stack>
      </CardContent>
    </Card>
  );
}
