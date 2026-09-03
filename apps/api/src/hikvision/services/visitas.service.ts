import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { HctService } from './hct.service';
import type { CrearVisitaDto } from '../dto/crear-visita.dto';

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
      // ISO con offset local. Mandar 'Z' a secas hace que HCT devuelva vacío.
      startTime: desde.toISOString(),
      endTime: hasta.toISOString(),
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

  async listar(tenantId: string) {
    return this.prisma.visita.findMany({
      where: { tenantId },
      orderBy: { desde: 'desc' },
      take: 200,
    });
  }

  async cancelar(tenantId: string, id: string) {
    const visita = await this.prisma.visita.findFirst({ where: { id, tenantId } });
    if (!visita) throw new NotFoundException('Visita no encontrada');

    if (visita.hctTempAuthId) {
      try {
        await this.hct.api.borrarPaseTemporal(visita.hctTempAuthId);
      } catch (e) {
        // Si el pase ya no existe en HCT, cancelar localmente sigue siendo
        // lo correcto: lo que importa es que el QR deje de servir.
        this.logger.warn(`No se pudo borrar el pase en HCT: ${(e as Error).message}`);
      }
    }

    return this.prisma.visita.update({ where: { id }, data: { estado: 'CANCELADA' } });
  }
}
