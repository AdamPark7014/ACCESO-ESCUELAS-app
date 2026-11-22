import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { HctService } from './hct.service';
import type { CrearVisitaDto } from '../dto/crear-visita.dto';
import { ESTADOS_VIVOS, estaCerrada, estadoEfectivo, tieneOffsetLocal } from './visitas.estado';

/**
 * Pases de visitante: la capa de negocio alrededor del QR de HCT.
 *
 * HCT genera el QR y lo empuja a las puertas del nivel de acceso. Lo que HCT
 * NO hace es acordarse de a quién invitó quién, avisarle por WhatsApp, ni
 * cancelar el pase cuando la visita se cae. Eso vive aquí.
 */
@Injectable()
export class VisitasService {
  private readonly logger = new Logger(VisitasService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly hct: HctService,
  ) {}

  /**
   * El `name` del pase solo admite letras, números y guion bajo: los símbolos
   * rompen el push de la credencial a ciertos equipos. Se sanea aquí y no en
   * el controlador para que ninguna otra ruta pueda saltárselo.
   */
  private nombreParaHik(nombre: string): string {
    const limpio = nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9_]/g, '_')
      .slice(0, 32);
    return limpio || 'Visitante';
  }

  async crear(tenantId: string, dto: CrearVisitaDto) {
    const desde = new Date(dto.desde);
    const hasta = new Date(dto.hasta);
    if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime())) {
      throw new BadRequestException('desde y hasta deben ser fechas ISO 8601 con offset');
    }
    if (hasta <= desde) {
      throw new BadRequestException('hasta debe ser posterior a desde');
    }
    if (!tieneOffsetLocal(dto.desde) || !tieneOffsetLocal(dto.hasta)) {
      throw new BadRequestException(
        'desde y hasta deben llevar el offset local (p. ej. -06:00); con «Z» HCT devuelve un pase vacío',
      );
    }

    const visita = await this.prisma.visita.create({
      data: {
        tenantId,
        nombre: dto.nombre,
        telefono: dto.telefono ?? null,
        email: dto.email ?? null,
        desde,
        hasta,
        aperturas: dto.aperturas ?? 4,
        anfitrionId: dto.anfitrionId ?? null,
      },
    });

    // El pase se pide a HCT después de guardar: si Hikvision falla, la visita
    // queda PROGRAMADA y se puede reintentar sin perder el registro.
    const pase = await this.hct.api.paseTemporal({
      name: this.nombreParaHik(dto.nombre),
      openCount: visita.aperturas,
      // ISO con offset local, TAL COMO LLEGÓ. Antes se mandaba
      // `desde.toISOString()`, que siempre termina en «Z» —justo lo que hace
      // que HCT devuelva un pase vacío—. Ya se validó arriba que trae offset.
      startTime: dto.desde.trim(),
      endTime: dto.hasta.trim(),
      alIds: dto.accessLevelIds,
    });

    const actualizada = await this.prisma.visita.update({
      where: { id: visita.id },
      data: { hctTempAuthId: pase.id, respaldoPin: pase.password, estado: 'ACTIVA' },
    });

    this.logger.log(`Visita ${actualizada.id} → pase HCT ${pase.id}`);

    return {
      ...actualizada,
      // El QR se devuelve pero NO se guarda: se puede regenerar desde HCT y
      // guardarlo sería almacenar una credencial de acceso en nuestra BD.
      qrBase64: pase.code,
    };
  }

  /**
   * Las 200 más recientes, con la caducidad ya aplicada.
   *
   * Nada marcaba EXPIRADA: un pase de ayer seguía saliendo «Puede pasar» con
   * el botón de cancelar. HCT ya deja de abrir solo a la hora `hasta`, así
   * que aquí solo se pone la fila al día (una sola consulta, sin HCT).
   */
  async listar(tenantId: string, ahora: Date = new Date()) {
    await this.prisma.visita.updateMany({
      where: { tenantId, estado: { in: [...ESTADOS_VIVOS] }, hasta: { lte: ahora } },
      data: { estado: 'EXPIRADA' },
    });
    const filas = await this.prisma.visita.findMany({
      where: { tenantId },
      orderBy: { desde: 'desc' },
      take: 200,
    });
    // La clave de respaldo es una credencial: se enseña una vez, al emitir el
    // pase (o al reintentarlo), y nunca viaja en el listado de 200 filas.
    return filas.map((v) => ({ ...v, respaldoPin: null }));
  }

  private async buscar(tenantId: string, id: string) {
    const visita = await this.prisma.visita.findFirst({ where: { id, tenantId } });
    if (!visita) throw new NotFoundException('Visita no encontrada');
    return visita;
  }

  /** Revoca el pase en HCT sin tumbar la operación si ya no existe allá. */
  private async revocarEnHct(hctTempAuthId: string | null) {
    if (!hctTempAuthId) return;
    try {
      await this.hct.api.borrarPaseTemporal(hctTempAuthId);
    } catch (e) {
      // Si el pase ya no existe en HCT, cerrar localmente sigue siendo lo
      // correcto: lo que importa es que el QR deje de servir.
      this.logger.warn(`No se pudo borrar el pase en HCT: ${(e as Error).message}`);
    }
  }

  /**
   * «Ya se fue»: la visita salió y su código no debe volver a abrir para
   * entrar. Revoca el pase en HCT como cancelar, pero deja constancia de que
   * se usó, que es lo que recepción necesita al final del día.
   */
  async consumir(tenantId: string, id: string, ahora: Date = new Date()) {
    const visita = await this.buscar(tenantId, id);
    const efectivo = estadoEfectivo(visita, ahora);
    if (efectivo === 'CONSUMIDA') return visita;
    if (efectivo !== 'ACTIVA') {
      throw new ConflictException(
        efectivo === 'PROGRAMADA'
          ? 'El pase todavía no tiene código: no se puede dar por usado.'
          : 'El pase ya está cerrado.',
      );
    }
    await this.revocarEnHct(visita.hctTempAuthId);
    return this.prisma.visita.update({ where: { id }, data: { estado: 'CONSUMIDA' } });
  }

  /**
   * Vuelve a pedir el código a HCT para una visita que se quedó PROGRAMADA
   * porque Hikvision no contestó al crearla. Los niveles de acceso no se
   * guardan en la visita, así que llegan otra vez desde la pantalla.
   */
  async reintentar(
    tenantId: string,
    id: string,
    accessLevelIds: string[],
    zona?: string,
    ahora: Date = new Date(),
  ) {
    const visita = await this.buscar(tenantId, id);
    const efectivo = estadoEfectivo(visita, ahora);
    if (efectivo !== 'PROGRAMADA' || visita.hctTempAuthId) {
      throw new ConflictException(
        efectivo === 'EXPIRADA'
          ? 'El horario del pase ya pasó; da un pase nuevo.'
          : 'Este pase ya tiene código o está cerrado.',
      );
    }
    if (!accessLevelIds?.length) {
      throw new BadRequestException('Elige por qué puertas sirve el pase.');
    }

    const pase = await this.hct.api.paseTemporal({
      name: this.nombreParaHik(visita.nombre),
      openCount: visita.aperturas,
      // Se reconstruye con offset: lo guardado es un instante; si el de
      // inicio ya pasó, el pase empieza ahora.
      startTime: conOffset(visita.desde > ahora ? visita.desde : ahora, zona),
      endTime: conOffset(visita.hasta, zona),
      alIds: accessLevelIds,
    });

    const actualizada = await this.prisma.visita.update({
      where: { id },
      data: { hctTempAuthId: pase.id, respaldoPin: pase.password, estado: 'ACTIVA' },
    });
    this.logger.log(`Visita ${id} → pase HCT ${pase.id} (reintento)`);
    return { ...actualizada, qrBase64: pase.code };
  }

  async cancelar(tenantId: string, id: string) {
    const visita = await this.buscar(tenantId, id);
    // Idempotente: cancelar dos veces (doble clic, dos pestañas) no es error.
    if (visita.estado === 'CANCELADA') return visita;
    if (estaCerrada(visita.estado)) {
      throw new ConflictException('El pase ya está cerrado; no hay nada que cancelar.');
    }

    await this.revocarEnHct(visita.hctTempAuthId);

    return this.prisma.visita.update({ where: { id }, data: { estado: 'CANCELADA' } });
  }
}

/**
 * ISO 8601 con offset explícito, nunca con «Z». `zona` es el offset de quien
 * opera («-06:00», lo manda la pantalla de recepción, que está en el plantel);
 * sin él se usa el del servidor. El instante es el mismo en ambos casos.
 */
export function conOffset(d: Date, zona?: string): string {
  const pad = (n: number) => String(Math.trunc(Math.abs(n))).padStart(2, '0');
  const m = zona?.match(/^([+-])(\d{2}):?(\d{2})$/);
  const min = m
    ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]))
    : -d.getTimezoneOffset();
  const local = new Date(d.getTime() + min * 60_000);
  const signo = min >= 0 ? '+' : '-';
  return (
    `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}` +
    `${signo}${pad(min / 60)}:${pad(min % 60)}`
  );
}
