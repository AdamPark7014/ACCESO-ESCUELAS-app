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
import { DocentesController } from '../../escuela/docentes.controller';
import { PagosController } from '../../escuela/pagos.controller';
import { PeriodosController } from '../../escuela/periodos.controller';
import { PrivacidadController } from '../../escuela/privacidad.controller';
import { resolverTutorId } from '../../escuela/notificaciones.controller';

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

const operador: UsuarioActual = {
  id: 'u-op',
  email: 'op@x.mx',
  rol: 'OPERADOR',
  tenantId: 't1',
};

const tutorUsuario: UsuarioActual = {
  id: 'u-tut',
  email: 'tut@x.mx',
  rol: 'TUTOR',
  tenantId: 't1',
  tutorId: 'tu1',
};

const recepcion: UsuarioActual = {
  id: 'u-rec',
  email: 'rec@x.mx',
  rol: 'RECEPCION',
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
      expect(rolesDe(InasistenciaController.prototype.guardarCandados)).not.toContain('DOCENTE');
    });

    it('RECEPCION puede resumen; no candados ni ejecutar', () => {
      expect(rolesDe(InasistenciaController.prototype.resumen)).toContain('RECEPCION');
      expect(rolesDe(InasistenciaController.prototype.candados)).not.toContain('RECEPCION');
      expect(rolesDe(InasistenciaController.prototype.guardarCandados)).not.toContain('RECEPCION');
      expect(rolesDe(InasistenciaController.prototype.ejecutar)).not.toContain('RECEPCION');
    });

    it('OPERADOR no entra a inasistencia (ni resumen ni candados)', () => {
      for (const handler of [
        InasistenciaController.prototype.candados,
        InasistenciaController.prototype.guardarCandados,
        InasistenciaController.prototype.detectar,
        InasistenciaController.prototype.resumen,
        InasistenciaController.prototype.ejecutar,
        InasistenciaController.prototype.calendario,
      ]) {
        expect(rolesDe(handler)).not.toContain('OPERADOR');
      }
    });

    it('TUTOR solo calendario escolar, no resumen ni detectar', () => {
      expect(rolesDe(InasistenciaController.prototype.calendario)).toContain('TUTOR');
      expect(rolesDe(InasistenciaController.prototype.resumen)).not.toContain('TUTOR');
      expect(rolesDe(InasistenciaController.prototype.detectar)).not.toContain('TUTOR');
      expect(rolesDe(InasistenciaController.prototype.candados)).not.toContain('TUTOR');
    });
  });

  describe('calificaciones', () => {
    it('DOCENTE captura y lee; publicar boleta es solo dirección', () => {
      expect(rolesDe(CalificacionesController.prototype.upsert)).toContain('DOCENTE');
      expect(rolesDe(CalificacionesController.prototype.listarPorAlumno)).toContain('DOCENTE');
      expect(rolesDe(CalificacionesController.prototype.publicar)).not.toContain('DOCENTE');
    });

    it('OPERADOR no lee ni captura calificaciones (PII académico innecesario)', () => {
      for (const handler of [
        CalificacionesController.prototype.upsert,
        CalificacionesController.prototype.listarPorAlumno,
        CalificacionesController.prototype.listarBoletas,
        CalificacionesController.prototype.boletasDeAlumno,
        CalificacionesController.prototype.promedios,
        CalificacionesController.prototype.publicar,
      ]) {
        expect(rolesDe(handler)).not.toContain('OPERADOR');
      }
    });

    it('OPERADOR recibe 403 en lectura de calificaciones (guard)', () => {
      const permitidos = rolesDe(CalificacionesController.prototype.listarPorAlumno);
      const { guard, ctx } = contexto(operador, permitidos);
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });
  });

  describe('docentes y materias — OPERADOR fuera de académico', () => {
    it('OPERADOR no lista docentes, materias ni promedios de plantel', () => {
      expect(rolesDe(DocentesController.prototype.listar)).not.toContain('OPERADOR');
      expect(rolesDe(DocentesController.prototype.misCursos)).not.toContain('OPERADOR');
      expect(rolesDe(MateriasController.prototype.listar)).not.toContain('OPERADOR');
      expect(rolesDe(MateriasController.prototype.promedio)).not.toContain('OPERADOR');
      expect(rolesDe(MateriasController.prototype.crear)).not.toContain('OPERADOR');
      expect(rolesDe(PeriodosController.prototype.listar)).not.toContain('OPERADOR');
    });

    it('OPERADOR recibe 403 en catálogo de materias y docentes del curso (guard)', () => {
      for (const permitidos of [
        rolesDe(MateriasController.prototype.listar),
        rolesDe(DocentesController.prototype.listar),
      ]) {
        const { guard, ctx } = contexto(operador, permitidos);
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      }
    });
  });

  describe('pagos y privacidad', () => {
    it('OPERADOR (caseta) no ve cobranza ni condona (Adam, 04-12-2026)', () => {
      expect(rolesDe(PagosController.prototype.listar)).not.toContain('OPERADOR');
      expect(rolesDe(PagosController.prototype.condonar)).not.toContain('OPERADOR');
    });

    it('ARCO: solo dirección y tutor listan; no DOCENTE ni OPERADOR', () => {
      expect(rolesDe(PrivacidadController.prototype.listar)).toContain('TUTOR');
      expect(rolesDe(PrivacidadController.prototype.listar)).not.toContain('DOCENTE');
      expect(rolesDe(PrivacidadController.prototype.listar)).not.toContain('OPERADOR');
    });

    it('RECEPCION puede resumen de inasistencia pero no candados (guard)', () => {
      const resumenRoles = rolesDe(InasistenciaController.prototype.resumen)!;
      const candadosRoles = rolesDe(InasistenciaController.prototype.candados)!;
      expect(contexto(recepcion, resumenRoles).guard.canActivate(contexto(recepcion, resumenRoles).ctx)).toBe(
        true,
      );
      expect(() => contexto(recepcion, candadosRoles).guard.canActivate(contexto(recepcion, candadosRoles).ctx)).toThrow(
        ForbiddenException,
      );
    });
  });

  describe('tutorId — no suplantar otra familia', () => {
    it('TUTOR ignora ?tutorId= ajeno (resolverTutorId)', () => {
      expect(() => resolverTutorId(tutorUsuario, 'tutor-ajeno')).toThrow(ForbiddenException);
    });

    it('staff puede pasar ?tutorId= explícito', () => {
      expect(resolverTutorId(admin, 'tu-ventanilla')).toBe('tu-ventanilla');
    });
  });
});
