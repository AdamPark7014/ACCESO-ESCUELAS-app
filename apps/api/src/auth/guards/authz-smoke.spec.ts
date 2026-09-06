/**
 * Matriz crítica DOCENTE 403 vs staff 200 — sin HTTP e2e.
 * Documenta @Roles en controllers y valida RolesGuard con usuarios simulados.
 */
import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLAVE_ROLES } from '../decoradores/roles.decorator';
import { RolesGuard } from './roles.guard';
import type { UsuarioActual } from '../tipos';
import { AccesosController } from '../../hikvision/controllers/accesos.controller';
import { PlataformaController } from '../../hikvision/controllers/plataforma.controller';
import { JornadaController } from '../../escuela/jornada.controller';
import { MateriasController } from '../../escuela/materias.controller';
import { AulaController } from '../../escuela/aula.controller';
import { InasistenciaController } from '../../escuela/inasistencia.controller';
import { CalificacionesController } from '../../escuela/calificaciones.controller';

function rolesDe(handler: object): string[] | undefined {
  return Reflect.getMetadata(CLAVE_ROLES, handler);
}

function contexto(usuario: UsuarioActual | undefined, permitidos: string[] | undefined) {
  const reflector = {
    getAllAndOverride: jest.fn().mockReturnValue(permitidos),
  } as unknown as Reflector;
  const req = { usuario };
  return {
    guard: new RolesGuard(reflector),
    ctx: {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    } as never,
  };
}

const docente: UsuarioActual = {
  id: 'u-doc',
  email: 'doc@x.mx',
  rol: 'DOCENTE',
  tenantId: 't1',
};

const admin: UsuarioActual = {
  id: 'u-admin',
  email: 'admin@x.mx',
  rol: 'ADMIN',
  tenantId: 't1',
};

describe('AuthZ smoke — matriz @Roles (DOCENTE vs staff)', () => {
  describe('accesos y plataforma', () => {
    it('DOCENTE no está en GET accesos/eventos ni plataforma/sitios', () => {
      expect(rolesDe(AccesosController.prototype.eventos)).not.toContain('DOCENTE');
      expect(rolesDe(PlataformaController.prototype.sitios)).not.toContain('DOCENTE');
      expect(rolesDe(PlataformaController.prototype.saludPuertas)).not.toContain('DOCENTE');
    });

    it('ADMIN sí puede eventos y sitios (guard)', () => {
      const eventosRoles = rolesDe(AccesosController.prototype.eventos)!;
      const { guard, ctx } = contexto(admin, eventosRoles);
      expect(guard.canActivate(ctx)).toBe(true);

      const sitiosRoles = rolesDe(PlataformaController.prototype.sitios)!;
      const sitios = contexto(admin, sitiosRoles);
      expect(sitios.guard.canActivate(sitios.ctx)).toBe(true);
    });

    it('DOCENTE recibe 403 en eventos y sitios (guard)', () => {
      for (const permitidos of [
        rolesDe(AccesosController.prototype.eventos),
        rolesDe(PlataformaController.prototype.sitios),
      ]) {
        const { guard, ctx } = contexto(docente, permitidos);
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      }
    });
  });

  describe('jornada y materias', () => {
    it('DOCENTE no está en jornada/resumen ni materias/:id/promedio', () => {
      expect(rolesDe(JornadaController.prototype.resumen)).not.toContain('DOCENTE');
      expect(rolesDe(MateriasController.prototype.promedio)).not.toContain('DOCENTE');
    });

    it('DOCENTE sí puede leer catálogo de materias y jornada base', () => {
      expect(rolesDe(MateriasController.prototype.listar)).toContain('DOCENTE');
      expect(rolesDe(JornadaController.prototype.leer)).toContain('DOCENTE');
    });
  });

  describe('aula — escritura acotada', () => {
    it('DOCENTE no puede POST cursos (alta de curso)', () => {
      expect(rolesDe(AulaController.prototype.crearCurso)).not.toContain('DOCENTE');
    });

    it('DOCENTE sí puede tareas y materiales en curso propio (@Roles)', () => {
      expect(rolesDe(AulaController.prototype.crearTarea)).toContain('DOCENTE');
      expect(rolesDe(AulaController.prototype.agregarMaterial)).toContain('DOCENTE');
    });
  });

  describe('inasistencia', () => {
    it('DOCENTE puede resumen acotado; no ejecutar ni candados', () => {
      expect(rolesDe(InasistenciaController.prototype.resumen)).toContain('DOCENTE');
      expect(rolesDe(InasistenciaController.prototype.ejecutar)).not.toContain('DOCENTE');
      expect(rolesDe(InasistenciaController.prototype.candados)).not.toContain('DOCENTE');
    });

    it('TUTOR solo calendario escolar, no resumen ni detectar', () => {
      expect(rolesDe(InasistenciaController.prototype.calendario)).toContain('TUTOR');
      expect(rolesDe(InasistenciaController.prototype.resumen)).not.toContain('TUTOR');
      expect(rolesDe(InasistenciaController.prototype.detectar)).not.toContain('TUTOR');
    });
  });

  describe('calificaciones', () => {
    it('DOCENTE captura y lee; publicar boleta es solo dirección', () => {
      expect(rolesDe(CalificacionesController.prototype.upsert)).toContain('DOCENTE');
      expect(rolesDe(CalificacionesController.prototype.listarPorAlumno)).toContain('DOCENTE');
      expect(rolesDe(CalificacionesController.prototype.publicar)).not.toContain('DOCENTE');
    });
  });
});
