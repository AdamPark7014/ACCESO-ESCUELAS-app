'use client';

import * as React from 'react';
import Link from 'next/link';
import EventAvailableIcon from '@mui/icons-material/EventAvailableOutlined';
import LockIcon from '@mui/icons-material/LockOutlined';

import { Cargando, EstadoError, EstadoVacio, Pagina, useAviso, useConfirmar, usePermisos } from '../../../components/ui';
import { useUsuario } from '../../../components/sesion-guard';
import { VistaInscripcion } from '../../../components/universidad/vista-inscripcion';
import { miInscripcion, type ProyeccionInscripcion, type ResultadoInscripcion } from '../../../lib/api-universidad';
import { pesos } from '../../../lib/formato';

/**
 * Inscripción en línea del universitario (bloque 5). El alumno arma su horario con las secciones publicadas de su
 * plan, desde su cita y hasta el cierre; cada alta y cada baja rehace su póliza por créditos. La regla vive en la
 * API (cupo, choque, prerrequisitos, tope de créditos, bloqueos): aquí solo se enseña antes de pulsar.
 */
export default function MiInscripcionPage() {
  const yo = useUsuario();
  const permisos = usePermisos();
  const aviso = useAviso();
  const confirmar = useConfirmar();
  const tenantId = yo?.tenantId ?? null;
  const [datos, setDatos] = React.useState<ProyeccionInscripcion | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [ocupado, setOcupado] = React.useState<string | null>(null);

  const cargar = React.useCallback(async () => {
    if (!tenantId) return;
    setError(null);
    try {
      setDatos(await miInscripcion.ver(tenantId));
    } catch (e) {
      setError(e);
    }
  }, [tenantId]);

  React.useEffect(() => {
    if (permisos.puedeInscribirseEnLinea) void cargar();
  }, [cargar, permisos.puedeInscribirseEnLinea]);

  if (yo && !permisos.puedeInscribirseEnLinea) {
    return (
      <Pagina titulo="Inscripción">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="La inscripción en línea es de universidad"
          descripcion="En tu nivel, control escolar te inscribe con tu grupo. Tus clases están en «Mis clases»."
        />
      </Pagina>
    );
  }

  async function mover(id: string, accion: () => Promise<ResultadoInscripcion>, exito: (total: number | null) => string) {
    if (!tenantId) return;
    setOcupado(id);
    try {
      const r = await accion();
      const total = r.poliza?.totalCentavos ?? null;
      aviso.exito(exito(total));
      await cargar();
    } catch (e) {
      aviso.desdeError(e);
      await cargar();
    } finally {
      setOcupado(null);
    }
  }

  const conPeriodo = datos && datos.periodo ? datos : null;

  return (
    <Pagina
      titulo="Inscripción"
      descripcion={conPeriodo ? `${conPeriodo.periodo.nombre} · ${conPeriodo.alumno.nombre}` : 'Arma tu horario del periodo.'}
      migas={
        <Link href="/mi-aula" style={{ color: 'var(--ae-enlace)' }}>
          Mis clases
        </Link>
      }
    >
      {error != null && <EstadoError error={error} onReintentar={() => void cargar()} />}
      {datos === null && error == null && <Cargando etiqueta="Buscando tu periodo de inscripción…" alto={240} />}
      {datos && !datos.periodo && (
        <EstadoVacio
          icono={<EventAvailableIcon />}
          titulo="Todavía no hay periodo de inscripción"
          descripcion="Cuando control escolar publique la oferta y te dé tu cita, aquí armas tu horario."
        />
      )}
      {conPeriodo && tenantId && (
        <VistaInscripcion
          datos={conPeriodo}
          ocupado={ocupado}
          alInscribir={(s, m) =>
            void mover(
              s.id,
              () => miInscripcion.inscribir(tenantId, s.id),
              (total) => `Quedaste en ${m.nombre}${s.nrc ? ` (NRC ${s.nrc})` : ''}.${total != null ? ` Tu costo de inscripción va en ${pesos(total)}.` : ''}`,
            )
          }
          alDarDeBaja={async (cursoId, nombre) => {
            const r = await confirmar({
              titulo: `¿Dar de baja ${nombre}?`,
              descripcion: 'Sueltas tu lugar: si la sección se llena, puede que ya no vuelvas a entrar. Tu costo se ajusta solo.',
              textoConfirmar: 'Dar de baja',
              destructivo: true,
            });
            if (r.confirmado) void mover(cursoId, () => miInscripcion.baja(tenantId, cursoId), () => `Diste de baja ${nombre}.`);
          }}
        />
      )}
    </Pagina>
  );
}
