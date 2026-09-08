'use client';

import * as React from 'react';
import {
  Alert,
  AlertTitle,
  Autocomplete,
  Box,
  Button,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import EditIcon from '@mui/icons-material/EditOutlined';
import EventBusyIcon from '@mui/icons-material/EventBusyOutlined';
import GroupAddIcon from '@mui/icons-material/GroupAddOutlined';
import HistoryIcon from '@mui/icons-material/HistoryOutlined';
import SearchIcon from '@mui/icons-material/ManageSearchOutlined';
import { PAPELES_DOCENTE, type PapelDocente } from '@escuela/dominio';

import {
  EstadoVacio,
  FilaKpis,
  Iniciales,
  Kpi,
  Seccion,
  useAviso,
  useConfirmar,
} from '../../../components/ui';
import {
  asignacionDeDocentes,
  gobiernoUsuarios,
  normalizarError,
  plantillaDeDocentes,
  type AsignacionDeCurso,
  type CursoConSusDocentes,
  type CursoDeLaPuestaEnMarcha,
  type PersonaAsignable,
  type UsuarioDelPanel,
} from '../../../lib/api';
import { nivelLegible } from '../../../lib/formato';
import { fechaCorta, fechaEscolarDeHoy, limiteDelDiaEscolar } from '../../../lib/reloj';
import {
  PAPEL_EXPLICADO,
  PAPEL_LEGIBLE,
  aulaApagada,
  coberturaDelPlantel,
  consecuenciaDelCurso,
  estadoDeAsignacion,
  filasDeCursos,
  frasesDeTerminar,
  veredictoDeVigencia,
  vigenciaLegible,
  type EstadoDelCurso,
  type FilaDeCurso,
} from './docentes';

/* ══════════════════════════════════════════════════════════════════════════
   ASIGNAR UN DOCENTE A UN CURSO

   ── Por qué esta pantalla no existía y qué se rompía sin ella ──

   `DocenteCurso` es la autoridad sobre quién da un curso: `alcanceDe()` la lee
   y **no hay respaldo al campo legado**. Sin una fila ahí, el servidor le
   contesta `{grupoIds: [], cursoIds: []}` a ese maestro: entra al aula y no ve
   ni sus grupos, ni sus alumnos, ni nada que calificar, y sin un solo error en
   ninguna consola.

   Lo único que escribía en esa tabla era el migrador masivo de arriba, que
   copia `Curso.docenteUsuarioId`. Eso deja tres cosas fuera del alcance de
   cualquiera:

   1. **El auxiliar.** El campo viejo admite uno y solo uno.
   2. **La suplencia**, que además tiene que caducar: un maestro que sigue
      viendo un grupo que ya no da es una fuga de datos de menores.
   3. **El curso que crea dirección**, que nace con `docenteUsuarioId:
      undefined`. El migrador no tiene nada que copiar, así que ese curso no se
      podía arreglar desde ninguna parte del producto. Es el mismo curso al que
      `aula/page.tsx` le enseña «esta materia no tiene maestro» y remite a una
      pantalla que hasta hoy no existía.

   ── Tres decisiones de esta pantalla ──

   · **El 409 no es un error rojo.** El servidor contesta 409 cuando esa
     persona ya tiene ESE MISMO papel en ESE curso, y en el texto dice desde
     cuándo. Eso no es un fallo: es la respuesta a «lo que querías hacer ya
     está hecho». Así que se enseña en ámbar y con el botón que lleva a
     corregir la que ya hay, en vez de empujar a duplicar.

   · **«Terminar» no dice «eliminar».** La fila se conserva con su `hasta`
     puesto. Tiene que conservarse: es lo único que permite contestar quién
     capturó una calificación en marzo. Las frases de esa confirmación viven en
     `docentes.ts` y tienen prueba, para que el día que alguien reescriba el
     texto no se le cuele un «borrar».

   · **Lo apagado va arriba.** Un curso sin nadie vigente no es una fila más de
     una tabla: es un aula que no funciona. Se ordena primero y se cuenta
     aparte.
   ══════════════════════════════════════════════════════════════════════════ */

const TONO_ESTADO: Record<EstadoDelCurso, 'success' | 'warning' | 'error' | 'default'> = {
  cubierto: 'success',
  'solo-apoyo': 'warning',
  vencido: 'error',
  programado: 'warning',
  'sin-nadie': 'error',
  ilegible: 'default',
};

const ETIQUETA_ESTADO: Record<EstadoDelCurso, string> = {
  cubierto: 'Con titular',
  'solo-apoyo': 'Sin titular',
  vencido: 'Aula apagada',
  programado: 'Empieza más adelante',
  'sin-nadie': 'Sin nadie',
  ilegible: 'No se pudo consultar',
};

/** Lo que se está corrigiendo: la asignación y el curso al que pertenece. */
interface EnEdicion {
  fila: FilaDeCurso;
  asignacion: AsignacionDeCurso;
}

export function PanelDocentes({
  tenantId,
  cursos,
  censo,
  censando,
  puedeGestionar,
  onCensar,
  onCursoActualizado,
}: {
  tenantId: string;
  /** `null` = no se pudieron leer los cursos del plantel. */
  cursos: CursoDeLaPuestaEnMarcha[] | null;
  /** `null` = todavía no se ha preguntado curso por curso. */
  censo: readonly CursoConSusDocentes[] | null;
  censando: { hechos: number; total: number } | null;
  puedeGestionar: boolean;
  onCensar: () => void;
  /** Una fila fresca del censo, para que el diagnóstico de arriba no quede viejo. */
  onCursoActualizado: (fila: CursoConSusDocentes) => void;
}) {
  const aviso = useAviso();
  const confirmar = useConfirmar();

  const [asignandoA, setAsignandoA] = React.useState<FilaDeCurso | null>(null);
  const [corrigiendo, setCorrigiendo] = React.useState<EnEdicion | null>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [abiertos, setAbiertos] = React.useState<ReadonlySet<string>>(new Set());

  /**
   * El aviso de «esta persona no tiene rol DOCENTE», que el servidor devuelve
   * al asignar.
   *
   * Va aquí y no en un mensaje flotante a propósito: es una asignación que se
   * guardó bien pero que **no va a encender el aula**, porque las pantallas de
   * aula filtran por rol. Un aviso que se va solo a los cuatro segundos deja a
   * dirección creyendo que el curso ya está resuelto.
   */
  const [avisoDeRol, setAvisoDeRol] = React.useState<string | null>(null);

  /** La plantilla se pide la primera vez que hace falta. Ver `asegurarPlantilla`. */
  const [usuarios, setUsuarios] = React.useState<UsuarioDelPanel[] | null>(null);
  const [plantillaPedida, setPlantillaPedida] = React.useState(false);

  const filas = React.useMemo(
    () => (cursos && censo ? filasDeCursos(cursos, censo) : []),
    [cursos, censo],
  );
  const cobertura = React.useMemo(() => coberturaDelPlantel(filas), [filas]);

  const plantilla = React.useMemo(
    () => plantillaDeDocentes(usuarios, censo ?? []),
    [usuarios, censo],
  );

  /**
   * `GET /usuarios` es `@Roles('ADMIN')`, y un DIRECTOR —que sí puede
   * asignar— no puede leerla. El 403 no se enseña como fallo: se cae a la
   * lista corta que `plantillaDeDocentes` arma con quien ya figura en algún
   * curso, y el diálogo dice en voz alta que puede faltar gente. Decírselo es
   * lo que evita que concluya que el maestro que busca no tiene cuenta.
   */
  const asegurarPlantilla = React.useCallback(async () => {
    if (plantillaPedida) return;
    setPlantillaPedida(true);
    try {
      setUsuarios(await gobiernoUsuarios.listar(tenantId));
    } catch {
      setUsuarios(null);
    }
  }, [plantillaPedida, tenantId]);

  /** Vuelve a preguntar por UN curso. Una petición, no treinta y nueve. */
  const refrescarCurso = React.useCallback(
    async (cursoId: string): Promise<CursoConSusDocentes> => {
      try {
        const r = await asignacionDeDocentes.deCurso(tenantId, cursoId);
        const fresca: CursoConSusDocentes = { cursoId, docentes: r.docentes };
        onCursoActualizado(fresca);
        return fresca;
      } catch (e) {
        const fresca: CursoConSusDocentes = {
          cursoId,
          docentes: [],
          error: normalizarError(e).mensaje,
        };
        onCursoActualizado(fresca);
        return fresca;
      }
    },
    [tenantId, onCursoActualizado],
  );

  async function asignar(
    fila: FilaDeCurso,
    datos: { usuarioId: string; papel: PapelDocente; desde: string; hasta: string | null },
    persona: string,
  ) {
    setGuardando(true);
    try {
      const r = await asignacionDeDocentes.asignar(tenantId, fila.cursoId, datos);
      setAsignandoA(null);
      setAvisoDeRol(r.aviso);
      aviso.exito(
        estadoDeAsignacion(r) === 'vigente'
          ? `${persona} ya ve «${fila.nombre}»: sus alumnos, su lista y sus calificaciones.`
          : `Queda guardado. ${persona} verá «${fila.nombre}» a partir del ${fechaCorta(r.desde)}.`,
      );
      await refrescarCurso(fila.cursoId);
    } catch (e) {
      // El 409 lo trata el propio diálogo, que sabe ofrecer «corregir». Aquí
      // solo llegan los demás.
      throw e;
    } finally {
      setGuardando(false);
    }
  }

  async function corregir(
    en: EnEdicion,
    cambios: { papel?: PapelDocente; desde?: string; hasta?: string | null },
  ) {
    setGuardando(true);
    try {
      await asignacionDeDocentes.actualizar(tenantId, en.asignacion.id, cambios);
      setCorrigiendo(null);
      aviso.exito('Asignación corregida.');
      await refrescarCurso(en.fila.cursoId);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  async function terminar(fila: FilaDeCurso, a: AsignacionDeCurso) {
    const persona = nombreDe(a);
    const quedan = fila.docentes.filter(
      (d) => d.id !== a.id && estadoDeAsignacion(d) === 'vigente',
    ).length;
    const frases = frasesDeTerminar(persona, a.papel, fila.nombre, quedan);

    const r = await confirmar({
      titulo: frases.titulo,
      descripcion: frases.descripcion,
      advertencia: frases.advertencia,
      textoConfirmar: frases.textoConfirmar,
      destructivo: true,
    });
    if (!r.confirmado) return;

    setGuardando(true);
    try {
      await asignacionDeDocentes.terminar(tenantId, a.id);
      aviso.exito(`${persona} deja de ver «${fila.nombre}». La asignación queda como historial.`);
      await refrescarCurso(fila.cursoId);
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  function alternarHistorial(cursoId: string) {
    setAbiertos((previos) => {
      const copia = new Set(previos);
      if (copia.has(cursoId)) copia.delete(cursoId);
      else copia.add(cursoId);
      return copia;
    });
  }

  /* ── Lo que se pinta ─────────────────────────────────────────────────── */

  if (cursos === null) {
    return (
      <Envoltorio>
        <Alert severity="warning">
          No se pudieron leer los cursos del plantel, así que no se sabe cuáles tienen maestro. Eso
          no es lo mismo que decir que ninguno lo tiene.
        </Alert>
      </Envoltorio>
    );
  }

  if (cursos.length === 0) {
    return (
      <Envoltorio>
        <EstadoVacio
          titulo="El plantel todavía no tiene cursos"
          descripcion="No hay nada que asignar hasta que existan los cursos. Se dan de alta desde los grupos."
        />
      </Envoltorio>
    );
  }

  if (censo === null) {
    return (
      <Envoltorio>
        <EstadoVacio
          titulo="Todavía no se ha preguntado quién da cada curso"
          descripcion={
            <>
              Saberlo es una consulta por curso —{cursos.length} en este plantel—, así que no se
              hace sola al abrir la pantalla. La estimación de arriba sale del campo antiguo; esto
              es lo que el servidor lee de verdad para decidir qué ve cada maestro.
            </>
          }
          accion={
            <Button
              variant="contained"
              startIcon={<SearchIcon />}
              onClick={onCensar}
              disabled={censando !== null}
            >
              {censando
                ? `Preguntando… ${censando.hechos} de ${censando.total}`
                : 'Preguntar curso por curso'}
            </Button>
          }
        />
      </Envoltorio>
    );
  }

  return (
    <Envoltorio>
      <Seccion
        titulo="Curso por curso"
        descripcion="Lo que el servidor lee de verdad para decidir qué ve cada maestro. Los cursos que hoy no ve nadie van los primeros."
        acciones={
          <Button
            variant="outlined"
            size="small"
            startIcon={<SearchIcon />}
            onClick={onCensar}
            disabled={censando !== null}
          >
            {censando ? `Preguntando… ${censando.hechos} de ${censando.total}` : 'Volver a preguntar'}
          </Button>
        }
      >
        <FilaKpis>
          <Kpi
            etiqueta="Cursos con titular"
            valor={cobertura.cubiertos}
            ayuda={`de ${cobertura.cursos}`}
            tono="exito"
          />
          <Kpi
            etiqueta="Cubiertos sin titular"
            valor={cobertura.soloApoyo}
            ayuda="solo auxiliar o suplente"
            tono={cobertura.soloApoyo > 0 ? 'aviso' : 'neutro'}
            detalle="Alguien los ve y puede trabajar en ellos, pero no hay titular. El día que esa persona termine, el aula se apaga."
          />
          <Kpi
            etiqueta="Sin nadie hoy"
            valor={cobertura.apagados}
            ayuda="el aula está apagada"
            tono={cobertura.apagados > 0 ? 'peligro' : 'exito'}
            detalle="Ningún maestro los ve: no se puede pasar lista, colgar tareas ni calificar. Incluye los que ya vencieron y los que empiezan más adelante."
          />
          <Kpi
            etiqueta="No se pudieron consultar"
            valor={cobertura.ilegibles}
            ayuda="vuelve a preguntar"
            tono={cobertura.ilegibles > 0 ? 'aviso' : 'neutro'}
            detalle="«No se pudo preguntar» no es «no tiene maestro». Estos cursos no cuentan como apagados."
          />
        </FilaKpis>

        {avisoDeRol && (
          <Alert severity="warning" onClose={() => setAvisoDeRol(null)}>
            <AlertTitle>La asignación se guardó, pero el aula sigue apagada</AlertTitle>
            {avisoDeRol} Para que entre al aula hay que cambiarle el rol desde Usuarios.
          </Alert>
        )}

        {cobertura.apagados > 0 && (
          <Alert severity="error">
            <AlertTitle>
              {cobertura.apagados === 1
                ? 'Un curso no lo ve nadie'
                : `${cobertura.apagados} cursos no los ve nadie`}
            </AlertTitle>
            Van los primeros de la lista. Mientras estén así, sus alumnos no tienen quien les pase
            lista ni quien les capture una calificación.
          </Alert>
        )}

        <Stack spacing={1.5}>
          {filas.map((fila) => (
            <TarjetaCurso
              key={fila.cursoId}
              fila={fila}
              puedeGestionar={puedeGestionar}
              guardando={guardando}
              historialAbierto={abiertos.has(fila.cursoId)}
              onAlternarHistorial={() => alternarHistorial(fila.cursoId)}
              onAsignar={() => {
                void asegurarPlantilla();
                setAsignandoA(fila);
              }}
              onCorregir={(a) => setCorrigiendo({ fila, asignacion: a })}
              onTerminar={(a) => void terminar(fila, a)}
            />
          ))}
        </Stack>
      </Seccion>

      <DialogoAsignar
        fila={asignandoA}
        plantilla={plantilla}
        guardando={guardando}
        onCerrar={() => setAsignandoA(null)}
        onAsignar={asignar}
        onCorregirLaQueYaHay={(fila, usuarioId, papel) => {
          const yaHay = fila.docentes.find((d) => d.usuario?.id === usuarioId && d.papel === papel);
          setAsignandoA(null);
          if (yaHay) setCorrigiendo({ fila, asignacion: yaHay });
          else void refrescarCurso(fila.cursoId);
        }}
      />

      <DialogoCorregir
        enEdicion={corrigiendo}
        guardando={guardando}
        onCerrar={() => setCorrigiendo(null)}
        onGuardar={(cambios) => corrigiendo && void corregir(corrigiendo, cambios)}
      />
    </Envoltorio>
  );
}

/**
 * El ancla `#docentes`.
 *
 * `aula/page.tsx` remite a «Académico → docentes del curso» cuando encuentra
 * una materia sin maestro. Ese enlace apuntaba a una pantalla que no existía;
 * con el ancla puesta, cae directamente aquí en vez de en lo alto de la
 * puesta en marcha.
 */
function Envoltorio({ children }: { children: React.ReactNode }) {
  return (
    <Box id="docentes" sx={{ scrollMarginTop: 96 }}>
      <Stack spacing={2}>{children}</Stack>
    </Box>
  );
}

const nombreDe = (a: AsignacionDeCurso): string =>
  a.usuario?.nombre?.trim() || a.usuario?.email || 'Cuenta que ya no existe';

/* ── Un curso, con quien lo da ───────────────────────────────────────────── */

function TarjetaCurso({
  fila,
  puedeGestionar,
  guardando,
  historialAbierto,
  onAlternarHistorial,
  onAsignar,
  onCorregir,
  onTerminar,
}: {
  fila: FilaDeCurso;
  puedeGestionar: boolean;
  guardando: boolean;
  historialAbierto: boolean;
  onAlternarHistorial: () => void;
  onAsignar: () => void;
  onCorregir: (a: AsignacionDeCurso) => void;
  onTerminar: (a: AsignacionDeCurso) => void;
}) {
  const apagado = aulaApagada(fila.estado);
  const activas = fila.docentes.filter((d) => estadoDeAsignacion(d) !== 'terminada');
  const historial = fila.docentes.filter((d) => estadoDeAsignacion(d) === 'terminada');

  return (
    <Box
      component="article"
      sx={{
        p: 2,
        border: '1px solid var(--ae-borde)',
        borderRadius: 'var(--ae-radio-md)',
        // El aula apagada se distingue por el borde y no solo por el chip: en
        // una lista de treinta y nueve cursos, un chip pequeño no salta.
        ...(apagado ? { borderColor: 'var(--ae-peligro)', borderLeftWidth: 4 } : {}),
      }}
    >
      <Stack spacing={1.5}>
        <Stack
          direction="row"
          spacing={1}
          justifyContent="space-between"
          alignItems="flex-start"
          sx={{ flexWrap: 'wrap' }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body1" sx={{ fontWeight: 600 }}>
              {fila.nombre}
            </Typography>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
              {fila.grupo
                ? `${fila.grupo}${fila.nivel ? ` · ${nivelLegible(fila.nivel)}` : ''}`
                : 'Sin grupo'}
            </Typography>
          </Box>
          <Chip size="small" color={TONO_ESTADO[fila.estado]} label={ETIQUETA_ESTADO[fila.estado]} />
        </Stack>

        <Typography
          variant="body2"
          sx={{ color: apagado ? 'var(--ae-peligro)' : 'var(--ae-texto-suave)' }}
        >
          {consecuenciaDelCurso(fila.estado)}
        </Typography>

        {fila.error && (
          <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
            Detalle: {fila.error}
          </Typography>
        )}

        {activas.length > 0 && (
          <Stack spacing={1}>
            {activas.map((a) => (
              <FilaAsignacion
                key={a.id}
                asignacion={a}
                puedeGestionar={puedeGestionar}
                guardando={guardando}
                onCorregir={() => onCorregir(a)}
                onTerminar={() => onTerminar(a)}
              />
            ))}
          </Stack>
        )}

        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1 }}>
          {puedeGestionar && (
            <Button
              size="small"
              variant={apagado ? 'contained' : 'outlined'}
              startIcon={<GroupAddIcon />}
              onClick={onAsignar}
              disabled={guardando || fila.estado === 'ilegible'}
            >
              Asignar a alguien
            </Button>
          )}
          {historial.length > 0 && (
            <Button size="small" startIcon={<HistoryIcon />} onClick={onAlternarHistorial}>
              {historialAbierto
                ? 'Ocultar el historial'
                : `Historial (${historial.length})`}
            </Button>
          )}
        </Stack>

        <Collapse in={historialAbierto} unmountOnExit>
          <Stack spacing={1} sx={{ pt: 0.5 }}>
            <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
              Quién lo dio antes. Estas filas se conservan para poder saber quién capturó cada
              calificación; no dan acceso a nada.
            </Typography>
            {historial.map((a) => (
              <FilaAsignacion
                key={a.id}
                asignacion={a}
                puedeGestionar={puedeGestionar}
                guardando={guardando}
                onCorregir={() => onCorregir(a)}
                onTerminar={() => onTerminar(a)}
              />
            ))}
          </Stack>
        </Collapse>
      </Stack>
    </Box>
  );
}

function FilaAsignacion({
  asignacion,
  puedeGestionar,
  guardando,
  onCorregir,
  onTerminar,
}: {
  asignacion: AsignacionDeCurso;
  puedeGestionar: boolean;
  guardando: boolean;
  onCorregir: () => void;
  onTerminar: () => void;
}) {
  const estado = estadoDeAsignacion(asignacion);
  const persona = nombreDe(asignacion);
  const sinCuenta = asignacion.usuario === null;

  /**
   * Terminar una asignación que aún no ha empezado el servidor la rechaza:
   * `validarVigencia` exige `hasta > desde`, y «terminar» pone `hasta = ahora`,
   * que en una programada cae ANTES de su `desde`. Sería un 400 seguro, así
   * que en vez de ofrecerlo y fallar se dice qué hacer: corregir sus fechas.
   */
  const terminarImposible = estado === 'programada';

  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      spacing={1}
      alignItems={{ sm: 'center' }}
      sx={{
        p: 1.25,
        borderRadius: 'var(--ae-radio-sm)',
        backgroundColor: 'var(--ae-fondo-suave)',
        opacity: estado === 'terminada' ? 0.75 : 1,
      }}
    >
      <Iniciales nombre={persona} tamano={28} />
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Stack direction="row" spacing={0.75} alignItems="center" sx={{ flexWrap: 'wrap' }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {persona}
          </Typography>
          <Chip
            size="small"
            variant="outlined"
            label={PAPEL_LEGIBLE[asignacion.papel]}
            color={asignacion.papel === 'TITULAR' ? 'primary' : 'default'}
          />
          {estado === 'programada' && <Chip size="small" color="warning" label="Aún no empieza" />}
          {estado === 'terminada' && <Chip size="small" label="Terminada" />}
        </Stack>
        <Typography variant="caption" component="p" sx={{ color: 'var(--ae-texto-suave)' }}>
          {vigenciaLegible(asignacion)}
        </Typography>
        {sinCuenta && (
          <Typography variant="caption" component="p" sx={{ color: 'var(--ae-peligro)' }}>
            La cuenta a la que apunta esta asignación ya no existe.
          </Typography>
        )}
      </Box>

      {puedeGestionar && (
        <Stack direction="row" spacing={0.5}>
          <Button
            size="small"
            startIcon={<EditIcon />}
            onClick={onCorregir}
            disabled={guardando}
          >
            Corregir
          </Button>
          {estado !== 'terminada' && (
            <Tooltip
              title={
                terminarImposible
                  ? 'Todavía no empieza, así que no se puede terminar: cámbiale las fechas desde «Corregir».'
                  : 'Le pone fecha de término. La fila se conserva.'
              }
            >
              <span>
                <Button
                  size="small"
                  color="error"
                  startIcon={<EventBusyIcon />}
                  onClick={onTerminar}
                  disabled={guardando || terminarImposible}
                >
                  Terminar
                </Button>
              </span>
            </Tooltip>
          )}
        </Stack>
      )}
    </Stack>
  );
}

/* ── Asignar ─────────────────────────────────────────────────────────────── */

function DialogoAsignar({
  fila,
  plantilla,
  guardando,
  onCerrar,
  onAsignar,
  onCorregirLaQueYaHay,
}: {
  fila: FilaDeCurso | null;
  plantilla: { personas: PersonaAsignable[]; completa: boolean };
  guardando: boolean;
  onCerrar: () => void;
  onAsignar: (
    fila: FilaDeCurso,
    datos: { usuarioId: string; papel: PapelDocente; desde: string; hasta: string | null },
    persona: string,
  ) => Promise<void>;
  onCorregirLaQueYaHay: (fila: FilaDeCurso, usuarioId: string, papel: PapelDocente) => void;
}) {
  const aviso = useAviso();
  const [persona, setPersona] = React.useState<PersonaAsignable | null>(null);
  const [papel, setPapel] = React.useState<PapelDocente>('TITULAR');
  const [desde, setDesde] = React.useState('');
  const [hasta, setHasta] = React.useState('');
  /** El texto del 409, que dice desde cuándo la tiene. No es un error rojo. */
  const [yaLaTiene, setYaLaTiene] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!fila) return;
    setPersona(null);
    // Un curso sin titular vigente casi siempre necesita uno; uno que ya lo
    // tiene, casi siempre está pidiendo un apoyo. Es una sugerencia, no una
    // regla: el selector queda igual de abierto.
    setPapel(fila.docentes.some((d) => d.papel === 'TITULAR') ? 'AUXILIAR' : 'TITULAR');
    setDesde(fechaEscolarDeHoy());
    setHasta('');
    setYaLaTiene(null);
  }, [fila]);

  const veredicto = veredictoDeVigencia(desde, hasta);
  const listo = persona !== null && veredicto.ok && !guardando;

  async function enviar() {
    if (!fila || !persona || !veredicto.ok) return;
    setYaLaTiene(null);
    try {
      await onAsignar(
        fila,
        {
          usuarioId: persona.id,
          papel,
          desde: limiteDelDiaEscolar(desde, 'inicio'),
          hasta: hasta === '' ? null : limiteDelDiaEscolar(hasta, 'inicio'),
        },
        persona.nombre,
      );
    } catch (e) {
      const n = normalizarError(e);
      // 409 = «eso ya está hecho». Se enseña en ámbar, dentro del diálogo, con
      // el camino a corregir la que ya existe.
      if (n.status === 409) setYaLaTiene(n.mensaje);
      else aviso.desdeError(e);
    }
  }

  return (
    <Dialog open={fila !== null} onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (listo) void enviar();
        }}
      >
        <DialogTitle>{fila ? `Asignar a «${fila.nombre}»` : 'Asignar'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              Desde que se guarde esto —y mientras esté vigente— esa persona verá el grupo, la lista
              de alumnos y las calificaciones de este curso.
            </DialogContentText>

            {yaLaTiene && (
              <Alert
                severity="warning"
                action={
                  fila && persona ? (
                    <Button
                      size="small"
                      color="inherit"
                      onClick={() => onCorregirLaQueYaHay(fila, persona.id, papel)}
                    >
                      Corregir esa
                    </Button>
                  ) : undefined
                }
              >
                <AlertTitle>Ya la tiene</AlertTitle>
                {yaLaTiene}
              </Alert>
            )}

            <Autocomplete<PersonaAsignable, false, false, false>
              options={plantilla.personas}
              value={persona}
              onChange={(_, v) => {
                setPersona(v);
                setYaLaTiene(null);
              }}
              getOptionLabel={(o) => o.nombre}
              isOptionEqualToValue={(o, v) => o.id === v.id}
              noOptionsText="Nadie con ese nombre en la lista."
              renderOption={(props, o) => {
                const { key, ...resto } = props as React.HTMLAttributes<HTMLLIElement> & {
                  key: string;
                };
                return (
                  <Box component="li" key={key} {...resto}>
                    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                      <Iniciales nombre={o.nombre} tamano={28} />
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" noWrap>
                          {o.nombre}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'var(--ae-texto-tenue)' }}>
                          {o.email}
                          {!o.esDocente && ' · no tiene rol DOCENTE'}
                        </Typography>
                      </Box>
                    </Stack>
                  </Box>
                );
              }}
              renderInput={(params) => (
                <TextField {...params} label="Persona" required autoFocus />
              )}
            />

            {!plantilla.completa && (
              <Alert severity="info">
                Esta lista puede estar corta: sale de quien ya figura en algún curso, porque leer la
                plantilla completa del colegio está reservado a administración. Si el maestro que
                buscas no aparece, no quiere decir que no tenga cuenta.
              </Alert>
            )}

            {persona && !persona.esDocente && (
              <Alert severity="warning">
                {persona.nombre} no tiene rol DOCENTE. La asignación se guarda, pero las pantallas
                de aula filtran por rol, así que el curso seguirá sin aparecerle.
              </Alert>
            )}

            <TextField
              select
              label="Papel"
              value={papel}
              onChange={(e) => {
                setPapel(e.target.value as PapelDocente);
                setYaLaTiene(null);
              }}
              helperText={PAPEL_EXPLICADO[papel]}
              fullWidth
            >
              {PAPELES_DOCENTE.map((p) => (
                <MenuItem key={p} value={p}>
                  {PAPEL_LEGIBLE[p]}
                </MenuItem>
              ))}
            </TextField>

            <CamposDeVigencia
              desde={desde}
              hasta={hasta}
              error={veredicto.ok ? null : veredicto.mensaje}
              onDesde={setDesde}
              onHasta={setHasta}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={!listo}>
            Asignar
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ── Corregir ────────────────────────────────────────────────────────────── */

function DialogoCorregir({
  enEdicion,
  guardando,
  onCerrar,
  onGuardar,
}: {
  enEdicion: EnEdicion | null;
  guardando: boolean;
  onCerrar: () => void;
  onGuardar: (cambios: { papel?: PapelDocente; desde?: string; hasta?: string | null }) => void;
}) {
  const [papel, setPapel] = React.useState<PapelDocente>('TITULAR');
  const [desde, setDesde] = React.useState('');
  const [hasta, setHasta] = React.useState('');

  React.useEffect(() => {
    if (!enEdicion) return;
    const a = enEdicion.asignacion;
    setPapel(a.papel);
    setDesde(a.desde.slice(0, 10));
    setHasta(a.hasta ? a.hasta.slice(0, 10) : '');
  }, [enEdicion]);

  const veredicto = veredictoDeVigencia(desde, hasta);
  const original = enEdicion?.asignacion;
  const teniaHasta = Boolean(original?.hasta);
  /** Vaciar `hasta` no es «dejarlo igual»: es revivir la asignación. */
  const revive = teniaHasta && hasta === '' && estadoDeAsignacion({ desde, hasta: null }) !== 'programada';

  return (
    <Dialog open={enEdicion !== null} onClose={onCerrar} fullWidth maxWidth="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!veredicto.ok || guardando) return;
          onGuardar({
            papel,
            desde: limiteDelDiaEscolar(desde, 'inicio'),
            hasta: hasta === '' ? null : limiteDelDiaEscolar(hasta, 'inicio'),
          });
        }}
      >
        <DialogTitle>
          {original ? `Corregir a ${nombreDe(original)}` : 'Corregir la asignación'}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            <DialogContentText component="div">
              {enEdicion && (
                <>
                  En «{enEdicion.fila.nombre}». Cambiar el papel no cambia lo que ve: los tres dan
                  el mismo acceso al curso. Lo que sí cambia lo que ve son las fechas.
                </>
              )}
            </DialogContentText>

            <TextField
              select
              label="Papel"
              value={papel}
              onChange={(e) => setPapel(e.target.value as PapelDocente)}
              helperText={PAPEL_EXPLICADO[papel]}
              fullWidth
            >
              {PAPELES_DOCENTE.map((p) => (
                <MenuItem key={p} value={p}>
                  {PAPEL_LEGIBLE[p]}
                </MenuItem>
              ))}
            </TextField>

            <CamposDeVigencia
              desde={desde}
              hasta={hasta}
              error={veredicto.ok ? null : veredicto.mensaje}
              onDesde={setDesde}
              onHasta={setHasta}
            />

            {revive && (
              <Alert severity="info">
                Al quitar la fecha de término, esta persona vuelve a ver el curso y sus alumnos sin
                caducidad.
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={onCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={!veredicto.ok || guardando}>
            Guardar
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

/* ── Las dos fechas, con la letra pequeña de `hasta` ─────────────────────── */

function CamposDeVigencia({
  desde,
  hasta,
  error,
  onDesde,
  onHasta,
}: {
  desde: string;
  hasta: string;
  error: string | null;
  onDesde: (v: string) => void;
  onHasta: (v: string) => void;
}) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
      <TextField
        label="Empieza a darlo"
        type="date"
        required
        value={desde}
        onChange={(e) => onDesde(e.target.value)}
        InputLabelProps={{ shrink: true }}
        fullWidth
      />
      <TextField
        label="Deja de darlo"
        type="date"
        value={hasta}
        onChange={(e) => onHasta(e.target.value)}
        InputLabelProps={{ shrink: true }}
        error={error !== null}
        // `hasta` es exclusivo y eso hay que decirlo aquí, no en la
        // documentación: quien escribe «12 de mayo» pensando «hasta el 12
        // inclusive» deja al maestro fuera de su grupo un día antes.
        helperText={
          error ??
          'Ese día ya no ve el curso. Déjalo en blanco si lo da sin fecha de término.'
        }
        fullWidth
      />
    </Stack>
  );
}
