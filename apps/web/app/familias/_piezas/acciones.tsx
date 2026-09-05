'use client';

import * as React from 'react';

import { useAviso, useConfirmar } from '../../../components/ui';
import { ErrorApi, accesoAlPortal, correccionesDelExpediente } from '../../../lib/api';
import type { HijoDelCenso, TutorDelCenso } from './censo';

/* ══════════════════════════════════════════════════════════════════════════
   LO DESTRUCTIVO, EN UN SOLO SITIO

   Tres acciones que no se deshacen igual de fácil, y las tres se confunden con
   toda facilidad si cada una se escribe en la pantalla donde toca usarla:

     Revocar el acceso  → apaga la cuenta. El adulto sigue en el padrón.
     Desvincular        → rompe el vínculo con UN hijo. El adulto sigue existiendo.
     Borrar al adulto   → lo saca del padrón. Solo si no tiene historia.

   El error que hay que hacer imposible es que alguien crea que «desvincular»
   borra al adulto, o que «revocar» lo saca del censo. Por eso las tres pasan
   por el mismo `Confirmar` y las tres dicen, en la propia confirmación, **qué
   sobrevive** y no solo qué se va.

   ── El 409 de borrar ──

   `normalizarError` traduce cualquier 409 como «Ya existe, o cambió mientras
   tanto» y sugiere recargar. Para este caso concreto es falso y despista: el
   servidor no dice que algo cambió, dice **qué estorba** —«1 alumno(s)
   vinculado(s), 4 consentimiento(s), ya entró al portal alguna vez»— y qué
   hacer. Ese texto ya está en cristiano, así que se devuelve tal cual para que
   la pantalla lo deje fijo y se pueda releer, en vez de pasarlo por un aviso
   que se va solo a los ocho segundos.
   ══════════════════════════════════════════════════════════════════════════ */

/** El 409 con motivos de `DELETE .../tutores/:id`, ya legible. */
export interface ConflictoAlBorrar {
  tutorNombre: string;
  /** El texto del servidor, sin tocar. Ya enumera qué estorba y qué hacer. */
  motivo: string;
}

export function useAccionesDeFamilia({
  tenantId,
  onCambio,
}: {
  tenantId: string | null;
  /** Se llama cuando algo cambió en el servidor y hay que recargar. */
  onCambio: () => void;
}) {
  const confirmar = useConfirmar();
  const avisos = useAviso();
  const [conflicto, setConflicto] = React.useState<ConflictoAlBorrar | null>(null);

  const revocarPortal = React.useCallback(
    async (tutor: TutorDelCenso) => {
      const r = await confirmar({
        titulo: `¿Quitarle a ${tutor.nombre} el acceso al portal?`,
        destructivo: true,
        textoConfirmar: 'Quitar el acceso',
        descripcion: (
          <>
            Deja de poder entrar <strong>ahora mismo</strong>, aunque tenga la sesión abierta en el
            móvil: no verá las entradas y salidas de sus hijos, no podrá autorizar el uso de su
            rostro ni pagar en línea.
            <br />
            <br />
            <strong>No se borra nada.</strong> {tutor.nombre} sigue en el padrón como adulto
            responsable de {tutor.familiaNombre}, sigue vinculado a sus hijos y la caseta le sigue
            llamando. Volver a darle acceso es un botón, pero hay que ponerle una contraseña nueva.
          </>
        ),
        advertencia:
          'Si lo que quieres es que cambie de contraseña, no uses esto: usa «Reponer la contraseña».',
      });
      if (!r.confirmado || !tenantId) return;
      try {
        await accesoAlPortal.revocar(tenantId, tutor.familiaId, tutor.id);
        avisos.exito(`${tutor.nombre} ya no puede entrar al portal. Sigue en el padrón.`);
        onCambio();
      } catch (e) {
        avisos.desdeError(e);
      }
    },
    [avisos, confirmar, onCambio, tenantId],
  );

  const desvincular = React.useCallback(
    async (tutor: TutorDelCenso, hijo: HijoDelCenso) => {
      const relacion = hijo.tutores.find((r) => r.id === tutor.id);
      const eraElUnicoQuePuede =
        Boolean(relacion?.puedeConsentir) &&
        hijo.tutores.filter((r) => r.puedeConsentir).length === 1;
      const seQuedaSolo = hijo.tutores.length === 1;

      const r = await confirmar({
        titulo: `¿Desvincular a ${tutor.nombre} de ${hijo.nombre}?`,
        destructivo: true,
        textoConfirmar: 'Desvincular',
        descripcion: (
          <>
            Deja de constar como {relacion?.parentesco ?? 'responsable'} de {hijo.nombre}: la caseta
            ya no le llamará por este niño y no podrá autorizar el uso de su rostro. Los
            consentimientos que hubiera firmado por él dejan de tener efecto.
            <br />
            <br />
            {/* Cada cláusula solo se escribe si es verdad de ESTE adulto. Un
                «conserva su acceso al portal» pegado a alguien que lo tiene
                revocado es exactamente el tipo de frase que hace que la gente
                deje de leer los diálogos de confirmación. */}
            <strong>Esto no borra a {tutor.nombre}.</strong> Sigue en el padrón, sigue en{' '}
            {tutor.familiaNombre}
            {tutor.conPortal ? ', conserva su acceso al portal' : ''}
            {tutor.hijosVinculados > 1 ? ' y sigue vinculado a sus otros hijos' : ''}.
          </>
        ),
        advertencia: seQuedaSolo
          ? `${hijo.nombre} se queda sin ningún adulto vinculado: no habrá a quién avisar si le pasa algo, y nadie podrá autorizar el uso de su rostro.`
          : eraElUnicoQuePuede
            ? `${tutor.nombre} es el único de sus adultos que puede autorizar el uso del rostro de ${hijo.nombre}. Al desvincularlo, el niño se queda sin nadie que pueda firmarlo.`
            : undefined,
      });
      if (!r.confirmado || !tenantId) return;
      try {
        const d = await correccionesDelExpediente.desvincular(
          tenantId,
          tutor.familiaId,
          tutor.id,
          hijo.id,
        );
        avisos.exito(
          d.consentimientosSinEfecto > 0
            ? `${tutor.nombre} ya no responde por ${hijo.nombre}. ${d.consentimientosSinEfecto} ${
                d.consentimientosSinEfecto === 1
                  ? 'consentimiento suyo dejó'
                  : 'consentimientos suyos dejaron'
              } de tener efecto.`
            : `${tutor.nombre} ya no responde por ${hijo.nombre}. Sigue en el padrón.`,
        );
        onCambio();
      } catch (e) {
        avisos.desdeError(e);
      }
    },
    [avisos, confirmar, onCambio, tenantId],
  );

  const borrarTutor = React.useCallback(
    async (tutor: TutorDelCenso) => {
      setConflicto(null);
      const r = await confirmar({
        titulo: `¿Borrar del padrón a ${tutor.nombre}?`,
        destructivo: true,
        textoConfirmar: 'Borrar del padrón',
        descripcion: (
          <>
            Esto es para deshacer un alta equivocada, no para dar de baja a alguien que ya estuvo:
            desaparece del censo de {tutor.familiaNombre} y, si tenía cuenta de portal, la cuenta se
            va con él.
            <br />
            <br />
            El servidor solo lo permite si el expediente está <strong>virgen</strong>: sin hijos
            vinculados, sin consentimientos firmados y sin haber entrado nunca al portal. Con
            cualquiera de esas tres cosas te dirá cuál estorba y no borrará nada.
          </>
        ),
        advertencia: 'No se deshace. Si lo que quieres es corregir un dato, usa «Corregir datos».',
      });
      if (!r.confirmado || !tenantId) return;
      try {
        await correccionesDelExpediente.borrarTutor(tenantId, tutor.familiaId, tutor.id);
        avisos.exito(`${tutor.nombre} salió del padrón.`);
        onCambio();
      } catch (e) {
        // El 409 de este endpoint no es «recarga»: es la lista de lo que
        // estorba, y hay que poder leerla con calma.
        if (e instanceof ErrorApi && e.status === 409) {
          setConflicto({ tutorNombre: tutor.nombre, motivo: e.message });
          return;
        }
        avisos.desdeError(e);
      }
    },
    [avisos, confirmar, onCambio, tenantId],
  );

  return {
    revocarPortal,
    desvincular,
    borrarTutor,
    /** El 409 de borrar, para dejarlo fijo en pantalla. `null` si no hay. */
    conflicto,
    olvidarConflicto: React.useCallback(() => setConflicto(null), []),
  };
}
