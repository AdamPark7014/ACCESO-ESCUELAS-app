'use client';

import * as React from 'react';
import Link from 'next/link';
import { Box, Button, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import type { HijoPortalFamilia, NivelEscolar } from '@escuela/dominio';
import { EtiquetaAcceso, Iniciales } from '../../../components/ui';
import { nombreDeNivel } from '../../../lib/jornada';
import { nivelLegible } from '../../../lib/formato';
import type { EstadoDelDia, Puntualidad } from './dia-escolar';
import { AcumuladoDelPeriodo, AcumuladoEsqueleto } from './acumulado';
import { ALTO_TARJETA_HIJO } from './esqueletos';
import type { AcumuladoDelHijo } from '../../../lib/api';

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
  retardo: 'después del cierre de la entrada',
  puntual: 'antes del cierre de la entrada',
  'sin-juzgar': 'a una hora que todavía no se ha revisado',
};

function EtiquetaDePuntualidad({ puntualidad }: { puntualidad: Puntualidad }) {
  if (puntualidad === 'retardo') {
    /* Aquí NO se nombra la hora, aunque la tarjeta ya la tenga a mano para el
       caso de «no ha cruzado». No es un descuido ni una simetría pendiente: el
       veredicto lo selló el motor con la jornada que regía **el día del paso**,
       y la que tenemos delante es la de hoy. Escribir «llegó después de las
       8:45» junto a un retardo de marzo sería inventarse el criterio con el que
       se juzgó, y a la primera vez que la dirección mueva el horario el portal
       empezaría a contradecirse solo. Quien decide es el servidor; la pantalla
       repite el veredicto, no lo reconstruye. */
    return <EtiquetaAcceso estado="retardo" texto="Entró después del cierre de la entrada" />;
  }
  if (puntualidad === 'puntual') {
    return <EtiquetaAcceso estado="permitido" texto="Entró antes del cierre" />;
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

/**
 * El titular de la tarjeta: la hora, en grande, y su matiz debajo.
 *
 * `nivel` solo se usa para nombrarlo en la frase del horario («la entrada de
 * Preescolar cierra a las 8:45 a.m.»). Se dice el nivel en voz alta a
 * propósito: es lo que le enseña a una madre que la hora es la de SU hijo y no
 * la del colegio entero, que es lo que esta tarjeta afirmaba antes.
 */
function Estado({ estado, nivel }: { estado: EstadoDelDia; nivel: NivelEscolar }) {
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
            {estado.entrada ? `Entró a las ${estado.entrada}` : 'Ya entró'}
          </Typography>
          {estado.entradaAMano ? (
            /* La llegada la tecleó el colegio: consta que llegó, pero la hora
               es la del tecleo y no la del paso, así que ni se nombra ni se
               juzga su puntualidad. */
            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
              El colegio registró su entrada a mano, sin la hora del torniquete.
            </Typography>
          ) : (
            <EtiquetaDePuntualidad puntualidad={estado.retardo} />
          )}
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
            sx={{
              // Solo la salida, sin entrada: gris como en las apps, no verde (no se sabe más).
              color: estado.entrada || estado.entradaAMano ? 'var(--ae-acceso-permitido)' : undefined,
              lineHeight: 'var(--ae-interlinea-apretada)',
            }}
          >
            {estado.salida ? `Salió a las ${estado.salida}` : 'Ya salió'}
          </Typography>
          {estado.entrada || estado.entradaAMano ? (
            <EtiquetaAcceso estado="permitido" texto="Ya salió del plantel" />
          ) : (
            <Neutro icono={<HelpOutlineIcon fontSize="inherit" />} texto="Sin registro de entrada" />
          )}
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {/* Ojo con el orden de la frase: `hora()` devuelve «1:21 p.m.», que
                ya termina en punto. Si la hora va al final, el texto sale con
                dos puntos seguidos. */}
            {estado.entrada
              ? `Entró a las ${estado.entrada} ${FRASE_PUNTUALIDAD[estado.retardo]}.`
              : estado.entradaAMano
                ? 'El colegio registró su entrada a mano, sin la hora del torniquete.'
                : 'No quedó registro de su entrada de hoy, solo de la salida.'}
          </Typography>
        </Stack>
      );

    case 'paso-sin-sentido':
      return (
        <Stack spacing={1}>
          <Typography variant="h4" component="p" sx={{ lineHeight: 'var(--ae-interlinea-apretada)' }}>
            {estado.cuando ? `Pasó a las ${estado.cuando}` : 'Pasó por la puerta'}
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
              color: estado.horario?.esperado && !estado.finDeSemana
                ? 'var(--ae-aviso)'
                : 'var(--ae-texto-suave)',
              lineHeight: 'var(--ae-interlinea-apretada)',
            }}
          >
            {estado.horario?.esperado && !estado.finDeSemana
              ? 'Sin registro de entrada hoy'
              : 'Todavía sin registro de entrada'}
          </Typography>
          <Neutro icono={<ScheduleOutlinedIcon fontSize="inherit" />} texto="Hoy no ha cruzado" />
          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {/* Tres ramas y no dos: sin `horario` no sabemos a qué hora cierra
                su entrada, así que se dice lo que va a pasar y NO se nombra
                ninguna hora. Poner una de reserva es exactamente como se llegó
                al fallo que esto viene a corregir. */}
            {estado.finDeSemana
              ? 'Es fin de semana; hoy no esperamos registros.'
              : estado.horario === null
                ? 'En cuanto cruce el torniquete lo verás aquí y te llegará un aviso.'
                : estado.horario.esperado
                  ? `La entrada de ${nombreDeNivel(nivel)} cierra a las ` +
                    `${estado.horario.limite} y no lo hemos visto pasar. Si sabes que sí está ` +
                    'en la escuela, avísale a la dirección: puede que el lector de su puerta ' +
                    'esté fallando.'
                  : // La ventana ya termina en «a.m.»: un punto más salía como «8:45 a.m.. En cuanto…».
                    `Su entrada es de ${estado.horario.ventana.replace(/\.$/, '')}. En cuanto cruce el torniquete ` +
                    'lo verás aquí y te llegará un aviso.'}
          </Typography>
        </Stack>
      );
  }
}

export function TarjetaHijo({
  hijo,
  estado,
  acumulado,
  acumuladoPendiente = false,
}: {
  hijo: HijoPortalFamilia;
  estado: EstadoDelDia;
  /** Lo que lleva en el periodo. `null` mientras no llega o si falló. */
  acumulado?: AcumuladoDelHijo | null;
  /** Aún viene en camino: se reserva su hueco para que la tarjeta no crezca al llegar. */
  acumuladoPendiente?: boolean;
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
          <Estado estado={estado} nivel={hijo.nivel} />
          {acumulado == null && acumuladoPendiente ? (
            <AcumuladoEsqueleto />
          ) : (
            <AcumuladoDelPeriodo acumulado={acumulado ?? null} />
          )}
          <VerloTodo alumnoId={hijo.id} nombre={nombre} />
        </Stack>
      </CardContent>
    </Card>
  );
}

/**
 * La única puerta que un padre tiene al expediente de su hijo.
 *
 * `/alumnos/:alumnoId` está escrito **para él**: la API le abre esa ruta
 * (`ExpedienteController` lleva TUTOR), la pantalla tiene copia propia
 * —`soloLosTuyos`, migas a «Mi familia», textos de vacío suyos— y hasta la
 * decisión de mandarlo de vuelta a `/familia` en vez de al padrón. Y era
 * inalcanzable: el único enlace que llevaba ahí estaba dentro de `/alumnos`,
 * que `puedeVerAlumnos` no le concede. Todo ese trabajo solo se podía abrir
 * tecleando la URL.
 *
 * ── Por qué no dice «expediente» ──
 *
 * Porque un padre no abre un expediente, mira cómo va su hijo. «Expediente»
 * es la palabra de quien administra el colegio, y en el portal de la familia
 * suena a trámite —a algo que hay que pedir, no a algo que ya es suyo—. Se
 * nombra por lo que va a encontrar dentro y con el nombre del niño delante,
 * que es lo que distingue una tarjeta de otra cuando hay tres.
 *
 * Va al final de la tarjeta, después de la hora y del acumulado: primero se
 * contesta la pregunta por la que abrió esto, y solo después se ofrece seguir.
 * A ancho completo y con el objetivo táctil del portal, porque esto se pulsa
 * con el pulgar en la fila de la salida.
 */
function VerloTodo({ alumnoId, nombre }: { alumnoId: string; nombre: string }) {
  const nombrePila = nombre.trim().split(/\s+/)[0] ?? nombre;
  return (
    <Box>
      <Button
        component={Link}
        href={`/alumnos/${alumnoId}`}
        variant="outlined"
        fullWidth
        endIcon={<ChevronRightIcon />}
        sx={{
          justifyContent: 'space-between',
          textAlign: 'left',
        }}
      >
        Ver cómo va {nombrePila}
      </Button>
      <Typography
        variant="caption"
        sx={{ display: 'block', mt: 0.5, color: 'var(--ae-texto-tenue)' }}
      >
        Sus calificaciones por materia, lo que tiene que entregar y sus días sin registro de entrada.
      </Typography>
    </Box>
  );
}

/** Mientras llega la asistencia. Reserva el hueco de la tarjeta (ver `esqueletos.tsx`). */
export function TarjetaHijoEsqueleto() {
  return (
    <Card
      role="status"
      aria-busy
      aria-label="Cargando el día de tus hijos"
      sx={{ minHeight: ALTO_TARJETA_HIJO }}
    >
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
