import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  type ConsentimientoVista,
  type Proposito,
  type Veredicto,
  hayConsentimientoFacialVigente,
  puedeEnrolarRostro,
} from './dominio/consentimiento';
import { cuentaAlumnoSigueAutorizada } from './dominio/cuenta-alumno';

@Injectable()
export class ConsentimientoService {
  constructor(private readonly prisma: PrismaService) {}

  async avisoVigente(tenantId: string) {
    return this.prisma.avisoPrivacidad.findFirst({
      where: { tenantId, vigente: true },
      orderBy: { publicadoEn: 'desc' },
    });
  }

  async vistasDeAlumno(alumnoId: string): Promise<ConsentimientoVista[]> {
    const filas = await this.prisma.consentimiento.findMany({
      where: { alumnoId },
      include: { tutor: { include: { relaciones: { where: { alumnoId } } } } },
    });
    return filas.map((c) => ({
      proposito: c.proposito as Proposito,
      estado: c.estado,
      medio: c.medio,
      avisoHash: c.avisoHash,
      tutorPuedeConsentir: c.tutor.relaciones[0]?.puedeConsentir ?? false,
    }));
  }

  async veredictoFacial(tenantId: string, alumnoId: string): Promise<Veredicto> {
    const aviso = await this.avisoVigente(tenantId);
    const vistas = await this.vistasDeAlumno(alumnoId);
    return puedeEnrolarRostro(aviso ? { hash: aviso.hash } : null, vistas);
  }

  async exigirEnrolamiento(tenantId: string, alumnoId: string): Promise<void> {
    const v = await this.veredictoFacial(tenantId, alumnoId);
    if (!v.permitido) {
      throw new ForbiddenException({
        error: 'consentimiento_requerido',
        motivo: v.motivo,
        message: `No se enrola el rostro del menor: ${v.motivo}`,
      });
    }
  }

  async otorgar(params: {
    tenantId: string;
    alumnoId: string;
    tutorId: string;
    proposito: Proposito;
    medio: 'FIRMA_ELECTRONICA' | 'FIRMA_AUTOGRAFA' | 'PORTAL_TUTOR';
  }) {
    const aviso = await this.avisoVigente(params.tenantId);
    if (!aviso) throw new NotFoundException('No hay aviso de privacidad vigente');

    const relacion = await this.prisma.relacionTutorAlumno.findUnique({
      where: { tutorId_alumnoId: { tutorId: params.tutorId, alumnoId: params.alumnoId } },
    });
    if (!relacion?.puedeConsentir) {
      throw new ForbiddenException('Este tutor no puede consentir por el alumno');
    }

    const creado = await this.prisma.consentimiento.create({
      data: {
        tenantId: params.tenantId,
        alumnoId: params.alumnoId,
        tutorId: params.tutorId,
        avisoId: aviso.id,
        avisoHash: aviso.hash,
        proposito: params.proposito,
        medio: params.medio,
        estado: 'OTORGADO',
      },
    });

    if (params.proposito === 'FACIAL_BIOMETRICO') {
      const alumno = await this.prisma.alumno.findUnique({ where: { id: params.alumnoId } });
      if (alumno) {
        await this.prisma.persona.update({
          where: { id: alumno.personaId },
          data: { consintioBiometricos: true, consintioBiometricosEn: new Date() },
        });
      }
    }
    return creado;
  }

  async revocar(consentimientoId: string) {
    const c = await this.prisma.consentimiento.update({
      where: { id: consentimientoId },
      data: { estado: 'REVOCADO', revocadoEn: new Date() },
    });
    if (c.proposito === 'FACIAL_BIOMETRICO') {
      // Antes esto ponía `false` a secas, y estaba mal: si el padre revoca
      // pero la madre sigue autorizando, la autorización del alumno NO se
      // acabó. Se recalcula desde lo que queda vivo.
      await this.sincronizarEspejoBiometrico(c.alumnoId);
    }
    if (c.proposito === 'CUENTA_ALUMNO') {
      await this.sincronizarCuentaAlumno(c.alumnoId);
    }
    return c;
  }

  /**
   * Deja `Persona.consintioBiometricos` diciendo la verdad.
   *
   * Ese campo es un espejo: lo que de verdad manda son las filas de
   * `Consentimiento`. Pero es el espejo el que decide si el torniquete acepta
   * la cara (`evaluarAccesoEscolar` lo recibe como `facialPermitido`), así que
   * cuando se desincroniza el sistema hace lo contrario de lo que dicen las
   * firmas — y en las dos direcciones:
   *
   *  · Revocar la firma de un tutor lo apagaba **aunque quedara otra viva**:
   *    un niño se quedaba sin entrar con la cara porque su padre retiró un
   *    permiso que su madre seguía dando.
   *  · Desvincular al único tutor con facultad **no lo tocaba**: el niño seguía
   *    pasando con la cara sin que nadie con derecho respaldara ese trato.
   *
   * Llámalo desde cualquier sitio que cambie quién puede consentir por un
   * alumno. Es idempotente y barato.
   */
  /**
   * Apaga la cuenta propia del alumno si ya ningún tutor con facultad la
   * autoriza. Mismo criterio que el espejo biométrico: se recalcula desde las
   * firmas vivas, así que revocar la del padre no apaga la cuenta si la madre
   * sigue autorizando. Idempotente; llamarlo donde cambie quién consiente.
   */
  async sincronizarCuentaAlumno(alumnoId: string): Promise<boolean> {
    const alumno = await this.prisma.alumno.findUnique({
      where: { id: alumnoId },
      select: { nivel: true, usuario: { select: { id: true, activo: true } } },
    });
    if (!alumno?.usuario?.activo) return false;
    const vistas = await this.vistasDeAlumno(alumnoId);
    if (cuentaAlumnoSigueAutorizada(alumno.nivel, vistas)) return true;
    await this.prisma.usuario.update({ where: { id: alumno.usuario.id }, data: { activo: false } });
    return false;
  }

  async sincronizarEspejoBiometrico(alumnoId: string): Promise<boolean> {
    const alumno = await this.prisma.alumno.findUnique({ where: { id: alumnoId } });
    if (!alumno) return false;
    const vistas = await this.vistasDeAlumno(alumnoId);
    const vigente = hayConsentimientoFacialVigente(vistas);
    await this.prisma.persona.update({
      where: { id: alumno.personaId },
      // Solo la fecha de alta se conserva cuando se apaga: sirve de rastro de
      // que alguna vez lo hubo, y `otorgar` la vuelve a poner al encender.
      data: { consintioBiometricos: vigente },
    });
    return vigente;
  }
}
