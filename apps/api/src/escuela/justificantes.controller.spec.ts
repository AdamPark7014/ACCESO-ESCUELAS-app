import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CLAVE_AUDITAR } from '../auditoria/decoradores/auditar.decorator';
import { BitacoraInterceptor } from '../auditoria/bitacora.interceptor';
import { CLAVE_ROLES } from '../auth/decoradores/roles.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { ROLES_USUARIO } from '@escuela/dominio';
import { of, throwError, lastValueFrom } from 'rxjs';
import { JustificantesController } from './justificantes.controller';
import { JustificantesService } from './justificantes.service';

/* ══════════════════════════════════════════════════════════════════════════
   El comprobante de un justificante (nota del médico, receta) es dato de salud de un menor.

   Pedido de la coordinación, 05-12-2026 (no es decisión directa de Adam): solo lo descargan PREFECTO, CONTROL_ESCOLAR,
   ADMIN, el TUTOR de la familia del alumno y el propio ALUMNO, con la misma regla que el motivo
   (`puedeVerMotivoDeJustificante`, que mira el rol REAL). DIRECTOR y los papeles que entran «como» dirección,
   SUPER_ADMIN, RECEPCION, DOCENTE y los demás reciben 403. Cada descarga deja su rastro en la bitácora.

   Aquí se prueba el camino completo de las 14 cuentas: el guard de roles de verdad (con la metadata real del
   controlador) y, si pasa, el servicio. El guard solo no basta: SUPER_ADMIN lo pasa siempre.
   ══════════════════════════════════════════════════════════════════════════ */

const TENANT = 't1';
const ARCHIVO = Buffer.from('%PDF nota-medica');
const comprobante = JustificantesController.prototype.comprobante;

function cuenta(rol: UsuarioActual['rol'], extra: Partial<UsuarioActual> = {}): UsuarioActual {
  return { id: `u-${rol}`, email: `${rol.toLowerCase()}@x.mx`, rol, tenantId: TENANT, ...extra };
}

function armar() {
  const fila = {
    id: 'j1',
    alumnoId: 'a1',
    registradoPorId: 'u-mama',
    comprobanteLlave: 'justificantes/t1/j1/x',
    comprobanteNombre: 'nota-quimioterapia.pdf',
    comprobanteTipo: 'application/pdf',
    comprobanteSha256: null,
    alumno: { nivel: 'PRIMARIA', grupo: { programaId: null } },
  };
  const prisma = {
    justificante: { findFirst: jest.fn().mockResolvedValue(fila) },
    relacionTutorAlumno: { findMany: jest.fn().mockResolvedValue([{ alumnoId: 'a1' }]) },
    asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const almacen = { leerDescifrado: jest.fn().mockResolvedValue(ARCHIVO) };
  const servicio = new JustificantesService(prisma as never, almacen as never, {} as never);
  return { prisma, almacen, servicio };
}

/** Lo que hace el servidor con una petición: primero el guard de roles (que puede reescribir al usuario) y luego el servicio. */
async function descargar(real: UsuarioActual) {
  const reflector = new Reflector();
  const req: { usuario: UsuarioActual } = { usuario: real };
  const ctx = {
    getHandler: () => comprobante,
    getClass: () => JustificantesController,
    switchToHttp: () => ({ getRequest: () => req }),
  } as never;
  new RolesGuard(reflector).canActivate(ctx); // lanza 403 si el guard lo niega
  const { prisma, almacen, servicio } = armar();
  const archivo = await servicio.comprobanteParaDescarga(TENANT, req.usuario, 'j1');
  return { archivo, prisma, almacen };
}

describe('GET justificantes/:id/comprobante — quién lo descarga', () => {
  it('la lista de roles de la ruta es corta: ni DIRECTOR ni SUPER_ADMIN ni RECEPCION', () => {
    const roles: string[] = Reflect.getMetadata(CLAVE_ROLES, comprobante);
    expect([...roles].sort()).toEqual(['ADMIN', 'CONTROL_ESCOLAR', 'PREFECTO', 'TUTOR']);
  });

  const SI: Array<[string, UsuarioActual]> = [
    ['ADMIN', cuenta('ADMIN')],
    ['PREFECTO', cuenta('PREFECTO')],
    ['CONTROL_ESCOLAR', cuenta('CONTROL_ESCOLAR')],
    ['TUTOR de la familia del alumno', cuenta('TUTOR', { tutorId: 'tu1' })],
  ];
  it.each(SI)('%s lo descarga', async (_, quien) => {
    const { archivo, almacen } = await descargar(quien);
    expect(archivo).toMatchObject({ nombre: 'nota-quimioterapia.pdf', tipo: 'application/pdf' });
    expect(almacen.leerDescifrado).toHaveBeenCalledWith('justificantes/t1/j1/x');
  });

  const NO: Array<[string, UsuarioActual]> = [
    ['DIRECTOR', cuenta('DIRECTOR')],
    ['RECTOR', cuenta('RECTOR')],
    ['DIRECTOR_ACADEMICO', cuenta('DIRECTOR_ACADEMICO')],
    ['ORIENTADOR', cuenta('ORIENTADOR')],
    ['CAJA', cuenta('CAJA')],
    ['SUPER_ADMIN (pasa el guard, lo niega el servicio)', cuenta('SUPER_ADMIN')],
    ['RECEPCION', cuenta('RECEPCION')],
    ['DOCENTE', cuenta('DOCENTE')],
    ['OPERADOR', cuenta('OPERADOR')],
    ['ALUMNO', cuenta('ALUMNO', { alumnoId: 'a-otro' })],
  ];
  it.each(NO)('%s recibe 403 y el archivo no se lee', async (_, quien) => {
    const reflector = new Reflector();
    const req = { usuario: quien };
    const ctx = {
      getHandler: () => comprobante,
      getClass: () => JustificantesController,
      switchToHttp: () => ({ getRequest: () => req }),
    } as never;
    const { prisma, almacen, servicio } = armar();
    const intento = async () => {
      new RolesGuard(reflector).canActivate(ctx);
      return servicio.comprobanteParaDescarga(TENANT, req.usuario, 'j1');
    };
    await expect(intento()).rejects.toBeInstanceOf(ForbiddenException);
    expect(almacen.leerDescifrado).not.toHaveBeenCalled();
    // No hay detalle por el que averiguar si el justificante existe o lleva comprobante.
    if (quien.rol === 'SUPER_ADMIN') expect(prisma.justificante.findFirst).not.toHaveBeenCalled();
  });

  it('las 14 cuentas quedan cubiertas: solo cuatro llegan al archivo', async () => {
    const llegan: string[] = [];
    for (const rol of ROLES_USUARIO) {
      const quien = cuenta(rol, { tutorId: 'tu1', alumnoId: rol === 'ALUMNO' ? 'a1' : null });
      try {
        await descargar(quien);
        llegan.push(rol);
      } catch (e) {
        expect(e).toBeInstanceOf(ForbiddenException);
      }
    }
    // El ALUMNO con cuenta no tiene ruta de justificantes: el guard de roles lo niega aunque el justificante sea suyo.
    expect(llegan.sort()).toEqual(['ADMIN', 'CONTROL_ESCOLAR', 'PREFECTO', 'TUTOR']);
  });

  it('un tutor no descarga el comprobante del hijo de otra familia', async () => {
    const { servicio, almacen, prisma } = armar();
    prisma.relacionTutorAlumno.findMany.mockResolvedValue([{ alumnoId: 'otro-hijo' }]);
    await expect(servicio.comprobanteParaDescarga(TENANT, cuenta('TUTOR', { tutorId: 'tu9' }), 'j1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(almacen.leerDescifrado).not.toHaveBeenCalled();
  });

  it('el propio alumno (si alguna vez tuviera ruta) solo el suyo: el servicio lo cierra igual', async () => {
    const { servicio, almacen } = armar();
    const suyo = await servicio.comprobanteParaDescarga(TENANT, cuenta('ALUMNO', { alumnoId: 'a1' }), 'j1');
    expect(suyo.nombre).toBe('nota-quimioterapia.pdf');
    await expect(servicio.comprobanteParaDescarga(TENANT, cuenta('ALUMNO', { alumnoId: 'a-otro' }), 'j1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(almacen.leerDescifrado).toHaveBeenCalledTimes(1);
  });

  it('quien sí puede recibe 404 si el justificante no lleva comprobante (y solo él lo averigua)', async () => {
    const { servicio, prisma } = armar();
    prisma.justificante.findFirst.mockResolvedValue({ id: 'j1', alumnoId: 'a1', comprobanteLlave: null, alumno: { nivel: 'PRIMARIA' } });
    await expect(servicio.comprobanteParaDescarga(TENANT, cuenta('PREFECTO'), 'j1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(servicio.comprobanteParaDescarga(TENANT, cuenta('RECEPCION'), 'j1')).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('GET justificantes/:id/comprobante — la bitácora', () => {
  const NOTA = 'Quimioterapia en el hospital infantil';

  function interceptor() {
    const bitacora = { registrar: jest.fn().mockResolvedValue(undefined) };
    return { bitacora, interceptor: new BitacoraInterceptor(bitacora as never, new Reflector()) };
  }
  function contexto(usuario: UsuarioActual) {
    const req = {
      method: 'GET',
      originalUrl: `/api/tenants/${TENANT}/justificantes/j1/comprobante`,
      params: { tenantId: TENANT, id: 'j1' },
      query: {},
      body: undefined,
      headers: { 'user-agent': 'jest' },
      ip: '10.0.0.5',
      usuario,
    };
    return {
      getType: () => 'http',
      getHandler: () => comprobante,
      getClass: () => JustificantesController,
      switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ statusCode: 200 }) }),
    } as never;
  }

  it('la lectura es un GET y aun así se audita, con un nombre que dice qué pasó', () => {
    const accion = Reflect.getMetadata(CLAVE_AUDITAR, comprobante);
    expect(accion).toBe('justificante.comprobante.leer');
  });

  it('cada descarga permitida deja quién (con su rol REAL), qué justificante y cuándo, sin la nota', async () => {
    const { bitacora, interceptor: i } = interceptor();
    // Prefectura entra a rutas de dirección «como» DIRECTOR: la bitácora guarda el real.
    const quien = cuenta('DIRECTOR', { rolReal: 'PREFECTO', id: 'u-pref' });
    await lastValueFrom(i.intercept(contexto(quien), { handle: () => of(undefined) }));

    expect(bitacora.registrar).toHaveBeenCalledTimes(1);
    const e = bitacora.registrar.mock.calls[0][0];
    expect(e).toMatchObject({
      accion: 'justificante.comprobante.leer',
      metodo: 'GET',
      exito: true,
      codigo: 200,
      usuario: { id: 'u-pref', rolReal: 'PREFECTO' },
      tenantId: TENANT,
    });
    expect(e.ruta).toContain('/justificantes/j1/comprobante');
    expect(e.detalle.params).toMatchObject({ id: 'j1' });
    expect(JSON.stringify(e)).not.toContain(NOTA);
  });

  it('un intento que el servicio niega también queda, como fallo 403', async () => {
    const { bitacora, interceptor: i } = interceptor();
    await expect(
      lastValueFrom(i.intercept(contexto(cuenta('SUPER_ADMIN')), { handle: () => throwError(() => new ForbiddenException('no')) })),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(bitacora.registrar.mock.calls[0][0]).toMatchObject({
      accion: 'justificante.comprobante.leer',
      exito: false,
      codigo: 403,
    });
  });
});
