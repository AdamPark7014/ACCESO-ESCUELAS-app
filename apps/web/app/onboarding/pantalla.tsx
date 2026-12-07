'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';
import CampaignIcon from '@mui/icons-material/CampaignOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import RocketIcon from '@mui/icons-material/RocketLaunchOutlined';
import type {
  CicloEscolar,
  FamiliaListada,
  GrupoConCiclo,
  MarcaColegio,
  NivelAccesoLocal,
  ResumenTenant,
  SaludEscuela,
  SitioConPuertas,
} from '@escuela/dominio';

import {
  Cargando,
  EstadoVacio,
  Pagina,
  useAviso,
  useConfirmar,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  aulaEscolar,
  boletasEscolares,
  gobiernoAlta,
  gobiernoFamilias,
  gobiernoMarca,
  gobiernoUsuarios,
  panelPortada,
  type Conexion,
  type UsuarioDelPanel,
} from '../../lib/api';
import { asistente } from '../../lib/api-asistente';

import {
  PINTA_PASO,
  construirPasos,
  medirProgreso,
  type AccionDelPaso,
  type MedidaDelAsistente,
  type PasoDelAlta,
} from './_piezas/alta';
import { DialogoMarca } from './_piezas/dialogo-marca';

/* ══════════════════════════════════════════════════════════════════════════
   LA PUESTA EN MARCHA DE UN COLEGIO

   Es la primera pantalla que ve un director el día que firma, y era la más
   floja de las dieciséis: cuatro pasos con «Atrás» y «Siguiente», donde el
   paso activo lo decidía el botón que hubieras pulsado tú. Podías llegar al
   final sin haber hecho nada. Un colegio con las puertas ya sincronizadas y
   doscientos alumnos cargados abría igualmente en el paso uno.

   Aquí no hay «Siguiente». Los pasos están a la vista, cada uno medido
   contra el servidor —cuántas puertas hay, cuántos adultos pueden entrar al
   portal, cuántas autorizaciones faltan— y el porcentaje sale de esa
   medición. Si mañana alguien borra las puertas, el paso vuelve solo a
   pendiente.

   Primero lo que todo colegio necesita (marca, ciclo, grupos, personal,
   familias); los torniquetes de Hik-Connect van al final y son opcionales.

   Lo que esta pantalla NO hace, y se dice en voz alta: pedir credenciales de
   Hikvision. Viven en el servidor y ningún formulario del panel las toca.
   ══════════════════════════════════════════════════════════════════════════ */

export function PantallaOnboarding() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;

  const [conexion, setConexion] = React.useState<Conexion | null>(null);
  const [conexionIlegible, setConexionIlegible] = React.useState(false);
  const [sitios, setSitios] = React.useState<SitioConPuertas[] | null>(null);
  const [niveles, setNiveles] = React.useState<NivelAccesoLocal[] | null>(null);
  const [resumen, setResumen] = React.useState<ResumenTenant | null>(null);
  const [salud, setSalud] = React.useState<SaludEscuela | null>(null);
  const [familias, setFamilias] = React.useState<FamiliaListada[] | null>(null);
  const [marca, setMarca] = React.useState<MarcaColegio | null>(null);
  const [ciclos, setCiclos] = React.useState<CicloEscolar[] | null>(null);
  const [grupos, setGrupos] = React.useState<GrupoConCiclo[] | null>(null);
  const [usuarios, setUsuarios] = React.useState<UsuarioDelPanel[] | null>(null);
  const [editandoMarca, setEditandoMarca] = React.useState(false);
  const [cargando, setCargando] = React.useState(true);
  const [medidaAsistente, setMedidaAsistente] = React.useState<MedidaDelAsistente | null>(null);
  const [ocupado, setOcupado] = React.useState<AccionDelPaso | null>(null);

  const puede = permisos.puedeHacerOnboarding;

  /* ── Medición ──────────────────────────────────────────────────────────
     Once consultas, todas con `allSettled`: ninguna puede tumbar el resto.
     Un paso que no se pudo consultar sale como «no se pudo comprobar», que es
     distinto de «vacío» —y esa distinción es justo la que le importa a quien
     está decidiendo si el colegio ya puede arrancar—. */

  const medir = React.useCallback(async () => {
    if (!tenantId) return;
    setCargando(true);
    const [c, s, n, r, h, f, m, ci, g, u, a] = await Promise.allSettled([
      gobiernoAlta.conexion(),
      gobiernoAlta.sitios(),
      gobiernoAlta.niveles(tenantId),
      panelPortada.resumen(tenantId),
      gobiernoAlta.salud(),
      gobiernoFamilias.listar(tenantId),
      boletasEscolares.marca(tenantId),
      boletasEscolares.ciclos(tenantId),
      aulaEscolar.grupos(tenantId),
      // Las cuentas las lee solo administración: a rectoría ni se le pregunta (la API contestaría 403 en cada visita).
      permisos.puedeGestionarUsuarios
        ? gobiernoUsuarios.listar(tenantId)
        : Promise.reject(new Error('Las cuentas las ve solo administración.')),
      asistente.estado(tenantId),
    ]);
    setConexion(c.status === 'fulfilled' ? c.value : null);
    setConexionIlegible(c.status === 'rejected');
    setSitios(s.status === 'fulfilled' ? s.value : null);
    setNiveles(n.status === 'fulfilled' ? n.value : null);
    setResumen(r.status === 'fulfilled' ? r.value : null);
    setSalud(h.status === 'fulfilled' ? h.value : null);
    setFamilias(f.status === 'fulfilled' ? f.value : null);
    setMarca(m.status === 'fulfilled' ? m.value : null);
    setCiclos(ci.status === 'fulfilled' ? ci.value : null);
    setGrupos(g.status === 'fulfilled' ? g.value : null);
    setUsuarios(u.status === 'fulfilled' ? u.value : null);
    setMedidaAsistente(a.status === 'fulfilled' ? a.value : null);
    setCargando(false);
  }, [tenantId, permisos.puedeGestionarUsuarios]);

  React.useEffect(() => {
    if (puede) void medir();
    else setCargando(false);
  }, [medir, puede]);

  const pasos = React.useMemo(
    () =>
      construirPasos({
        conexion,
        conexionIlegible,
        sitios,
        niveles,
        resumen,
        salud,
        familias,
        marca,
        ciclos,
        grupos,
        usuarios,
        yoId: yo?.id ?? null,
        asistente: medidaAsistente,
      }),
    [
      conexion,
      conexionIlegible,
      sitios,
      niveles,
      resumen,
      salud,
      familias,
      marca,
      ciclos,
      grupos,
      usuarios,
      yo?.id,
      medidaAsistente,
    ],
  );
  const progreso = React.useMemo(() => medirProgreso(pasos), [pasos]);

  /* ── Las cuatro acciones ───────────────────────────────────────────── */

  async function probarConexion() {
    setOcupado('probar');
    try {
      const c = await gobiernoAlta.conexion();
      setConexion(c);
      setConexionIlegible(false);
      if (c.configurado) aviso.exito('Los torniquetes responden. La conexión está en pie.');
      else
        aviso.info(
          'El servidor sigue sin sesión con la nube de los torniquetes. Quien administra el servidor tiene que completarla.',
        );
    } catch (e) {
      setConexionIlegible(true);
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function traerPuertas() {
    if (!tenantId) return;
    setOcupado('puertas');
    try {
      const r = await gobiernoAlta.sincronizarSitios(tenantId);
      aviso.exito(
        `Se copiaron ${r.puertas} puertas de ${r.sitios} ${r.sitios === 1 ? 'plantel' : 'planteles'}.`,
      );
      await medir();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function traerPermisos() {
    if (!tenantId) return;
    setOcupado('permisos');
    try {
      const r = await gobiernoAlta.espejarNiveles(tenantId);
      aviso.exito(
        r.upserts === 0
          ? 'No había nada nuevo que copiar: los permisos de paso ya estaban al día.'
          : `Se copiaron ${r.upserts} ${r.upserts === 1 ? 'permiso de paso' : 'permisos de paso'}.`,
      );
      await medir();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function avisarFamilias() {
    if (!tenantId) return;
    const cuantos = resumen?.tutores ?? 0;
    const r = await confirmar({
      titulo: '¿Avisar a las familias?',
      descripcion: (
        <>
          Se dejará un aviso en el portal de{' '}
          <strong>
            {cuantos} {cuantos === 1 ? 'adulto responsable' : 'adultos responsables'}
          </strong>{' '}
          del plantel, pidiéndoles revisar la autorización del rostro de sus hijos y entrar al
          portal de familia. Se puede repetir, pero cada envío les llega otra vez.
        </>
      ),
      advertencia:
        'No lo mandes con el padrón a medias: quien todavía no tenga hijos dados de alta recibirá un aviso que no le dice nada.',
      textoConfirmar: 'Avisar a las familias',
    });
    if (!r.confirmado) return;

    setOcupado('recordatorios');
    try {
      const res = await gobiernoAlta.sembrarRecordatorios(tenantId);
      aviso.exito(
        `Se dejaron ${res.enviados} avisos en el portal de las familias. No se manda ninguna clave por ese camino.`,
      );
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  async function guardarMarca(cambios: Parameters<typeof gobiernoMarca.actualizar>[1]) {
    if (!tenantId) return;
    setOcupado('marca');
    try {
      await gobiernoMarca.actualizar(tenantId, cambios);
      aviso.exito('Marca guardada. El panel y el portal la toman en cuanto se recargan.');
      setEditandoMarca(false);
      await medir();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setOcupado(null);
    }
  }

  const ACCIONES: Record<AccionDelPaso, { texto: string; hacer: () => void }> = {
    marca: { texto: 'Poner nombre, color y logo', hacer: () => setEditandoMarca(true) },
    probar: { texto: 'Volver a probar', hacer: () => void probarConexion() },
    puertas: { texto: 'Traer las puertas', hacer: () => void traerPuertas() },
    permisos: { texto: 'Traer los permisos', hacer: () => void traerPermisos() },
    recordatorios: { texto: 'Avisar a las familias', hacer: () => void avisarFamilias() },
  };

  /* ── Puertas cerradas ──────────────────────────────────────────────── */

  if (!puede) {
    return (
      <Pagina titulo="Alta del colegio">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no dirige el alta del colegio"
          descripcion="Dejar un colegio listo toca las puertas, el padrón y el acceso de las familias, así que lo lleva la dirección del plantel. Si necesitas que se sincronice algo, pídeselo."
        />
      </Pagina>
    );
  }

  return (
    <Pagina
      titulo="Alta del colegio"
      descripcion="Todo lo que le falta a este colegio para empezar a operar: su marca, el ciclo, los grupos, el personal y las familias, medido contra el sistema y no contra una lista de tareas. Los torniquetes de Hik-Connect son opcionales y van al final; sus claves viven solo en el servidor: esta pantalla no las pide ni las enseña."
      acciones={
        <Button
          variant="outlined"
          startIcon={<RefreshIcon />}
          onClick={() => void medir()}
          disabled={cargando || ocupado !== null}
        >
          Volver a comprobar
        </Button>
      }
    >
      {cargando ? (
        <Cargando etiqueta="Comprobando en qué punto va el colegio…" alto={320} />
      ) : (
        <>
          {/* ── El progreso ─────────────────────────────────────────── */}
          <Card>
            <CardContent>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
                alignItems={{ sm: 'flex-end' }}
                justifyContent="space-between"
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="overline" sx={{ color: 'var(--ae-texto-suave)' }}>
                    Cómo va el alta
                  </Typography>
                  <Typography variant="h2" component="p" className="ae-cifras" sx={{ lineHeight: 1.1 }}>
                    {progreso.listos} de {progreso.total}
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                    pasos listos y comprobados para operar
                  </Typography>
                </Box>
                <Typography
                  variant="h3"
                  component="p"
                  className="ae-cifras"
                  sx={{ color: progreso.porcentaje === 100 ? 'var(--ae-exito)' : 'var(--ae-primario-texto)' }}
                >
                  {progreso.porcentaje}%
                </Typography>
              </Stack>

              <LinearProgress
                variant="determinate"
                value={progreso.porcentaje}
                aria-label={`Alta del colegio: ${progreso.listos} de ${progreso.total} pasos listos`}
                sx={{
                  mt: 2,
                  height: 10,
                  borderRadius: 'var(--ae-radio-pill)',
                  bgcolor: 'var(--ae-superficie-hundida)',
                  '& .MuiLinearProgress-bar': {
                    borderRadius: 'var(--ae-radio-pill)',
                    backgroundColor:
                      progreso.porcentaje === 100 ? 'var(--ae-exito)' : 'var(--ae-primario)',
                  },
                }}
              />

              {progreso.incompleto && (
                <Alert severity="warning" sx={{ mt: 2 }}>
                  Algún paso no se pudo comprobar, así que este porcentaje se queda corto a
                  propósito: prefiere decir que falta algo a decir que todo está listo sin haberlo
                  visto.
                </Alert>
              )}

              {progreso.siguiente ? (
                <Alert severity="info" sx={{ mt: 2 }} icon={<RocketIcon />}>
                  <AlertTitle>Por aquí sigues: {progreso.siguiente.titulo}</AlertTitle>
                  {progreso.siguiente.siguiente ?? progreso.siguiente.porQue}
                </Alert>
              ) : (
                <Alert severity="success" sx={{ mt: 2 }}>
                  <AlertTitle>El colegio está listo para operar</AlertTitle>
                  La marca, el ciclo, los grupos, el personal y las familias están en su lugar.
                  {progreso.opcionalesPendientes > 0
                    ? ' Si el colegio usa torniquetes, falta conectarlos: es la última sección, y es opcional.'
                    : ' Los torniquetes también están conectados.'}
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* ── Los pasos: primero lo de todo colegio, luego los torniquetes (opcional) ───── */}
          {(['arranque', 'torniquetes'] as const).map((grupo) => {
            const delGrupo = pasos.filter((p) => p.grupo === grupo);
            return (
              <Box key={grupo} component="section" aria-labelledby={`grupo-${grupo}`}>
                {grupo === 'torniquetes' && (
                  <Box sx={{ mb: 1.5 }}>
                    <Typography variant="h5" component="h2" id="grupo-torniquetes">
                      Torniquetes y cámaras (opcional)
                    </Typography>
                    <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                      Solo si el colegio usa Hik-Connect. Sin esto el padrón, las clases, la cobranza y el portal
                      funcionan igual; con esto además se abren las puertas con el rostro.
                    </Typography>
                  </Box>
                )}
                {grupo === 'arranque' && (
                  <Typography variant="h5" component="h2" id="grupo-arranque" sx={{ mb: 1.5 }}>
                    Para empezar a operar
                  </Typography>
                )}
                <Stack spacing={2} component="ol" sx={{ listStyle: 'none', p: 0, m: 0 }}>
                  {delGrupo.map((paso) => (
                    <TarjetaDePaso
                      key={paso.id}
                      numero={pasos.indexOf(paso) + 1}
                      paso={paso}
                      ocupado={ocupado}
                      accion={paso.accion ? ACCIONES[paso.accion] : undefined}
                    />
                  ))}
                </Stack>
              </Box>
            );
          })}

          <DialogoMarca
            abierto={editandoMarca}
            marca={marca}
            guardando={ocupado === 'marca'}
            onCerrar={() => setEditandoMarca(false)}
            onGuardar={(c) => void guardarMarca(c)}
          />
        </>
      )}
    </Pagina>
  );
}

/* ── Una tarjeta por paso ────────────────────────────────────────────────── */

function TarjetaDePaso({
  numero,
  paso,
  ocupado,
  accion,
}: {
  numero: number;
  paso: PasoDelAlta;
  ocupado: AccionDelPaso | null;
  accion?: { texto: string; hacer: () => void };
}) {
  const pinta = PINTA_PASO[paso.estado];
  const listo = paso.estado === 'listo';
  const esteOcupado = paso.accion !== undefined && ocupado === paso.accion;

  return (
    <Card component="li" sx={{ borderLeft: `4px solid ${pinta.variable}` }}>
      <CardContent>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          {/* El número, o la palomita cuando ya está. */}
          <Box
            aria-hidden
            sx={{
              flexShrink: 0,
              width: 32,
              height: 32,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              // Fondo teñido y texto del mismo color, que es el par que el
              // sistema tiene verificado a 4.5:1. Un círculo verde macizo con
              // texto blanco encima obligaría a inventar un token de contraste
              // que no existe.
              bgcolor: listo ? 'var(--ae-exito-fondo)' : 'var(--ae-superficie-hundida)',
              color: listo ? 'var(--ae-exito)' : 'var(--ae-texto-suave)',
            }}
          >
            {listo ? <CheckIcon fontSize="small" /> : numero}
          </Box>

          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Stack
              direction="row"
              alignItems="center"
              sx={{ flexWrap: 'wrap', columnGap: 1, rowGap: 0.5 }}
            >
              <Typography variant="h6" component="h2">
                {paso.titulo}
              </Typography>
              <Chip size="small" color={pinta.color} variant="outlined" label={pinta.texto} />
              {paso.opcional ? (
                <Chip size="small" variant="outlined" label="opcional" />
              ) : (
                !paso.cuenta && <Chip size="small" variant="outlined" label="se puede repetir" />
              )}
            </Stack>

            <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)', mt: 0.5 }}>
              {paso.porQue}
            </Typography>

            <Typography
              variant="body2"
              sx={{ mt: 1, fontWeight: 600, color: listo ? 'var(--ae-exito)' : undefined }}
            >
              {paso.detalle}
            </Typography>

            {paso.siguiente && (
              <Typography variant="body2" sx={{ mt: 0.5, color: 'var(--ae-texto-suave)' }}>
                {paso.siguiente}
              </Typography>
            )}

            {(accion || paso.enlace || paso.proximamente) && (
              <Stack direction="row" sx={{ mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
                {accion && (
                  // El `span` es para que el tooltip siga saliendo con el
                  // botón deshabilitado: si no, no hay dónde posar el ratón y
                  // el motivo de que no se pueda pulsar queda sin explicar.
                  <Tooltip title={paso.accionImposible ?? ''}>
                    <span>
                      <Button
                        size="small"
                        // Ya hecho: se puede repetir, pero no es lo siguiente.
                        // Era `text`, y deshabilitado se leía como texto gris
                        // suelto, no como un botón.
                        variant={listo ? 'outlined' : 'contained'}
                        startIcon={paso.accion === 'recordatorios' ? <CampaignIcon /> : undefined}
                        disabled={
                          ocupado !== null ||
                          paso.estado === 'bloqueado' ||
                          paso.accionImposible !== undefined
                        }
                        onClick={accion.hacer}
                      >
                        {esteOcupado ? 'Trabajando…' : accion.texto}
                      </Button>
                    </span>
                  </Tooltip>
                )}
                {paso.enlace && (
                  <Button size="small" component={Link} href={paso.enlace.href}>
                    {paso.enlace.texto}
                  </Button>
                )}
                {paso.proximamente && (
                  <Tooltip title={paso.proximamente.texto}>
                    <span>
                      <Button size="small" variant="outlined" disabled>
                        {paso.proximamente.boton}
                      </Button>
                    </span>
                  </Tooltip>
                )}
              </Stack>
            )}

            {paso.proximamente && (
              <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: 'var(--ae-texto-suave)' }}>
                {paso.proximamente.texto}
              </Typography>
            )}

            {/* El motivo, también escrito. El tooltip solo sale con ratón:
                en una tableta o con lector de pantalla el botón gris quedaba
                sin explicar. */}
            {accion && paso.accionImposible && (
              <Typography variant="caption" sx={{ display: 'block', mt: 0.75, color: 'var(--ae-texto-suave)' }}>
                {paso.accionImposible}
              </Typography>
            )}
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}
