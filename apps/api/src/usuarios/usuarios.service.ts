import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { AccesoService, type ResultadoInvitacion } from '../auth/acceso.service';
import { estaBloqueado, registrarFallo } from '../auth/bloqueo';
import { revocarEnlaces } from '../auth/enlaces';
import { PrismaService } from '../prisma/prisma.service';
import type { RolUsuario } from '../auth/roles';
import type { UsuarioActual } from '../auth/tipos';
import type { CrearUsuarioDto } from './dto/crear-usuario.dto';
import type { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';

/** Nunca devolvemos el hash, ni siquiera a un SUPER_ADMIN. */
const CAMPOS = {
  id: true,
  email: true,
  nombre: true,
  rol: true,
  activo: true,
  tenantId: true,
  ultimoAcceso: true,
  creadoEn: true,
  /** Si tiene la verificación en dos pasos: Usuarios ofrece «Restablecer» solo a quien la tiene. */
  totpActivo: true,
} as const;

@Injectable()
export class UsuariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: AccesoService,
  ) {}

  /** Solo un SUPER_ADMIN puede crear o tocar a otro SUPER_ADMIN. */
  private verificarEscalada(quien: UsuarioActual, rolDestino?: RolUsuario) {
    if (rolDestino === 'SUPER_ADMIN' && quien.rol !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Solo un SUPER_ADMIN puede otorgar el rol SUPER_ADMIN');
    }
  }

  /**
   * Las cuentas del plantel, y de cada una si tiene una invitación en camino:
   * `invitadoEn` es cuándo salió la última y `invitacionVigente` que todavía
   * sirve (no se usó ni venció). Con eso Usuarios distingue «sin estrenar, ya
   * invitada» de «sin estrenar, nunca se le mandó nada».
   */
  async listar(tenantId: string) {
    const ahora = new Date();
    const [cuentas, ultimas, vigentes] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { tenantId },
        select: CAMPOS,
        orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
      }),
      this.prisma.tokenAcceso.groupBy({
        by: ['usuarioId'],
        where: { tipo: 'INVITACION', usuario: { tenantId } },
        _max: { creadoEn: true },
      }),
      this.prisma.tokenAcceso.findMany({
        where: {
          tipo: 'INVITACION',
          usadoEn: null,
          expiraEn: { gt: ahora },
          usuario: { tenantId },
        },
        select: { usuarioId: true },
      }),
    ]);
    const invitadoEn = new Map(ultimas.map((u) => [u.usuarioId, u._max.creadoEn]));
    const conEnlace = new Set(vigentes.map((v) => v.usuarioId));
    return cuentas.map((c) => ({
      ...c,
      invitadoEn: invitadoEn.get(c.id) ?? null,
      invitacionVigente: conEnlace.has(c.id),
    }));
  }

  /**
   * Alta de una cuenta de personal. Sin contraseña (lo normal desde la pantalla)
   * la cuenta nace con una clave imposible y sale una invitación por correo: la
   * persona elige la suya y nadie más la conoce, que es lo único que sirve cuando
   * hay que dar de alta a veinte docentes. Con contraseña se conserva el camino
   * viejo (entregarla en persona).
   *
   * Una cuenta TUTOR no se crea aquí: sin el expediente del adulto (Familias)
   * entra al portal y no ve a ningún hijo, y queda huérfana.
   */
  async crear(quien: UsuarioActual, tenantId: string, dto: CrearUsuarioDto) {
    this.verificarEscalada(quien, dto.rol);
    if (dto.rol === 'TUTOR') {
      throw new BadRequestException(
        'La cuenta de un adulto de familia se crea desde su expediente, en Familias: sin él entra al portal y no ve a ningún hijo.',
      );
    }
    if (!dto.password && dto.rol === 'SUPER_ADMIN') {
      throw new BadRequestException('Un superadministrador se crea con contraseña, no por invitación.');
    }

    const email = dto.email.toLowerCase().trim();
    if (await this.prisma.usuario.findUnique({ where: { email } })) {
      throw new ConflictException('Ese correo ya está registrado');
    }

    const creado = await this.crearFila(tenantId, email, dto);
    if (dto.password) return { ...creado, invitacion: null as ResultadoInvitacion | null };

    // La invitación sale después del alta: si el correo falla la cuenta existe y se reenvía desde Usuarios.
    const invitacion = await this.acceso.invitar(quien, tenantId, creado.id).catch(
      (e: unknown): ResultadoInvitacion => ({
        enviado: false,
        registrada: false,
        motivo: e instanceof Error ? e.message : 'No se pudo mandar la invitación.',
      }),
    );
    return { ...creado, invitacion };
  }

  private async crearFila(tenantId: string, email: string, dto: CrearUsuarioDto) {
    // Sin contraseña: una clave aleatoria que nadie conoce; la persona entra por su invitación.
    const clave = dto.password ?? randomBytes(32).toString('hex');
    return this.prisma.usuario.create({
      data: {
        email,
        nombre: dto.nombre,
        passwordHash: await bcrypt.hash(clave, 10),
        rol: dto.rol ?? 'OPERADOR',
        tenantId,
      },
      select: CAMPOS,
    });
  }

  async actualizar(
    quien: UsuarioActual,
    tenantId: string,
    id: string,
    dto: ActualizarUsuarioDto,
  ) {
    const destino = await this.prisma.usuario.findFirst({ where: { id, tenantId } });
    if (!destino) throw new NotFoundException('Usuario no encontrado en este tenant');

    this.verificarEscalada(quien, dto.rol);
    // CUENTAS-F1 — la cuenta de un alumno se abre y se reabre en su ficha, que
    // exige la firma del tutor. Aquí solo se apaga o se corrige el nombre:
    // encenderla saltaría el consentimiento, y cambiarle el rol dejaría una
    // cuenta de personal colgada de la ficha de un menor.
    if (destino.rol === 'ALUMNO' || destino.alumnoId) {
      if (dto.activo === true || (dto.rol !== undefined && dto.rol !== destino.rol)) {
        throw new BadRequestException(
          'La cuenta de un alumno se reabre desde su ficha (requiere la autorización del tutor) y no cambia de rol.',
        );
      }
    }
    // Lo mismo con las familias: una cuenta de tutor cuelga de su expediente, y pasar
    // a alguien a TUTOR sin expediente deja una cuenta huérfana.
    if (dto.rol !== undefined && dto.rol !== destino.rol) {
      if (dto.rol === 'TUTOR' || destino.rol === 'TUTOR' || destino.tutorId) {
        throw new BadRequestException(
          'Las cuentas de familia cuelgan de su expediente (Familias) y no cambian de rol aquí.',
        );
      }
    }
    if (destino.rol === 'SUPER_ADMIN' && quien.rol !== 'SUPER_ADMIN') {
      throw new ForbiddenException('No puedes modificar a un SUPER_ADMIN');
    }

    // Barandilla contra el pie propio: nadie se quita su propio rol ni se
    // desactiva a sí mismo. Es la forma más común de quedarse fuera.
    if (destino.id === quien.id) {
      if (dto.rol && dto.rol !== destino.rol) {
        throw new BadRequestException('No puedes cambiar tu propio rol');
      }
      if (dto.activo === false) {
        throw new BadRequestException('No puedes desactivarte a ti mismo');
      }
    }

    // Y barandilla contra dejar el tenant sin dueño.
    const perderiaAdmin =
      (dto.activo === false || (dto.rol && dto.rol !== 'ADMIN')) && destino.rol === 'ADMIN';
    if (perderiaAdmin) {
      const admins = await this.prisma.usuario.count({
        where: { tenantId, rol: 'ADMIN', activo: true, id: { not: destino.id } },
      });
      if (admins === 0) {
        throw new BadRequestException(
          'Es el último ADMIN activo del tenant. Nombra a otro antes de quitarle el rol.',
        );
      }
    }

    return this.prisma.usuario.update({
      where: { id },
      data: {
        ...(dto.nombre !== undefined ? { nombre: dto.nombre } : {}),
        ...(dto.rol !== undefined ? { rol: dto.rol } : {}),
        ...(dto.activo !== undefined ? { activo: dto.activo } : {}),
      },
      select: CAMPOS,
    });
  }

  /**
   * Desactivar, no borrar. Un usuario borrado deja huecos en la bitácora, y la
   * bitácora es justo lo que no puede tener huecos.
   */
  desactivar(quien: UsuarioActual, tenantId: string, id: string) {
    return this.actualizar(quien, tenantId, id, { activo: false });
  }

  /** Reset por parte de un ADMIN. No requiere la contraseña anterior. */
  async restablecerPassword(
    quien: UsuarioActual,
    tenantId: string,
    id: string,
    passwordNueva: string,
  ) {
    const destino = await this.prisma.usuario.findFirst({ where: { id, tenantId } });
    if (!destino) throw new NotFoundException('Usuario no encontrado en este tenant');
    if (destino.rol === 'SUPER_ADMIN' && quien.rol !== 'SUPER_ADMIN') {
      throw new ForbiddenException('No puedes cambiarle la contraseña a un SUPER_ADMIN');
    }

    const ahora = new Date();
    const passwordHash = await bcrypt.hash(passwordNueva, 10);
    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id },
        data: {
          passwordHash,
          // CUENTAS-F1 — la contraseña repuesta por dirección cierra las sesiones abiertas.
          sesionesValidasDesde: ahora,
        },
      });
      // Y los enlaces viejos (invitación, recuperación) que seguían vivos en algún buzón.
      await revocarEnlaces(tx, id, ahora);
    });
    return { ok: true };
  }

  /** Cambio propio: sí exige la contraseña actual. */
  async cambiarPasswordPropia(quien: UsuarioActual, actual: string, nueva: string) {
    const usuario = await this.prisma.usuario.findUniqueOrThrow({ where: { id: quien.id } });

    if (estaBloqueado(usuario, new Date())) {
      throw new ForbiddenException('La cuenta está bloqueada unos minutos por intentos fallidos.');
    }
    if (!(await bcrypt.compare(actual, usuario.passwordHash))) {
      // Con un token robado no se puede adivinar la contraseña actual sin freno.
      await registrarFallo(this.prisma as never, usuario.id, new Date());
      throw new ForbiddenException('La contraseña actual no coincide');
    }
    if (actual === nueva) {
      throw new BadRequestException('La contraseña nueva debe ser distinta de la actual');
    }

    const ahora = new Date();
    const passwordHash = await bcrypt.hash(nueva, 10);
    await this.prisma.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id: quien.id },
        // Cerrar las demás sesiones: quien se robó la contraseña vieja no se queda dentro.
        // El controlador devuelve un token nuevo para que ESTA sesión siga.
        data: { passwordHash, sesionesValidasDesde: ahora },
      });
      await revocarEnlaces(tx, quien.id, ahora);
    });
    return { ok: true };
  }
}
