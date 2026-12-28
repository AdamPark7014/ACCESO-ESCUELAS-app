import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DestinoAviso, DispositivoDestino, Enviador, MensajeAviso, ResultadoEnvio } from './puerto';
import { ClienteApns, SERVIDOR_APNS, type LlaveApns } from './push-apns';
import type { ContenidoPush, ResultadoPorTelefono } from './push-comun';
import { ClienteFcm, leerCuentaDeServicio } from './push-fcm';
import { sanearCuerpoNotificacion } from './sanear-cuerpo';

/**
 * La notificación en el celular: Android por Firebase, iPhone directo por Apple.
 *
 * Se manda a todos los teléfonos activos de la cuenta. Con que uno la reciba, el aviso salió. `skipped` si no hay
 * teléfonos o si el servidor no tiene las llaves de esa plataforma: el aviso sigue por los demás canales.
 */
@Injectable()
export class PushEnviador implements Enviador, OnModuleDestroy {
  /** Sustituibles en pruebas. */
  fcm = new ClienteFcm((...a) => fetch(...a));
  apns = new ClienteApns();

  constructor(private readonly config: ConfigService) {}

  onModuleDestroy(): void {
    this.apns.cerrar();
  }

  async enviar(dest: DestinoAviso, msg: MensajeAviso): Promise<ResultadoEnvio> {
    const contenido: ContenidoPush = {
      titulo: sanearCuerpoNotificacion(msg.titulo),
      cuerpo: sanearCuerpoNotificacion(msg.cuerpo),
      tipo: msg.tipo,
      avisoId: msg.avisoId,
      caducaEn: msg.caducaEn,
    };
    const envios = await Promise.all(
      (dest.dispositivos ?? []).map(async (d) => ({ d, r: await this.enviarA(d, contenido) })),
    );
    const muertos = envios.filter((e) => e.r?.estado === 'muerto').map((e) => e.d.id);
    const extra = muertos.length > 0 ? { dispositivosMuertos: muertos } : {};

    if (envios.some((e) => e.r?.estado === 'entregado')) return { ok: true, ...extra };
    const fallos = envios.flatMap((e) =>
      e.r?.estado === 'temporal' || e.r?.estado === 'permanente' ? [{ estado: e.r.estado, error: e.r.error }] : [],
    );
    const temporal = fallos.find((f) => f.estado === 'temporal');
    if (temporal) return { ok: false, error: temporal.error, ...extra };
    if (fallos[0]) return { ok: false, permanente: true, error: fallos[0].error, ...extra };
    // Sin teléfonos, todos desinstalados, o plataforma sin llaves en este servidor.
    return { ok: true, skipped: true, ...extra };
  }

  private leer(clave: string): string {
    return (this.config.get<string>(clave) ?? '').trim();
  }

  /** `null` = este servidor no tiene las llaves de esa plataforma. */
  private async enviarA(d: DispositivoDestino, c: ContenidoPush): Promise<ResultadoPorTelefono | null> {
    if (d.plataforma === 'ANDROID') {
      const valor = this.leer('FCM_CUENTA_DE_SERVICIO');
      if (!valor) return null;
      const cuenta = leerCuentaDeServicio(valor);
      if (!cuenta) {
        return { estado: 'permanente', error: 'FCM_CUENTA_DE_SERVICIO no es el JSON de Firebase en base64.' };
      }
      return this.fcm.enviar(cuenta, d.token, c);
    }
    if (d.plataforma === 'IOS') {
      const llave = this.leer('APNS_LLAVE');
      if (!llave) return null;
      const k = this.llaveApns(llave);
      if (!k) return { estado: 'permanente', error: 'Con APNS_LLAVE hacen falta APNS_LLAVE_ID, APNS_EQUIPO_ID y APNS_APP_ID.' };
      return this.apns.enviar(k, d.token, c);
    }
    return null;
  }

  private llaveApns(llave: string): LlaveApns | null {
    const llaveId = this.leer('APNS_LLAVE_ID');
    const equipoId = this.leer('APNS_EQUIPO_ID');
    const appId = this.leer('APNS_APP_ID');
    if (!llaveId || !equipoId || !appId) return null;
    return {
      llave: Buffer.from(llave, 'base64').toString('utf8'),
      llaveId,
      equipoId,
      appId,
      servidor: this.leer('APNS_ENTORNO') === 'pruebas' ? SERVIDOR_APNS.pruebas : SERVIDOR_APNS.produccion,
    };
  }
}
