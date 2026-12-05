import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { capacidadesDe, type RolUsuario } from '@escuela/dominio';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { exigirFamiliaIdEnAlcance } from '../alcance-direccion';
import { tiposConPlantilla, tipoTienePlantilla } from '../mensajeria/plantillas-whatsapp';
import { TIPOS_AVISO, type CanalAviso, type TipoAviso } from '../mensajeria/puerto';
import {
  CANALES_POR_OMISION,
  canalesEfectivos,
  canalesPermitidos,
} from './politica-canal';

export type PreferenciaResuelta = {
  tipo: TipoAviso;
  canales: CanalAviso[];
  /** `omision` = el tutor nunca eligió; `preferencia` = eligió (aunque sea nada). */
  origen: 'preferencia' | 'omision';
  /** Eligió no recibir este tipo de aviso. Distinto de «no configurado». */
  bajaVoluntaria: boolean;
  /** Qué puede elegir: WhatsApp solo aparece si el tipo tiene plantilla en Meta. */
  permitidos: CanalAviso[];
};

/**
 * Preferencia de canal por familia y tipo de aviso.
 *
 * Lo delicado de este modelo cabe en una frase: **no tener renglón y tener el
 * renglón vacío son cosas distintas.** Sin renglón, el tutor nunca eligió y se
 * usan los canales por omisión. Con el renglón vacío, el tutor dijo «no me
 * mandes esto», y el sistema lo respeta y lo deja escrito en la cola como
 * DESCARTADO con el motivo. Confundir las dos cosas es o spamear a quien pidió
 * silencio, o callar a quien nunca abrió la pantalla.
 */
@Injectable()
export class PreferenciasAvisoService {
  constructor(private readonly prisma: PrismaService) {}

  /** Las nueve preferencias del tutor, resueltas: lo guardado y lo que aplica. */
  async listar(tenantId: string, tutorId: string): Promise<PreferenciaResuelta[]> {
    await this.exigirTutor(tenantId, tutorId);
    const guardadas = await this.prisma.preferenciaDeAviso.findMany({
      where: { tenantId, tutorId },
      select: { tipo: true, canales: true },
    });
    const porTipo = new Map(
      guardadas.map((g) => [g.tipo as TipoAviso, { canales: g.canales as CanalAviso[] }]),
    );

    return TIPOS_AVISO.map((tipo) => {
      const efectivos = canalesEfectivos({ tipo, preferencia: porTipo.get(tipo) ?? null });
      return {
        tipo,
        canales: efectivos.canales,
        origen: efectivos.origen,
        bajaVoluntaria: efectivos.bajaVoluntaria,
        permitidos: canalesPermitidos(tipo),
      };
    });
  }

  /**
   * Guarda la elección del tutor. Un arreglo vacío es válido y significa
   * «ninguno»: es la baja voluntaria de ese tipo de aviso.
   *
   * Rechaza WhatsApp en los tipos sin plantilla aprobada. Podría aceptarse y
   * fallar luego en la cola, pero eso es mentirle al usuario en la pantalla:
   * es mejor decirle ahora que ese aviso no puede ir por WhatsApp.
   */
  async guardar(
    tenantId: string,
    tutorId: string,
    tipo: TipoAviso,
    canales: CanalAviso[],
  ): Promise<PreferenciaResuelta> {
    await this.exigirTutor(tenantId, tutorId);

    const limpios = [...new Set(canales)];
    if (limpios.includes('WHATSAPP') && !tipoTienePlantilla(tipo)) {
      throw new BadRequestException(
        `Los avisos de tipo ${tipo} no pueden ir por WhatsApp: Meta exige una ` +
          `plantilla aprobada y ese tipo no tiene una. Con plantilla: ` +
          `${tiposConPlantilla().join(', ')}.`,
      );
    }

    await this.prisma.preferenciaDeAviso.upsert({
      where: { tutorId_tipo: { tutorId, tipo } },
      create: { tenantId, tutorId, tipo, canales: limpios },
      update: { canales: limpios },
    });

    const efectivos = canalesEfectivos({ tipo, preferencia: { canales: limpios } });
    return {
      tipo,
      canales: efectivos.canales,
      origen: efectivos.origen,
      bajaVoluntaria: efectivos.bajaVoluntaria,
      permitidos: canalesPermitidos(tipo),
    };
  }

  /** Borra la elección y devuelve al tutor a los canales por omisión. */
  async restablecer(
    tenantId: string,
    tutorId: string,
    tipo: TipoAviso,
  ): Promise<PreferenciaResuelta> {
    await this.exigirTutor(tenantId, tutorId);
    await this.prisma.preferenciaDeAviso.deleteMany({ where: { tenantId, tutorId, tipo } });
    return {
      tipo,
      canales: [...CANALES_POR_OMISION[tipo]],
      origen: 'omision',
      bajaVoluntaria: false,
      permitidos: canalesPermitidos(tipo),
    };
  }

  /**
   * Quien configura los avisos de OTRO tutor (`?tutorId=`) apaga o enciende, entre otros, el «no llegó» de esa familia:
   * tiene que gestionar familias (administración, dirección y rectoría, control escolar; recepción atiende por
   * teléfono) y, si es una dirección con nivel o carrera, esa familia tiene que estar ENTERA dentro de su alcance
   * (decisión a, 05-12-2026). Caja, prefectura y orientación, que entran «como» dirección, no.
   */
  async exigirPuedeConfigurar(tenantId: string, quien: UsuarioActual, tutorId: string): Promise<void> {
    if (quien.rol === 'TUTOR' || quien.tutorId === tutorId) return;
    const papel = (quien.rolReal ?? quien.rol) as RolUsuario;
    if (quien.rol !== 'RECEPCION' && !capacidadesDe(papel).puedeGestionarFamilias) {
      throw new ForbiddenException('Los avisos de una familia los configura quien gestiona familias.');
    }
    const tutor = await this.prisma.tutor.findFirst({ where: { id: tutorId, tenantId }, select: { familiaId: true } });
    if (!tutor) return; // el 404 es de la ruta
    await exigirFamiliaIdEnAlcance(this.prisma, tenantId, quien, tutor.familiaId, 'todos');
  }

  private async exigirTutor(tenantId: string, tutorId: string): Promise<void> {
    const tutor = await this.prisma.tutor.findFirst({
      where: { id: tutorId, tenantId },
      select: { id: true },
    });
    if (!tutor) throw new NotFoundException('Tutor no encontrado en este plantel');
  }
}
