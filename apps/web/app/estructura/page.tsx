'use client';

import * as React from 'react';
import { Alert, Button, Stack, Tab, Tabs, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AccountTreeIcon from '@mui/icons-material/AccountTreeOutlined';
import EventIcon from '@mui/icons-material/EventOutlined';

import {
  Cargando,
  EstadoError,
  EstadoVacio,
  Pagina,
  Seccion,
  useAviso,
  useConfirmar,
  usePermisos,
} from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import {
  estructuraEscolar,
  mensajeDeError,
  type CicloDeEstructura,
  type GrupoDeEstructura,
  type ResumenDeEstructura,
} from '../../lib/api';
import { fechaEscolarDeHoy } from '../../lib/reloj';
import type { Calendario } from '@escuela/dominio';

import { TarjetasDeCiclos } from './_piezas/ciclos';
import { DialogoCiclo, DialogoGrupo, type CambiosDeGrupo, type DatosDeLote } from './_piezas/dialogos';
import { BotonArchivados, ListaDeGrupos } from './_piezas/grupos';
import { cicloInicial, estadoDeCiclo } from './_piezas/formulario';

/**
 * Ciclos y grupos — lo primero que un colegio nuevo tiene que poder hacer solo.
 *
 * ── Lo que había ──
 *
 * Nada. La pantalla de alta decía «crea el ciclo y los grupos» y no había dónde: el ciclo salía de la base de
 * datos y los grupos de un sembrado, con nombres en texto libre («1o Primaria A», «primero A», «1°A»). Un colegio
 * que no era el de la demostración no podía empezar sin que alguien de soporte tocara la base.
 *
 * ── Lo que hace esta ──
 *
 * Un ciclo vigente por calendario (activar uno cierra el anterior del mismo calendario), sin fechas encimadas. Un
 * colegio con universidad ve una pestaña por calendario: universidad lleva su propio ciclo, con sus fechas y su
 * cierre (`docs/SPEC-CALENDARIOS.md`); uno sin universidad no ve pestañas. Los grupos se crean por
 * nivel, grado y letra —«1º a 6º, A y B» son doce de un golpe— y el nombre sale solo. Archivar saca un grupo de
 * las listas sin borrar su historia, y solo se puede si no tiene alumnos activos ni cursos. El cupo es un tope
 * duro: con el grupo lleno no entra nadie más. Una dirección con nivel o carrera ve y crea solo lo suyo y no abre
 * ni cierra ciclos (eso cambia todo el colegio).
 */
export default function EstructuraPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;

  const [datos, setDatos] = React.useState<ResumenDeEstructura | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [guardando, setGuardando] = React.useState(false);
  const [cicloId, setCicloId] = React.useState<string | null>(null);
  const [calendario, setCalendario] = React.useState<Calendario>('ESCOLAR_SEP');
  const [verArchivados, setVerArchivados] = React.useState(false);
  const [dialogoCiclo, setDialogoCiclo] = React.useState<{ ciclo: CicloDeEstructura | null } | null>(null);
  const [dialogoGrupo, setDialogoGrupo] = React.useState<{ grupo: GrupoDeEstructura | null } | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      setDatos(await estructuraEscolar.resumen(tenantId));
    } catch (e) {
      setError(e);
      setDatos((previo) => previo ?? { puedeGestionarCiclos: false, alcance: null, ciclos: [], grupos: [], programas: [] });
    }
  }, [tenantId]);

  React.useEffect(() => {
    if (permisos.puedeGestionarProgramas) void cargar();
  }, [cargar, permisos.puedeGestionarProgramas]);

  const calendarios = React.useMemo(
    () => datos?.calendarios ?? [{ calendario: 'ESCOLAR_SEP' as const, nombre: 'Básica y media superior' }],
    [datos],
  );
  // La pestaña elegida sigue mientras exista; si el colegio dejó de usarla, se vuelve a la primera.
  React.useEffect(() => {
    if (!calendarios.some((c) => c.calendario === calendario)) setCalendario(calendarios[0]?.calendario ?? 'ESCOLAR_SEP');
  }, [calendarios, calendario]);
  const ciclos = React.useMemo(
    () => (datos?.ciclos ?? []).filter((c) => (c.calendario ?? 'ESCOLAR_SEP') === calendario),
    [datos, calendario],
  );
  // El ciclo que se abre al entrar, y el que sigue abierto mientras exista (si se borrara, se vuelve al inicial).
  React.useEffect(() => {
    if (!datos) return;
    setCicloId((actual) => (actual && ciclos.some((c) => c.id === actual) ? actual : cicloInicial(ciclos)));
  }, [datos, ciclos]);
  const nombreCalendario = calendarios.find((c) => c.calendario === calendario)?.nombre ?? '';
  const variosCalendarios = calendarios.length > 1;
  const deQuien = variosCalendarios ? `de ${nombreCalendario.toLowerCase()}` : 'de todo el colegio';

  const ciclo = ciclos.find((c) => c.id === cicloId) ?? null;
  const cerrado = ciclo ? estadoDeCiclo(ciclo) === 'cerrado' : false;
  const delCiclo = React.useMemo(() => (datos?.grupos ?? []).filter((g) => g.cicloId === cicloId), [datos, cicloId]);
  const archivados = delCiclo.filter((g) => g.archivadoEn).length;
  const visibles = React.useMemo(
    () => delCiclo.filter((g) => verArchivados || !g.archivadoEn),
    [delCiclo, verArchivados],
  );
  const hoy = fechaEscolarDeHoy();

  /* ── Acciones ──────────────────────────────────────────────────────────── */

  async function correr(accion: () => Promise<void>) {
    setGuardando(true);
    try {
      await accion();
    } catch (e) {
      aviso.desdeError(e);
    } finally {
      setGuardando(false);
    }
  }

  const guardarCiclo = (d: { nombre: string; inicia: string; termina: string }) =>
    tenantId &&
    correr(async () => {
      const previo = dialogoCiclo?.ciclo ?? null;
      if (previo) {
        await estructuraEscolar.editarCiclo(tenantId, previo.id, d);
        aviso.exito(`Ciclo ${d.nombre} actualizado.`);
      } else {
        const nuevo = await estructuraEscolar.crearCiclo(tenantId, { ...d, calendario });
        aviso.exito(
          nuevo.vigente
            ? `Ciclo ${nuevo.nombre} creado y vigente. Ahora crea sus grupos.`
            : `Ciclo ${nuevo.nombre} creado. Quedó por activar: hazlo vigente cuando empiece.`,
        );
        setCicloId(nuevo.id);
      }
      setDialogoCiclo(null);
      await cargar();
    });

  async function activar(c: CicloDeEstructura) {
    if (!tenantId) return;
    const vigente = ciclos.find((x) => estadoDeCiclo(x) === 'vigente');
    const r = await confirmar({
      titulo: `¿Hacer vigente el ciclo ${c.nombre}?`,
      descripcion: vigente ? (
        <>
          Pasa a ser el ciclo en curso {deQuien}. El ciclo <strong>{vigente.nombre}</strong> se cierra y{' '}
          <strong>no vuelve a abrirse</strong>: con él se cierran boletas y cargos.
        </>
      ) : (
        `Pasa a ser el ciclo en curso ${deQuien}.`
      ),
      destructivo: Boolean(vigente),
      textoConfirmar: 'Hacer vigente',
    });
    if (!r.confirmado) return;
    await correr(async () => {
      const res = await estructuraEscolar.activarCiclo(tenantId, c.id);
      aviso.exito(
        res.cerrados.length > 0
          ? `${c.nombre} es el ciclo vigente. Se cerró ${res.cerrados.join(', ')}.`
          : `${c.nombre} es el ciclo vigente.`,
      );
      setCicloId(c.id);
      await cargar();
    });
  }

  async function cerrarCiclo(c: CicloDeEstructura) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Cerrar el ciclo ${c.nombre}?`,
      descripcion:
        'Un ciclo cerrado no se edita, no recibe grupos nuevos y no vuelve a abrirse. ' +
        (c.vigente
          ? `${variosCalendarios ? `${nombreCalendario} se queda` : 'El colegio se queda'} sin ciclo vigente hasta que actives otro.`
          : ''),
      destructivo: true,
      textoConfirmar: 'Cerrar el ciclo',
    });
    if (!r.confirmado) return;
    await correr(async () => {
      await estructuraEscolar.cerrarCiclo(tenantId, c.id);
      aviso.exito(`Ciclo ${c.nombre} cerrado.`);
      await cargar();
    });
  }

  const crearGrupos = (lote: DatosDeLote) =>
    tenantId &&
    ciclo &&
    correr(async () => {
      // Uno por uno: si alguno falla (otra persona lo creó hace un momento), los demás ya quedaron y se dice cuáles.
      let hechos = 0;
      const fallas: string[] = [];
      for (const g of lote.grupos) {
        try {
          await estructuraEscolar.crearGrupo(tenantId, {
            cicloId: ciclo.id,
            nivel: g.nivel,
            grado: g.grado,
            letra: g.letra,
            programaId: lote.programaId,
            cupo: lote.cupo,
          });
          hechos += 1;
        } catch (e) {
          fallas.push(`${g.nombre}: ${mensajeDeError(e)}`);
        }
      }
      if (hechos > 0) {
        aviso.exito(hechos === 1 ? 'Grupo creado.' : `${hechos} grupos creados.`);
      }
      if (fallas.length > 0) {
        aviso.aviso(
          `${fallas.length === 1 ? 'No se creó 1 grupo' : `No se crearon ${fallas.length} grupos`}. ${fallas.slice(0, 2).join(' · ')}`,
        );
      } else {
        setDialogoGrupo(null);
      }
      await cargar();
    });

  const editarGrupo = (c: CambiosDeGrupo) =>
    tenantId &&
    dialogoGrupo?.grupo &&
    correr(async () => {
      const g = dialogoGrupo.grupo!;
      const guardado = await estructuraEscolar.editarGrupo(tenantId, g.id, {
        nivel: c.nivel,
        grado: c.grado,
        letra: c.letra,
        programaId: c.programaId,
        cupo: c.cupo,
      });
      aviso.exito(`${guardado.nombre} actualizado.`);
      setDialogoGrupo(null);
      await cargar();
    });

  async function archivar(g: GrupoDeEstructura) {
    if (!tenantId) return;
    const r = await confirmar({
      titulo: `¿Archivar ${g.nombre}?`,
      descripcion:
        'Sale de las listas y de los selectores. No se borra nada de su historia y lo puedes restaurar cuando quieras.',
      textoConfirmar: 'Archivar',
    });
    if (!r.confirmado) return;
    await correr(async () => {
      await estructuraEscolar.archivarGrupo(tenantId, g.id);
      aviso.exito(`${g.nombre} archivado.`);
      await cargar();
    });
  }

  const restaurar = (g: GrupoDeEstructura) =>
    tenantId &&
    correr(async () => {
      await estructuraEscolar.restaurarGrupo(tenantId, g.id);
      aviso.exito(`${g.nombre} vuelve a estar activo.`);
      await cargar();
    });

  /* ── Pintura ───────────────────────────────────────────────────────────── */

  if (!permisos.puedeGestionarProgramas) {
    return (
      <Pagina titulo="Ciclos y grupos">
        <EstadoVacio
          titulo="Esta pantalla no es para tu rol"
          descripcion="Los ciclos y los grupos del colegio los administra administración, rectoría o control escolar; una dirección, los de su nivel o carrera."
          icono={<AccountTreeIcon />}
        />
      </Pagina>
    );
  }

  const cargando = datos === null;
  const puedeCiclos = datos?.puedeGestionarCiclos ?? false;
  const sinCiclos = !cargando && ciclos.length === 0;
  const hayVigente = ciclos.some((c) => estadoDeCiclo(c) === 'vigente');

  return (
    <Pagina
      titulo="Ciclos y grupos"
      descripcion="El año escolar y los grupos que lo forman: lo primero que se arma al abrir el colegio y lo que se renueva cada año."
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}

      {cargando ? (
        <Cargando etiqueta="Cargando el ciclo y los grupos…" alto={360} />
      ) : (
        <>
          {variosCalendarios && (
            <Tabs
              value={calendario}
              onChange={(_, c: Calendario) => setCalendario(c)}
              aria-label="Calendario"
              data-scroll-x=""
              variant="scrollable"
              scrollButtons={false}
            >
              {calendarios.map((c) => (
                <Tab key={c.calendario} value={c.calendario} label={c.nombre} />
              ))}
            </Tabs>
          )}
          <Seccion
            titulo={variosCalendarios ? `Ciclo de ${nombreCalendario.toLowerCase()}` : 'Ciclo escolar'}
            descripcion={
              variosCalendarios
                ? 'Este calendario lleva su propio ciclo, con sus fechas y su cierre. Al activar el siguiente, solo se cierra el anterior de este calendario.'
                : 'Solo uno es el vigente. Al activar el siguiente, el anterior se cierra.'
            }
            acciones={
              puedeCiclos && !sinCiclos ? (
                // El botón lleno de la pantalla es el de los grupos; con ciclos ya creados, el nuevo ciclo es secundario.
                <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setDialogoCiclo({ ciclo: null })}>
                  Nuevo ciclo
                </Button>
              ) : undefined
            }
          >
            {sinCiclos ? (
              <EstadoVacio
                titulo="Todavía no hay un ciclo escolar"
                descripcion={
                  puedeCiclos
                    ? 'Es lo primero: sin ciclo no se pueden crear grupos. Ya te proponemos el nombre y las fechas.'
                    : 'Lo abre administración, rectoría o control escolar. Cuando exista, aquí aparecerán sus grupos.'
                }
                icono={<EventIcon />}
                accion={
                  puedeCiclos ? (
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogoCiclo({ ciclo: null })}>
                      Crear el ciclo
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {!hayVigente && (
                  <Alert severity="warning">
                    {variosCalendarios ? `${nombreCalendario} no tiene` : 'El colegio no tiene'} un ciclo vigente.{' '}
                    {puedeCiclos
                      ? 'Haz vigente uno de los de abajo o crea el que sigue.'
                      : 'Pídele a administración que active uno.'}
                  </Alert>
                )}
                <TarjetasDeCiclos
                  ciclos={ciclos}
                  seleccionado={cicloId}
                  puedeGestionar={puedeCiclos}
                  ocupado={guardando}
                  onElegir={setCicloId}
                  onEditar={(c) => setDialogoCiclo({ ciclo: c })}
                  onActivar={(c) => void activar(c)}
                  onCerrar={(c) => void cerrarCiclo(c)}
                />
              </>
            )}
          </Seccion>

          {ciclo && (
            <Seccion
              titulo={`Grupos de ${ciclo.nombre}`}
              descripcion={
                cerrado
                  ? 'Este ciclo está cerrado: sus grupos se consultan pero ya no cambian.'
                  : 'Un grupo es un nivel, un grado y una letra. El cupo cuenta alumnos activos.'
              }
              acciones={
                <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                  <BotonArchivados
                    cuantos={archivados}
                    viendo={verArchivados}
                    onCambiar={() => setVerArchivados((v) => !v)}
                  />
                  {!cerrado && (
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogoGrupo({ grupo: null })}>
                      Nuevos grupos
                    </Button>
                  )}
                </Stack>
              }
            >
              {datos.alcance && (
                <Alert severity="info">
                  Tu cuenta dirige una parte del colegio: aquí ves y creas solo los grupos de tu nivel o carrera.
                </Alert>
              )}
              <ListaDeGrupos
                grupos={visibles}
                cerrado={cerrado}
                ocupado={guardando}
                onEditar={(g) => setDialogoGrupo({ grupo: g })}
                onArchivar={(g) => void archivar(g)}
                onRestaurar={(g) => void restaurar(g)}
                vacio={{
                  titulo: 'Este ciclo todavía no tiene grupos',
                  descripcion: cerrado
                    ? 'Un ciclo cerrado ya no recibe grupos nuevos.'
                    : 'Elige el nivel, marca los grados y las letras, y se crean todos de una vez.',
                  accion: cerrado ? undefined : (
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogoGrupo({ grupo: null })}>
                      Crear los grupos
                    </Button>
                  ),
                }}
              />
              {delCiclo.length > 0 && (
                <Typography variant="body2" sx={{ color: 'var(--ae-texto-suave)' }}>
                  Para pasar alumnos de un grupo a otro, usa Alumnos. Un grupo con alumnos activos o con cursos no se
                  archiva.
                </Typography>
              )}
            </Seccion>
          )}
        </>
      )}

      <DialogoCiclo
        abierto={dialogoCiclo !== null}
        ciclo={dialogoCiclo?.ciclo ?? null}
        ciclos={ciclos}
        hoy={hoy}
        guardando={guardando}
        onCerrar={() => setDialogoCiclo(null)}
        onGuardar={(d) => void guardarCiclo(d)}
      />

      <DialogoGrupo
        abierto={dialogoGrupo !== null}
        grupo={dialogoGrupo?.grupo ?? null}
        ciclo={ciclo}
        gruposDelCiclo={delCiclo}
        alcance={datos?.alcance ?? null}
        programas={datos?.programas ?? []}
        guardando={guardando}
        onCerrar={() => setDialogoGrupo(null)}
        onCrear={(l) => void crearGrupos(l)}
        onEditar={(c) => void editarGrupo(c)}
      />
    </Pagina>
  );
}
