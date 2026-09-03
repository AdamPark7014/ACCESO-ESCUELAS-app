import { Injectable, Logger } from '@nestjs/common';
import type { DestinoAviso, Enviador, MensajeAviso, ResultadoEnvio } from './puerto';

/** Canal SMS aún no contratado: solo bitácora local, nunca PII. */
@Injectable()
export class SmsStubEnviador implements Enviador {
  private readonly logger = new Logger(SmsStubEnviador.name);

  async enviar(dest: DestinoAviso, msg: MensajeAviso): Promise<ResultadoEnvio> {
    this.logger.log(
      `SMS stub (no enviado) tutorId=${dest.tutorId} tipo=${msg.tipo} titulo=${msg.titulo}`,
    );
    return { ok: true, skipped: true };
  }
}
