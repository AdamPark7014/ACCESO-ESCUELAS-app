import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BitacoraService } from '../auditoria/bitacora.service';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';

type Contexto = { ip?: string; userAgent?: string };

/**
 * Quitar la verificación en dos pasos de otra cuenta (la directora perdió el teléfono).
 *
 * Quién puede (pedido de la coordinación, 05-12-2026; NO es una orden directa de Adam):
 *  - la administración del plantel (`ADMIN`) sobre cualquier cuenta de SU plantel que no sea la suya;
 *  - el soporte de la plataforma (`SUPER_ADMIN`) solo desde la sesión de soporte que abre la consola para ese plantel
 *    (el flujo que ya existe: enlace firmado, 5 minutos, queda en la bitácora con quién entró), nunca por la API a secas;
 *  - nadie sobre su propia cuenta, ni siquiera administración o soporte.
 * Los papeles que entran «como» administración por su ámbito (rectoría, dirección académica…) no: se compara el rol REAL.
 *
 * Qué hace: apaga el segundo paso, borra el secreto y los códigos de respaldo, y cierra las sesiones abiertas de esa
 * cuenta (quien perdió el teléfono pudo perder también un navegador abierto). Con `DOS_PASOS_OBLIGATORIO` encendida,
 * la persona vuelve a darlo de alta en su siguiente entrada; apagada, entra con su contraseña hasta que lo active.
 *
 * Queda en la bitácora con el motivo lo que se hizo y también lo que se negó (otro plantel, otro rol, la propia cuenta).
 */
@Injectable()
export class DosPasosAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly bitacora: BitacoraService,
  ) {}

  async restablecer(
    quien: UsuarioActual,
    tenantId: string,
    usuarioId: string,
    motivo: string,
    contexto: Contexto = {},
  ) {
    const real = quien.rolReal ?? quien.rol;
    const ruta = `/api/tenants/${tenantId}/usuarios/${usuarioId}/dos-pasos/restablecer`;
    const negar = async (razon: string, mensaje: string, error: Error): Promise<never> => {
      const codigo = error instanceof NotFoundException ? 404 : error instanceof ConflictException ? 409 : 403;
      await this.registrar(quien, ruta, false, codigo, {
        tenantSolicitado: tenantId,
        destinoId: usuarioId,
        motivo,
        negado: razon,
        mensaje,
      }, contexto);
      throw error;
    };

    // En una sesión de soporte el SUPER_ADMIN trabaja anclado a UN plantel por el token de la consola (`enSoporte`, que
    // pone `validarToken` solo si el token trae `sop`). Un SUPER_ADMIN que tenga plantel en la base no es soporte.
    const enSoporte = real === 'SUPER_ADMIN' && quien.enSoporte === true && quien.tenantId === tenantId;
    if (!enSoporte && (real !== 'ADMIN' || quien.tenantId !== tenantId)) {
      const mensaje =
        real === 'SUPER_ADMIN'
          ? 'El soporte de la plataforma restablece la verificación en dos pasos solo desde una sesión de soporte abierta para ese plantel desde la consola.'
          : 'Solo la administración del colegio restablece la verificación en dos pasos de otra cuenta.';
      return negar('sin-permiso', mensaje, new ForbiddenException(mensaje));
    }
    if (quien.id === usuarioId) {
      const mensaje = 'Nadie restablece su propia verificación en dos pasos: pídele a otra persona de administración que lo haga.';
      return negar('propia-cuenta', mensaje, new ForbiddenException(mensaje));
    }

    const destino = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, tenantId },
      select: { id: true, email: true, nombre: true, rol: true, totpActivo: true, totpSecreto: true },
    });
    if (!destino) {
      const mensaje = 'Usuario no encontrado en este plantel.';
      return negar('no-existe', mensaje, new NotFoundException(mensaje));
    }
    // La cuenta del soporte de la plataforma no se toca desde un plantel (como en el resto de usuarios.service).
    if (destino.rol === 'SUPER_ADMIN') {
      const mensaje = 'La verificación en dos pasos del soporte de la plataforma no se restablece desde un colegio.';
      return negar('destino-super-admin', mensaje, new ForbiddenException(mensaje));
    }
    if (!destino.totpActivo && !destino.totpSecreto) {
      const mensaje = 'Esa cuenta no tiene la verificación en dos pasos activada.';
      return negar('sin-2fa', mensaje, new ConflictException(mensaje));
    }

    await this.prisma.$transaction([
      this.prisma.usuario.update({
        where: { id: destino.id },
        data: { totpActivo: false, totpSecreto: null, sesionesValidasDesde: new Date() },
      }),
      this.prisma.codigoRespaldoDosPasos.deleteMany({ where: { usuarioId: destino.id } }),
    ]);

    await this.registrar(quien, ruta, true, 200, {
      tenantSolicitado: tenantId,
      destinoId: destino.id,
      destinoEmail: destino.email,
      destinoRol: destino.rol,
      motivo,
      via: enSoporte ? 'soporte' : 'administracion',
    }, contexto);
    return { ok: true };
  }

  private registrar(
    quien: UsuarioActual,
    ruta: string,
    exito: boolean,
    codigo: number,
    detalle: Record<string, unknown>,
    contexto: Contexto,
  ) {
    return this.bitacora.registrar({
      usuario: quien,
      // El plantel de QUIEN actúa (es una llave foránea): el que se pidió va al detalle.
      tenantId: quien.tenantId,
      accion: exito ? 'usuarios.2fa-restablecido' : 'usuarios.2fa-restablecer-negado',
      metodo: 'POST',
      ruta,
      exito,
      codigo,
      duracionMs: 0,
      detalle,
      ...contexto,
    });
  }
}
