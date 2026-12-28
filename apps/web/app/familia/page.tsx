'use client';

import * as React from 'react';
import { Box, Stack } from '@mui/material';
import type { HijoPortalFamilia, MarcajeAsistencia } from '@escuela/dominio';
import { colegiaturas, portalFamilia } from '../../lib/api';
import type { AcumuladoDelHijo, AvisoDelPortal } from '../../lib/api';
import { EstadoError, EstadoVacio, Pagina, Seccion, usePermisos } from '../../components/ui';
import { useUsuario } from '../../components/sesion-guard';
import { ZONA_ESCOLAR, fechaEscolarDeHoy, fechaLarga, zonaUsable } from '../../lib/reloj';
import { useJornada } from '../../lib/jornada';
import { pesos } from '../../lib/formato';
import { nombreDePila } from '../../lib/nombre';
import { TarjetaHijo, TarjetaHijoEsqueleto } from './_piezas/tarjeta-hijo';
import { ResumenDeLaFamilia } from './_piezas/resumen-pendientes';
import { BloqueAvisos, BloquePagos } from './_piezas/bloques';
import { PermisosDeRostro } from './_piezas/consentimientos';
import { EsqueletoDeSeccion, altoDeRostro } from './_piezas/esqueletos';
import { avisosDeAcceso } from './_piezas/avisos';
import { cargosDeColegiaturas, cargosDeCuota } from './_piezas/cargos';
import { estadoDelDia, marcajesPorAlumno, type EstadoDelDia } from './_piezas/dia-escolar';
import { ordenarHijos } from './_piezas/orden-hijos';
import { CARGANDO, useFuente, type Carga } from './_piezas/fuente';
import {
  casillaDeAvisos,
  casillaDeEntradas,
  casillaDePagos,
  casillaDeRostro,
  type Casilla,
  type ClaveCasilla,
} from './_piezas/pendientes';

/* ══════════════════════════════════════════════════════════════════════════
   LA PORTADA DE LA FAMILIA

   Un papá abre esto de pie, con una mano, y en treinta segundos quiere saber
   cuatro cosas, en este orden:

     1. ¿Llegó mi hijo? ¿A qué hora? ¿Ya salió?        → «Hoy»
     2. ¿Me mandaron algo?                              → «Avisos»
     3. ¿Debo dinero?                                   → «Pagos»
     4. ¿Qué le autoricé al colegio?                    → «Entrar con la cara»

   Arriba va una tira con las cuatro respuestas en una cifra, y cada casilla
   lleva a su bloque o a su pantalla. Solo accesos: no hay tareas,
   calificaciones ni calendario (11-12-2026).

   ── Carga en dos fases, a propósito ──

   La fase 1 es la respuesta a «¿llegó?»: los hijos, los marcajes del día, la
   jornada del plantel y el acumulado de días sin entrada. Bloquea «Hoy» hasta
   tenerlos todos, para que cada tarjeta se pinte UNA vez con su alto final.
   La fase 2 son las tres fuentes que pueden fallar sin tumbar nada
   (`useFuente`): avisos, cobranza y permisos de rostro. Si cobranza está
   caída, el papá sigue viendo que su hija entró a las 7:43.

   Cada bloque tiene los cuatro estados dichos en voz alta: esqueleto del alto
   final, vacío que dice algo, error con «Reintentar» y, si el servidor
   responde 403, ausencia (la entrada no se enseña a quien no le toca).
   ══════════════════════════════════════════════════════════════════════════ */

/** Destino de la tira: `tabIndex={-1}` para que reciba el foco al saltar. */
function Ancla({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <Box
      id={id}
      tabIndex={-1}
      sx={{
        scrollMarginTop: 'calc(var(--ae-barra-alto, 64px) + 16px)',
        outline: 'none',
        minWidth: 0,
      }}
    >
      {children}
    </Box>
  );
}

export default function PortalFamiliaPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const tenantId = yo?.tenantId;

  /**
   * Quién tiene expediente de familia. Sin este corte, un ADMIN que abre
   * `/familia` recibe del estado de cuenta los cargos del colegio entero y la
   * pantalla del papá le enseñaba «Por pagar» con alumnos ajenos. La ruta de
   * hijos ya le responde 403; lo demás hay que no pedirlo.
   */
  const tieneExpediente = permisos.esTutor || Boolean(yo?.tutorId);

  // ── Fase 1: lo que contesta «¿llegó?» ───────────────────────────────────
  const [hijos, setHijos] = React.useState<HijoPortalFamilia[] | null>(null);
  const [marcajes, setMarcajes] = React.useState<MarcajeAsistencia[]>([]);
  const [acumulado, setAcumulado] = React.useState<AcumuladoDelHijo[]>([]);
  const [error, setError] = React.useState<unknown>(null);
  /* De qué día son los marcajes en pantalla. La primera petición sale antes de
     saber la zona del plantel (va en paralelo con `GET /jornada`) y pide el día
     de `ZONA_ESCOLAR`; si la zona del plantel resulta estar ya en otro día, se
     vuelven a pedir. Juzgar los marcajes del miércoles con el reloj del martes
     por la noche daba «no llegó» a quien sí entró. */
  const [fechaDeMarcajes, setFechaDeMarcajes] = React.useState<string | null>(null);

  const cargarHoy = React.useCallback(
    async (zona: string = ZONA_ESCOLAR) => {
      if (!tenantId || !tieneExpediente) return;
      setError(null);
      // El día se calcula en la zona del colegio, no en la del teléfono.
      const fecha = fechaEscolarDeHoy(new Date(), zona);
      try {
        const [h, a, ac] = await Promise.all([
          portalFamilia.hijos(tenantId),
          portalFamilia.asistenciaDelDia(tenantId, fecha),
          // Si el acumulado falla, la tarjeta solo se queda sin su renglón de días sin entrada: no es lo que vino a ver.
          portalFamilia.acumulado(tenantId).catch(() => [] as AcumuladoDelHijo[]),
        ]);
        setFechaDeMarcajes(fecha);
        // Orden estable y no el que venga: con tres hijos, las tarjetas no se reordenan solas de un día a otro.
        setHijos(ordenarHijos(h));
        setMarcajes(a);
        setAcumulado(ac);
      } catch (e) {
        setError(e);
      }
    },
    [tenantId, tieneExpediente],
  );

  // ── Fase 2: lo que puede fallar solo ────────────────────────────────────
  const avisos = useFuente<AvisoDelPortal[]>(
    tenantId && tieneExpediente
      ? async () => avisosDeAcceso((await portalFamilia.avisos(tenantId)) as AvisoDelPortal[])
      : null,
    `avisos:${tenantId ?? ''}:${tieneExpediente}`,
  );
  const cargos = useFuente(
    tenantId && tieneExpediente
      ? async () => {
          // Las dos a la vez: con una sola, «No debes nada» podía ser mentira.
          const [cuenta, cuota] = await Promise.all([
            colegiaturas.estadoDeCuenta(tenantId),
            portalFamilia.cargos(tenantId),
          ]);
          return [...cargosDeColegiaturas(cuenta), ...cargosDeCuota(cuota)];
        }
      : null,
    `cargos:${tenantId ?? ''}:${tieneExpediente}`,
  );
  const permisosDeRostro = useFuente(
    tenantId && tieneExpediente ? () => portalFamilia.consentimientos(tenantId) : null,
    `rostro:${tenantId ?? ''}:${tieneExpediente}`,
  );

  React.useEffect(() => {
    void cargarHoy();
  }, [cargarHoy]);

  const marcajesDe = React.useMemo(() => marcajesPorAlumno(marcajes), [marcajes]);
  const acumuladoDe = React.useMemo(() => new Map(acumulado.map((a) => [a.alumnoId, a])), [acumulado]);

  // La jornada por nivel decide si la tarjeta del que aún no llega nombra la hora de cierre.
  const { jornada, porNivel, cargando: jornadaCargando } = useJornada(
    tieneExpediente ? (tenantId ?? null) : null,
  );
  const zonaDelPlantel = zonaUsable(jornada?.zona);
  const fechaDelPlantel = fechaEscolarDeHoy(new Date(), zonaDelPlantel);
  const zonaDeHoy = fechaDeMarcajes === fechaDelPlantel ? zonaDelPlantel : ZONA_ESCOLAR;
  React.useEffect(() => {
    if (fechaDeMarcajes !== null && fechaDeMarcajes !== fechaDelPlantel) {
      void cargarHoy(zonaDelPlantel);
    }
  }, [fechaDeMarcajes, fechaDelPlantel, zonaDelPlantel, cargarHoy]);

  const hoyListo =
    error != null || (hijos !== null && !jornadaCargando && fechaDeMarcajes === fechaDelPlantel);

  const estados = React.useMemo<EstadoDelDia[] | null>(() => {
    if (!hijos || !hoyListo || error != null) return null;
    return hijos.map((h) =>
      estadoDelDia(marcajesDe.get(h.id) ?? [], porNivel.get(h.nivel) ?? null, undefined, zonaDeHoy),
    );
  }, [hijos, hoyListo, error, marcajesDe, porNivel, zonaDeHoy]);

  // ── La tira: una casilla por pregunta ───────────────────────────────────
  const casillas = React.useMemo(() => {
    const hoy: Carga<EstadoDelDia[]> =
      error != null ? { estado: 'error', error } : estados ? { estado: 'listo', datos: estados } : CARGANDO;
    const rostro = hijos === null && error == null ? CARGANDO : permisosDeRostro.carga;
    return [
      casillaDeEntradas(hoy),
      casillaDeAvisos(avisos.carga),
      casillaDePagos(cargos.carga, pesos),
      casillaDeRostro(hijos ?? [], rostro),
    ].filter((c): c is Casilla => c !== null);
  }, [error, estados, avisos.carga, cargos.carga, permisosDeRostro.carga, hijos]);

  const reintentar = (clave: ClaveCasilla) => {
    if (clave === 'entradas') void cargarHoy(zonaDelPlantel);
    else if (clave === 'avisos') avisos.recargar();
    else if (clave === 'pagos') cargos.recargar();
    else permisosDeRostro.recargar();
  };

  // Sin expediente de familia esta pantalla no tiene nada que enseñar, y pedir los datos igualmente
  // enseñaría el dinero de todo el colegio en el sitio donde debería ir el de un hijo.
  if (!tieneExpediente) {
    return (
      <Pagina titulo="Mi familia">
        <EstadoVacio
          titulo="Tu cuenta no tiene hijos vinculados"
          descripcion="Esta pantalla es para papás y mamás. Para ver a una familia, entra por Familias."
        />
      </Pagina>
    );
  }

  const nombre = nombreDePila(yo?.nombre);
  const sinHijos = hoyListo && error == null && hijos !== null && hijos.length === 0;
  const nHijos = hijos?.length ?? 1;

  return (
    <Pagina titulo={nombre ? `Hola, ${nombre}` : 'Mi familia'} descripcion={fechaLarga()}>
      {!sinHijos && <ResumenDeLaFamilia casillas={casillas} onReintentar={reintentar} />}

      <Box
        sx={{
          display: 'grid',
          gap: 3,
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' },
          alignItems: 'start',
        }}
      >
        {/* ══ 1. HOY ═══════════════════════════════════════════════════════ */}
        <Ancla id="hoy">
          <Seccion titulo="Hoy">
            {error != null && (
              <EstadoError error={error} onReintentar={() => void cargarHoy(zonaDelPlantel)} />
            )}

            {!hoyListo && <TarjetaHijoEsqueleto />}

            {sinHijos && (
              <EstadoVacio
                titulo="Aún no hay hijos vinculados"
                descripcion="El colegio los vincula con tu cuenta. Si ya te dieron de alta, avísales."
              />
            )}

            {hoyListo && error == null && hijos !== null && hijos.length > 0 && (
              <Stack spacing={2}>
                {hijos.map((hijo, i) => (
                  <TarjetaHijo
                    key={hijo.id}
                    hijo={hijo}
                    estado={estados?.[i] ?? estadoDelDia([], null, undefined, zonaDeHoy)}
                    faltas={acumuladoDe.get(hijo.id)?.faltas ?? null}
                  />
                ))}
              </Stack>
            )}
          </Seccion>
        </Ancla>

        {/* Debajo de «Hoy» no se enseña nada hasta que «Hoy» tiene su alto final (en una columna, nada brinca);
            en pantalla ancha va al lado y se enseña desde el primer cuadro. */}
        <Stack
          spacing={3}
          sx={{ display: { xs: hoyListo ? 'flex' : 'none', lg: 'flex' }, minWidth: 0 }}
        >
          {/* ══ 2. AVISOS ════════════════════════════════════════════════ */}
          {avisos.carga.estado !== 'sin-permiso' && (
            <Seccion titulo="Avisos">
              <BloqueAvisos carga={avisos.carga} hijos={hijos ?? []} onReintentar={avisos.recargar} />
            </Seccion>
          )}

          {/* ══ 3. PAGOS ═════════════════════════════════════════════════ */}
          {cargos.carga.estado !== 'sin-permiso' && (
            <Seccion titulo="Pagos">
              <BloquePagos
                carga={hijos === null && error == null ? CARGANDO : cargos.carga}
                hijos={hijos ?? []}
                onReintentar={cargos.recargar}
              />
            </Seccion>
          )}

          {/* ══ 4. ROSTRO ════════════════════════════════════════════════ */}
          {permisosDeRostro.carga.estado !== 'sin-permiso' && !sinHijos && (
            <Ancla id="rostro">
              <Seccion titulo="Entrar con la cara">
                {permisosDeRostro.carga.estado === 'cargando' || (hijos === null && error == null) ? (
                  <EsqueletoDeSeccion
                    alto={altoDeRostro(nHijos)}
                    etiqueta="Cargando tus permisos"
                  />
                ) : permisosDeRostro.carga.estado === 'error' ? (
                  <EstadoError error={permisosDeRostro.carga.error} onReintentar={permisosDeRostro.recargar} />
                ) : (
                  tenantId &&
                  hijos !== null &&
                  hijos.length > 0 && (
                    <PermisosDeRostro
                      tenantId={tenantId}
                      hijos={hijos}
                      consentimientos={permisosDeRostro.carga.datos}
                      onCambio={permisosDeRostro.refrescar}
                    />
                  )
                )}
              </Seccion>
            </Ancla>
          )}
        </Stack>
      </Box>
    </Pagina>
  );
}
