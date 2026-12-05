import type { ResultadoInvitacion, ResultadoLoteInvitaciones } from '../../../lib/api';

/**
 * Lo que la pantalla le dice a quien manda invitaciones. Aparte de la página para poder probarlo: son cinco
 * resultados posibles (salió, quedó en bitácora, falló, ya se había mandado, quedaron pendientes) y un texto mal
 * elegido hace creer que el correo salió cuando no salió.
 */

export interface Mensaje {
  tipo: 'exito' | 'aviso' | 'info';
  texto: string;
}

/** Una invitación a una persona (alta nueva o «Reenviar invitación»). */
export function mensajeDeInvitacion(
  nombre: string,
  email: string,
  r: ResultadoInvitacion | null,
  alta = false,
): Mensaje {
  const quien = alta ? `La cuenta de ${nombre} está creada` : `A ${nombre}`;
  if (!r) return { tipo: 'exito', texto: `${quien}.` };
  if (r.enviado) {
    return {
      tipo: 'exito',
      texto: alta
        ? `${quien} y su invitación salió a ${email}. Tiene 3 días para elegir su contraseña.`
        : `Invitación enviada a ${email}. Tiene 3 días para elegir su contraseña.`,
    };
  }
  if (r.registrada) {
    // Entorno de pruebas: el correo no sale a ningún buzón. No se le dice «enviada».
    return {
      tipo: 'info',
      texto: `${quien}, pero este entorno no manda correos reales: la invitación quedó registrada y no llegó a ${email}.`,
    };
  }
  return {
    tipo: 'aviso',
    texto: `${quien}, pero la invitación no salió${r.motivo ? ` (${r.motivo})` : ''}. Reenvíala desde la fila de la cuenta cuando se resuelva.`,
  };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** El resumen de un reenvío masivo. */
export function mensajeDeLote(r: ResultadoLoteInvitaciones): Mensaje {
  if (r.elegibles === 0) {
    return r.omitidasRecientes > 0
      ? {
          tipo: 'info',
          texto: `No había a quién mandarle: a ${plural(r.omitidasRecientes, 'cuenta', 'cuentas')} que no han entrado ya se les mandó una invitación hace menos de una hora.`,
        }
      : { tipo: 'info', texto: 'No había cuentas por invitar: todas las activas ya entraron.' };
  }
  const partes: string[] = [];
  const llegaron = r.enviadas - r.registradas;
  if (llegaron > 0) partes.push(`${plural(llegaron, 'invitación salió', 'invitaciones salieron')}`);
  if (r.registradas > 0) {
    partes.push(
      `${plural(r.registradas, 'quedó registrada', 'quedaron registradas')} sin correo real (este entorno no los manda)`,
    );
  }
  if (r.omitidasRecientes > 0) {
    partes.push(`${plural(r.omitidasRecientes, 'ya tenía una', 'ya tenían una')} de hace menos de una hora`);
  }
  if (r.fallidas > 0) partes.push(`${plural(r.fallidas, 'no salió', 'no salieron')}`);
  if (r.restantes > 0) {
    partes.push(`${plural(r.restantes, 'queda', 'quedan')} por mandar: vuelve a pulsar el botón (cada vez son hasta 200)`);
  }
  const hayProblema = r.fallidas > 0 || r.registradas > 0 || r.restantes > 0;
  return {
    tipo: r.fallidas > 0 ? 'aviso' : hayProblema ? 'info' : 'exito',
    texto: `${partes.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()),
  };
}
