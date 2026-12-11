'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Divider,
  FormControlLabel,
  LinearProgress,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import HistoryToggleOffIcon from '@mui/icons-material/HistoryToggleOff';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import SearchIcon from '@mui/icons-material/Search';
import type { ResumenDeJornada } from '@escuela/dominio';

import {
  MAX_DIAS_RECLASIFICACION,
  LIMITE_RECLASIFICACION,
  jornadaEscolar,
  type ResultadoReclasificacion,
} from '../../../../lib/api';
import { useAviso, useConfirmar } from '../../../../components/ui';
import { correrDias, fechaEscolarDeHoy, fechaLarga } from '../../../../lib/reloj';
import { diasDelRango, enTandas } from '../../_piezas/jornada';

/**
 * Reclasificar el histórico: la parte peligrosa de esta pantalla.
 *
 * ── Qué hace de verdad ──
 *
 * Reescribe el veredicto de puntualidad de meses de marcajes con la jornada
 * que hay puesta HOY. No es una consulta: es una escritura sobre el expediente
 * de doscientos niños. Por eso el flujo tiene tres pasos y no uno —contar,
 * confirmar, aplicar— y por eso el deshacer está a la vista.
 *
 * ── Por qué hay un botón «contar» separado ──
 *
 * Porque **la API no tiene simulacro**: `POST reclasificar` escribe, no hay
 * `dryRun`. La única forma honesta de decir cuántos marcajes se van a tocar
 * antes de tocarlos es sumar `GET /jornada/resumen` día por día, y eso son
 * hasta 92 peticiones. Hacerlas solas al abrir la pantalla, para una operación
 * que casi nadie va a ejecutar, sería cobrarle ese precio a todo el mundo. Se
 * piden cuando alguien de verdad va a reclasificar.
 *
 * Es también la petición pendiente más clara para el servidor: un
 * `POST reclasificar` con `simular: true` que devuelva las mismas cuentas sin
 * escribir dejaría estas 92 llamadas en una.
 *
 * ── Y la trampa del deshacer ──
 *
 * `deshacer` **no es el inverso de reclasificar**. El servidor pone a `null`
 * todo el rango (`limpiar()` en `jornada.service.ts`), incluidos los marcajes
 * que ya venían clasificados de antes: es un «volver a cero», no un «volver a
 * como estaba». Quien lo pulse tiene que haberlo leído con esas palabras, y
 * por eso está escrito así en el diálogo y no como «se puede deshacer».
 */

/** Rango por omisión: el mes en curso hacia atrás. Un periodo, no la historia. */
const DIAS_POR_OMISION = 30;

/** Peticiones simultáneas del recuento. Seis es lo que da el navegador por origen. */
const ANCHO_CONTEO = 6;

interface Conteo {
  desde: string;
  hasta: string;
  dias: number;
  diasConDatos: number;
  total: number;
  sinClasificar: number;
  yaClasificados: number;
  retardos: number;
  /** El rango pedido era más largo que el tope y se recortó. */
  recortado: boolean;
}

const numero = (n: number) => new Intl.NumberFormat('es-MX').format(n);

function sumar(resumenes: readonly ResumenDeJornada[], desde: string, hasta: string, recortado: boolean): Conteo {
  let total = 0;
  let sinClasificar = 0;
  let retardos = 0;
  let diasConDatos = 0;

  for (const r of resumenes) {
    const delDia = r.entradas + r.retardos + r.salidas + r.ninguna + r.sinClasificar;
    total += delDia;
    sinClasificar += r.sinClasificar;
    retardos += r.retardos;
    if (delDia > 0) diasConDatos++;
  }

  return {
    desde,
    hasta,
    dias: resumenes.length,
    diasConDatos,
    total,
    sinClasificar,
    yaClasificados: total - sinClasificar,
    retardos,
    recortado,
  };
}

export function PanelReclasificar({
  tenantId,
  onCambio,
}: {
  tenantId: string;
  /** Para que la pantalla recargue lo que dependa del histórico. */
  onCambio: () => void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const hoy = fechaEscolarDeHoy();
  const [desde, setDesde] = React.useState(() => correrDias(hoy, -(DIAS_POR_OMISION - 1)));
  const [hasta, setHasta] = React.useState(hoy);
  const [soloSinClasificar, setSoloSinClasificar] = React.useState(true);

  const [conteo, setConteo] = React.useState<Conteo | null>(null);
  const [contando, setContando] = React.useState(false);
  const [avance, setAvance] = React.useState(0);
  const [trabajando, setTrabajando] = React.useState(false);
  const [resultado, setResultado] = React.useState<ResultadoReclasificacion | null>(null);

  const invertido = hasta < desde;
  const dias = invertido ? [] : diasDelRango(desde, hasta, MAX_DIAS_RECLASIFICACION + 1);
  const demasiadosDias = dias.length > MAX_DIAS_RECLASIFICACION;

  // El recuento caduca en cuanto se toca el rango o el alcance: enseñar «3.410
  // marcajes» junto a unas fechas que ya no son las que se contaron es
  // exactamente la clase de número que hace que alguien confirme a ciegas.
  React.useEffect(() => {
    setConteo(null);
    setResultado(null);
  }, [desde, hasta, soloSinClasificar]);

  const aTocar = conteo ? (soloSinClasificar ? conteo.sinClasificar : conteo.total) : 0;

  async function contar() {
    setContando(true);
    setAvance(0);
    try {
      const delRango = diasDelRango(desde, hasta, MAX_DIAS_RECLASIFICACION);
      const resumenes = await enTandas(
        delRango,
        ANCHO_CONTEO,
        (dia) => jornadaEscolar.resumen(tenantId, dia),
        setAvance,
      );
      setConteo(sumar(resumenes, desde, hasta, demasiadosDias));
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setContando(false);
    }
  }

  async function reclasificar() {
    if (!conteo) return;

    const r = await confirmar({
      titulo: soloSinClasificar
        ? `¿Clasificar ${numero(aTocar)} marcajes sin veredicto?`
        : `¿Reescribir el veredicto de ${numero(aTocar)} marcajes?`,
      descripcion: (
        <>
          Del {fechaLarga(conteo.desde)} al {fechaLarga(conteo.hasta)}: {numero(conteo.diasConDatos)}{' '}
          días con pasos y {numero(conteo.total)} marcajes en total.{' '}
          {soloSinClasificar ? (
            <>
              Se tocan solo los {numero(conteo.sinClasificar)} que no tienen veredicto. Los{' '}
              {numero(conteo.yaClasificados)} ya clasificados se quedan como están.
            </>
          ) : (
            <>
              Se revisan los {numero(conteo.total)} y se reescriben los que no coincidan con la
              jornada de hoy. Los {numero(conteo.retardos)} retardos que hay ahora en el rango
              pueden dejar de serlo, o multiplicarse.
            </>
          )}
        </>
      ),
      advertencia: (
        <>
          Se aplica la jornada que está puesta <strong>hoy</strong>, no la que regía aquel día.
          Cambia la puntualidad del expediente de los alumnos y queda registrado en la bitácora con
          tu usuario. Se puede deshacer, pero deshacer deja el rango entero{' '}
          <strong>sin clasificar</strong>: no devuelve los veredictos anteriores.
        </>
      ),
      destructivo: true,
      textoConfirmar: 'Reclasificar',
    });
    if (!r.confirmado) return;

    setTrabajando(true);
    try {
      const res = await jornadaEscolar.reclasificar(tenantId, {
        desde,
        hasta,
        soloSinClasificar,
      });
      setResultado(res);
      const movidos = Object.values(res.cambiados).reduce((n, v) => n + (v ?? 0), 0);
      if (movidos === 0) {
        aviso.info(
          `Se revisaron ${numero(res.evaluados)} marcajes y ninguno cambió: ya coincidían con la jornada de hoy.`,
        );
      } else {
        aviso.exito(`Cambiaron de veredicto ${numero(movidos)} marcajes.`);
      }
      if (res.truncado) {
        aviso.aviso(
          `Se llenó el tope de ${numero(LIMITE_RECLASIFICACION)} marcajes por llamada: queda rango sin reclasificar. Vuelve a pulsar o parte el periodo en dos.`,
        );
      }
      await contar();
      onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setTrabajando(false);
    }
  }

  /**
   * El rango llega por parámetro y no se lee del estado, y es una decisión de
   * seguridad, no de estilo.
   *
   * Hay dos deshacer en pantalla: el de «lo que acabo de hacer», que va atado
   * a las fechas exactas que devolvió el servidor, y el de «este periodo», que
   * usa las de los campos. Si los dos leyeran los campos, bastaría con que
   * alguien reclasificara septiembre, tocara luego el selector para mirar otra
   * cosa y pulsara deshacer para borrar el veredicto de un rango mucho mayor
   * del que creía estar deshaciendo.
   */
  async function deshacer(rango: { desde: string; hasta: string }) {
    const { desde, hasta } = rango;
    const r = await confirmar({
      titulo: '¿Dejar el rango entero sin clasificar?',
      descripcion: (
        <>
          Del {fechaLarga(desde)} al {fechaLarga(hasta)}. Después de esto, la asistencia de esos
          días no dirá quién llegó tarde: dirá que no se sabe.
        </>
      ),
      advertencia: (
        <>
          Esto <strong>no devuelve los veredictos anteriores</strong>. Borra el de todos los
          marcajes del rango, incluidos los que ya estaban clasificados antes de reclasificar. Para
          volver a tenerlos hay que reclasificar otra vez.
        </>
      ),
      destructivo: true,
      textoConfirmar: 'Dejar sin clasificar',
    });
    if (!r.confirmado) return;

    setTrabajando(true);
    try {
      const res = await jornadaEscolar.deshacer(tenantId, { desde, hasta });
      setResultado(null);
      aviso.exito(`${numero(res.limpiados)} marcajes quedaron sin clasificar.`);
      await contar();
      onCambio();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={2.5}>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
            }}
          >
            <TextField
              type="date"
              size="small"
              label="Desde"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
              InputLabelProps={{ shrink: true }}
              error={invertido}
              fullWidth
            />
            <TextField
              type="date"
              size="small"
              label="Hasta (incluido)"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
              InputLabelProps={{ shrink: true }}
              error={invertido}
              helperText={invertido ? '«Hasta» no puede ser anterior a «desde».' : undefined}
              fullWidth
            />
          </Box>

          <FormControlLabel
            control={
              <Switch
                checked={!soloSinClasificar}
                onChange={(e) => setSoloSinClasificar(!e.target.checked)}
              />
            }
            label={
              <Stack>
                <Typography variant="body2">
                  Pisar también los marcajes que ya tienen veredicto
                </Typography>
                <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                  {soloSinClasificar
                    ? 'Apagado: solo se rellenan los huecos. Nada de lo ya decidido cambia.'
                    : 'Encendido: se vuelve a juzgar todo el rango con la jornada de hoy. Un alumno que constaba puntual puede pasar a retardo.'}
                </Typography>
              </Stack>
            }
          />

          {demasiadosDias && (
            <Alert severity="info">
              El rango pasa de {MAX_DIAS_RECLASIFICACION} días. Se contarán y reclasificarán los{' '}
              {MAX_DIAS_RECLASIFICACION} primeros desde el {fechaLarga(desde)}; para el resto,
              repite con el periodo siguiente.
            </Alert>
          )}

          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            spacing={1}
            sx={{ flexWrap: 'wrap', gap: 1, '& .MuiButton-root': { width: { xs: '100%', sm: 'auto' } } }}
          >
            <Button
              variant="outlined"
              startIcon={<SearchIcon />}
              onClick={() => void contar()}
              disabled={invertido || contando || trabajando}
            >
              {contando ? `Contando… ${avance} de ${dias.length}` : 'Contar qué se tocaría'}
            </Button>
            <Button
              variant="contained"
              color="warning"
              startIcon={<HistoryToggleOffIcon />}
              onClick={() => void reclasificar()}
              disabled={!conteo || aTocar === 0 || contando || trabajando}
            >
              {trabajando ? 'Trabajando…' : 'Reclasificar'}
            </Button>
            <Button
              color="error"
              startIcon={<RestartAltIcon />}
              onClick={() => void deshacer({ desde, hasta })}
              disabled={invertido || contando || trabajando}
            >
              Dejar este periodo sin clasificar
            </Button>
          </Stack>

          {contando && (
            <LinearProgress
              variant="determinate"
              value={dias.length === 0 ? 0 : (avance / dias.length) * 100}
              aria-label="Avance del recuento"
            />
          )}

          {/* El recuento, que es la condición para poder pulsar el botón de
              verdad. Sin esto la pantalla pediría confirmar una cifra que
              nadie ha visto. */}
          {conteo && !contando && (
            <Alert severity={aTocar === 0 ? 'success' : 'info'}>
              <AlertTitle>
                {aTocar === 0
                  ? 'No hay nada que reclasificar en ese rango'
                  : soloSinClasificar
                    ? `Se tocarían ${numero(conteo.sinClasificar)} marcajes`
                    : `Se revisarían ${numero(conteo.total)} marcajes`}
              </AlertTitle>
              {numero(conteo.diasConDatos)} de {numero(conteo.dias)} días tienen pasos, con{' '}
              {numero(conteo.total)} marcajes en total: {numero(conteo.yaClasificados)} ya
              clasificados —{numero(conteo.retardos)} de ellos retardos— y{' '}
              {numero(conteo.sinClasificar)} sin veredicto.
              {!soloSinClasificar && aTocar > 0 && (
                <>
                  {' '}
                  De los revisados solo se reescriben los que no coincidan con la jornada de hoy;
                  cuántos son se sabe al terminar.
                </>
              )}
              {conteo.total > LIMITE_RECLASIFICACION && (
                <>
                  {' '}
                  Son más de {numero(LIMITE_RECLASIFICACION)}, el tope por llamada: harán falta
                  varias pasadas.
                </>
              )}
            </Alert>
          )}

          {resultado && (
            <>
              <Divider />
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                  Lo que acaba de pasar
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Se miraron {numero(resultado.evaluados)} marcajes del {fechaLarga(resultado.desde)}{' '}
                  al {fechaLarga(resultado.hasta)}. {numero(resultado.sinCambio)} ya coincidían y no
                  se tocaron.{' '}
                  {Object.keys(resultado.cambiados).length === 0
                    ? 'Ninguno cambió de veredicto.'
                    : `Cambiaron: ${Object.entries(resultado.cambiados)
                        .map(([veredicto, n]) => `${numero(n ?? 0)} a ${veredicto.toLowerCase()}`)
                        .join(', ')}.`}
                  {resultado.truncado && ' Se llenó el tope: queda rango por reclasificar.'}
                </Typography>
                {/* El deshacer que de verdad se busca después de reclasificar:
                    atado a las fechas que devolvió el servidor, no a lo que
                    haya ahora mismo en los campos de arriba. */}
                <Button
                  size="small"
                  color="error"
                  startIcon={<RestartAltIcon />}
                  sx={{ mt: 1 }}
                  disabled={trabajando || contando}
                  onClick={() =>
                    void deshacer({ desde: resultado.desde, hasta: resultado.hasta })
                  }
                >
                  Deshacer esto
                </Button>
              </Box>
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
