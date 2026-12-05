import 'reflect-metadata';
import { ForbiddenException, RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { capacidadesDe, rolEfectivo, type Ambito } from '@escuela/dominio';
import { CLAVE_AMBITO } from '../decoradores/ambito.decorator';
import { CLAVE_ROLES } from '../decoradores/roles.decorator';
import type { RolUsuario } from '../roles';
import type { UsuarioActual } from '../tipos';
import { ColegiaturasController } from '../../escuela/colegiaturas.controller';
import { RolesGuard } from './roles.guard';
import { SoloAdministracionGuard } from './solo-administracion.guard';

/**
 * Los papeles que actúan como otro rol por su ámbito. Dos cosas:
 *  1. El guard: deja pasar por equivalencia, reescribe el rol y guarda el real.
 *  2. Un barrido de TODOS los controladores: qué escrituras alcanza cada
 *     papel nuevo. Si alguien pone un ámbito de más en una clase, esta prueba
 *     lo dice antes que una auditoría.
 */

function contexto(usuario: UsuarioActual, roles: string[], ambitos?: string[]) {
  const reflector = {
    getAllAndOverride: jest.fn((clave: string) => (clave === CLAVE_ROLES ? roles : ambitos)),
  } as unknown as Reflector;
  const req: { usuario: UsuarioActual } = { usuario };
  return {
    req,
    guard: new RolesGuard(reflector),
    ctx: {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({ getRequest: () => req }),
    } as never,
  };
}

const caja = { id: 'u-c', email: 'c@x.mx', rol: 'CAJA', tenantId: 't1' } as UsuarioActual;

describe('RolesGuard con ámbitos', () => {
  it('deja pasar por equivalencia y el servicio ve el rol «como» con el real aparte', () => {
    const { guard, ctx, req } = contexto(caja, ['ADMIN', 'DIRECTOR'], ['caja']);
    expect(guard.canActivate(ctx)).toBe(true);
    expect(req.usuario).toMatchObject({ rol: 'DIRECTOR', rolReal: 'CAJA' });
  });

  it('sin ámbito, o con otro ámbito, falla cerrado', () => {
    expect(() => {
      const { guard, ctx } = contexto(caja, ['ADMIN', 'DIRECTOR']);
      guard.canActivate(ctx);
    }).toThrow(ForbiddenException);
    expect(() => {
      const { guard, ctx } = contexto(caja, ['ADMIN', 'DIRECTOR'], ['dinero']);
      guard.canActivate(ctx);
    }).toThrow(ForbiddenException);
  });
});

/* ── Barrido de controladores ───────────────────────────────────────────── */

const RAIZ = join(__dirname, '..', '..');
function controladores(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return controladores(p);
    return n.endsWith('.controller.ts') ? [p] : [];
  });
}

interface Ruta {
  ruta: string;
  metodo: string;
  roles: RolUsuario[];
  ambitos?: Ambito[];
}

function rutas(): Ruta[] {
  const salida: Ruta[] = [];
  for (const archivo of controladores(RAIZ)) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(archivo) as Record<string, unknown>;
    for (const exp of Object.values(mod)) {
      if (typeof exp !== 'function') continue;
      const base = Reflect.getMetadata('path', exp);
      if (base === undefined) continue;
      for (const nombre of Object.getOwnPropertyNames(exp.prototype)) {
        const h = exp.prototype[nombre];
        if (typeof h !== 'function' || nombre === 'constructor') continue;
        const metodo = Reflect.getMetadata('method', h);
        if (metodo === undefined) continue;
        const roles = Reflect.getMetadata(CLAVE_ROLES, h) ?? Reflect.getMetadata(CLAVE_ROLES, exp);
        if (!roles?.length) continue;
        salida.push({
          ruta: `${RequestMethod[metodo]} ${base}/${Reflect.getMetadata('path', h) ?? ''}`.replace(
            /\/+$/,
            '',
          ),
          metodo: RequestMethod[metodo],
          roles,
          ambitos: Reflect.getMetadata(CLAVE_AMBITO, h) ?? Reflect.getMetadata(CLAVE_AMBITO, exp),
        });
      }
    }
  }
  return salida;
}

const escriturasDe = (rol: RolUsuario) =>
  rutas()
    .filter((r) => r.metodo !== 'GET' && !r.roles.includes(rol))
    .filter((r) => rolEfectivo(rol, r.roles, r.ambitos) !== null)
    .map((r) => r.ruta)
    .sort();

describe('qué escrituras alcanza cada papel nuevo', () => {
  it('caja solo cobra en ventanilla y lo de su propia cuenta: no anula (solo administración, 05-12-2026)', () => {
    expect(escriturasDe('CAJA')).not.toContain('POST tenants/:tenantId/colegiaturas/pagos/:id/anular');
    expect(escriturasDe('CAJA')).toEqual(
      [
        'POST tenants/:tenantId/colegiaturas/caja',
        'POST tenants/:tenantId/cobranza/cargos/:cargoId/checkout',
        'PUT tenants/:tenantId/avisos/preferencias/:tipo',
        'DELETE tenants/:tenantId/avisos/preferencias/:tipo',
      ].sort(),
    );
  });

  it('anular un cobro es solo de administración: ni dirección, ni rectoría, ni caja, ni nadie «como» otro', () => {
    const ruta = 'POST tenants/:tenantId/colegiaturas/pagos/:id/anular';
    for (const rol of [
      'DIRECTOR',
      'RECTOR',
      'CAJA',
      'DIRECTOR_ACADEMICO',
      'CONTROL_ESCOLAR',
      'PREFECTO',
      'ORIENTADOR',
      'DOCENTE',
      'TUTOR',
      'ALUMNO',
    ] as RolUsuario[]) {
      expect({ rol, alcanza: escriturasDe(rol).includes(ruta) }).toEqual({ rol, alcanza: false });
    }
    const roles = rutas().find((r) => r.ruta === ruta)?.roles;
    expect(roles).toEqual(['ADMIN']);
  });

  it('anular un cobro tampoco es del soporte de la plataforma: RolesGuard deja pasar a SUPER_ADMIN, y lo cierra SoloAdministracionGuard', () => {
    const handler = ColegiaturasController.prototype.anular;
    // 1. `RolesGuard` por sí solo NO lo detiene (SUPER_ADMIN pasa por cualquier `@Roles`)…
    const soporte = { id: 'u-sop', email: 's@z.mx', rol: 'SUPER_ADMIN', tenantId: 't1' } as UsuarioActual;
    const { guard, ctx } = contexto(soporte, Reflect.getMetadata(CLAVE_ROLES, handler), ['dinero']);
    expect(guard.canActivate(ctx)).toBe(true);
    // 2. …así que la ruta lleva el guard que lo niega, y ese guard dice 403 (sesión de soporte incluida).
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(SoloAdministracionGuard);
    expect(() => new SoloAdministracionGuard().canActivate(ctx)).toThrow(ForbiddenException);
    // 3. Es la excepción a propósito de la matriz: la capacidad no se le concede por comodín.
    expect(capacidadesDe('SUPER_ADMIN').puedeAnularCobros).toBe(false);
    expect(capacidadesDe('ADMIN').puedeAnularCobros).toBe(true);
  });

  it('orientación abre y sigue sus casos (incidencias) y no escribe nada más fuera de sus preferencias', () => {
    expect(escriturasDe('ORIENTADOR')).toEqual(
      [
        // Decisión de Adam, 05-12-2026 (c). Cerrar uno de disciplina lo niega el servicio
        // (`permisosSobreIncidencia`); avisar a la familia no la alcanza.
        'POST tenants/:tenantId/incidencias',
        'POST tenants/:tenantId/incidencias/:id/seguimiento',
        'POST tenants/:tenantId/incidencias/:id/cerrar',
        'PUT tenants/:tenantId/avisos/preferencias/:tipo',
        'DELETE tenants/:tenantId/avisos/preferencias/:tipo',
      ].sort(),
    );
  });

  it('prefectura sigue siendo quien avisa a la familia de una incidencia; orientación no', () => {
    expect(escriturasDe('PREFECTO')).toContain('POST tenants/:tenantId/incidencias/:id/avisar');
    expect(escriturasDe('ORIENTADOR')).not.toContain('POST tenants/:tenantId/incidencias/:id/avisar');
  });

  it('nadie nuevo (salvo rectoría) toca reglas de puerta, enrolamiento, usuarios ni configuración', () => {
    const prohibidas = [
      /reglas-acceso($|\/:id|\/plantillas\/:clave)/,
      /enrolar-rostro/,
      /usuarios/,
      /inasistencia\/ejecutar/,
      /jornada\/(:nivel|reclasificar)/,
      /colegiaturas\/(config|conceptos|becas|cuentas|cargos\/:id\/condonar)/,
      /cobranza\/cargos\/:cargoId\/condonar/,
      /marca$/,
    ];
    for (const rol of [
      'PREFECTO',
      'ORIENTADOR',
      'CONTROL_ESCOLAR',
      'CAJA',
      'DIRECTOR_ACADEMICO',
    ] as RolUsuario[]) {
      const malas = escriturasDe(rol).filter((r) => prohibidas.some((p) => p.test(r)));
      expect({ rol, malas }).toEqual({ rol, malas: [] });
    }
  });
});
