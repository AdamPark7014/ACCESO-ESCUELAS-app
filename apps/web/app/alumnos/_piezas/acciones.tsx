'use client';

import * as React from 'react';

import { useAviso, useConfirmar } from '../../../components/ui';
import { correccionesDelExpediente } from '../../../lib/api';
import type { FilaAlumno, TutorDeLaFila } from './padron';

/* ══════════════════════════════════════════════════════════════════════════
   LO DESTRUCTIVO DEL PADRÓN

   Dos cosas que se parecen y no lo son:

     Desvincular a un tutor → el adulto sigue existiendo, el alumno también.
                              Lo que se rompe es quién responde por quién.
     Dar de baja al alumno  → sale del padrón activo. Conserva expediente,
                              asistencia, calificaciones y cargos.

   Ninguna de las dos borra a nadie, y las dos lo dicen en la confirmación,
   porque «desvincular» suena a borrar y «baja» suena a expulsión.

   La baja tiene además una asimetría que hay que enseñar: se hace con un
   `DELETE` y se deshace con un `PATCH { activo: true }`. Desde la pantalla es
   el mismo botón cambiado de nombre, y por eso la reinscripción **no** pide
   confirmación: devolver a un alumno a las listas no rompe nada.
   ══════════════════════════════════════════════════════════════════════════ */

export function useAccionesDelPadron({
  tenantId,
  onCambio,
}: {
  tenantId: string | null;
  onCambio: () => void;
}) {
  const confirmar = useConfirmar();
  const avisos = useAviso();

  const desvincular = React.useCallback(
    async (alumno: FilaAlumno, tutor: TutorDeLaFila) => {
      const eraElUnicoQuePuede = tutor.puedeConsentir && alumno.conFacultad === 1;
      const seQuedaSolo = alumno.tutores.length === 1;

      const r = await confirmar({
        titulo: `¿Desvincular a ${tutor.nombre} de ${alumno.nombre}?`,
        destructivo: true,
        textoConfirmar: 'Desvincular',
        descripcion: (
          <>
            {tutor.nombre} deja de constar como {tutor.parentesco} de {alumno.nombre}: la caseta ya
            no le llamará por este niño y no podrá autorizar el uso de su rostro. Los
            consentimientos que hubiera firmado por él dejan de tener efecto.
            <br />
            <br />
            {/* Aquí no se afirma nada del portal: `/alumnos` no dice si el
                tutor tiene cuenta, y prometer que «conserva su acceso» sin
                saberlo es peor que callarse. */}
            <strong>Esto no borra a {tutor.nombre}</strong>, que sigue en el padrón de{' '}
            {alumno.familia}, <strong>ni da de baja a {alumno.nombre}</strong>, que sigue inscrito.
          </>
        ),
        advertencia: seQuedaSolo
          ? `${alumno.nombre} se queda sin ningún adulto vinculado: no habrá a quién avisar si le pasa algo, y nadie podrá autorizar el uso de su rostro.`
          : eraElUnicoQuePuede
            ? `${tutor.nombre} es el único de sus adultos con facultad para autorizar el uso del rostro de ${alumno.nombre}. Al desvincularlo, el niño se queda sin nadie que pueda firmarlo.`
            : undefined,
      });
      if (!r.confirmado || !tenantId) return;
      try {
        const d = await correccionesDelExpediente.desvincular(
          tenantId,
          alumno.familiaId,
          tutor.id,
          alumno.id,
        );
        avisos.exito(
          d.consentimientosSinEfecto > 0
            ? `${tutor.nombre} ya no responde por ${alumno.nombre}. ${d.consentimientosSinEfecto} ${
                d.consentimientosSinEfecto === 1
                  ? 'consentimiento suyo dejó'
                  : 'consentimientos suyos dejaron'
              } de tener efecto.`
            : `${tutor.nombre} ya no responde por ${alumno.nombre}.`,
        );
        onCambio();
      } catch (e) {
        avisos.desdeError(e);
      }
    },
    [avisos, confirmar, onCambio, tenantId],
  );

  const darDeBaja = React.useCallback(
    async (alumno: FilaAlumno) => {
      const r = await confirmar({
        titulo: `¿Dar de baja a ${alumno.nombre}?`,
        destructivo: true,
        textoConfirmar: 'Dar de baja',
        descripcion: (
          <>
            {/* Sin concordancia de género: el padrón tiene niñas y niños, y
                «quedó dado de baja» sobre Sofía es exactamente el detalle que
                delata que el texto lo escribió una plantilla. */}
            Sale de las listas de clase y del pase de lista, deja de contar en la matrícula y
            <strong> deja de pasar por el torniquete</strong>. También deja de generarle
            colegiatura.
            <br />
            <br />
            <strong>No se borra nada.</strong> Su expediente, su asistencia, sus calificaciones y
            sus cargos se quedan como están, y se le puede reinscribir desde esta misma ficha
            filtrando por «Solo bajas».
          </>
        ),
      });
      if (!r.confirmado || !tenantId) return;
      try {
        await correccionesDelExpediente.darDeBaja(tenantId, alumno.id);
        avisos.exito(`${alumno.nombre} pasó a baja. Su expediente se conserva.`);
        onCambio();
      } catch (e) {
        avisos.desdeError(e);
      }
    },
    [avisos, confirmar, onCambio, tenantId],
  );

  const reinscribir = React.useCallback(
    async (alumno: FilaAlumno) => {
      if (!tenantId) return;
      try {
        await correccionesDelExpediente.corregirAlumno(tenantId, alumno.id, { activo: true });
        avisos.exito(`${alumno.nombre} vuelve a la matrícula.`);
        onCambio();
      } catch (e) {
        avisos.desdeError(e);
      }
    },
    [avisos, onCambio, tenantId],
  );

  return { desvincular, darDeBaja, reinscribir };
}
