import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const USUARIO_PUBLICO = {
  id: true,
  email: true,
  nombre: true,
  rol: true,
  activo: true,
  tenantId: true,
  tutorId: true,
} as const;

@Injectable()
export class FamiliasService {
  constructor(private readonly prisma: PrismaService) {}

  listar(tenantId: string) {
    return this.prisma.familia.findMany({
      where: { tenantId },
      include: {
        tutores: {
          include: { usuario: { select: USUARIO_PUBLICO } },
        },
        alumnos: { include: { persona: true } },
      },
      orderBy: { nombre: 'asc' },
    });
  }

  crear(tenantId: string, nombre: string) {
    const limpio = nombre?.trim();
    if (!limpio) throw new BadRequestException('El nombre de la familia es obligatorio');
    return this.prisma.familia.create({
      data: { tenantId, nombre: limpio },
    });
  }

  /**
   * Alta de tutor + Usuario rol TUTOR en el mismo tenant que la familia.
   * La contraseña es temporal; no se persiste en claro ni se devuelve el hash.
   */
  async crearTutor(
    tenantId: string,
    familiaId: string,
    dto: { nombre: string; email: string; telefono?: string; password: string },
  ) {
    const familia = await this.prisma.familia.findFirst({
      where: { id: familiaId, tenantId },
    });
    if (!familia) {
      throw new NotFoundException('Familia no encontrada en este plantel');
    }

    const email = dto.email.toLowerCase().trim();
    const nombre = dto.nombre?.trim();
    if (!nombre) throw new BadRequestException('El nombre del tutor es obligatorio');
    if (!email) throw new BadRequestException('El correo del tutor es obligatorio');
    if (!dto.password) throw new BadRequestException('La contraseña temporal es obligatoria');

    if (await this.prisma.usuario.findUnique({ where: { email } })) {
      throw new ConflictException('Ese correo ya está registrado');
    }
    const tutorMismoCorreo = await this.prisma.tutor.findUnique({
      where: { tenantId_email: { tenantId, email } },
    });
    if (tutorMismoCorreo) {
      throw new ConflictException('Ese correo ya está registrado');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const tutor = await tx.tutor.create({
          data: {
            tenantId,
            familiaId,
            nombre,
            email,
            telefono: dto.telefono?.trim() || null,
          },
        });
        const usuario = await tx.usuario.create({
          data: {
            email,
            nombre,
            passwordHash,
            rol: 'TUTOR',
            tenantId,
            tutorId: tutor.id,
          },
          select: USUARIO_PUBLICO,
        });
        return { tutor, usuario };
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ese correo ya está registrado');
      }
      throw e;
    }
  }

  async vincularAlumno(
    tenantId: string,
    familiaId: string,
    dto: { tutorId: string; alumnoId: string; parentesco: string; puedeConsentir?: boolean },
  ) {
    const familia = await this.prisma.familia.findFirst({
      where: { id: familiaId, tenantId },
    });
    if (!familia) {
      throw new NotFoundException('Familia no encontrada en este plantel');
    }

    const tutor = await this.prisma.tutor.findFirst({
      where: { id: dto.tutorId, tenantId, familiaId },
    });
    if (!tutor) {
      throw new NotFoundException('Tutor no encontrado en esta familia');
    }

    const alumno = await this.prisma.alumno.findFirst({
      where: { id: dto.alumnoId, tenantId },
    });
    if (!alumno) {
      throw new NotFoundException('Alumno no encontrado en este plantel');
    }
    if (alumno.familiaId !== familiaId) {
      throw new BadRequestException('El alumno no pertenece a esta familia');
    }

    const parentesco = dto.parentesco?.trim();
    if (!parentesco) throw new BadRequestException('El parentesco es obligatorio');

    try {
      return await this.prisma.relacionTutorAlumno.create({
        data: {
          tutorId: tutor.id,
          alumnoId: alumno.id,
          parentesco,
          puedeConsentir: dto.puedeConsentir ?? true,
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ese tutor ya está vinculado a este alumno');
      }
      throw e;
    }
  }
}
