'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Card,
  CardContent,
  Chip,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DoorFrontOutlinedIcon from '@mui/icons-material/DoorFrontOutlined';
import type { SaludPuerta, SentidoPaso, SitioConPuertas } from '@escuela/dominio';

import { EstadoVacio, EtiquetaAcceso, useAviso, useConfirmar } from '../../../components/ui';
import { enrolamientoFacial } from '../../../lib/api';

/**
 * El inventario de sitios y puertas, y la salud de los lectores.
 *
 * ── Por qué esto NO es una tabla ──
 *
 * Lo dice el propio primitivo en `components/ui/tabla.tsx`: «Cuándo NO usarla:
 * cuando cada fila es una ficha con acciones distintas (las puertas del panel
 * de acceso, por ejemplo)». Aquí hay seis puertas, cada una con un desplegable
 * propio, y el trabajo no es comparar filas sino tocar una. Las tarjetas
 * aciertan. Los doscientos alumnos de arriba son el caso contrario y por eso
 * sí van en tabla.
 *
 * ── El sentido de la puerta ──
 *
 * Hik-Connect no reporta si un torniquete es de entrada o de salida: es una
 * decisión del colegio que se guarda solo aquí. Y no es cosmética —de ella
 * depende que la asistencia sepa distinguir una entrada de una salida—, así
 * que una puerta en «desconocido» es una avería silenciosa, no un campo por
 * rellenar.
 */

const SENTIDOS: Array<{ valor: SentidoPaso; etiqueta: string }> = [
  { valor: 'ENTRADA', etiqueta: 'Entrada' },
  { valor: 'SALIDA', etiqueta: 'Salida' },
];

/** «4865 min» no le dice nada a nadie: minutos, horas o días, lo que se lea de un vistazo. */
function haceCuanto(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) return `${Math.round(minutos / 60)} h`;
  const dias = Math.round(minutos / 1440);
  return dias === 1 ? '1 día' : `${dias} días`;
}

export function LectoresEnSilencio({ salud }: { salud: SaludPuerta[] }) {
  const mudos = salud.filter((p) => p.estado !== 'ACTIVA');
  if (mudos.length === 0) return null;

  return (
    <Alert severity="error" role="alert">
      {/* Corto a propósito: el «revísala antes de dar la asistencia por buena» ya viene en el motivo de cada lector. */}
      <AlertTitle>Hay lectores en silencio</AlertTitle>
      <Stack spacing={0.5}>
        {mudos.map((p) => (
          <Stack
            key={p.puertaId}
            direction="row"
            spacing={1}
            alignItems="center"
            sx={{ flexWrap: 'wrap', gap: 0.5 }}
          >
            <EtiquetaAcceso estado="silencioso" texto={p.nombre} />
            {/* `motivo` viene escrito para leerse tal cual y distingue el
                silencio sospechoso del normal. Sustituirlo por un texto propio
                es lo que convierte la alerta en ruido. */}
            <Typography variant="body2">{p.motivo}</Typography>
          </Stack>
        ))}
      </Stack>
    </Alert>
  );
}

export function InventarioDePuertas({
  sitios,
  salud,
  puedeConfigurar,
  onCambio,
  accionSincronizar,
}: {
  sitios: SitioConPuertas[];
  salud: SaludPuerta[];
  puedeConfigurar: boolean;
  /** Para que la pantalla actualice su copia sin volver a pedir el inventario. */
  onCambio: (puertaId: string, sentido: SentidoPaso) => void;
  accionSincronizar?: React.ReactNode;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();
  /**
   * Qué puerta se está guardando ahora mismo. Un `string | null`, no un
   * booleano: con el booleano de antes, tocar el sentido de una puerta
   * deshabilitaba los desplegables de las otras cinco y los botones de toda la
   * pantalla, incluida la lista de alumnos.
   */
  const [guardando, setGuardando] = React.useState<string | null>(null);

  const saludDe = React.useMemo(() => {
    const m = new Map<string, SaludPuerta>();
    for (const s of salud) m.set(s.puertaId, s);
    return m;
  }, [salud]);

  /**
   * Cambiar el sentido de una puerta **que ya lo tenía** se confirma. Ponérselo
   * por primera vez, no.
   *
   * De este campo depende que la asistencia distinga una entrada de una salida.
   * Girar el sentido de un torniquete no rompe nada visible: los pases siguen
   * llegando, la pantalla sigue verde, y lo que se corrompe es la asistencia
   * —el niño que llegó figura saliendo— hasta que alguien lo note. Un fallo
   * silencioso es exactamente el caso que merece una confirmación.
   *
   * Pero solo al CAMBIAR. Rellenar las seis puertas de un plantel recién
   * instalado es configuración, y ahí seis diálogos seguidos son fricción sin
   * nada que proteger: donde no había dato no hay dato que corromper. Por eso
   * la condición es `yaTenia`, no «esta pantalla escribe».
   */
  async function fijar(puertaId: string, sentido: SentidoPaso, anterior: SentidoPaso | null) {
    if (sentido !== 'ENTRADA' && sentido !== 'SALIDA') return;
    if (sentido === anterior) return;

    if (anterior === 'ENTRADA' || anterior === 'SALIDA') {
      const nombreDe = (s: SentidoPaso) => (s === 'ENTRADA' ? 'entrada' : 'salida');
      const r = await confirmar({
        titulo: `¿Cambiar esta puerta de ${nombreDe(anterior)} a ${nombreDe(sentido)}?`,
        descripcion: `A partir de ahora la asistencia contará cada paso por esta puerta como una ${nombreDe(sentido)}. Los marcajes que ya están registrados no se tocan.`,
        advertencia:
          'Si el sentido queda al revés, la pantalla no da ningún error: los alumnos siguen pasando y la asistencia se llena de datos equivocados sin que nada avise. Cámbialo solo si estás seguro de por dónde entra la gente en esta puerta.',
        destructivo: true,
        textoConfirmar: `Sí, es una puerta de ${nombreDe(sentido)}`,
      });
      if (!r.confirmado) return;
    }

    setGuardando(puertaId);
    try {
      const actualizada = await enrolamientoFacial.fijarSentido(puertaId, sentido);
      onCambio(puertaId, actualizada.sentido ?? sentido);
      aviso.exito(`Marcada como puerta de ${sentido === 'ENTRADA' ? 'entrada' : 'salida'}.`);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(null);
    }
  }

  if (sitios.length === 0) {
    return (
      <EstadoVacio
        icono={<DoorFrontOutlinedIcon />}
        titulo="Sin inventario de puertas"
        descripcion="Los sitios y las puertas se copian desde Hik-Connect. Hasta que se sincronicen, esta pantalla no sabe qué torniquetes existen ni cuál es de entrada."
        accion={accionSincronizar}
      />
    );
  }

  return (
    <Stack spacing={2}>
      {sitios.map((s) => (
        <Card key={s.id}>
          <CardContent>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
              <Typography variant="h6" component="h3">
                {s.nombre}
              </Typography>
              <Chip
                size="small"
                label={
                  s.puertas.length === 1 ? '1 puerta' : `${s.puertas.length} puertas`
                }
              />
            </Stack>

            {s.puertas.length === 0 ? (
              <EstadoVacio
                enTarjeta={false}
                icono={<DoorFrontOutlinedIcon />}
                titulo="Este sitio no tiene puertas"
                descripcion="Las puertas se copian desde Hik-Connect. Si el sitio existe pero llega sin ninguna, es que allí todavía no hay ningún lector dado de alta."
              />
            ) : (
              <Stack spacing={1.5}>
                {s.puertas.map((p) => {
                  const estado = saludDe.get(p.id);
                  const desconocido = p.sentido !== 'ENTRADA' && p.sentido !== 'SALIDA';
                  return (
                    <Stack
                      key={p.id}
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={1.5}
                      alignItems={{ sm: 'center' }}
                    >
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2">{p.nombre}</Typography>
                        <Stack
                          direction="row"
                          spacing={1}
                          alignItems="center"
                          sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.25 }}
                        >
                          {estado && estado.estado !== 'ACTIVA' && (
                            <EtiquetaAcceso
                              estado="silencioso"
                              texto={
                                estado.estado === 'SIN_DATOS'
                                  ? 'Nunca ha visto pasar a nadie'
                                  : estado.minutosSinEventos === null
                                    ? 'Lleva rato en silencio'
                                    : `Último paso hace ${haceCuanto(estado.minutosSinEventos)}`
                              }
                            />
                          )}
                          {desconocido && (
                            <Typography
                              variant="caption"
                              sx={{ color: 'var(--ae-aviso)', fontWeight: 700 }}
                            >
                              Sin sentido definido: la asistencia no sabrá si es entrada o
                              salida.
                            </Typography>
                          )}
                        </Stack>
                      </Box>

                      <TextField
                        select
                        size="small"
                        label="Sentido"
                        // `fullWidth: false`: el tema pone todos los campos a todo lo ancho y, en una fila, este se comía
                        // la columna del nombre de la puerta (una palabra por renglón, encimada con el desplegable).
                        fullWidth={false}
                        sx={{ width: { xs: '100%', sm: 200 }, flexShrink: 0 }}
                        SelectProps={{
                          displayEmpty: true,
                          // Con seis puertas en el sitio hay seis desplegables
                          // rotulados «Sentido» y nada más: un lector de
                          // pantalla los lee todos iguales y no dice de cuál
                          // es cada uno. El nombre de la puerta está al lado,
                          // pero solo para quien lo ve.
                          'aria-label': `Sentido de ${p.nombre}`,
                        }}
                        InputLabelProps={{ shrink: true }}
                        value={desconocido ? '' : p.sentido}
                        disabled={!puedeConfigurar || guardando === p.id}
                        onChange={(e) =>
                          void fijar(
                            p.id,
                            e.target.value as SentidoPaso,
                            desconocido ? null : p.sentido,
                          )
                        }
                      >
                        <MenuItem value="" disabled>
                          Sin definir
                        </MenuItem>
                        {SENTIDOS.map((x) => (
                          <MenuItem key={x.valor} value={x.valor}>
                            {x.etiqueta}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Stack>
                  );
                })}
              </Stack>
            )}
          </CardContent>
        </Card>
      ))}
    </Stack>
  );
}
