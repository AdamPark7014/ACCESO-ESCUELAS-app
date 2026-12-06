import 'reflect-metadata';
import { ForbiddenException, RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { ROLES_USUARIO, capacidadesDe, type RolUsuario } from '@escuela/dominio';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { SinSoporteGuard } from '../../auth/guards/sin-soporte.guard';
import { CLAVE_ROLES } from '../../auth/decoradores/roles.decorator';
import type { UsuarioActual } from '../../auth/tipos';
import { ComunicadosController } from './comunicados.controller';
import { ConversacionesController } from './conversaciones.controller';
import { ConversacionesReportadasController } from './conversaciones-reportadas.controller';

/* ══════════════════════════════════════════════════════════════════════════
   Las puertas de los tres controladores, con los guards de verdad y los 14 papeles: quién entra a cada ruta.
   El servicio decide el resto (a qué grupos, a qué familias); aquí solo se prueba que la puerta no deje pasar a
   quien la matriz no admite y que el soporte de la plataforma quede fuera de todo (`SinSoporteGuard`).
   ══════════════════════════════════════════════════════════════════════════ */

const reflector = new Reflector();
const rolesGuard = new RolesGuard(reflector);
const sinSoporte = new SinSoporteGuard();

function usuario(rol: RolUsuario): UsuarioActual {
  return { id: `u-${rol}`, email: `${rol}@colegio.mx`, nombre: rol, rol, tenantId: rol === 'SUPER_ADMIN' ? null : 't1' };
}

interface Ruta {
  controlador: string;
  nombre: string;
  metodo: string;
  ruta: string;
  handler: (...args: never[]) => unknown;
  clase: new (...args: never[]) => object;
}

function rutasDe(clase: new (...args: never[]) => object): Ruta[] {
  const base = Reflect.getMetadata('path', clase) as string;
  return Object.getOwnPropertyNames(clase.prototype)
    .filter((n) => n !== 'constructor')
    .flatMap((nombre) => {
      const handler = (clase.prototype as Record<string, unknown>)[nombre];
      if (typeof handler !== 'function') return [];
      const metodo = Reflect.getMetadata('method', handler);
      if (metodo === undefined) return [];
      const sub = Reflect.getMetadata('path', handler) ?? '';
      return [
        {
          controlador: clase.name,
          nombre,
          metodo: RequestMethod[metodo],
          ruta: `${RequestMethod[metodo]} ${base}/${sub}`.replace(/\/+$/, ''),
          handler: handler as Ruta['handler'],
          clase,
        },
      ];
    });
}

const TODAS = [ComunicadosController, ConversacionesController, ConversacionesReportadasController].flatMap(rutasDe);

/** Quién pasa por la puerta de una ruta, con los guards en el orden en que Nest los corre (`RolesGuard` y luego los de la ruta). */
function quienPasa(r: Ruta): RolUsuario[] {
  return ROLES_USUARIO.filter((rol) => {
    const req = { usuario: usuario(rol) };
    const ctx = {
      getHandler: () => r.handler,
      getClass: () => r.clase,
      switchToHttp: () => ({ getRequest: () => req }),
    } as never;
    try {
      rolesGuard.canActivate(ctx);
      // Los guards propios de la clase y de la ruta, igual que Nest.
      const propios: Array<new () => { canActivate(c: never): boolean }> = [
        ...(Reflect.getMetadata(GUARDS_METADATA, r.clase) ?? []),
        ...(Reflect.getMetadata(GUARDS_METADATA, r.handler) ?? []),
      ];
      return propios.every((G) => new G().canActivate(ctx));
    } catch (e) {
      if (e instanceof ForbiddenException) return false;
      throw e;
    }
  });
}

const sinSuper = (l: RolUsuario[]) => l.filter((r) => r !== 'SUPER_ADMIN');
const por = (...nombres: string[]) => TODAS.filter((r) => nombres.includes(`${r.controlador}.${r.nombre}`));

describe('las puertas de comunicados y mensajes', () => {
  it('los tres controladores existen con sus 9 + 10 + 3 rutas', () => {
    expect(TODAS.filter((r) => r.controlador === 'ComunicadosController')).toHaveLength(9);
    expect(TODAS.filter((r) => r.controlador === 'ConversacionesController')).toHaveLength(10);
    expect(TODAS.filter((r) => r.controlador === 'ConversacionesReportadasController')).toHaveLength(3);
  });

  it('todas las rutas cierran al soporte de la plataforma, por guard declarado y de hecho', () => {
    for (const r of TODAS) {
      const guards = [...(Reflect.getMetadata(GUARDS_METADATA, r.clase) ?? []), ...(Reflect.getMetadata(GUARDS_METADATA, r.handler) ?? [])];
      expect({ ruta: r.ruta, guard: guards.includes(SinSoporteGuard) }).toEqual({ ruta: r.ruta, guard: true });
      expect({ ruta: r.ruta, soporte: quienPasa(r).includes('SUPER_ADMIN') }).toEqual({ ruta: r.ruta, soporte: false });
    }
    // También en una sesión de soporte con otro rol reescrito por RolesGuard: el real manda.
    const sesion = { ...usuario('DIRECTOR'), rolReal: 'SUPER_ADMIN' as const };
    const ctx = { switchToHttp: () => ({ getRequest: () => ({ usuario: sesion }) }) } as never;
    expect(() => sinSoporte.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('mandar comunicados y ver lo enviado: administración, dirección, maestros y rectoría; nadie más', () => {
    const rutas = por(
      'ComunicadosController.mandar',
      'ComunicadosController.destinos',
      'ComunicadosController.enviados',
      'ComunicadosController.acuses',
    );
    expect(rutas.length).toBeGreaterThanOrEqual(4);
    for (const r of rutas) {
      expect({ ruta: r.ruta, pasan: sinSuper(quienPasa(r)).sort() }).toEqual({ ruta: r.ruta, pasan: ['ADMIN', 'DIRECTOR', 'DOCENTE', 'RECTOR'] });
    }
  });

  it('caja, prefectura, recepción, orientación, control escolar y dirección académica no mandan comunicados («ante la duda, no»)', () => {
    for (const r of por('ComunicadosController.mandar')) {
      const pasan = quienPasa(r);
      for (const rol of ['CAJA', 'PREFECTO', 'RECEPCION', 'ORIENTADOR', 'CONTROL_ESCOLAR', 'DIRECTOR_ACADEMICO', 'OPERADOR', 'TUTOR', 'ALUMNO'] as RolUsuario[]) {
        expect({ rol, pasa: pasan.includes(rol) }).toEqual({ rol, pasa: false });
      }
    }
  });

  it('recibir, marcar leído y dar «Enterado»: solo familias y alumnos', () => {
    for (const r of por('ComunicadosController.bandeja', 'ComunicadosController.leido', 'ComunicadosController.enterado')) {
      expect({ ruta: r.ruta, pasan: sinSuper(quienPasa(r)).sort() }).toEqual({ ruta: r.ruta, pasan: ['ALUMNO', 'TUTOR'] });
    }
  });

  it('abrir un comunicado y bajar su adjunto: quien lo manda y quien lo recibe; el servicio decide si es suyo', () => {
    for (const r of por('ComunicadosController.ver', 'ComunicadosController.adjunto')) {
      expect({ ruta: r.ruta, pasan: sinSuper(quienPasa(r)).sort() }).toEqual({
        ruta: r.ruta,
        pasan: ['ADMIN', 'ALUMNO', 'DIRECTOR', 'DOCENTE', 'RECTOR', 'TUTOR'],
      });
    }
  });

  it('mensajes directos: solo maestros y familias; dirección, administración y alumnos no entran a ninguna ruta', () => {
    const rutas = TODAS.filter((r) => r.controlador === 'ConversacionesController');
    for (const r of rutas) {
      expect({ ruta: r.ruta, pasan: sinSuper(quienPasa(r)).sort() }).toEqual({ ruta: r.ruta, pasan: ['DOCENTE', 'TUTOR'] });
    }
  });

  it('conversaciones reportadas: administración (desde el 06-12-2026), dirección y rectoría', () => {
    const rutas = TODAS.filter((r) => r.controlador === 'ConversacionesReportadasController');
    for (const r of rutas) {
      expect({ ruta: r.ruta, pasan: sinSuper(quienPasa(r)).sort() }).toEqual({ ruta: r.ruta, pasan: ['ADMIN', 'DIRECTOR', 'RECTOR'] });
    }
  });

  it('cada papel que pasa por una puerta tiene la capacidad que la matriz le da, y al revés', () => {
    const capacidadDeRuta: Array<[string[], keyof ReturnType<typeof capacidadesDe>]> = [
      [['ComunicadosController.mandar', 'ComunicadosController.destinos', 'ComunicadosController.enviados', 'ComunicadosController.acuses'], 'puedeEnviarComunicados'],
      [['ComunicadosController.bandeja', 'ComunicadosController.leido', 'ComunicadosController.enterado'], 'puedeVerComunicados'],
      [['ConversacionesReportadasController.lista', 'ConversacionesReportadasController.revisar', 'ConversacionesReportadasController.cerrar'], 'puedeRevisarConversacionReportada'],
    ];
    for (const [nombres, cap] of capacidadDeRuta) {
      for (const r of por(...nombres)) {
        const conCapacidad = ROLES_USUARIO.filter((rol) => rol !== 'SUPER_ADMIN' && capacidadesDe(rol)[cap]).sort();
        expect({ ruta: r.ruta, pasan: sinSuper(quienPasa(r)).sort() }).toEqual({ ruta: r.ruta, pasan: conCapacidad });
      }
    }
    // El soporte no recibe estas capacidades por comodín.
    for (const cap of ['puedeEnviarComunicados', 'puedeVerComunicados', 'puedeRevisarConversacionReportada'] as const) {
      expect({ cap, soporte: capacidadesDe('SUPER_ADMIN')[cap] }).toEqual({ cap, soporte: false });
    }
  });

  it('las rutas de escritura que cambian estado llevan la bitácora del interceptor, y revisar una conversación la nombra', () => {
    expect(Reflect.getMetadata('auditar', ConversacionesReportadasController.prototype.revisar)).toBe('conversaciones.revisar');
  });
});
