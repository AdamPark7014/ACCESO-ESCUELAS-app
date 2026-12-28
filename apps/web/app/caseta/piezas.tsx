'use client';

import * as React from 'react';
import { Box, Button, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import LoginIcon from '@mui/icons-material/LoginOutlined';
import LogoutIcon from '@mui/icons-material/LogoutOutlined';
import SwapIcon from '@mui/icons-material/SwapHorizOutlined';
import DoorIcon from '@mui/icons-material/SensorDoorOutlined';
import type { SaludPuerta, SentidoPaso } from '@escuela/dominio';
import { EtiquetaAcceso, Iniciales, SoloLector } from '../../components/ui';
import type { PasoPorLaPuerta } from '../../lib/api';

/**
 * Las piezas de la caseta.
 *
 * Todas comparten la misma consigna: **se leen de pie, a metro y medio de un
 * monitor, con quince niños en la fila**. Eso manda por encima de la
 * elegancia. Nada baja de 1 rem, la hora va en cifras tabulares para que no
 * baile, y el color siempre viene acompañado de una palabra y un icono
 * —el 8 % de los hombres no distingue rojo de verde y el guardia no puede
 * pararse a dudar—.
 *
 * Aquí no hay fotos. Nunca. Un círculo de iniciales sobre un color derivado
 * del nombre es todo lo que hay para reconocer a alguien, porque esta
 * plataforma no guarda el rostro de un menor (ADR-0005). El mismo nombre da
 * siempre el mismo color, así que después de una semana el guardia reconoce
 * el círculo antes de leer la letra.
 */

/* ── Traducciones de dominio a castellano de puerta ─────────────────────── */

/** Cómo se dice, en la puerta, lo que pasó. */
export function palabraDelPaso(paso: PasoPorLaPuerta): string {
  if (!paso.exitoso) return 'No pasó';
  switch (paso.puerta?.sentido) {
    case 'ENTRADA':
      return 'Entró';
    case 'SALIDA':
      return 'Salió';
    default:
      return 'Pasó';
  }
}

function IconoSentido({ sentido }: { sentido: SentidoPaso | undefined }) {
  if (sentido === 'ENTRADA') return <LoginIcon fontSize="inherit" />;
  if (sentido === 'SALIDA') return <LogoutIcon fontSize="inherit" />;
  return <SwapIcon fontSize="inherit" />;
}

/**
 * La hora, en la zona del navegador.
 *
 * Es lo correcto aquí y no una simplificación: el monitor de la caseta está
 * físicamente en el colegio, así que su reloj YA es el del colegio. Traducir a
 * una zona fija sería introducir un desfase para los planteles de Tijuana o
 * Cancún, que no van a UTC-6.
 */
// Reloj de 24 horas, no «01:47 p.m.». Dos razones, las dos de puerta: ocupa
// ancho fijo —«9:05 a.m.» y «11:05 a.m.» no miden lo mismo y la columna de
// horas baila— y no hay forma de confundir la entrada de las siete con una
// salida de las siete de la tarde cuando se lee de lejos y con prisa.
const HORA = new Intl.DateTimeFormat('es-MX', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const HORA_CON_SEGUNDOS = new Intl.DateTimeFormat('es-MX', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function horaDe(iso: string, conSegundos = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--';
  return (conSegundos ? HORA_CON_SEGUNDOS : HORA).format(d);
}

/** «hace 3 minutos», «hace 2 días». Para que 4,619 minutos signifique algo. */
export function haceCuanto(minutos: number | null): string {
  if (minutos === null) return 'nunca';
  if (minutos < 1) return 'hace menos de un minuto';
  if (minutos === 1) return 'hace un minuto';
  if (minutos < 60) return `hace ${minutos} minutos`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return horas === 1 ? 'hace una hora' : `hace ${horas} horas`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'hace un día' : `hace ${dias} días`;
}

/** Quita acentos y mayúsculas para que «jose» encuentre a «José». */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/* ── La región viva ─────────────────────────────────────────────────────── */

/**
 * Lo que oye quien no ve la pantalla.
 *
 * ── Por qué existe una región aparte y no basta la tarjeta ──
 *
 * La caseta se repinta sola cada cinco segundos (`sondeo.ts`). Para quien mira,
 * eso es evidente: el nombre cambia. Para un lector de pantalla, una pantalla
 * que se actualiza sin decirlo no existe — el operador ciego se queda oyendo el
 * primer alumno del día durante seis horas.
 *
 * La tarjeta grande llevaba `aria-live="polite"` puesto encima, y eso hacía más
 * daño que bien por dos razones concretas:
 *
 *  1. **Sin `aria-atomic`, se anuncian los TROZOS que cambian, no la tarjeta.**
 *     A los dos minutos exactos `reciente` se vuelve falso y reescribe solo el
 *     rótulo de arriba: el lector decía «El último que pasó» a secas, sin
 *     nombre, sin nada. Un anuncio que no significa nada enseña a ignorarlos.
 *  2. **Dentro va el reloj con segundos.** Cada anuncio arrastraba
 *     «07:45:03», que no es lo que se necesita saber y alarga cada frase.
 *
 * Así que la tarjeta se queda muda —es la versión para el ojo— y aquí va la
 * versión para el oído: una sola frase, atómica, con lo que de verdad hay que
 * saber. Como React no toca el DOM si el texto sale idéntico, un sondeo que no
 * trae nada nuevo no vuelve a anunciar nada; no hace falta comparar nada a mano.
 *
 * ── Por qué `polite` y no `assertive` ──
 *
 * En la entrada pasan trescientos niños en veinte minutos: uno cada cuatro
 * segundos. `assertive` interrumpe lo que el lector esté diciendo, incluidos
 * los otros anuncios, así que a ese ritmo no se entendería ni una frase
 * completa y el operador no podría ni leer el resto de la pantalla. `polite`
 * encola y espera un hueco, que es exactamente el comportamiento que se quiere
 * para un flujo continuo.
 *
 * Lo que sí es urgente —un lector mudo— tiene su propio aviso arriba, y ese
 * cambia una vez al día, no cada cuatro segundos.
 */
export function AnuncioDeUltimoPaso({
  paso,
  grupo,
}: {
  paso: PasoPorLaPuerta | undefined;
  grupo: string | null;
}) {
  let frase = 'Todavía no ha pasado nadie por los torniquetes.';

  if (paso) {
    const nombre = paso.persona?.nombre ?? paso.personaNombre ?? 'Alguien sin identificar';
    const puerta = paso.puerta?.nombre ?? paso.puertaNombre ?? 'una puerta sin nombre';
    // Sin segundos: aquí se dice qué pasó, no se da la hora oficial.
    frase = `${palabraDelPaso(paso)} ${nombre}${grupo ? `, ${grupo}` : ''}, a las ${horaDe(
      paso.ocurrioEn,
    )} por ${puerta}.`;
  }

  return (
    <SoloLector como="p" role="status" aria-live="polite" aria-atomic="true">
      {frase}
    </SoloLector>
  );
}

/* ── El último que pasó ─────────────────────────────────────────────────── */

/**
 * La tarjeta grande de arriba: quien acaba de cruzar, en tamaño de cartel.
 *
 * Existe separada de la lista porque la pregunta del guardia casi nunca es
 * «¿quiénes han pasado?» sino «¿quién acaba de pasar?». Si eso solo fuera la
 * primera fila de una lista uniforme, habría que buscarlo con la vista cada
 * vez.
 */
export function UltimoPaso({
  paso,
  grupo,
  segundos,
  buscando = false,
}: {
  paso: PasoPorLaPuerta;
  grupo: string | null;
  /** Segundos transcurridos desde el paso, o null si no se sabe. */
  segundos: number | null;
  /** Con una búsqueda activa esto ya no es «el último», es «el suyo». */
  buscando?: boolean;
}) {
  const nombre = paso.persona?.nombre ?? paso.personaNombre ?? 'Sin identificar';
  const puerta = paso.puerta?.nombre ?? paso.puertaNombre ?? 'Puerta sin nombre';
  const reciente = segundos !== null && segundos < 120;
  const colorDelBorde = !paso.exitoso
    ? 'var(--ae-acceso-denegado)'
    : reciente
      ? 'var(--ae-acceso-permitido)'
      : 'var(--ae-borde-fuerte)';

  return (
    // Sin `aria-live`: esta tarjeta es la versión para el ojo. Quien no ve la
    // pantalla oye `<AnuncioDeUltimoPaso>`, que dice lo mismo en una frase
    // entera y sin el reloj de segundos. Ver allí el porqué.
    <Card
      sx={{
        // El borde verde solo cuando de verdad acaba de pasar. Un realce
        // permanente deja de significar nada a los diez minutos.
        // Y rojo si fue un rechazo: un borde verde alrededor de «No pasó» le
        // decía al guardia lo contrario de lo que pasaba.
        // Borde de 1 px + 1 px de sombra por fuera y no `borderWidth: 2`: se ve igual de grueso, pero el texto de la tarjeta
        // arranca en el mismo borde que el de los pases de abajo (con 2 px quedaba a 1 px: capataz `desalineado`).
        borderWidth: 1,
        borderColor: colorDelBorde,
        boxShadow: `0 0 0 1px ${colorDelBorde}`,
        bgcolor: 'var(--ae-superficie)',
      }}
    >
      <CardContent>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={{ xs: 2, sm: 3 }}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
        >
          <Iniciales nombre={nombre} tamano={96} sx={{ flexShrink: 0 }} />

          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              variant="overline"
              component="p"
              sx={{ color: 'var(--ae-texto-suave)', lineHeight: 1.4 }}
            >
              {reciente ? 'Acaba de pasar' : buscando ? 'Su último paso' : 'El último que pasó'}
            </Typography>
            {/**
             * El nombre manda, y hasta ahora no mandaba.
             *
             * Con `variant="h2"` a secas esto medía 28 px, menos que el reloj
             * de al lado (36 px): la pantalla contestaba «a qué hora» más alto
             * que «quién», al revés de lo que pregunta el guardia. Y a metro y
             * medio de un monitor, 28 px es letra de leer sentado.
             *
             * `--ae-texto-caseta` existe justo para esto —lo dice su comentario
             * en `tokens.base.css`— y no lo usaba nadie: el token estaba
             * declarado y muerto. Sube por tramos para no desbordar en 375 px,
             * que es donde la misma pantalla se abre desde un teléfono.
             */}
            <Typography
              variant="h2"
              component="p"
              sx={{
                wordBreak: 'break-word',
                lineHeight: 'var(--ae-interlinea-apretada)',
                fontSize: {
                  xs: 'var(--ae-texto-3xl)',
                  md: 'var(--ae-texto-4xl)',
                  // A 1366 px, con el menú abierto, el tamaño de caseta partía el nombre en tres renglones.
                  xl: 'var(--ae-texto-caseta)',
                },
              }}
            >
              {nombre}
            </Typography>
            <Stack
              direction="row"
              spacing={1}
              sx={{ mt: 1, flexWrap: 'wrap', gap: 1, alignItems: 'center' }}
            >
              {grupo && <Chip label={grupo} size="small" variant="outlined" />}
              <Stack
                direction="row"
                spacing={0.5}
                alignItems="center"
                sx={{ color: 'var(--ae-texto-suave)', fontSize: 'var(--ae-texto-base)' }}
              >
                <IconoSentido sentido={paso.puerta?.sentido} />
                <Typography component="span" sx={{ fontSize: 'inherit', color: 'inherit' }}>
                  {puerta}
                </Typography>
              </Stack>
            </Stack>
          </Box>

          <Stack
            spacing={1}
            alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
            sx={{ flexShrink: 0 }}
          >
            <Typography
              className="ae-cifras"
              component="p"
              sx={{ fontSize: 'var(--ae-texto-3xl)', fontWeight: 700, lineHeight: 1 }}
            >
              {horaDe(paso.ocurrioEn, true)}
            </Typography>
            <EtiquetaAcceso
              estado={paso.exitoso ? 'permitido' : 'denegado'}
              texto={palabraDelPaso(paso)}
              tamano="grande"
            />
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

/* ── Una fila de la lista ───────────────────────────────────────────────── */

export function FilaPaso({ paso, grupo }: { paso: PasoPorLaPuerta; grupo: string | null }) {
  const nombre = paso.persona?.nombre ?? paso.personaNombre ?? 'Sin identificar';
  const puerta = paso.puerta?.nombre ?? paso.puertaNombre ?? 'Puerta sin nombre';

  return (
    <Card component="li" sx={{ listStyle: 'none' }}>
      <CardContent sx={{ py: 1.5 }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <Iniciales nombre={nombre} tamano={56} sx={{ flexShrink: 0 }} />

          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              variant="h5"
              component="p"
              sx={{ wordBreak: 'break-word', lineHeight: 1.2 }}
            >
              {nombre}
            </Typography>
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{ flexWrap: 'wrap', gap: 0.5, color: 'var(--ae-texto-suave)' }}
            >
              {grupo && (
                <Typography component="span" variant="body2" sx={{ fontWeight: 700 }}>
                  {grupo}
                </Typography>
              )}
              {/* `flex-start`: en un teléfono el nombre de la puerta baja a tres renglones y el icono quedaba a la mitad. */}
              <Stack
                direction="row"
                spacing={0.5}
                alignItems="flex-start"
                sx={{ fontSize: 'var(--ae-texto-sm)' }}
              >
                <IconoSentido sentido={paso.puerta?.sentido} />
                <Typography component="span" variant="body2" sx={{ color: 'inherit' }}>
                  {puerta}
                </Typography>
              </Stack>
            </Stack>
          </Box>

          <Stack spacing={0.75} alignItems="flex-end" sx={{ flexShrink: 0 }}>
            <Typography
              className="ae-cifras"
              component="p"
              // A todo el ancho de la columna y pegada a la derecha: la hora y el texto de la etiqueta (que según la palabra
              // —«Entró», «No pasó»— empieza en otro sitio) no se quedan a 1 px una de otra (capataz `desalineado`: 898 y 899).
              sx={{ fontSize: 'var(--ae-texto-xl)', fontWeight: 700, lineHeight: 1, alignSelf: 'stretch', textAlign: 'right' }}
            >
              {horaDe(paso.ocurrioEn)}
            </Typography>
            <EtiquetaAcceso
              estado={paso.exitoso ? 'permitido' : 'denegado'}
              texto={palabraDelPaso(paso)}
              tamano="quiosco"
            />
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}

/* ── Alumno del padrón que todavía no ha pasado ─────────────────────────── */

/**
 * La otra mitad de la búsqueda.
 *
 * Buscar a un alumno y no encontrar nada es ambiguo: ¿no ha llegado, o lo
 * estoy escribiendo mal? Con el padrón cargado se puede responder la pregunta
 * de verdad, que es lo único que el guardia quería saber.
 */
export function FilaSinPaso({ nombre, grupo }: { nombre: string; grupo: string | null }) {
  return (
    <Card component="li" sx={{ listStyle: 'none', bgcolor: 'var(--ae-superficie-hundida)' }}>
      <CardContent sx={{ py: 1.5 }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <Iniciales nombre={nombre} tamano={56} sx={{ flexShrink: 0, opacity: 0.55 }} />
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography variant="h5" component="p" sx={{ wordBreak: 'break-word' }}>
              {nombre}
            </Typography>
            {grupo && (
              <Typography variant="body2" sx={{ fontWeight: 700, color: 'var(--ae-texto-suave)' }}>
                {grupo}
              </Typography>
            )}
          </Box>
          <Typography
            variant="body2"
            sx={{ color: 'var(--ae-texto-suave)', textAlign: 'right', flexShrink: 0 }}
          >
            Sin pasos
            <br />
            en la lista
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
}

/* ── Estado de un lector ────────────────────────────────────────────────── */

/**
 * Qué se enseña de cada torniquete.
 *
 * La trampa que resuelve: **un lector muerto y un día sin faltas se ven igual**
 * en el reporte de asistencia, y el único que puede avisar a tiempo es quien
 * está en la puerta.
 *
 * Y la trampa de la trampa: el torniquete de salida sale silencioso todas las
 * mañanas, porque legítimamente nadie sale hasta la hora de salida. Pintarlo
 * como avería enseñaría al guardia a ignorar el aviso justo el día que el
 * aviso sea de verdad. Por eso el silencio de una puerta de salida se cuenta
 * distinto, y el `motivo` que manda el servidor se enseña tal cual: está
 * escrito para leerse y ya distingue el silencio sospechoso del normal.
 */
export interface LectorEnPantalla extends SaludPuerta {
  sentido: SentidoPaso | null;
  /** Silencio de una puerta de salida antes de la hora de salida: es normal. */
  silencioEsperado: boolean;
}

export function TarjetaLector({
  lector,
  puedeAbrir,
  abriendo,
  onAbrir,
}: {
  lector: LectorEnPantalla;
  puedeAbrir: boolean;
  abriendo: boolean;
  onAbrir: (puertaId: string, nombre: string) => void;
}) {
  const problema = lector.estado !== 'ACTIVA' && !lector.silencioEsperado;

  return (
    <Card
      component="li"
      sx={{
        listStyle: 'none',
        borderColor: problema ? 'var(--ae-aviso)' : 'var(--ae-borde)',
        // 1 px de borde + 1 px de sombra por fuera cuando hay problema, y no `borderWidth: 2`: se ve igual de grueso pero el
        // texto arranca en el mismo borde que el de las demás tarjetas (capataz `desalineado`).
        borderWidth: 1,
        ...(problema ? { boxShadow: '0 0 0 1px var(--ae-aviso)' } : null),
      }}
    >
      <CardContent sx={{ py: 1.5 }}>
        <Stack spacing={1.25}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Typography
              variant="h6"
              component="p"
              sx={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}
            >
              {lector.nombre}
            </Typography>
            {lector.estado === 'ACTIVA' ? (
              <EtiquetaAcceso estado="permitido" texto="Registrando pasos" tamano="quiosco" />
            ) : lector.estado === 'SIN_DATOS' ? (
              <EtiquetaAcceso estado="silencioso" texto="Todavía sin pasos" tamano="quiosco" />
            ) : (
              <EtiquetaAcceso
                estado="silencioso"
                texto={lector.silencioEsperado ? 'En calma' : 'Lleva rato callado'}
                tamano="quiosco"
              />
            )}
          </Stack>

          <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
            {lector.silencioEsperado && (
              <Box component="strong" sx={{ display: 'block', color: 'var(--ae-texto)' }}>
                Es la puerta de salida: hasta la hora de salida no registra a nadie, así que este
                silencio suele ser normal.
              </Box>
            )}
            {lector.motivo}
          </Typography>

          <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)', flex: 1 }}>
              Último paso {haceCuanto(lector.minutosSinEventos)}
            </Typography>
            {puedeAbrir && (
              <Button
                size="small"
                variant="outlined"
                startIcon={<DoorIcon />}
                disabled={abriendo}
                onClick={() => onAbrir(lector.puertaId, lector.nombre)}
              >
                Abrir
              </Button>
            )}
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
}
