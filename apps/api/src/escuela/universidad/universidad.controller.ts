import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Auditar } from '../../auditoria/decoradores/auditar.decorator';
import { Ambito } from '../../auth/decoradores/ambito.decorator';
import { Roles } from '../../auth/decoradores/roles.decorator';
import { Usuario } from '../../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../../auth/tipos';
import { PrismaService } from '../../prisma/prisma.service';
import { exigirAlumnoIdEnAlcance, exigirCursoIdEnAlcance } from '../alcance-direccion';
import { CitasService, type CitasEnLoteDto } from './citas.service';
import { InscripcionUniversidadService } from './inscripcion.service';
import { OfertaService, type PeriodoDto, type SeccionDto } from './oferta.service';
import { PlanesEstudioService, type MateriaPlanDto } from './planes.service';

const ids = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined);

/** Periodos lectivos y oferta de secciones (bloque 5). */
@ApiTags('universidad')
@Controller('tenants/:tenantId/universidad')
export class OfertaController {
  constructor(
    private readonly oferta: OfertaService,
    private readonly prisma: PrismaService,
  ) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Get('periodos')
  periodos(@Param('tenantId') t: string) {
    return this.oferta.periodos(t);
  }

  @Auditar('universidad.periodo-crear')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Post('periodos')
  crearPeriodo(@Param('tenantId') t: string, @Body() b: PeriodoDto) {
    return this.oferta.crearPeriodo(t, b ?? {});
  }

  @Auditar('universidad.periodo-editar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Patch('periodos/:id')
  editarPeriodo(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: PeriodoDto) {
    return this.oferta.editarPeriodo(t, id, b ?? {});
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Get('periodos/:id/secciones')
  secciones(@Param('tenantId') t: string, @Param('id') id: string) {
    return this.oferta.secciones(t, id);
  }

  @Auditar('universidad.seccion-crear')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Post('periodos/:id/secciones')
  crearSeccion(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: SeccionDto) {
    return this.oferta.crearSeccion(t, id, b ?? {});
  }

  @Auditar('universidad.seccion-editar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Patch('secciones/:id')
  async editarSeccion(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Body() b: SeccionDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirCursoIdEnAlcance(this.prisma, t, quien, id);
    return this.oferta.editarSeccion(t, id, b ?? {});
  }

  @Auditar('universidad.seccion-borrar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Delete('secciones/:id')
  async borrarSeccion(@Param('tenantId') t: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    await exigirCursoIdEnAlcance(this.prisma, t, quien, id);
    return this.oferta.borrarSeccion(t, id);
  }

  @Auditar('universidad.oferta-copiar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Post('periodos/:id/copiar')
  copiar(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: { desdePeriodoId?: string; confirmar?: boolean }) {
    return this.oferta.copiar(t, id, String(b?.desdePeriodoId ?? ''), b?.confirmar === true);
  }

  @Auditar('universidad.oferta-aprobar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeAprobarOferta)
  @Post('periodos/:id/aprobar')
  aprobar(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: { ids?: string[] }) {
    return this.oferta.avanzar(t, id, 'APROBADA', ids(b?.ids));
  }

  @Auditar('universidad.oferta-publicar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedePublicarOferta)
  @Post('periodos/:id/publicar')
  publicar(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: { ids?: string[] }) {
    return this.oferta.avanzar(t, id, 'PUBLICADA', ids(b?.ids));
  }

  @Auditar('universidad.oferta-cerrar-bajo-minimo')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedePublicarOferta)
  @Post('periodos/:id/cerrar-bajo-minimo')
  cerrarBajoMinimo(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Body() b: { confirmar?: boolean },
    @Usuario() quien: UsuarioActual,
  ) {
    return this.oferta.cerrarBajoMinimo(t, id, b?.confirmar === true, quien);
  }

  /** Lo que pide el formulario de una sección: maestros activos y materias activas (dirección no tiene otra lista de maestros). */
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Get('catalogo-oferta')
  async catalogoOferta(@Param('tenantId') t: string) {
    const [docentes, materias] = await Promise.all([
      this.prisma.usuario.findMany({
        where: { tenantId: t, rol: 'DOCENTE', activo: true },
        select: { id: true, nombre: true },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.materia.findMany({
        where: { tenantId: t, activa: true },
        select: { id: true, nombre: true, clave: true },
        orderBy: { nombre: 'asc' },
      }),
    ]);
    return { docentes, materias };
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Get('precio-credito')
  precioCredito(@Param('tenantId') t: string) {
    return this.oferta.precioCredito(t);
  }

  @Auditar('universidad.precio-credito')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Patch('precio-credito')
  guardarPrecioCredito(
    @Param('tenantId') t: string,
    @Body() b: { precioCreditoCentavos?: number; carreras?: Array<{ id: string; precioCreditoCentavos: number | null }> },
  ) {
    return this.oferta.guardarPrecioCredito(t, b ?? {});
  }
}

/** Planes de estudio, plan de cada alumno y actas (bloque 5). */
@ApiTags('universidad')
@Controller('tenants/:tenantId/universidad')
export class PlanesEstudioController {
  constructor(
    private readonly planes: PlanesEstudioService,
    private readonly prisma: PrismaService,
  ) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('planes')
  listar(@Param('tenantId') t: string) {
    return this.planes.listar(t);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('planes/:id')
  detalle(@Param('tenantId') t: string, @Param('id') id: string) {
    return this.planes.detalle(t, id);
  }

  @Auditar('universidad.plan-crear')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Post('planes')
  crear(@Param('tenantId') t: string, @Body() b: { programaId?: string; clave?: string; nombre?: string }) {
    return this.planes.crear(t, b ?? {});
  }

  @Auditar('universidad.plan-editar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Patch('planes/:id')
  editar(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: { nombre?: string; vigente?: boolean }) {
    return this.planes.editar(t, id, b ?? {});
  }

  @Auditar('universidad.plan-materia')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Put('planes/:id/materias')
  guardarMateria(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: MateriaPlanDto) {
    return this.planes.guardarMateria(t, id, b ?? {});
  }

  @Auditar('universidad.plan-materia-quitar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Delete('planes/:id/materias/:materiaId')
  quitarMateria(@Param('tenantId') t: string, @Param('id') id: string, @Param('materiaId') materiaId: string) {
    return this.planes.quitarMateria(t, id, materiaId);
  }

  @Auditar('universidad.plan-alumno')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Patch('alumnos/:alumnoId/plan')
  async asignarAlumno(
    @Param('tenantId') t: string,
    @Param('alumnoId') alumnoId: string,
    @Body() b: { planId?: string | null },
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirAlumnoIdEnAlcance(this.prisma, t, quien, alumnoId);
    return this.planes.asignarAlumno(t, alumnoId, b?.planId ? String(b.planId) : null);
  }

  @Auditar('universidad.acta')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarOferta)
  @Put('secciones/:id/acta')
  async acta(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Body() b: { filas?: Array<{ alumnoId: string; calificacionFinal: number | null }> },
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirCursoIdEnAlcance(this.prisma, t, quien, id);
    return this.planes.registrarActa(t, id, b?.filas ?? []);
  }
}

/** Citas, bloqueos e inscripción en ventanilla (bloque 5). */
@ApiTags('universidad')
@Controller('tenants/:tenantId/universidad')
export class CitasController {
  constructor(
    private readonly citas: CitasService,
    private readonly inscripcion: InscripcionUniversidadService,
    private readonly prisma: PrismaService,
  ) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarCitas)
  @Get('periodos/:id/citas')
  listar(@Param('tenantId') t: string, @Param('id') id: string) {
    return this.citas.listar(t, id);
  }

  @Auditar('universidad.citas-lote')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarCitas)
  @Post('periodos/:id/citas/lote')
  enLote(@Param('tenantId') t: string, @Param('id') id: string, @Body() b: CitasEnLoteDto) {
    return this.citas.enLote(t, id, b ?? {});
  }

  @Auditar('universidad.cita')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarCitas)
  @Put('periodos/:id/citas/:alumnoId')
  async ponerCita(
    @Param('tenantId') t: string,
    @Param('id') id: string,
    @Param('alumnoId') alumnoId: string,
    @Body() b: { abre?: string | null; cierra?: string | null },
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirAlumnoIdEnAlcance(this.prisma, t, quien, alumnoId);
    return this.citas.ponerCita(t, id, alumnoId, b ?? {});
  }

  @Auditar('universidad.bloqueo-poner')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarBloqueos)
  @Post('alumnos/:alumnoId/bloqueos')
  async bloquear(
    @Param('tenantId') t: string,
    @Param('alumnoId') alumnoId: string,
    @Body() b: { motivo?: string; descripcion?: string },
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirAlumnoIdEnAlcance(this.prisma, t, quien, alumnoId);
    return this.citas.bloquear(t, alumnoId, b ?? {}, quien);
  }

  @Auditar('universidad.bloqueo-liberar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarBloqueos)
  @Post('bloqueos/:id/liberar')
  liberar(@Param('tenantId') t: string, @Param('id') id: string, @Usuario() quien: UsuarioActual) {
    return this.citas.liberar(t, id, quien);
  }

  @Auditar('universidad.bloqueos-adeudo')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarBloqueos)
  @Post('bloqueos/sincronizar-adeudos')
  sincronizar(@Param('tenantId') t: string) {
    return this.citas.sincronizarAdeudos(t);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarCitas)
  @Get('alumnos/:alumnoId/inscripcion')
  async proyeccionDe(
    @Param('tenantId') t: string,
    @Param('alumnoId') alumnoId: string,
    @Query('periodoId') periodoId: string | undefined,
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirAlumnoIdEnAlcance(this.prisma, t, quien, alumnoId);
    return this.inscripcion.proyeccion(t, alumnoId, periodoId);
  }

  @Auditar('universidad.inscribir-ventanilla')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarCitas)
  @Post('alumnos/:alumnoId/inscripcion/:cursoId')
  async inscribirPor(
    @Param('tenantId') t: string,
    @Param('alumnoId') alumnoId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirAlumnoIdEnAlcance(this.prisma, t, quien, alumnoId);
    return this.inscripcion.inscribir(t, alumnoId, cursoId, 'CONTROL_ESCOLAR', quien);
  }

  @Auditar('universidad.baja-ventanilla')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarCitas)
  @Delete('alumnos/:alumnoId/inscripcion/:cursoId')
  async bajaPor(
    @Param('tenantId') t: string,
    @Param('alumnoId') alumnoId: string,
    @Param('cursoId') cursoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await exigirAlumnoIdEnAlcance(this.prisma, t, quien, alumnoId);
    return this.inscripcion.baja(t, alumnoId, cursoId, 'CONTROL_ESCOLAR', quien);
  }
}

/** La inscripción en línea del propio universitario (bloque 5). */
@ApiTags('universidad')
@Controller('tenants/:tenantId/mi-aula/inscripcion')
export class MiInscripcionController {
  constructor(private readonly inscripcion: InscripcionUniversidadService) {}

  private alumnoId(quien: UsuarioActual): string {
    if (!quien.alumnoId) throw new ForbiddenException('Tu cuenta no está ligada a una ficha de alumno.');
    return quien.alumnoId;
  }

  @Roles('ALUMNO')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeInscribirseEnLinea)
  @Get('')
  proyeccion(@Param('tenantId') t: string, @Query('periodoId') periodoId: string | undefined, @Usuario() quien: UsuarioActual) {
    return this.inscripcion.proyeccion(t, this.alumnoId(quien), periodoId);
  }

  @Auditar('universidad.inscribir')
  @Roles('ALUMNO')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeInscribirseEnLinea)
  @Post(':cursoId')
  inscribir(@Param('tenantId') t: string, @Param('cursoId') cursoId: string, @Usuario() quien: UsuarioActual) {
    return this.inscripcion.inscribir(t, this.alumnoId(quien), cursoId, 'ALUMNO', quien);
  }

  @Auditar('universidad.baja')
  @Roles('ALUMNO')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeInscribirseEnLinea)
  @Delete(':cursoId')
  baja(@Param('tenantId') t: string, @Param('cursoId') cursoId: string, @Usuario() quien: UsuarioActual) {
    return this.inscripcion.baja(t, this.alumnoId(quien), cursoId, 'ALUMNO', quien);
  }
}
