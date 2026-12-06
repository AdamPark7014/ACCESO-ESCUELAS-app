import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AVISO_ESCUELA_CONSERVA_LA_CONVERSACION,
  CUERPO_AVISO_MENSAJE,
  LIMITES_MENSAJE,
  LIMITES_REPORTE,
  MENSAJE_FAMILIA_NO_ES_DE_TUS_ALUMNOS,
  TITULO_AVISO_MENSAJE,
  extractoDe,
  puedenConversar,
  type LadoConversacion,
} from '@escuela/dominio';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificacionesService } from '../notificaciones.service';
import { VinculosMensajeriaService } from './vinculos.service';

const POR_PAGINA = 50;

const MOTIVO_BLOQUEO: Record<LadoConversacion, string> = {
  DOCENTE:
    'Ya no atiendes a ningún alumno de esta familia (o su cuenta ya no está activa). Puedes leer el historial, pero no escribir.',
  TUTOR: 'Este maestro ya no atiende a tus hijos (o su cuenta ya no está activa). Puedes leer el historial, pero no escribir.',
};

const MENSAJE_SIN_CONTRAPARTE: Record<LadoConversacion, string> = {
  DOCENTE: MENSAJE_FAMILIA_NO_ES_DE_TUS_ALUMNOS,
  TUTOR: 'Solo puedes escribir a los maestros de tus hijos.',
};

/** Quién soy en la conversación: el lado y mi id (la cuenta del maestro o el expediente de la familia). */
interface Yo {
  lado: LadoConversacion;
  id: string;
}

interface ConversacionFila {
  id: string;
  docenteId: string;
  tutorId: string;
  ultimoMensajeEn: Date | null;
  docenteOcultaHasta: Date | null;
  tutorOcultaHasta: Date | null;
}

interface MensajeFila {
  id: string;
  lado: LadoConversacion;
  cuerpo: string;
  creadoEn: Date;
  leidoEn: Date | null;
}

/**
 * Mensajes directos entre un maestro y las familias de sus alumnos (decisión de Adam por tarjeta, 05-12-2026
 * 19:59 UTC). Uno a uno. Puede empezar cualquiera de los dos. **Nada se borra**: cada lado oculta lo que no quiere
 * ver y el otro lo sigue viendo. La dirección solo abre una conversación con un reporte (`ReporteConversacion`),
 * en `RevisionConversacionesService`; aquí nadie lee mensajes ajenos.
 *
 * El aviso al tutor dice «tienes un mensaje nuevo» y nada más: el contenido nunca sale de esta tabla hacia un
 * correo ni una notificación.
 */
@Injectable()
export class ConversacionesService {
  private readonly logger = new Logger(ConversacionesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vinculos: VinculosMensajeriaService,
    private readonly avisos: NotificacionesService,
  ) {}

  /* ─────────────────────────────── identidad ─────────────────────────────── */

  private yo(quien: UsuarioActual): Yo {
    if (quien.rol === 'DOCENTE') return { lado: 'DOCENTE', id: quien.id };
    if (quien.rol === 'TUTOR' && quien.tutorId) return { lado: 'TUTOR', id: quien.tutorId };
    throw new ForbiddenException('Los mensajes son entre maestros y familias.');
  }

  private suyas(yo: Yo) {
    return yo.lado === 'DOCENTE' ? { docenteId: yo.id } : { tutorId: yo.id };
  }

  private ocultaHasta(c: ConversacionFila, lado: LadoConversacion): Date | null {
    return lado === 'DOCENTE' ? c.docenteOcultaHasta : c.tutorOcultaHasta;
  }

  /** Mi conversación. La de otro maestro, la de otra familia o la de otro colegio no existen para mí (404). */
  private async propia(tenantId: string, yo: Yo, id: string): Promise<ConversacionFila> {
    const c = await this.prisma.conversacion.findFirst({
      where: { id, tenantId, ...this.suyas(yo) },
      select: {
        id: true,
        docenteId: true,
        tutorId: true,
        ultimoMensajeEn: true,
        docenteOcultaHasta: true,
        tutorOcultaHasta: true,
      },
    });
    if (!c) throw new NotFoundException('Conversación no encontrada');
    return c;
  }

  /** ¿Pueden escribirse hoy? Hay un alumno activo de la familia en un grupo del maestro y las dos cuentas siguen activas. */
  private async vinculoVigente(tenantId: string, docenteId: string, tutorId: string): Promise<boolean> {
    const [grupos, alumnos, docente, cuentaFamilia] = await Promise.all([
      this.vinculos.gruposQueAtiende(tenantId, docenteId),
      this.vinculos.alumnosDeLaFamilia(tenantId, tutorId),
      this.prisma.usuario.findFirst({
        where: { id: docenteId, tenantId, rol: 'DOCENTE', activo: true },
        select: { id: true },
      }),
      this.prisma.usuario.findFirst({
        where: { tenantId, tutorId, rol: 'TUTOR', activo: true },
        select: { id: true },
      }),
    ]);
    return !!docente && !!cuentaFamilia && puedenConversar(grupos, alumnos);
  }

  /* ───────────────────────────────── contactos ───────────────────────────────── */

  /** A quién puede escribirle esta cuenta: las familias de sus alumnos (maestro) o los maestros de sus hijos (familia). */
  async contactos(tenantId: string, quien: UsuarioActual) {
    const yo = this.yo(quien);
    return yo.lado === 'DOCENTE' ? this.contactosDeMaestro(tenantId, yo.id) : this.contactosDeFamilia(tenantId, yo.id);
  }

  private async contactosDeMaestro(tenantId: string, docenteId: string) {
    const grupos = await this.vinculos.gruposQueAtiende(tenantId, docenteId);
    if (grupos.length === 0) return { contactos: [], sinCuenta: 0 };
    const alumnos = await this.prisma.alumno.findMany({
      where: { tenantId, activo: true, grupoId: { in: grupos } },
      select: { id: true, persona: { select: { nombre: true } } },
    });
    if (alumnos.length === 0) return { contactos: [], sinCuenta: 0 };
    const relaciones = await this.prisma.relacionTutorAlumno.findMany({
      where: { alumnoId: { in: alumnos.map((a) => a.id) } },
      select: { tutorId: true, alumnoId: true, parentesco: true },
    });
    const tutorIds = [...new Set(relaciones.map((r) => r.tutorId))];
    if (tutorIds.length === 0) return { contactos: [], sinCuenta: 0 };
    const [tutores, cuentas, conversaciones] = await Promise.all([
      this.prisma.tutor.findMany({ where: { tenantId, id: { in: tutorIds } }, select: { id: true, nombre: true } }),
      this.prisma.usuario.findMany({
        where: { tenantId, rol: 'TUTOR', activo: true, tutorId: { in: tutorIds } },
        select: { tutorId: true },
      }),
      this.prisma.conversacion.findMany({
        where: { tenantId, docenteId, tutorId: { in: tutorIds } },
        select: { id: true, tutorId: true },
      }),
    ]);
    const conCuenta = new Set(cuentas.map((c) => c.tutorId));
    const nombreAlumno = new Map(alumnos.map((a) => [a.id, a.persona.nombre]));
    const conversacionDe = new Map(conversaciones.map((c) => [c.tutorId, c.id]));
    const contactos = tutores
      .filter((t) => conCuenta.has(t.id))
      .map((t) => ({
        id: t.id,
        nombre: t.nombre,
        detalle: this.detalleDeFamilia(
          relaciones.filter((r) => r.tutorId === t.id && nombreAlumno.has(r.alumnoId)),
          nombreAlumno,
        ),
        conversacionId: conversacionDe.get(t.id) ?? null,
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return { contactos, sinCuenta: tutores.length - contactos.length };
  }

  private async contactosDeFamilia(tenantId: string, tutorId: string) {
    const hijos = await this.vinculos.alumnosDeLaFamilia(tenantId, tutorId);
    const grupoIds = [...new Set(hijos.map((h) => h.grupoId).filter((g): g is string => !!g))];
    const pares = await this.vinculos.paresDocenteGrupo(tenantId, { grupoIds });
    const docenteIds = [...new Set(pares.map((p) => p.docenteId))];
    if (docenteIds.length === 0) return { contactos: [], sinCuenta: 0 };
    const [docentes, conversaciones] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { tenantId, id: { in: docenteIds }, rol: 'DOCENTE', activo: true },
        select: { id: true, nombre: true },
      }),
      this.prisma.conversacion.findMany({
        where: { tenantId, tutorId, docenteId: { in: docenteIds } },
        select: { id: true, docenteId: true },
      }),
    ]);
    const conversacionDe = new Map(conversaciones.map((c) => [c.docenteId, c.id]));
    const contactos = docentes
      .map((d) => {
        const grupos = new Set(pares.filter((p) => p.docenteId === d.id).map((p) => p.grupoId));
        const suyos = hijos.filter((h) => h.grupoId && grupos.has(h.grupoId));
        return {
          id: d.id,
          nombre: d.nombre,
          detalle: this.detalleDeMaestro(suyos.map((h) => h.nombre)),
          conversacionId: conversacionDe.get(d.id) ?? null,
        };
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return { contactos, sinCuenta: 0 };
  }

  private detalleDeFamilia(
    relaciones: Array<{ alumnoId: string; parentesco: string }>,
    nombreAlumno: Map<string, string>,
  ): string {
    if (relaciones.length === 0) return 'Familia';
    const nombres = relaciones.slice(0, 3).map((r) => nombreAlumno.get(r.alumnoId) ?? '');
    const mas = relaciones.length > 3 ? ` y ${relaciones.length - 3} más` : '';
    return `${relaciones[0]!.parentesco} de ${nombres.join(', ')}${mas}`;
  }

  private detalleDeMaestro(hijos: string[]): string {
    if (hijos.length === 0) return 'Maestro';
    return `Maestro de ${hijos.slice(0, 3).join(', ')}${hijos.length > 3 ? ` y ${hijos.length - 3} más` : ''}`;
  }

  /* ─────────────────────────────── la lista ─────────────────────────────── */

  /** Cuántos mensajes sin leer hay en cada conversación (solo los que este lado puede ver). */
  private async noLeidosPorConversacion(tenantId: string, yo: Yo, convs: ConversacionFila[]) {
    const salida = new Map<string, number>();
    if (convs.length === 0) return salida;
    const otro: LadoConversacion = yo.lado === 'DOCENTE' ? 'TUTOR' : 'DOCENTE';
    const sinCorte = convs.filter((c) => !this.ocultaHasta(c, yo.lado)).map((c) => c.id);
    const conCorte = convs.filter((c) => this.ocultaHasta(c, yo.lado));
    const o: Array<Record<string, unknown>> = [];
    if (sinCorte.length) o.push({ conversacionId: { in: sinCorte } });
    for (const c of conCorte) o.push({ conversacionId: c.id, creadoEn: { gt: this.ocultaHasta(c, yo.lado) } });
    const base = { tenantId, lado: otro, leidoEn: null, OR: o };
    const grupos = await this.prisma.mensaje.groupBy({
      by: ['conversacionId'],
      where: yo.lado === 'DOCENTE' ? { ...base, ocultoDocenteEn: null } : { ...base, ocultoTutorEn: null },
      _count: { _all: true },
    });
    for (const g of grupos) salida.set(g.conversacionId, g._count._all);
    return salida;
  }

  /** Las conversaciones que este lado todavía ve: la última actividad es posterior a lo que ocultó. */
  private async visibles(tenantId: string, yo: Yo): Promise<ConversacionFila[]> {
    const filas = await this.prisma.conversacion.findMany({
      where: { tenantId, ...this.suyas(yo), ultimoMensajeEn: { not: null } },
      orderBy: [{ ultimoMensajeEn: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        docenteId: true,
        tutorId: true,
        ultimoMensajeEn: true,
        docenteOcultaHasta: true,
        tutorOcultaHasta: true,
      },
      take: 5000,
    });
    return filas.filter((c) => {
      const corte = this.ocultaHasta(c, yo.lado);
      return !corte || (c.ultimoMensajeEn !== null && c.ultimoMensajeEn > corte);
    });
  }

  async resumen(tenantId: string, quien: UsuarioActual) {
    const yo = this.yo(quien);
    const convs = await this.visibles(tenantId, yo);
    const porConv = await this.noLeidosPorConversacion(tenantId, yo, convs);
    return { noLeidos: [...porConv.values()].reduce((a, b) => a + b, 0) };
  }

  async lista(tenantId: string, quien: UsuarioActual, pagina = 1) {
    const yo = this.yo(quien);
    const convs = await this.visibles(tenantId, yo);
    const noLeidos = await this.noLeidosPorConversacion(tenantId, yo, convs);
    const totalNoLeidos = [...noLeidos.values()].reduce((a, b) => a + b, 0);
    const pag = convs.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
    if (pag.length === 0) return { totalNoLeidos, total: convs.length, pagina, porPagina: POR_PAGINA, items: [] };

    // El último mensaje que este lado ve de cada conversación (uno por conversación).
    const ocultoCampo = yo.lado === 'DOCENTE' ? { ocultoDocenteEn: null } : { ocultoTutorEn: null };
    const ultimos = await this.prisma.mensaje.findMany({
      where: { tenantId, conversacionId: { in: pag.map((c) => c.id) }, ...ocultoCampo },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      distinct: ['conversacionId'],
      select: { id: true, conversacionId: true, lado: true, cuerpo: true, creadoEn: true, leidoEn: true },
    });
    const ultimoDe = new Map(ultimos.map((m) => [m.conversacionId, m]));
    const contrapartes = await this.contrapartes(tenantId, yo, pag);

    return {
      totalNoLeidos,
      total: convs.length,
      pagina,
      porPagina: POR_PAGINA,
      items: pag.flatMap((c) => {
        const u = ultimoDe.get(c.id);
        const corte = this.ocultaHasta(c, yo.lado);
        // Sin ningún mensaje visible no hay nada que enseñar en la lista.
        if (!u || (corte && u.creadoEn <= corte)) return [];
        return [
          {
            id: c.id,
            contraparte: contrapartes.get(c.id) ?? { id: '', nombre: 'Sin nombre', detalle: '' },
            ultimo: {
              extracto: extractoDe(u.cuerpo),
              creadoEn: u.creadoEn,
              mio: u.lado === yo.lado,
              visto: u.lado === yo.lado && !!u.leidoEn,
            },
            noLeidos: noLeidos.get(c.id) ?? 0,
          },
        ];
      }),
    };
  }

  /** Nombre y una línea de contexto de la otra persona de cada conversación. */
  private async contrapartes(tenantId: string, yo: Yo, convs: ConversacionFila[]) {
    const salida = new Map<string, { id: string; nombre: string; detalle: string }>();
    if (convs.length === 0) return salida;
    if (yo.lado === 'DOCENTE') {
      const grupos = await this.vinculos.gruposQueAtiende(tenantId, yo.id);
      const tutorIds = [...new Set(convs.map((c) => c.tutorId))];
      const [tutores, relaciones] = await Promise.all([
        this.prisma.tutor.findMany({ where: { tenantId, id: { in: tutorIds } }, select: { id: true, nombre: true } }),
        this.prisma.relacionTutorAlumno.findMany({
          where: { tutorId: { in: tutorIds } },
          select: { tutorId: true, alumnoId: true, parentesco: true },
        }),
      ]);
      const alumnos = relaciones.length
        ? await this.prisma.alumno.findMany({
            where: { tenantId, activo: true, grupoId: { in: grupos.length ? grupos : ['-'] }, id: { in: [...new Set(relaciones.map((r) => r.alumnoId))] } },
            select: { id: true, persona: { select: { nombre: true } } },
          })
        : [];
      const nombreAlumno = new Map(alumnos.map((a) => [a.id, a.persona.nombre]));
      const nombreTutor = new Map(tutores.map((t) => [t.id, t.nombre]));
      for (const c of convs) {
        salida.set(c.id, {
          id: c.tutorId,
          nombre: nombreTutor.get(c.tutorId) ?? 'Familia',
          detalle: this.detalleDeFamilia(
            relaciones.filter((r) => r.tutorId === c.tutorId && nombreAlumno.has(r.alumnoId)),
            nombreAlumno,
          ),
        });
      }
      return salida;
    }
    const docenteIds = [...new Set(convs.map((c) => c.docenteId))];
    const [docentes, hijos, pares] = await Promise.all([
      this.prisma.usuario.findMany({ where: { tenantId, id: { in: docenteIds } }, select: { id: true, nombre: true } }),
      this.vinculos.alumnosDeLaFamilia(tenantId, yo.id),
      this.vinculos.paresDocenteGrupo(tenantId, { docenteIds }),
    ]);
    const nombreDocente = new Map(docentes.map((d) => [d.id, d.nombre]));
    for (const c of convs) {
      const grupos = new Set(pares.filter((p) => p.docenteId === c.docenteId).map((p) => p.grupoId));
      const suyos = hijos.filter((h) => h.grupoId && grupos.has(h.grupoId));
      salida.set(c.id, {
        id: c.docenteId,
        nombre: nombreDocente.get(c.docenteId) ?? 'Maestro',
        detalle: this.detalleDeMaestro(suyos.map((h) => h.nombre)),
      });
    }
    return salida;
  }

  /* ───────────────────────────── abrir una conversación ───────────────────────────── */

  async abrir(tenantId: string, quien: UsuarioActual, id: string, pedido: { antes?: string; limite?: number } = {}) {
    const yo = this.yo(quien);
    const conv = await this.propia(tenantId, yo, id);
    const limite = Math.min(pedido.limite ?? LIMITES_MENSAJE.pagina, LIMITES_MENSAJE.pagina);
    const corte = this.ocultaHasta(conv, yo.lado);

    if (pedido.antes) {
      const ancla = await this.prisma.mensaje.findFirst({
        where: { id: pedido.antes, tenantId, conversacionId: conv.id },
        select: { id: true },
      });
      if (!ancla) throw new NotFoundException('No encuentro ese mensaje en la conversación.');
    }
    const filas = await this.prisma.mensaje.findMany({
      where: {
        tenantId,
        conversacionId: conv.id,
        ...(yo.lado === 'DOCENTE' ? { ocultoDocenteEn: null } : { ocultoTutorEn: null }),
        ...(corte ? { creadoEn: { gt: corte } } : {}),
      },
      orderBy: [{ creadoEn: 'desc' }, { id: 'desc' }],
      take: limite + 1,
      ...(pedido.antes ? { cursor: { id: pedido.antes }, skip: 1 } : {}),
      select: { id: true, lado: true, cuerpo: true, creadoEn: true, leidoEn: true },
    });
    const hayMas = filas.length > limite;
    const mensajes = filas.slice(0, limite).reverse();

    const [contrapartes, vigente] = await Promise.all([
      this.contrapartes(tenantId, yo, [conv]),
      this.vinculoVigente(tenantId, conv.docenteId, conv.tutorId),
    ]);
    return {
      conversacion: {
        id: conv.id,
        contraparte: contrapartes.get(conv.id) ?? { id: '', nombre: 'Sin nombre', detalle: '' },
        puedeEscribir: vigente,
        motivoBloqueo: vigente ? null : MOTIVO_BLOQUEO[yo.lado],
        avisoEscuela: AVISO_ESCUELA_CONSERVA_LA_CONVERSACION,
      },
      mensajes: mensajes.map((m) => this.paraCliente(m, yo.lado)),
      hayMas,
    };
  }

  private paraCliente(m: MensajeFila, lado: LadoConversacion) {
    return { id: m.id, mio: m.lado === lado, cuerpo: m.cuerpo, creadoEn: m.creadoEn, leidoEn: m.leidoEn };
  }

  /* ───────────────────────────────── escribir ───────────────────────────────── */

  private textoDelMensaje(cuerpo: string | undefined): string {
    const texto = (cuerpo ?? '').trim();
    if (!texto) throw new UnprocessableEntityException('Escribe el mensaje.');
    if (texto.length > LIMITES_MENSAJE.cuerpo) {
      throw new UnprocessableEntityException(`Un mensaje admite hasta ${LIMITES_MENSAJE.cuerpo} caracteres.`);
    }
    return texto;
  }

  /** Empieza una conversación (o reutiliza la que ya hay) y manda el primer mensaje. */
  async iniciar(
    tenantId: string,
    quien: UsuarioActual,
    dto: { contraparteId: string; cuerpo: string; clienteId?: string },
  ) {
    const yo = this.yo(quien);
    const texto = this.textoDelMensaje(dto.cuerpo);
    const docenteId = yo.lado === 'DOCENTE' ? yo.id : dto.contraparteId;
    const tutorId = yo.lado === 'DOCENTE' ? dto.contraparteId : yo.id;
    // Un reintento del primer envío (se guardó y no llegó la respuesta) devuelve lo que ya quedó, aunque el vínculo
    // haya terminado entretanto: si no, la app lo marcaría «No se envió» cuando sí salió. Como en `enviar`.
    if (dto.clienteId) {
      const existente = await this.prisma.conversacion.findFirst({ where: { tenantId, docenteId, tutorId }, select: { id: true } });
      const previo = existente
        ? await this.prisma.mensaje.findFirst({
            where: { tenantId, conversacionId: existente.id, clienteId: dto.clienteId },
            select: { id: true, lado: true, cuerpo: true, creadoEn: true, leidoEn: true },
          })
        : null;
      if (existente && previo) return { conversacionId: existente.id, mensaje: this.paraCliente(previo, yo.lado) };
    }
    // Un id que no existe, que es de otro colegio o de una familia ajena recibe la misma respuesta.
    if (!(await this.vinculoVigente(tenantId, docenteId, tutorId))) {
      throw new ForbiddenException(MENSAJE_SIN_CONTRAPARTE[yo.lado]);
    }

    let conv = await this.prisma.conversacion.findFirst({
      where: { tenantId, docenteId, tutorId },
      select: { id: true, docenteId: true, tutorId: true, ultimoMensajeEn: true, docenteOcultaHasta: true, tutorOcultaHasta: true },
    });
    if (!conv) {
      try {
        conv = await this.prisma.conversacion.create({
          data: { tenantId, docenteId, tutorId },
          select: { id: true, docenteId: true, tutorId: true, ultimoMensajeEn: true, docenteOcultaHasta: true, tutorOcultaHasta: true },
        });
      } catch (e) {
        if ((e as { code?: string })?.code !== 'P2002') throw e;
        // Los dos lados empezaron a la vez: gana la que ya quedó escrita.
        conv = await this.prisma.conversacion.findFirst({
          where: { tenantId, docenteId, tutorId },
          select: { id: true, docenteId: true, tutorId: true, ultimoMensajeEn: true, docenteOcultaHasta: true, tutorOcultaHasta: true },
        });
        if (!conv) throw e;
      }
    }
    const mensaje = await this.insertar(tenantId, conv.id, quien, yo, texto, dto.clienteId);
    return { conversacionId: conv.id, mensaje: this.paraCliente(mensaje, yo.lado) };
  }

  async enviar(tenantId: string, quien: UsuarioActual, id: string, dto: { cuerpo: string; clienteId?: string }) {
    const yo = this.yo(quien);
    const conv = await this.propia(tenantId, yo, id);
    const texto = this.textoDelMensaje(dto.cuerpo);
    // Un reintento (doble toque, sin señal) devuelve el mensaje que ya quedó, sin escribir otro ni avisar otra vez.
    if (dto.clienteId) {
      const previo = await this.prisma.mensaje.findFirst({
        where: { tenantId, conversacionId: conv.id, clienteId: dto.clienteId },
        select: { id: true, lado: true, cuerpo: true, creadoEn: true, leidoEn: true },
      });
      if (previo) return this.paraCliente(previo, yo.lado);
    }
    if (!(await this.vinculoVigente(tenantId, conv.docenteId, conv.tutorId))) {
      throw new ForbiddenException(MOTIVO_BLOQUEO[yo.lado]);
    }
    const mensaje = await this.insertar(tenantId, conv.id, quien, yo, texto, dto.clienteId);
    return this.paraCliente(mensaje, yo.lado);
  }

  private async insertar(
    tenantId: string,
    conversacionId: string,
    quien: UsuarioActual,
    yo: Yo,
    cuerpo: string,
    clienteId: string | undefined,
  ): Promise<MensajeFila> {
    const ahora = new Date();
    let mensaje: MensajeFila;
    try {
      mensaje = await this.prisma.$transaction(async (tx) => {
        const m = await tx.mensaje.create({
          data: { tenantId, conversacionId, lado: yo.lado, autorId: quien.id, cuerpo, clienteId: clienteId ?? null, creadoEn: ahora },
          select: { id: true, lado: true, cuerpo: true, creadoEn: true, leidoEn: true },
        });
        await tx.conversacion.updateMany({ where: { id: conversacionId, tenantId }, data: { ultimoMensajeEn: ahora } });
        return m;
      });
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002' && clienteId) {
        const previo = await this.prisma.mensaje.findFirst({
          where: { tenantId, conversacionId, clienteId },
          select: { id: true, lado: true, cuerpo: true, creadoEn: true, leidoEn: true },
        });
        if (previo) return previo;
      }
      throw e;
    }
    if (yo.lado === 'DOCENTE') await this.avisarALaFamilia(tenantId, conversacionId, yo, mensaje.id);
    return mensaje;
  }

  /**
   * «Tienes un mensaje nuevo», sin el contenido y una sola vez mientras la familia no abra lo anterior. Del lado del
   * maestro no hay campana de personal: ve el contador de Mensajes. De mejor esfuerzo: el mensaje ya quedó escrito.
   */
  private async avisarALaFamilia(tenantId: string, conversacionId: string, yo: Yo, mensajeId: string) {
    try {
      const conv = await this.prisma.conversacion.findFirst({
        where: { id: conversacionId, tenantId },
        select: { tutorId: true },
      });
      if (!conv) return;
      // Uno solo mientras la familia tenga en la campana el aviso anterior de esta conversación sin abrir. Se mira el
      // aviso, no los mensajes sin leer: un mensaje viejo sin leer (conversación oculta) o dos envíos casi a la vez
      // dejaban a la familia sin ningún aviso más (revisión fría, 06-12). En la carrera puede salir uno de más, no uno de menos.
      const pendientes = await this.prisma.notificacion.count({
        where: { tenantId, tutorId: conv.tutorId, tipo: 'MENSAJE', conversacionId, leidaEn: null },
      });
      if (pendientes > 0) return;
      await this.avisos.encolar({
        tenantId,
        tutorId: conv.tutorId,
        tipo: 'MENSAJE',
        titulo: TITULO_AVISO_MENSAJE,
        cuerpo: CUERPO_AVISO_MENSAJE,
        conversacionId,
        claveUnica: `mensaje:${conversacionId}:${mensajeId}`,
      });
    } catch (err) {
      this.logger.warn(`No se pudo avisar del mensaje ${mensajeId} (${yo.lado}): ${String(err)}`);
    }
  }

  /* ───────────────────────────── leer, ocultar, reportar ───────────────────────────── */

  async marcarLeido(tenantId: string, quien: UsuarioActual, id: string, ahora = new Date()) {
    const yo = this.yo(quien);
    const conv = await this.propia(tenantId, yo, id);
    const otro: LadoConversacion = yo.lado === 'DOCENTE' ? 'TUTOR' : 'DOCENTE';
    const r = await this.prisma.mensaje.updateMany({
      where: { tenantId, conversacionId: conv.id, lado: otro, leidoEn: null },
      data: { leidoEn: ahora },
    });
    if (yo.lado === 'TUTOR') {
      try {
        await this.prisma.notificacion.updateMany({
          where: { tenantId, conversacionId: conv.id, tutorId: yo.id, leidaEn: null },
          data: { leidaEn: ahora },
        });
      } catch (err) {
        this.logger.warn(`No se pudo apagar el aviso de la conversación ${conv.id}: ${String(err)}`);
      }
    }
    return { marcados: r.count };
  }

  /** Oculta la conversación entera para mí: lo anterior a este momento ya no se me enseña. Un mensaje nuevo la hace volver. */
  async ocultar(tenantId: string, quien: UsuarioActual, id: string, ahora = new Date()) {
    const yo = this.yo(quien);
    const conv = await this.propia(tenantId, yo, id);
    await this.prisma.conversacion.updateMany({
      where: { id: conv.id, tenantId },
      data: yo.lado === 'DOCENTE' ? { docenteOcultaHasta: ahora } : { tutorOcultaHasta: ahora },
    });
    // Ocultarla apaga también su aviso de la campana: si no, ese aviso viejo frenaría el del siguiente mensaje.
    if (yo.lado === 'TUTOR') {
      await this.prisma.notificacion.updateMany({
        where: { tenantId, conversacionId: conv.id, tutorId: yo.id, leidaEn: null },
        data: { leidaEn: ahora },
      });
    }
    return { ok: true };
  }

  /** Oculta un mensaje para mí. No se borra: el otro lado y la dirección (con un reporte) lo siguen viendo. */
  async ocultarMensaje(tenantId: string, quien: UsuarioActual, id: string, mensajeId: string, ahora = new Date()) {
    const yo = this.yo(quien);
    const conv = await this.propia(tenantId, yo, id);
    const existe = await this.prisma.mensaje.findFirst({
      where: { id: mensajeId, tenantId, conversacionId: conv.id },
      select: { id: true },
    });
    if (!existe) throw new NotFoundException('Mensaje no encontrado');
    await this.prisma.mensaje.updateMany({
      where: {
        id: mensajeId,
        tenantId,
        conversacionId: conv.id,
        ...(yo.lado === 'DOCENTE' ? { ocultoDocenteEn: null } : { ocultoTutorEn: null }),
      },
      data: yo.lado === 'DOCENTE' ? { ocultoDocenteEn: ahora } : { ocultoTutorEn: ahora },
    });
    return { ok: true };
  }

  /** «Reportar»: lo que habilita a la dirección a abrir esta conversación. Dos toques no abren dos reportes. */
  async reportar(tenantId: string, quien: UsuarioActual, id: string, dto: { descripcion: string }) {
    const yo = this.yo(quien);
    const conv = await this.propia(tenantId, yo, id);
    const descripcion = (dto.descripcion ?? '').trim();
    if (!descripcion) throw new UnprocessableEntityException('Cuéntale a la dirección qué pasó.');
    if (descripcion.length > LIMITES_REPORTE.descripcion) {
      throw new UnprocessableEntityException(`El reporte admite hasta ${LIMITES_REPORTE.descripcion} caracteres.`);
    }
    const abierto = await this.prisma.reporteConversacion.findFirst({
      where: { tenantId, conversacionId: conv.id, estado: 'ABIERTO', reportadoPorId: quien.id },
      select: { id: true, creadoEn: true },
    });
    if (abierto) return { id: abierto.id, creadoEn: abierto.creadoEn, yaReportada: true };
    const r = await this.prisma.reporteConversacion.create({
      data: {
        tenantId,
        conversacionId: conv.id,
        origen: 'REPORTE',
        lado: yo.lado,
        reportadoPorId: quien.id,
        descripcion,
      },
      select: { id: true, creadoEn: true },
    });
    return { id: r.id, creadoEn: r.creadoEn, yaReportada: false };
  }
}
