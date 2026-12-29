'use client';

/**
 * REGLAS DE ACCESO — la orquestación que cada plantel parametriza (ADR-0011).
 *
 * Tres pestañas, tres preguntas:
 *  - Reglas: ¿qué tiene configurado el colegio, y qué le sugerimos?
 *  - Simulador: ¿qué pasaría si este alumno cruzara esta puerta a esta hora?
 *  - Alertas: ¿qué levantaron las reglas y quién lo atendió?
 *
 * Arriba, siempre, la promesa que ninguna regla puede romper: aquí nadie se
 * queda encerrado (ADR-0010). La salida es libre; una regla solo avisa.
 */
import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  Autocomplete,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/EditOutlined';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import ShieldIcon from '@mui/icons-material/HealthAndSafetyOutlined';
import RuleIcon from '@mui/icons-material/RuleOutlined';
import NotificationsIcon from '@mui/icons-material/NotificationsActiveOutlined';
import ScienceIcon from '@mui/icons-material/ScienceOutlined';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesomeOutlined';
import {
  alertasDePuerta,
  reglasDeAcceso,
  type CamposRegla,
  type NivelRegla,
  type PlantillaRegla,
  type ReglaGuardada,
  type ResultadoSimulacion,
  type ResumenAlertas,
  type TipoPersonaRegla,
} from '../../lib/api';
import { useUsuario } from '../../components/sesion-guard';
import {
  EstadoError,
  EstadoVacio,
  FilaKpis,
  FilasEsqueleto,
  Kpi,
  Pagina,
  useAviso,
  useConfirmar,
  usePermisos,
} from '../../components/ui';
import { PanelAlertas } from '../caseta/_alertas/panel-alertas';
import { hoyPlantel, horaPlantel, useCatalogos, type Catalogos } from './_piezas/datos';
import { EFECTOS, fraseDeRegla, porEmpezar, reglaNueva, vencida } from './_piezas/describir';
import { EditorRegla } from './_piezas/editor';
import { ResultadoDictamen } from './_piezas/resultado';
import { IconoEfecto, TONO } from './_piezas/visual';

import { CampoFecha } from '../../components/ui/campo-fecha';
type Pestana = 'reglas' | 'simulador' | 'alertas';

export function PantallaReglas() {
  const usuario = useUsuario();
  const tenantId = usuario?.tenantId ?? null;
  const p = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const catalogos = useCatalogos(tenantId);

  const [pestana, setPestana] = React.useState<Pestana>('reglas');
  const [reglas, setReglas] = React.useState<ReglaGuardada[] | null>(null);
  const [plantillas, setPlantillas] = React.useState<PlantillaRegla[]>([]);
  const [resumen, setResumen] = React.useState<ResumenAlertas | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [editor, setEditor] = React.useState<{ id: string | null; inicial: CamposRegla } | null>(null);
  const [filtro, setFiltro] = React.useState<'todas' | 'activas' | 'apagadas'>('todas');

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    try {
      const [r, pl, res] = await Promise.all([
        reglasDeAcceso.listar(tenantId),
        reglasDeAcceso.plantillas(tenantId),
        alertasDePuerta.resumen(tenantId).catch(() => null),
      ]);
      setReglas(r);
      setPlantillas(pl);
      setResumen(res);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    void cargar();
  }, [cargar]);

  const puedeEditar = p.puedeConfigurarReglas;
  const hoy = hoyPlantel();

  const guardar = async (r: CamposRegla) => {
    if (!tenantId || !editor) return;
    if (editor.id) await reglasDeAcceso.actualizar(tenantId, editor.id, r);
    else await reglasDeAcceso.crear(tenantId, r);
    aviso.exito(editor.id ? 'Regla actualizada. Rige desde el siguiente paso.' : 'Regla creada. Rige desde el siguiente paso.');
    setEditor(null);
    await cargar();
  };

  const alternar = async (r: ReglaGuardada) => {
    if (!tenantId) return;
    setReglas((xs) => xs?.map((x) => (x.id === r.id ? { ...x, activa: !r.activa } : x)) ?? null);
    try {
      await reglasDeAcceso.actualizar(tenantId, r.id, { activa: !r.activa });
      aviso.info(r.activa ? `«${r.nombre}» apagada.` : `«${r.nombre}» prendida.`);
    } catch (e) {
      aviso.desdeError(e);
    }
    await cargar();
  };

  const eliminar = async (r: ReglaGuardada) => {
    if (!tenantId) return;
    const { confirmado } = await confirmar({
      titulo: `¿Borrar «${r.nombre}»?`,
      descripcion: 'Deja de regir en el siguiente paso. Las alertas que ya levantó se quedan en el historial.',
      textoConfirmar: 'Borrar regla',
      destructivo: true,
      advertencia: r.activa ? 'Si solo quieres pausarla, mejor apágala con el interruptor.' : undefined,
    });
    if (!confirmado) return;
    try {
      await reglasDeAcceso.eliminar(tenantId, r.id);
      aviso.exito('Regla borrada.');
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const usarPlantilla = async (pl: PlantillaRegla) => {
    if (!tenantId) return;
    // El permiso de salida necesita saber para quién: va al formulario.
    if (pl.regla.efecto === 'AUTORIZAR_SALIDA') {
      setEditor({ id: null, inicial: { ...pl.regla, activa: true, vigenteDesde: hoy, vigenteHasta: hoy } });
      return;
    }
    try {
      await reglasDeAcceso.desdePlantilla(tenantId, pl.clave);
      aviso.exito(`«${pl.titulo}» quedó prendida. Puedes ajustarla cuando quieras.`);
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
    }
  };

  const activas = reglas?.filter((r) => r.activa && !vencida(r, hoy)).length ?? null;
  const visibles =
    reglas?.filter((r) => (filtro === 'activas' ? r.activa : filtro === 'apagadas' ? !r.activa : true)) ?? [];
  const sugeridas = plantillas.filter((x) => !x.yaUsada);

  return (
    <Pagina
      titulo="Reglas de acceso"
      descripcion="Cómo se comporta la puerta de tu plantel: tolerancias, permisos, alertas de salida y avisos a las familias. Cada regla se explica y se puede probar antes de prenderla."
      acciones={
        puedeEditar ? (
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditor({ id: null, inicial: reglaNueva() })}>
            Nueva regla
          </Button>
        ) : undefined
      }
    >
      <Alert icon={<ShieldIcon />} severity="success" variant="outlined" sx={{ alignItems: 'center' }}>
        <strong>Ninguna regla detiene a nadie.</strong> La salida siempre queda libre y los brazos del torniquete caen
        con la alarma de incendio. Lo más fuerte que hace una regla es avisar a un adulto.
      </Alert>

      <FilaKpis>
        <Kpi
          etiqueta="Reglas que rigen hoy"
          valor={activas}
          cargando={reglas === null && !error}
          ayuda={reglas ? `de ${reglas.length} configuradas` : undefined}
          icono={<RuleIcon />}
          tono="marca"
          alPulsar={() => setPestana('reglas')}
          etiquetaEnlace="Ver las reglas"
        />
        <Kpi
          etiqueta="Alertas abiertas"
          valor={resumen ? resumen.totalAbiertas : '—'}
          ayuda={
            resumen
              ? `${resumen.abiertas.URGENTE} ${resumen.abiertas.URGENTE === 1 ? 'urgente' : 'urgentes'}`
              : 'Sin permiso para verlas'
          }
          icono={<NotificationsIcon />}
          tono={resumen && resumen.abiertas.URGENTE > 0 ? 'peligro' : resumen && resumen.totalAbiertas > 0 ? 'aviso' : 'exito'}
          cargando={reglas === null && !error}
          alPulsar={() => setPestana('alertas')}
          etiquetaEnlace="Ver las alertas abiertas"
        />
        <Kpi
          etiqueta="Alertas de hoy"
          valor={resumen ? resumen.hoy : '—'}
          ayuda="Atendidas y abiertas"
          icono={<NotificationsIcon />}
          cargando={reglas === null && !error}
          alPulsar={() => setPestana('alertas')}
          etiquetaEnlace="Ver las alertas de hoy"
        />
      </FilaKpis>

      <Box sx={{ borderBottom: '1px solid var(--ae-borde)' }}>
        <Tabs
          value={pestana}
          onChange={(_, v) => setPestana(v)}
          aria-label="Secciones de reglas"
          variant="scrollable"
          data-scroll-x
          // En el teléfono las tres pestañas caben con solo el rótulo: con el icono se pasaban 56 px (capataz).
          sx={{ '& .MuiTab-root > svg, & .MuiTab-icon, & .MuiTab-iconWrapper': { display: { xs: 'none', sm: 'inline-flex' } } }}
        >
          <Tab value="reglas" label="Reglas" icon={<RuleIcon />} iconPosition="start" />
          <Tab value="simulador" label="Simulador" icon={<ScienceIcon />} iconPosition="start" />
          <Tab
            value="alertas"
            label={resumen && resumen.totalAbiertas > 0 ? `Alertas (${resumen.totalAbiertas})` : 'Alertas'}
            icon={<NotificationsIcon />}
            iconPosition="start"
          />
        </Tabs>
      </Box>

      {pestana === 'reglas' &&
        (error ? (
          <EstadoError error={error} onReintentar={cargar} />
        ) : reglas === null ? (
          <FilasEsqueleto n={3} alto={96} />
        ) : (
          <Stack spacing={3}>
            {reglas.length === 0 ? (
              <EstadoVacio
                icono={<AutoAwesomeIcon />}
                titulo="Tu plantel todavía no tiene reglas"
                descripcion="Sin reglas, la puerta funciona como siempre: entrada puntual o retardo según la jornada de cada nivel, y aviso a la familia en cada paso. Empieza con una plantilla; se prende en un clic y se ajusta cuando quieras."
              />
            ) : (
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                  <Typography variant="h6" component="h2">
                    Configuradas
                  </Typography>
                  <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={filtro}
                    onChange={(_, v) => v && setFiltro(v)}
                    aria-label="Filtrar reglas"
                  >
                    <ToggleButton value="todas">Todas</ToggleButton>
                    <ToggleButton value="activas">Prendidas</ToggleButton>
                    <ToggleButton value="apagadas">Apagadas</ToggleButton>
                  </ToggleButtonGroup>
                </Stack>
                {visibles.length === 0 ? (
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    No hay reglas con este filtro.
                  </Typography>
                ) : (
                  <Stack spacing={1.25} component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
                    {visibles.map((r) => (
                      <TarjetaRegla
                        key={r.id}
                        regla={r}
                        hoy={hoy}
                        catalogos={catalogos}
                        puedeEditar={puedeEditar}
                        onAlternar={() => alternar(r)}
                        onEditar={() => setEditor({ id: r.id, inicial: r })}
                        onBorrar={() => eliminar(r)}
                      />
                    ))}
                  </Stack>
                )}
              </Box>
            )}

            {sugeridas.length > 0 && (
              <Box>
                <Typography variant="h6" component="h2" sx={{ mb: 0.5 }}>
                  Sugeridas para empezar
                </Typography>
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mb: 1.5 }}>
                  Lo que la mayoría de los colegios quiere el primer día.
                </Typography>
                <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr', lg: '1fr 1fr 1fr' } }}>
                  {sugeridas.map((pl) => {
                    const t = TONO[EFECTOS[pl.regla.efecto].tono];
                    return (
                      <Stack
                        key={pl.clave}
                        spacing={1}
                        sx={{
                          p: 2,
                          borderRadius: 'var(--ae-radio-lg)',
                          border: '1px dashed var(--ae-borde-fuerte)',
                          bgcolor: 'var(--ae-superficie)',
                        }}
                      >
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Box sx={{ p: 0.75, borderRadius: 'var(--ae-radio-sm)', bgcolor: t.fondo, display: 'grid' }}>
                            <IconoEfecto efecto={pl.regla.efecto} sx={{ color: t.color }} fontSize="small" />
                          </Box>
                          <Typography sx={{ fontWeight: 700 }}>{pl.titulo}</Typography>
                        </Stack>
                        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', flex: 1 }}>
                          {pl.explicacion}
                        </Typography>
                        {puedeEditar && (
                          <Stack direction="row" spacing={1}>
                            <Button size="small" variant="outlined" onClick={() => usarPlantilla(pl)}>
                              {pl.regla.efecto === 'AUTORIZAR_SALIDA' ? 'Crear permiso' : 'Prender'}
                            </Button>
                            <Button
                              size="small"
                              onClick={() => setEditor({ id: null, inicial: { ...pl.regla, activa: true } })}
                            >
                              Ajustar antes
                            </Button>
                          </Stack>
                        )}
                      </Stack>
                    );
                  })}
                </Box>
              </Box>
            )}

            <Typography variant="caption" sx={{ color: 'var(--ae-texto-suave)' }}>
              Cómo se combinan: un permiso de salida gana a cualquier alerta de salida; el permiso de llegada tarde gana a
              la tolerancia; entre tolerancias manda la más generosa; «sin aviso a la familia» apaga el aviso pero no la
              alerta de la caseta. Las reglas solo perdonan retardos: nunca crean uno.
            </Typography>
          </Stack>
        ))}

      {pestana === 'simulador' && tenantId && <Simulador tenantId={tenantId} catalogos={catalogos} />}

      {pestana === 'alertas' && <PanelAlertas modo="historial" />}

      {editor && tenantId && (
        <EditorRegla
          abierto
          id={editor.id}
          inicial={editor.inicial}
          tenantId={tenantId}
          catalogos={catalogos}
          onCerrar={() => setEditor(null)}
          onGuardar={guardar}
        />
      )}
    </Pagina>
  );
}

function TarjetaRegla({
  regla: r,
  hoy,
  catalogos,
  puedeEditar,
  onAlternar,
  onEditar,
  onBorrar,
}: {
  regla: ReglaGuardada;
  hoy: string;
  catalogos: Catalogos;
  puedeEditar: boolean;
  onAlternar: () => void;
  onEditar: () => void;
  onBorrar: () => void;
}) {
  const info = EFECTOS[r.efecto];
  const t = TONO[info.tono];
  const expirada = vencida(r, hoy);
  const futura = porEmpezar(r, hoy);
  const apagada = !r.activa || expirada;
  return (
    <Box
      component="li"
      sx={{
        display: 'grid',
        gridTemplateColumns: { xs: 'auto 1fr', md: 'auto 1fr auto' },
        gap: 2,
        alignItems: 'center',
        p: 2,
        borderRadius: 'var(--ae-radio-lg)',
        border: '1px solid var(--ae-borde)',
        borderLeft: `4px solid ${apagada ? 'var(--ae-borde-fuerte)' : t.color}`,
        bgcolor: 'var(--ae-superficie)',
        opacity: apagada ? 0.72 : 1,
        transition: 'opacity .2s',
      }}
    >
      <Box sx={{ p: 1, borderRadius: 'var(--ae-radio-md)', bgcolor: apagada ? 'var(--ae-superficie-hundida)' : t.fondo, display: 'grid' }}>
        <IconoEfecto efecto={r.efecto} sx={{ color: apagada ? 'var(--ae-texto-tenue)' : t.color }} />
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          <Typography sx={{ fontWeight: 700 }}>{r.nombre}</Typography>
          <Chip size="small" label={info.titulo} variant="outlined" sx={{ height: 22 }} />
          {expirada && <Chip size="small" label="Vencida" sx={{ height: 22 }} />}
          {futura && <Chip size="small" label="Por empezar" color="info" variant="outlined" sx={{ height: 22 }} />}
          {!r.activa && <Chip size="small" label="Apagada" sx={{ height: 22 }} />}
          {r.alertasAbiertas > 0 && (
            <Chip
              size="small"
              color="warning"
              icon={<NotificationsIcon />}
              label={`${r.alertasAbiertas} ${r.alertasAbiertas === 1 ? 'alerta abierta' : 'alertas abiertas'}`}
              sx={{ height: 22 }}
            />
          )}
        </Stack>
        <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
          {fraseDeRegla(r, catalogos.nombres)}
        </Typography>
      </Box>
      <Stack
        direction="row"
        spacing={0.5}
        alignItems="center"
        sx={{ gridColumn: { xs: '1 / -1', md: 'auto' }, justifySelf: { xs: 'end', md: 'auto' } }}
      >
        <Tooltip title={puedeEditar ? (r.activa ? 'Apagar' : 'Prender') : 'Solo dirección cambia las reglas'}>
          <span>
            <Switch
              checked={r.activa}
              onChange={onAlternar}
              disabled={!puedeEditar}
              inputProps={{ 'aria-label': `${r.activa ? 'Apagar' : 'Prender'} ${r.nombre}` }}
            />
          </span>
        </Tooltip>
        {puedeEditar && (
          <>
            <Tooltip title="Editar">
              <IconButton onClick={onEditar} aria-label={`Editar ${r.nombre}`}>
                <EditIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title="Borrar">
              <IconButton onClick={onBorrar} aria-label={`Borrar ${r.nombre}`}>
                <DeleteIcon />
              </IconButton>
            </Tooltip>
          </>
        )}
      </Stack>
    </Box>
  );
}

const NIVELES: Array<{ v: NivelRegla; t: string }> = [
  { v: 'PREESCOLAR', t: 'Preescolar' },
  { v: 'PRIMARIA', t: 'Primaria' },
  { v: 'SECUNDARIA', t: 'Secundaria' },
  { v: 'PREPARATORIA', t: 'Preparatoria' },
  { v: 'UNIVERSIDAD', t: 'Universidad' },
];

function Simulador({ tenantId, catalogos }: { tenantId: string; catalogos: Catalogos }) {
  const [tipo, setTipo] = React.useState<TipoPersonaRegla>('ALUMNO');
  const [personaId, setPersonaId] = React.useState<string | null>(null);
  const [nivel, setNivel] = React.useState<NivelRegla>('PRIMARIA');
  const [puertaId, setPuertaId] = React.useState<string>('');
  const [sentido, setSentido] = React.useState<'ENTRADA' | 'SALIDA'>('ENTRADA');
  const [fecha, setFecha] = React.useState(hoyPlantel());
  const [hora, setHora] = React.useState(horaPlantel());
  const [inactivas, setInactivas] = React.useState(false);
  const [resultado, setResultado] = React.useState<ResultadoSimulacion | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [cargando, setCargando] = React.useState(false);

  const simular = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setCargando(true);
    setError(null);
    try {
      setResultado(
        await reglasDeAcceso.simular(tenantId, {
          tipoPersona: tipo,
          personaId: tipo === 'ALUMNO' && personaId ? personaId : undefined,
          nivel: tipo === 'ALUMNO' && !personaId ? nivel : undefined,
          puertaId: puertaId || undefined,
          sentido,
          fecha,
          hora,
          incluirInactivas: inactivas,
        }),
      );
    } catch (err) {
      setError(err);
      setResultado(null);
    } finally {
      setCargando(false);
    }
  };

  return (
    <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: '380px 1fr' }, alignItems: 'start' }}>
      <Stack
        component="form"
        onSubmit={simular}
        spacing={2}
        sx={{ p: 2, borderRadius: 'var(--ae-radio-lg)', border: '1px solid var(--ae-borde)', bgcolor: 'var(--ae-superficie)' }}
      >
        <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
          Un paso de ejemplo
        </Typography>
        <ToggleButtonGroup exclusive size="small" value={tipo} onChange={(_, v) => v && setTipo(v)} fullWidth>
          <ToggleButton value="ALUMNO">Alumno</ToggleButton>
          <ToggleButton value="DOCENTE">Docente</ToggleButton>
          <ToggleButton value="STAFF">Personal</ToggleButton>
        </ToggleButtonGroup>
        {tipo === 'ALUMNO' && (
          <>
            <Autocomplete
              options={catalogos.personas.map((x) => x.id)}
              getOptionLabel={(id) => {
                const x = catalogos.personas.find((y) => y.id === id);
                return x ? `${x.nombre}${x.grupo ? ` · ${x.grupo}` : ''}` : '';
              }}
              value={personaId}
              onChange={(_, v) => setPersonaId(v)}
              renderInput={(p) => (
                <TextField {...p} label="Alumno (opcional)" helperText="Con un alumno se usan su nivel y su grupo reales." />
              )}
            />
            {!personaId && (
              <TextField select label="Nivel" value={nivel} onChange={(e) => setNivel(e.target.value as NivelRegla)}>
                {NIVELES.map((n) => (
                  <MenuItem key={n.v} value={n.v}>
                    {n.t}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </>
        )}
        <TextField select label="Puerta" value={puertaId} onChange={(e) => setPuertaId(e.target.value)}>
          <MenuItem value="">Cualquiera</MenuItem>
          {catalogos.puertas.map((x) => (
            <MenuItem key={x.id} value={x.id}>
              {x.nombre} · {x.sitio}
            </MenuItem>
          ))}
        </TextField>
        <ToggleButtonGroup exclusive size="small" value={sentido} onChange={(_, v) => v && setSentido(v)} fullWidth>
          <ToggleButton value="ENTRADA">Entrada</ToggleButton>
          <ToggleButton value="SALIDA">Salida</ToggleButton>
        </ToggleButtonGroup>
        <Stack direction="row" spacing={1.5}>
          <CampoFecha label="Fecha" value={fecha} onChange={(v) => setFecha(v)} fullWidth />
          <TextField label="Hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} InputLabelProps={{ shrink: true }} fullWidth />
        </Stack>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography variant="body2">Incluir reglas apagadas</Typography>
          <Switch checked={inactivas} onChange={(e) => setInactivas(e.target.checked)} />
        </Stack>
        <Button type="submit" variant="contained" startIcon={<ScienceIcon />} disabled={cargando || !fecha || !hora}>
          {cargando ? 'Simulando…' : 'Simular paso'}
        </Button>
      </Stack>

      <Box>
        {error ? (
          <EstadoError error={error} onReintentar={() => simular()} />
        ) : resultado ? (
          <ResultadoDictamen resultado={resultado} />
        ) : (
          <EstadoVacio
            icono={<ScienceIcon />}
            titulo="Prueba antes de que pase"
            descripcion="Elige quién, por dónde y a qué hora. Verás cómo contaría el paso, si la familia recibiría aviso, qué alertas saldrían y por qué cada regla aplicó o no. Nada de esto queda registrado."
          />
        )}
      </Box>
    </Box>
  );
}
