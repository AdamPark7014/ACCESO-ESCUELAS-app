import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { ConsentimientoService } from './consentimiento.service';
import { DocentesService } from './docentes.service';
import { evaluarConsentimiento } from './dominio/consentimiento';
import {
  hayAlerta,
  normalizarFicha,
  puedeEditarFicha,
  recortarFicha,
  type DatosFicha,
  type LectorFicha,
} from './dominio/ficha-medica';
import { PortalFamiliaService } from './portal-familia.service';
import { alcanceDeLaDireccion, exigirAlumnoEnAlcance } from './alcance-direccion';

const ROLES_PLANTEL = new Set(['ADMIN', 'DIRECTOR', 'SUPER_ADMIN']);

const FICHA_VACIA: DatosFicha = {
  tipoSangre: null,
  alergias: [],
  padecimientos: '',
  medicamentos: [],
  indicaciones: '',
  contactos: [],
  seguroAseguradora: null,
  seguroPoliza: null,
  medicoNombre: null,
  medicoTelefono: null,
};

export interface FichaMedicaVista extends DatosFicha {
  alumnoId: string;
  /** `null` si nunca se ha llenado. Se manda de vuelta al guardar para no pisar a nadie. */
  version: string | null;
  actualizadaEn: string | null;
  actualizadaPor: string | null;
  /** Alergia grave o padecimiento: lo que el maestro debe ver sin abrir nada. */
  alerta: boolean;
  /** Si quien mira puede guardar, y si no, por qué (para explicarlo en pantalla). */
  puedeEditar: boolean;
  motivoNoEdita: 'ES_DOCENTE' | 'SIN_CONSENTIMIENTO_SALUD' | null;
}

/**
 * Ficha médica y de emergencia. Quién ve a QUÉ niño se decide aquí con el
 * vínculo real, igual que el expediente: el tutor, sus hijos; el maestro, los
 * de sus grupos vigentes; dirección y administración, el plantel. Operación,
 * recepción y caja no entran (el guard ya los corta por rol).
 */
@Injectable()
export class FichaMedicaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly docentes: DocentesService,
    private readonly familia: PortalFamiliaService,
    private readonly consentimientos: ConsentimientoService,
  ) {}

  private async exigirAlumno(tenantId: string, alumnoId: string) {
    const alumno = await this.prisma.alumno.findFirst({
      where: { id: alumnoId, tenantId },
      select: { id: true, grupoId: true, nivel: true, grupo: { select: { programaId: true } } },
    });
    if (!alumno) throw new NotFoundException('Alumno no encontrado en este plantel');
    return alumno;
  }

  private async lectorDe(
    tenantId: string,
    quien: UsuarioActual,
    alumno: {
      id: string;
      grupoId: string | null;
      nivel: string;
      grupo?: { programaId: string | null } | null;
    },
  ): Promise<LectorFicha> {
    if (ROLES_PLANTEL.has(quien.rol)) {
      // Dirección (de verdad) solo ve la ficha de su nivel o carrera.
      exigirAlumnoEnAlcance(await alcanceDeLaDireccion(this.prisma, tenantId, quien), alumno);
      return 'PLANTEL';
    }
    if (quien.rol === 'TUTOR') {
      const tutorId = this.familia.resolverTutorId(quien);
      await this.familia.exigirAlumnoDelTutor(tenantId, tutorId, alumno.id);
      return 'TUTOR';
    }
    if (quien.rol === 'DOCENTE') {
      const grupoIds = await this.docentes.grupoIdsVigentes(tenantId, quien.id);
      if (!alumno.grupoId || !grupoIds.includes(alumno.grupoId)) {
        throw new ForbiddenException(
          'Este alumno no está en ninguno de los grupos que das, así que su ficha médica no es tuya.',
        );
      }
      return 'DOCENTE';
    }
    throw new ForbiddenException(
      'La ficha médica la consultan dirección, administración, su maestro y su familia.',
    );
  }

  private async saludAutorizada(tenantId: string, alumnoId: string): Promise<boolean> {
    const [aviso, vistas] = await Promise.all([
      this.consentimientos.avisoVigente(tenantId),
      this.consentimientos.vistasDeAlumno(alumnoId),
    ]);
    return evaluarConsentimiento('DATOS_SALUD', aviso ? { hash: aviso.hash } : null, vistas)
      .permitido;
  }

  private vista(
    alumnoId: string,
    fila: {
      actualizadaEn: Date;
      actualizadaPor: { nombre: string } | null;
    } & DatosFichaFila | null,
    lector: LectorFicha,
    edicion: ReturnType<typeof puedeEditarFicha>,
  ): FichaMedicaVista {
    const datos: DatosFicha = fila
      ? {
          tipoSangre: (fila.tipoSangre as DatosFicha['tipoSangre']) ?? null,
          alergias: fila.alergias as unknown as DatosFicha['alergias'],
          padecimientos: fila.padecimientos,
          medicamentos: fila.medicamentos as unknown as DatosFicha['medicamentos'],
          indicaciones: fila.indicaciones,
          contactos: fila.contactos as unknown as DatosFicha['contactos'],
          seguroAseguradora: fila.seguroAseguradora,
          seguroPoliza: fila.seguroPoliza,
          medicoNombre: fila.medicoNombre,
          medicoTelefono: fila.medicoTelefono,
        }
      : FICHA_VACIA;
    return {
      ...recortarFicha(datos, lector),
      alumnoId,
      version: fila ? fila.actualizadaEn.toISOString() : null,
      actualizadaEn: fila ? fila.actualizadaEn.toISOString() : null,
      // El maestro no necesita saber qué persona de la escuela la capturó.
      actualizadaPor: fila && lector !== 'DOCENTE' ? (fila.actualizadaPor?.nombre ?? null) : null,
      alerta: hayAlerta(datos),
      puedeEditar: edicion.permitido,
      motivoNoEdita: edicion.permitido ? null : edicion.motivo,
    };
  }

  private leerFila(alumnoId: string) {
    return this.prisma.fichaMedica.findUnique({
      where: { alumnoId },
      include: { actualizadaPor: { select: { nombre: true } } },
    });
  }

  async leer(tenantId: string, alumnoId: string, quien: UsuarioActual): Promise<FichaMedicaVista> {
    const alumno = await this.exigirAlumno(tenantId, alumnoId);
    const lector = await this.lectorDe(tenantId, quien, alumno);
    const [fila, salud] = await Promise.all([
      this.leerFila(alumnoId),
      lector === 'PLANTEL' ? this.saludAutorizada(tenantId, alumnoId) : Promise.resolve(false),
    ]);
    return this.vista(alumnoId, fila, lector, puedeEditarFicha(lector, salud));
  }

  /**
   * Reemplaza la ficha entera. `version` es la que se leyó: si alguien guardó
   * en medio (la mamá desde su teléfono mientras la secretaria captura el
   * formato en papel), se rechaza con 409 en vez de borrar lo del otro.
   */
  async guardar(
    tenantId: string,
    alumnoId: string,
    quien: UsuarioActual,
    cuerpo: unknown,
  ): Promise<FichaMedicaVista> {
    const alumno = await this.exigirAlumno(tenantId, alumnoId);
    const lector = await this.lectorDe(tenantId, quien, alumno);
    const salud = lector === 'PLANTEL' ? await this.saludAutorizada(tenantId, alumnoId) : false;
    const edicion = puedeEditarFicha(lector, salud);
    if (!edicion.permitido) {
      throw new ForbiddenException({
        error: edicion.motivo,
        message:
          edicion.motivo === 'ES_DOCENTE'
            ? 'La ficha médica la llenan la familia o la dirección; tú puedes consultarla.'
            : 'Para capturar datos de salud, un tutor debe autorizar «Ficha médica» en su portal o firmarla en papel. Mientras tanto, la familia puede llenarla ella misma.',
      });
    }

    const n = normalizarFicha(cuerpo);
    if (!n.ok) throw new BadRequestException({ error: 'ficha_invalida', errores: n.errores, message: n.errores[0] });

    const version =
      cuerpo && typeof cuerpo === 'object' ? (cuerpo as { version?: unknown }).version : undefined;
    const datos = {
      ...n.datos,
      alergias: n.datos.alergias as unknown as Prisma.InputJsonValue,
      medicamentos: n.datos.medicamentos as unknown as Prisma.InputJsonValue,
      contactos: n.datos.contactos as unknown as Prisma.InputJsonValue,
      actualizadaPorId: quien.id,
    };

    if (version === null || version === undefined) {
      // Primera vez. Si otro la creó en medio, el índice único lo dice.
      try {
        await this.prisma.fichaMedica.create({ data: { ...datos, tenantId, alumnoId } });
      } catch (e) {
        if ((e as { code?: string }).code === 'P2002') throw this.choque();
        throw e;
      }
    } else {
      const fecha = typeof version === 'string' ? new Date(version) : null;
      if (!fecha || Number.isNaN(fecha.getTime())) {
        throw new BadRequestException('La versión de la ficha no se entiende; vuelve a abrirla.');
      }
      const r = await this.prisma.fichaMedica.updateMany({
        where: { alumnoId, tenantId, actualizadaEn: fecha },
        data: datos,
      });
      if (r.count === 0) throw this.choque();
    }

    return this.vista(alumnoId, await this.leerFila(alumnoId), lector, edicion);
  }

  private choque() {
    return new ConflictException({
      error: 'ficha_cambio',
      message: 'Alguien más guardó la ficha mientras la editabas. Vuelve a abrirla para ver sus cambios.',
    });
  }
}

type DatosFichaFila = {
  tipoSangre: string | null;
  alergias: Prisma.JsonValue;
  padecimientos: string;
  medicamentos: Prisma.JsonValue;
  indicaciones: string;
  contactos: Prisma.JsonValue;
  seguroAseguradora: string | null;
  seguroPoliza: string | null;
  medicoNombre: string | null;
  medicoTelefono: string | null;
};
