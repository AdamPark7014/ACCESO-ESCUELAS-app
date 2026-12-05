import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { alcanceDeLaDireccion, negarFueraDeAlcance } from './alcance-direccion';
import { normalizarMarca, type MarcaColegio } from './dominio/marca';

/** Lo que la interfaz necesita para pintarse como el colegio. */
export type MarcaLeida = MarcaColegio & {
  tenantId: string;
  slug: string;
  nombre: string;
};

@Injectable()
export class MarcaService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lectura para cualquier usuario autenticado del plantel: sin esto la
   * interfaz no puede pintarse con los colores de la escuela antes de saber
   * quién entró, y el logo parpadearía en cada carga.
   */
  async leer(tenantId: string): Promise<MarcaLeida> {
    const t = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: {
        id: true,
        slug: true,
        nombre: true,
        marcaColorPrimario: true,
        marcaLogoUrl: true,
        marcaNombreCorto: true,
      },
    });
    if (!t) throw new NotFoundException('Plantel no encontrado');
    return {
      tenantId: t.id,
      slug: t.slug,
      nombre: t.nombre,
      marcaColorPrimario: t.marcaColorPrimario,
      marcaLogoUrl: t.marcaLogoUrl,
      marcaNombreCorto: t.marcaNombreCorto,
    };
  }

  /**
   * Escritura parcial: lo que no viene en el cuerpo no se toca, y una cadena
   * vacía limpia el campo. La validación vive en el dominio para poder
   * probarla sin base de datos.
   *
   * El logo, el color y el nombre son del colegio entero: una dirección con nivel o carrera asignado (y una sin
   * asignación, que falla cerrado) no los cambia; los cambian administración y rectoría (la ruta no admite a control
   * escolar: su equivalencia con dirección es solo del ámbito `control-escolar`).
   */
  async actualizar(
    tenantId: string,
    cambios: {
      marcaColorPrimario?: string | null;
      marcaLogoUrl?: string | null;
      marcaNombreCorto?: string | null;
    },
    quien: UsuarioActual,
  ): Promise<MarcaLeida> {
    const alcance = await alcanceDeLaDireccion(this.prisma, tenantId, quien);
    if (alcance.tipo === 'SIN_ASIGNAR') negarFueraDeAlcance(alcance);
    if (alcance.tipo !== 'TODO') {
      throw new ForbiddenException(
        'La marca es del colegio entero: la cambia administración o rectoría.',
      );
    }
    const r = normalizarMarca(cambios);
    if (!r.ok) {
      throw new BadRequestException({ error: r.codigo, message: r.mensaje });
    }

    const existe = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException('Plantel no encontrado');

    await this.prisma.tenant.update({ where: { id: tenantId }, data: r.valor });
    return this.leer(tenantId);
  }
}
