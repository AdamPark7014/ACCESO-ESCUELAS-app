import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import { ConsentimientoService } from './consentimiento.service';
import { puedeAbrirCuentaAlumno } from './dominio/cuenta-alumno';
import { cursosDe } from './inscripcion-seccion';

const USUARIO_PUBLICO = {
  id: true,
  email: true,
  nombre: true,
  rol: true,
  activo: true,
  tenantId: true,
  alumnoId: true,
  ultimoAcceso: true,
} as const;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Cuenta propia del alumno (Fase 1 del plan de cuentas jerárquicas).
 *
 * La abre control escolar o dirección, nunca el alumno solo, y la de un menor
 * solo con `CUENTA_ALUMNO` del tutor. La contraseña la pone quien da el alta,
 * igual que el acceso al portal de un tutor (`FamiliasService.abrirAccesoPortal`):
 * llega en el cuerpo, se guarda con bcrypt y nunca vuelve en la respuesta.
 */
@Injectable()
export class CuentaAlumnoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly consentimientos: ConsentimientoService,
  ) {}

  private async exigirAlumno(tenantId: string, alumnoId: string) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: {
        id: true,
        activo: true,
        nivel: true,
        persona: { select: { nombre: true } },
        usuario: { select: USUARIO_PUBLICO },
      },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    return alumno;
  }

  private async veredicto(
    tenantId: string,
    alumno: { id: string; activo: boolean; nivel: string },
  ) {
    const [aviso, vistas] = await Promise.all([
      this.consentimientos.avisoVigente(tenantId),
      this.consentimientos.vistasDeAlumno(alumno.id),
    ]);
    return puedeAbrirCuentaAlumno({
      activo: alumno.activo,
      nivel: alumno.nivel,
      aviso: aviso ? { hash: aviso.hash } : null,
      consentimientos: vistas,
    });
  }

  /** Lo que pinta la ficha: si tiene cuenta y si hoy se le podría abrir. */
  async estado(tenantId: string, alumnoId: string) {
    const alumno = await this.exigirAlumno(tenantId, alumnoId);
    return {
      alumnoId: alumno.id,
      cuenta: alumno.usuario ?? null,
      puedeAbrir: await this.veredicto(tenantId, alumno),
    };
  }

  async abrir(tenantId: string, alumnoId: string, dto: { email?: string; password?: string }) {
    const email = dto.email?.toLowerCase().trim() ?? '';
    if (!CORREO.test(email))
      throw new BadRequestException('Escribe un correo válido para el alumno.');
    if (!dto.password || dto.password.length < 10 || dto.password.length > 128) {
      throw new BadRequestException('La contraseña debe tener entre 10 y 128 caracteres.');
    }

    const alumno = await this.exigirAlumno(tenantId, alumnoId);
    const v = await this.veredicto(tenantId, alumno);
    if (!v.permitido) {
      throw new ForbiddenException({
        error: 'consentimiento_requerido',
        motivo: v.motivo,
        message:
          v.motivo === 'ALUMNO_INACTIVO'
            ? 'El alumno está dado de baja.'
            : 'Falta que un tutor autorice la cuenta del alumno (consentimiento «Cuenta del alumno»).',
      });
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    if (alumno.usuario) {
      if (alumno.usuario.activo) {
        throw new ConflictException('El alumno ya tiene cuenta activa.');
      }
      // Reabrir: misma intención, contraseña nueva porque quien la sabía puede no ser quien la pide.
      await this.exigirCorreoLibre(email, alumno.usuario.id);
      const usuario = await this.prisma.usuario.update({
        where: { id: alumno.usuario.id },
        data: { activo: true, passwordHash, email },
        select: USUARIO_PUBLICO,
      });
      return { estado: 'REACTIVADA' as const, usuario };
    }

    await this.exigirCorreoLibre(email);
    const usuario = await this.prisma.usuario
      .create({
        data: {
          email,
          nombre: alumno.persona.nombre,
          passwordHash,
          rol: 'ALUMNO',
          tenantId,
          alumnoId: alumno.id,
        },
        select: USUARIO_PUBLICO,
      })
      .catch((e: unknown) => {
        // Dos altas a la vez: el índice único gana la carrera y aquí se dice con un 409.
        if ((e as { code?: string })?.code === 'P2002') {
          throw new ConflictException('Ese correo o esa ficha ya tienen cuenta.');
        }
        throw e;
      });
    return { estado: 'CREADA' as const, usuario };
  }

  /** Apagar, nunca borrar: la bitácora y las entregas siguen apuntando a la cuenta. */
  async cerrar(tenantId: string, alumnoId: string) {
    const alumno = await this.exigirAlumno(tenantId, alumnoId);
    if (!alumno.usuario) throw new NotFoundException('El alumno no tiene cuenta.');
    const usuario = await this.prisma.usuario.update({
      where: { id: alumno.usuario.id },
      data: { activo: false },
      select: USUARIO_PUBLICO,
    });
    return { estado: 'CERRADA' as const, usuario };
  }

  /**
   * Lo que el alumno ve al entrar: sus cursos y, por cada tarea, su propia
   * entrega con nota y retroalimentación. Nunca la de un compañero: el filtro
   * por `alumnoId` va en la consulta, no en la pantalla.
   */
  async miAula(tenantId: string, alumnoId: string) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId, activo: true },
      select: {
        id: true,
        grupoId: true,
        nivel: true,
        persona: { select: { nombre: true } },
      },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado');
    if (!alumno.grupoId) {
      return {
        alumno: {
          id: alumno.id,
          nombre: alumno.persona.nombre,
          nivel: alumno.nivel,
        },
        cursos: [],
      };
    }
    const cursos = await this.prisma.curso.findMany({
      // Bloque 3: mi aula son las clases en las que estoy inscrito.
      where: { tenantId, ...cursosDe(alumno.id) },
      orderBy: { nombre: 'asc' },
      select: {
        id: true,
        nombre: true,
        materia: { select: { nombre: true } },
        tareas: {
          orderBy: [{ venceEn: 'asc' }, { id: 'asc' }],
          select: {
            id: true,
            titulo: true,
            descripcion: true,
            venceEn: true,
            rubricaId: true,
            entregas: {
              where: { alumnoId: alumno.id },
              select: {
                id: true,
                enviadaEn: true,
                calificacion: true,
                observacion: true,
                calificadaEn: true,
              },
            },
          },
        },
      },
    });
    return {
      alumno: {
        id: alumno.id,
        nombre: alumno.persona.nombre,
        nivel: alumno.nivel,
      },
      cursos: cursos.map((c) => ({
        id: c.id,
        nombre: c.nombre,
        materia: c.materia?.nombre ?? null,
        tareas: c.tareas.map(({ entregas, ...t }) => ({
          ...t,
          miEntrega: entregas[0] ?? null,
        })),
      })),
    };
  }

  private async exigirCorreoLibre(email: string, salvoUsuarioId?: string) {
    const otro = await this.prisma.usuario.findUnique({
      where: { email },
      select: { id: true },
    });
    if (otro && otro.id !== salvoUsuarioId) {
      throw new ConflictException('Ese correo ya lo usa otra cuenta.');
    }
  }
}
