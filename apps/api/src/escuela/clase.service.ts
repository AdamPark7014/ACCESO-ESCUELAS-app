import { BadRequestException, Injectable, NotFoundException, Optional, UnprocessableEntityException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { AlmacenArchivosService } from './archivos/almacen';
import { AvisosAcademicosService } from './avisos/avisos-academicos.service';
import { EntregasService, type ArchivoSubido } from './entregas.service';
import { sanearCuerpoNotificacion } from './mensajeria/sanear-cuerpo';

const MAX_PRIVADO = 1000;

/**
 * Material de clase con archivo y comentarios privados de una tarea. Quién
 * puede tocar qué curso o qué alumno lo resuelve `AulaController` (alcance,
 * vigencia del docente); aquí se valida el contenido y se escribe.
 */
@Injectable()
export class ClaseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly almacen: AlmacenArchivosService,
    private readonly entregas: EntregasService,
    /** A-01 — avisa a la familia; opcional por la misma razón que en `LmsService`. */
    @Optional() private readonly avisosAcademicos?: AvisosAcademicosService,
  ) {}

  /** La tarea tiene que ser de ese curso: si no, el material «de la tarea» se colaría en otro grupo. */
  private async exigirTareaDelCurso(cursoId: string, tareaId?: string) {
    if (!tareaId) return null;
    const t = await this.prisma.tarea.findFirst({ where: { id: tareaId, cursoId }, select: { id: true } });
    if (!t) throw new BadRequestException('Esa tarea no es de este curso.');
    return t.id;
  }

  private titulo(v: unknown) {
    const t = typeof v === 'string' ? sanearCuerpoNotificacion(v).trim() : '';
    if (!t) throw new BadRequestException('Ponle un título al material.');
    if (t.length > 160) throw new BadRequestException('El título admite 160 caracteres.');
    return t;
  }

  /** Material con liga. Solo http(s): un `javascript:` en un enlace es un ataque, no un material. */
  async agregarLiga(cursoId: string, cuerpo: { titulo?: unknown; url?: unknown; tareaId?: string }) {
    const titulo = this.titulo(cuerpo.titulo);
    const url = typeof cuerpo.url === 'string' ? cuerpo.url.trim() : '';
    let ok = false;
    try {
      ok = ['http:', 'https:'].includes(new URL(url).protocol);
    } catch {
      ok = false;
    }
    if (!ok || url.length > 2000) throw new BadRequestException('La liga debe empezar con https:// (o http://).');
    const tareaId = await this.exigirTareaDelCurso(cursoId, cuerpo.tareaId);
    return this.vistaMaterial(await this.prisma.materialCurso.create({ data: { cursoId, titulo, url, tareaId } }));
  }

  /** Material con archivo: mismo filtro que las entregas (tamaño, tipo real, antivirus) y cifrado. */
  async agregarArchivo(
    tenantId: string,
    cursoId: string,
    cuerpo: { titulo?: unknown; tareaId?: string },
    archivo: ArchivoSubido | undefined,
  ) {
    if (!archivo) throw new BadRequestException('Elige el archivo.');
    const titulo = this.titulo(cuerpo.titulo || archivo.originalname);
    const tareaId = await this.exigirTareaDelCurso(cursoId, cuerpo.tareaId);
    const [listo] = await this.entregas.verificarArchivos([archivo]);
    const llave = `materiales/${tenantId}/${cursoId}/${randomBytes(16).toString('hex')}`;
    await this.almacen.guardarCifrado(llave, listo.datos);
    try {
      const m = await this.prisma.materialCurso.create({
        data: {
          cursoId,
          tareaId,
          titulo,
          llave,
          nombreArchivo: listo.nombre,
          tipoArchivo: listo.tipo,
          bytes: listo.datos.length,
          sha256: createHash('sha256').update(listo.datos).digest('hex'),
        },
      });
      return this.vistaMaterial(m);
    } catch (e) {
      await this.almacen.borrar(llave).catch(() => undefined);
      throw e;
    }
  }

  /** Lo que sale a la pantalla: nunca la llave del almacén ni la huella. */
  vistaMaterial(m: {
    id: string;
    cursoId: string;
    tareaId: string | null;
    titulo: string;
    url: string;
    llave?: string | null;
    nombreArchivo?: string | null;
    tipoArchivo?: string | null;
    bytes?: number | null;
    creadoEn: Date;
  }) {
    return {
      id: m.id,
      cursoId: m.cursoId,
      tareaId: m.tareaId,
      titulo: m.titulo,
      url: m.llave ? '' : m.url,
      archivo: m.llave ? { nombre: m.nombreArchivo ?? 'archivo', tipo: m.tipoArchivo ?? '', bytes: m.bytes ?? 0 } : null,
      creadoEn: m.creadoEn,
    };
  }

  async materialParaDescarga(tenantId: string, id: string) {
    const m = await this.prisma.materialCurso.findFirst({
      where: { id, curso: { tenantId } },
      select: {
        id: true,
        llave: true,
        nombreArchivo: true,
        tipoArchivo: true,
        sha256: true,
        cursoId: true,
        curso: { select: { grupoId: true } },
        unidadId: true,
        unidad: { select: { publicaEn: true } },
        tarea: { select: { abreEn: true, unidadId: true, unidad: { select: { publicaEn: true } } } },
      },
    });
    if (!m || !m.llave) throw new NotFoundException('Material no encontrado');
    return m;
  }

  async descargar(m: { llave: string | null; nombreArchivo: string | null; tipoArchivo: string | null; sha256: string | null }) {
    const datos = await this.almacen.leerDescifrado(m.llave as string);
    if (m.sha256 && createHash('sha256').update(datos).digest('hex') !== m.sha256) {
      throw new UnprocessableEntityException('El archivo no coincide con el que se subió.');
    }
    return { nombre: m.nombreArchivo ?? 'material', tipo: m.tipoArchivo ?? 'application/octet-stream', datos };
  }

  /* ── Comentarios privados ─────────────────────────────────────────────── */

  async privados(tenantId: string, tareaId: string, alumnoId: string) {
    const filas = await this.prisma.comentarioPrivado.findMany({
      where: { tenantId, tareaId, alumnoId },
      include: { autor: { select: { id: true, nombre: true, rol: true } } },
      orderBy: { creadoEn: 'asc' },
      take: 200,
    });
    return filas.map((f) => ({
      id: f.id,
      cuerpo: f.cuerpo,
      creadoEn: f.creadoEn,
      autor: f.autor ? { id: f.autor.id, nombre: f.autor.nombre, rol: f.autor.rol } : null,
    }));
  }

  async comentarPrivado(tenantId: string, tareaId: string, alumnoId: string, quien: UsuarioActual, cuerpo: unknown) {
    const limpio = typeof cuerpo === 'string' ? sanearCuerpoNotificacion(cuerpo).trim() : '';
    if (!limpio) throw new BadRequestException('El mensaje está vacío.');
    if (limpio.length > MAX_PRIVADO) throw new BadRequestException(`El mensaje admite ${MAX_PRIVADO} caracteres.`);
    const creado = await this.prisma.comentarioPrivado.create({
      data: { tenantId, tareaId, alumnoId, autorUsuarioId: quien.id, cuerpo: limpio },
    });
    // A-01 — si escribió la escuela (maestro o dirección), la familia se entera.
    // Lo que escribe la familia o el propio alumno no avisa a la familia.
    if (quien.rol !== 'TUTOR' && quien.rol !== 'ALUMNO') {
      await this.avisosAcademicos?.mensajeDelMaestro(tenantId, {
        comentarioId: creado.id,
        tareaId,
        alumnoId,
        autor: quien.nombre ?? null,
      });
    }
    return this.privados(tenantId, tareaId, alumnoId);
  }
}
