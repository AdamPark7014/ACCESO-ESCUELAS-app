'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutlineOutlined';
import HealingIcon from '@mui/icons-material/HealingOutlined';
import PhoneIcon from '@mui/icons-material/PhoneOutlined';

import { Cargando, EstadoError, EstadoVacio, Seccion, useAviso, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { ErrorApi, esProhibido, fichaMedica, type FichaMedica } from '../../../lib/api';
import { fechaMedia } from '../../../lib/reloj';
import {
  borradorDesde,
  entradaDesde,
  estaVacia,
  fraseDeAlerta,
  GRAVEDAD_LEGIBLE,
  motivoNoEdita,
  telefonoLegible,
  TIPOS_SANGRE,
  type Borrador,
} from './ficha-medica';

export type EstadoFicha =
  | { tipo: 'cargando' }
  | { tipo: 'listo'; ficha: FichaMedica }
  | { tipo: 'error'; error: unknown }
  | { tipo: 'vedado' };

export interface FichaDelExpediente {
  estado: EstadoFicha;
  recargar: () => void;
  poner: (f: FichaMedica) => void;
}

/**
 * La ficha se pide aparte del expediente a propósito: es otra lectura
 * auditada, y si falla el resto del expediente sigue en pie. Vive en un hook
 * porque la usan dos sitios: la alerta junto al nombre (lo que se ve de un
 * vistazo, sin mover la página al llegar) y la sección completa.
 */
export function useFichaMedica(alumnoId: string): FichaDelExpediente {
  const usuario = useUsuario();
  const permisos = usePermisos();
  const tenantId = usuario?.tenantId ?? '';
  const [estado, setEstado] = React.useState<EstadoFicha>({ tipo: 'cargando' });
  const [intento, setIntento] = React.useState(0);

  React.useEffect(() => {
    if (!tenantId || !permisos.puedeVerFichaMedica) return;
    let vivo = true;
    setEstado({ tipo: 'cargando' });
    fichaMedica.leer(tenantId, alumnoId).then(
      (ficha) => vivo && setEstado({ tipo: 'listo', ficha }),
      (error) => vivo && setEstado(esProhibido(error) ? { tipo: 'vedado' } : { tipo: 'error', error }),
    );
    return () => {
      vivo = false;
    };
  }, [tenantId, alumnoId, permisos.puedeVerFichaMedica, intento]);

  return {
    estado: permisos.puedeVerFichaMedica ? estado : { tipo: 'vedado' },
    recargar: () => setIntento((n) => n + 1),
    poner: (ficha) => setEstado({ tipo: 'listo', ficha }),
  };
}

/** La alerta que va junto al nombre del alumno: solo si hay algo grave. */
export function ChipAlertaMedica({ ficha }: { ficha: FichaDelExpediente }) {
  if (ficha.estado.tipo !== 'listo') return null;
  const alerta = fraseDeAlerta(ficha.estado.ficha);
  if (!alerta) return null;
  return (
    <Chip
      size="small"
      color="error"
      icon={<HealingIcon />}
      label={alerta.replace(/\.$/, '')}
      component="a"
      href="#salud"
      clickable
      sx={{ maxWidth: '100%', height: 'auto', minHeight: 44, '& .MuiChip-label': { whiteSpace: 'normal', py: 0.5 } }}
    />
  );
}

export function BloqueFichaMedica({
  ficha: datos,
  nombrePila,
}: {
  ficha: FichaDelExpediente;
  nombrePila: string;
}) {
  const usuario = useUsuario();
  const tenantId = usuario?.tenantId ?? '';
  const [editando, setEditando] = React.useState(false);
  const { estado } = datos;

  if (estado.tipo === 'vedado') return null;

  const titulo = 'Salud y emergencia';
  if (estado.tipo === 'cargando') {
    return (
      <Seccion titulo={titulo}>
        <Cargando etiqueta="Cargando la ficha médica…" />
      </Seccion>
    );
  }
  if (estado.tipo === 'error') {
    return (
      <Seccion titulo={titulo}>
        <EstadoError error={estado.error} onReintentar={datos.recargar} />
      </Seccion>
    );
  }

  const { ficha } = estado;
  const alerta = fraseDeAlerta(ficha);
  const vacia = estaVacia(ficha);
  const porQueNo = motivoNoEdita(ficha.motivoNoEdita);
  const boton = ficha.puedeEditar ? (
    <Button variant={vacia ? 'contained' : 'outlined'} onClick={() => setEditando(true)} sx={{ minHeight: 44 }}>
      {vacia ? 'Llenar la ficha' : 'Editar'}
    </Button>
  ) : undefined;

  return (
    <Seccion
      titulo={titulo}
      descripcion={
        ficha.actualizadaEn
          ? `Actualizada el ${fechaMedia(ficha.actualizadaEn)}${ficha.actualizadaPor ? ` por ${ficha.actualizadaPor}` : ''}.`
          : 'Alergias, medicamentos y a quién llamar si pasa algo.'
      }
      acciones={vacia ? undefined : boton}
    >
      {alerta && (
        <Alert severity="error" icon={<HealingIcon />}>
          <AlertTitle>{alerta}</AlertTitle>
          {ficha.indicaciones.trim() ? `Qué hacer: ${ficha.indicaciones}` : 'La familia no escribió qué hacer en una emergencia.'}
        </Alert>
      )}

      {vacia ? (
        <EstadoVacio
          icono={<HealingIcon />}
          titulo={`${nombrePila} todavía no tiene ficha médica`}
          descripcion={
            porQueNo ??
            'Que no haya nada escrito no quiere decir que no tenga alergias: quiere decir que nadie las ha anotado.'
          }
          accion={boton}
        />
      ) : (
        <Card>
          <CardContent>
            <Stack spacing={2} divider={<Divider flexItem />}>
              <Renglon etiqueta="Alergias">
                {ficha.alergias.length ? (
                  <Stack spacing={0.5}>
                    {ficha.alergias.map((a, i) => (
                      <Typography key={i} variant="body2">
                        <b>{a.sustancia}</b> · {GRAVEDAD_LEGIBLE[a.gravedad].toLowerCase()}
                        {a.reaccion ? ` · ${a.reaccion}` : ''}
                      </Typography>
                    ))}
                  </Stack>
                ) : (
                  <SinDato />
                )}
              </Renglon>
              <Renglon etiqueta="Padecimientos">{ficha.padecimientos.trim() ? <Texto>{ficha.padecimientos}</Texto> : <SinDato />}</Renglon>
              <Renglon etiqueta="Medicamentos">
                {ficha.medicamentos.length ? (
                  <Stack spacing={0.5}>
                    {ficha.medicamentos.map((m, i) => (
                      <Typography key={i} variant="body2">
                        <b>{m.nombre}</b>
                        {m.dosis ? ` · ${m.dosis}` : ''}
                        {m.horario ? ` · ${m.horario}` : ''}
                      </Typography>
                    ))}
                  </Stack>
                ) : (
                  <SinDato />
                )}
              </Renglon>
              {!alerta && (
                <Renglon etiqueta="Qué hacer en una emergencia">
                  {ficha.indicaciones.trim() ? <Texto>{ficha.indicaciones}</Texto> : <SinDato />}
                </Renglon>
              )}
              <Renglon etiqueta="A quién llamar">
                {ficha.contactos.length ? (
                  <Stack spacing={0.5}>
                    {ficha.contactos.map((c, i) => (
                      <Stack key={i} direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 0.5 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {i + 1}. {c.nombre}
                        </Typography>
                        {c.parentesco && (
                          <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
                            {c.parentesco}
                            {c.puedeRecoger ? ' · puede recogerlo' : ''}
                          </Typography>
                        )}
                        <Button size="small" startIcon={<PhoneIcon />} href={`tel:${c.telefono}`} sx={{ minHeight: 44 }}>
                          {telefonoLegible(c.telefono)}
                        </Button>
                      </Stack>
                    ))}
                  </Stack>
                ) : (
                  <SinDato texto="Sin contactos de emergencia: si pasa algo, se llama a sus tutores." />
                )}
              </Renglon>
              <Renglon etiqueta="Tipo de sangre">{ficha.tipoSangre ?? <SinDato />}</Renglon>
              {ficha.motivoNoEdita !== 'ES_DOCENTE' && (
                <Renglon etiqueta="Seguro y médico">
                  {ficha.seguroAseguradora || ficha.medicoNombre ? (
                    <Stack spacing={0.5}>
                      {ficha.seguroAseguradora && (
                        <Typography variant="body2">
                          {ficha.seguroAseguradora}
                          {ficha.seguroPoliza ? ` · póliza ${ficha.seguroPoliza}` : ''}
                        </Typography>
                      )}
                      {ficha.medicoNombre && (
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap' }}>
                          <Typography variant="body2">{ficha.medicoNombre}</Typography>
                          {ficha.medicoTelefono && (
                            <Button size="small" startIcon={<PhoneIcon />} href={`tel:${ficha.medicoTelefono}`} sx={{ minHeight: 44 }}>
                              {telefonoLegible(ficha.medicoTelefono)}
                            </Button>
                          )}
                        </Stack>
                      )}
                    </Stack>
                  ) : (
                    <SinDato />
                  )}
                </Renglon>
              )}
            </Stack>
            {porQueNo && (
              <Typography variant="caption" sx={{ display: 'block', mt: 2, color: 'var(--ae-texto-suave)' }}>
                {porQueNo}
              </Typography>
            )}
          </CardContent>
        </Card>
      )}

      {editando && (
        <DialogoFicha
          ficha={ficha}
          nombrePila={nombrePila}
          tenantId={tenantId}
          onCerrar={() => setEditando(false)}
          onGuardada={(f) => {
            datos.poner(f);
            setEditando(false);
          }}
          onRecargar={() => {
            setEditando(false);
            datos.recargar();
          }}
        />
      )}
    </Seccion>
  );
}

function Renglon({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 0.5, sm: 2 }} alignItems={{ sm: 'baseline' }}>
      <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', width: { sm: 200 }, flexShrink: 0 }}>
        {etiqueta}
      </Typography>
      <Box sx={{ minWidth: 0, flex: 1 }}>{children}</Box>
    </Stack>
  );
}

function Texto({ children }: { children: string }) {
  return (
    <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
      {children}
    </Typography>
  );
}

function SinDato({ texto = 'Sin anotar' }: { texto?: string }) {
  return (
    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
      {texto}
    </Typography>
  );
}

/* ── Edición ────────────────────────────────────────────────────────────── */

function DialogoFicha({
  ficha,
  nombrePila,
  tenantId,
  onCerrar,
  onGuardada,
  onRecargar,
}: {
  ficha: FichaMedica;
  nombrePila: string;
  tenantId: string;
  onCerrar: () => void;
  onGuardada: (f: FichaMedica) => void;
  onRecargar: () => void;
}) {
  const tema = useTheme();
  const telefono = useMediaQuery(tema.breakpoints.down('sm'));
  const aviso = useAviso();
  const [b, setB] = React.useState<Borrador>(() => borradorDesde(ficha));
  const [guardando, setGuardando] = React.useState(false);
  const [errores, setErrores] = React.useState<string[]>([]);
  const [choque, setChoque] = React.useState(false);

  const cambiar = <K extends keyof Borrador>(k: K, v: Borrador[K]) => setB((x) => ({ ...x, [k]: v }));
  const cambiarFila = <K extends 'alergias' | 'medicamentos' | 'contactos'>(
    k: K,
    i: number,
    parche: Partial<Borrador[K][number]>,
  ) => setB((x) => ({ ...x, [k]: x[k].map((f, j) => (j === i ? { ...f, ...parche } : f)) }));
  const quitarFila = (k: 'alergias' | 'medicamentos' | 'contactos', i: number) =>
    setB((x) => ({ ...x, [k]: x[k].filter((_, j) => j !== i) }));

  async function guardar() {
    setGuardando(true);
    setErrores([]);
    try {
      const f = await fichaMedica.guardar(tenantId, ficha.alumnoId, entradaDesde(b));
      aviso.exito(`La ficha médica de ${nombrePila} quedó guardada.`);
      onGuardada(f);
    } catch (e) {
      if (e instanceof ErrorApi && e.status === 409) setChoque(true);
      else if (e instanceof ErrorApi && e.status === 400) {
        const lista = (e.cuerpo as { errores?: unknown } | undefined)?.errores;
        setErrores(Array.isArray(lista) ? lista.map(String) : [e.message]);
      } else aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Dialog open onClose={guardando ? undefined : onCerrar} fullWidth maxWidth="md" fullScreen={telefono}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void guardar();
        }}
      >
        <DialogTitle>Ficha médica de {nombrePila}</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={3}>
            {choque && (
              <Alert
                severity="warning"
                action={
                  <Button color="inherit" onClick={onRecargar} sx={{ minHeight: 44 }}>
                    Volver a abrir
                  </Button>
                }
              >
                Alguien más guardó la ficha mientras la editabas. Ábrela de nuevo para ver sus cambios antes de guardar los tuyos.
              </Alert>
            )}
            {errores.length > 0 && (
              <Alert severity="error">
                <AlertTitle>Revisa estos datos</AlertTitle>
                <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                  {errores.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </Box>
              </Alert>
            )}

            <Bloque titulo="Alergias" ayuda="Medicamentos, alimentos, picaduras… Marca «grave» si puede necesitar atención urgente.">
              {b.alergias.map((a, i) => (
                <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'flex-start' }}>
                  <TextField label="A qué" value={a.sustancia} onChange={(e) => cambiarFila('alergias', i, { sustancia: e.target.value })} inputProps={{ maxLength: 80 }} sx={{ flex: 2 }} />
                  <TextField label="Qué le pasa" value={a.reaccion} onChange={(e) => cambiarFila('alergias', i, { reaccion: e.target.value })} inputProps={{ maxLength: 200 }} sx={{ flex: 3 }} />
                  <TextField select label="Gravedad" value={a.gravedad} onChange={(e) => cambiarFila('alergias', i, { gravedad: e.target.value as typeof a.gravedad })} sx={{ flex: { sm: '0 0 160px' } }}>
                    {(['LEVE', 'MODERADA', 'GRAVE'] as const).map((g) => (
                      <MenuItem key={g} value={g}>
                        {GRAVEDAD_LEGIBLE[g]}
                      </MenuItem>
                    ))}
                  </TextField>
                  <Quitar etiqueta={`Quitar la alergia ${i + 1}`} onClick={() => quitarFila('alergias', i)} />
                </Stack>
              ))}
              <Agregar onClick={() => cambiar('alergias', [...b.alergias, { sustancia: '', reaccion: '', gravedad: 'LEVE' }])} disabled={b.alergias.length >= 30}>
                Agregar alergia
              </Agregar>
            </Bloque>

            <TextField label="Padecimientos" helperText="Asma, epilepsia, diabetes… lo que el colegio deba saber." value={b.padecimientos} onChange={(e) => cambiar('padecimientos', e.target.value)} multiline minRows={2} inputProps={{ maxLength: 1000 }} />

            <Bloque titulo="Medicamentos" ayuda="Los que toma o puede necesitar en el colegio.">
              {b.medicamentos.map((m, i) => (
                <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'flex-start' }}>
                  <TextField label="Medicamento" value={m.nombre} onChange={(e) => cambiarFila('medicamentos', i, { nombre: e.target.value })} inputProps={{ maxLength: 80 }} sx={{ flex: 2 }} />
                  <TextField label="Dosis" value={m.dosis} onChange={(e) => cambiarFila('medicamentos', i, { dosis: e.target.value })} inputProps={{ maxLength: 80 }} sx={{ flex: 1 }} />
                  <TextField label="Cuándo" value={m.horario} onChange={(e) => cambiarFila('medicamentos', i, { horario: e.target.value })} inputProps={{ maxLength: 80 }} sx={{ flex: 1 }} />
                  <Quitar etiqueta={`Quitar el medicamento ${i + 1}`} onClick={() => quitarFila('medicamentos', i)} />
                </Stack>
              ))}
              <Agregar onClick={() => cambiar('medicamentos', [...b.medicamentos, { nombre: '', dosis: '', horario: '' }])} disabled={b.medicamentos.length >= 20}>
                Agregar medicamento
              </Agregar>
            </Bloque>

            <TextField label="Qué hacer en una emergencia" helperText="En sus palabras: qué darle, a quién llamar primero, a qué hospital llevarlo." value={b.indicaciones} onChange={(e) => cambiar('indicaciones', e.target.value)} multiline minRows={2} inputProps={{ maxLength: 1000 }} />

            <Bloque titulo="A quién llamar" ayuda="En el orden en que hay que llamarles.">
              {b.contactos.map((c, i) => (
                <Stack key={i} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'flex-start' }}>
                  <TextField label="Nombre" value={c.nombre} onChange={(e) => cambiarFila('contactos', i, { nombre: e.target.value })} inputProps={{ maxLength: 120 }} sx={{ flex: 2 }} />
                  <TextField label="Parentesco" value={c.parentesco} onChange={(e) => cambiarFila('contactos', i, { parentesco: e.target.value })} inputProps={{ maxLength: 40 }} sx={{ flex: 1 }} />
                  <TextField label="Teléfono" type="tel" inputMode="tel" value={c.telefono} onChange={(e) => cambiarFila('contactos', i, { telefono: e.target.value })} inputProps={{ maxLength: 20 }} sx={{ flex: 1 }} />
                  <FormControlLabel control={<Checkbox checked={c.puedeRecoger} onChange={(e) => cambiarFila('contactos', i, { puedeRecoger: e.target.checked })} />} label="Puede recogerlo" sx={{ minHeight: 44, whiteSpace: 'nowrap' }} />
                  <Quitar etiqueta={`Quitar el contacto ${i + 1}`} onClick={() => quitarFila('contactos', i)} />
                </Stack>
              ))}
              <Agregar onClick={() => cambiar('contactos', [...b.contactos, { nombre: '', parentesco: '', telefono: '', puedeRecoger: false }])} disabled={b.contactos.length >= 5}>
                Agregar contacto
              </Agregar>
            </Bloque>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField select label="Tipo de sangre" value={b.tipoSangre ?? ''} onChange={(e) => cambiar('tipoSangre', e.target.value || null)} sx={{ minWidth: 160 }}>
                <MenuItem value="">No lo sé</MenuItem>
                {TIPOS_SANGRE.map((t) => (
                  <MenuItem key={t} value={t}>
                    {t}
                  </MenuItem>
                ))}
              </TextField>
              <TextField label="Aseguradora" value={b.seguroAseguradora ?? ''} onChange={(e) => cambiar('seguroAseguradora', e.target.value || null)} inputProps={{ maxLength: 80 }} sx={{ flex: 1 }} />
              <TextField label="Póliza" value={b.seguroPoliza ?? ''} onChange={(e) => cambiar('seguroPoliza', e.target.value || null)} inputProps={{ maxLength: 40 }} sx={{ flex: 1 }} />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField label="Médico de cabecera" value={b.medicoNombre ?? ''} onChange={(e) => cambiar('medicoNombre', e.target.value || null)} inputProps={{ maxLength: 120 }} sx={{ flex: 2 }} />
              <TextField label="Teléfono del médico" type="tel" inputMode="tel" value={b.medicoTelefono ?? ''} onChange={(e) => cambiar('medicoTelefono', e.target.value || null)} inputProps={{ maxLength: 20 }} sx={{ flex: 1 }} />
            </Stack>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              La ven la dirección, sus maestros (sin seguro ni médico) y su familia. Cada consulta queda registrada.
            </Typography>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button onClick={onCerrar} disabled={guardando} sx={{ minHeight: 44 }}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={guardando || choque} sx={{ minHeight: 44 }}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function Bloque({ titulo, ayuda, children }: { titulo: string; ayuda: string; children: React.ReactNode }) {
  return (
    <Stack spacing={1.5}>
      <Box>
        <Typography variant="subtitle2" component="h3">
          {titulo}
        </Typography>
        <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
          {ayuda}
        </Typography>
      </Box>
      {children}
    </Stack>
  );
}

function Agregar({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Box>
      <Button startIcon={<AddIcon />} onClick={onClick} disabled={disabled} sx={{ minHeight: 44 }}>
        {children}
      </Button>
    </Box>
  );
}

function Quitar({ etiqueta, onClick }: { etiqueta: string; onClick: () => void }) {
  return (
    <IconButton aria-label={etiqueta} onClick={onClick} sx={{ width: 44, height: 44, alignSelf: { xs: 'flex-end', sm: 'center' } }}>
      <DeleteIcon />
    </IconButton>
  );
}
