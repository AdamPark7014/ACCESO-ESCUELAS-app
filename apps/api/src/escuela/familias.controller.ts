import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { FamiliasService } from './familias.service';
import {
  AbrirAccesoPortalDto,
  ActualizarFamiliaDto,
  ActualizarRelacionDto,
  ActualizarTutorDto,
  CrearFamiliaDto,
  CrearTutorDto,
  VincularAlumnoDto,
} from './dto/familias.dto';
import { ListarFamiliasDto, ListarTutoresDto } from './dto/padron.dto';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { familiaParaLista, recortarRespuesta, vistaDeContactos } from './dominio/padron-visible';

/**
 * ABM de familias para staff. El portal del tutor vive en PortalFamiliaController
 * (`/familia/*`) y no se toca aquí.
 *
 * Alta de alumno: POST /tenants/:tenantId/alumnos con familiaId (EscuelaController).
 *
 * **Sobre los nombres en la bitácora.** Las acciones que ya existían las
 * compone el interceptor como `controlador.metodo` (`familias.crearTutor`) y
 * así se quedan. Las que tocan una credencial o destruyen una fila llevan
 * nombre puesto a mano con `@Auditar`: el nombre compuesto depende del nombre
 * del método en TypeScript, y un renombrado de refactor cambiaría la clave sin
 * que nadie se entere — justo en los renglones que alguien va a ir a buscar.
 */
@ApiTags('familias')
@ApiBearerAuth('jwt')
@Roles('ADMIN', 'DIRECTOR', 'RECEPCION', 'SUPER_ADMIN')
@Ambito('control-escolar')
@Controller('tenants/:tenantId')
export class FamiliasController {
  constructor(private readonly familias: FamiliasService) {}

  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerFamilias)
  @Get('familias')
  @ApiOperation({
    summary:
      'Lista familias con tutores y alumnos. Sin ?pagina ni ?porPagina devuelve la colección entera, como siempre.',
  })
  async listar(
    @Param('tenantId') tenantId: string,
    @Query() consulta: ListarFamiliasDto,
    @Usuario() quien: UsuarioActual,
  ) {
    const donde = await this.familias.dondeDeDireccion(tenantId, quien);
    // Los hijos viajan sin CURP ni llave del rostro (auditoría 04-12).
    // Caja no ve el estado del rostro de los hijos (05-12-2026, b).
    const { biometria } = vistaDeContactos(quien);
    return recortarRespuesta(await this.familias.listar(tenantId, consulta, donde), (f) =>
      familiaParaLista(f as never, { biometria }),
    );
  }

  /** Conteos del censo. ANTES de `familias/:id` para que Nest no confunda la ruta. */
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerFamilias)
  @Get('familias/resumen')
  @ApiOperation({ summary: 'Indicadores del censo sin mandar la colección entera' })
  async resumen(@Param('tenantId') tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.familias.resumen(tenantId, await this.familias.dondeDeDireccion(tenantId, quien));
  }

  /**
   * Adultos del plantel (vista Adultos). ANTES de rutas con `:id` ambiguas.
   * Sin `pagina`/`porPagina` sigue siendo el arreglo completo (compat).
   */
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeVerFamilias)
  @Get('tutores')
  @ApiOperation({ summary: 'Lista adultos con familia, portal e hijos vinculados' })
  async listarTutores(
    @Param('tenantId') tenantId: string,
    @Query() consulta: ListarTutoresDto,
    @Usuario() quien: UsuarioActual,
  ) {
    return this.familias.listarTutores(
      tenantId,
      consulta,
      await this.familias.dondeDeDireccion(tenantId, quien),
    );
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('familias')
  @ApiOperation({ summary: 'Crea una familia en el tenant del token' })
  crear(@Param('tenantId') tenantId: string, @Body() body: CrearFamiliaDto) {
    return this.familias.crear(tenantId, body.nombre);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('familias/:familiaId')
  @ApiOperation({
    summary: 'Corrige el nombre de la familia. No hay baja de familia (ver el servicio).',
  })
  async actualizar(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Body() body: ActualizarFamiliaDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirFamiliaEnAlcance(tenantId, quien, familiaId);
    return this.familias.actualizar(tenantId, familiaId, body);
  }

  /* ── Adultos de la familia ─────────────────────────────────────────────── */

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('familias/:familiaId/tutores')
  @ApiOperation({
    summary:
      'Crea Tutor + Usuario rol TUTOR (contraseña temporal) ligado a la familia. No cruza de tenant.',
  })
  async crearTutor(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Body() body: CrearTutorDto,
    @Usuario() quien: UsuarioActual,
  ) {
    // Crea una cuenta de TUTOR con contraseña elegida por quien la da: ve a los adultos de la familia, no solo a los
    // hijos que se le vinculen después, así que también pide que TODOS los hijos estén dentro.
    await this.familias.exigirFamiliaEnAlcance(tenantId, quien, familiaId, 'todos');
    return this.familias.crearTutor(tenantId, familiaId, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('familias/:familiaId/tutores/:tutorId')
  @ApiOperation({
    summary:
      'Corrige nombre, correo o teléfono. Si ya tiene cuenta, el correo nuevo es también su nuevo inicio de sesión.',
  })
  async actualizarTutor(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Param('tutorId') tutorId: string,
    @Body() body: ActualizarTutorDto,
    @Usuario() quien: UsuarioActual,
  ) {
    // El correo del adulto es su inicio de sesión: cambiarlo es tomar su cuenta (ve a TODOS sus hijos).
    await this.familias.exigirFamiliaEnAlcance(
      tenantId,
      quien,
      familiaId,
      body.email !== undefined ? 'todos' : 'alMenosUno',
    );
    return this.familias.actualizarTutor(tenantId, familiaId, tutorId, body);
  }

  // Destruye una fila: no lo hace un OPERADOR. Solo se permite sobre un
  // expediente virgen; con historia el servicio devuelve 409.
  @Auditar('familias.eliminar-tutor')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito('gobierno')
  @Delete('familias/:familiaId/tutores/:tutorId')
  @ApiOperation({ summary: 'Deshace un alta equivocada. Solo si el adulto no tiene historia.' })
  async eliminarTutor(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Param('tutorId') tutorId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirFamiliaEnAlcance(tenantId, quien, familiaId);
    return this.familias.eliminarTutor(tenantId, familiaId, tutorId);
  }

  /* ── Acceso al portal de un adulto que YA existe ───────────────────────── */

  // Mismos roles que el alta de tutor: hoy `crearTutor` ya abre una cuenta de
  // portal, así que negarlo aquí sería incoherente. Sube 231 de 232 adultos
  // del plantel de «sin acceso» a «con acceso» sin pasar por Usuarios.
  @Auditar('familias.acceso-portal-abrir')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('familias/:familiaId/tutores/:tutorId/acceso-portal')
  @ApiOperation({
    summary:
      'Abre el portal a un tutor que ya está en el padrón. La contraseña llega en el cuerpo y nunca se devuelve.',
  })
  async abrirAccesoPortal(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Param('tutorId') tutorId: string,
    @Body() body: AbrirAccesoPortalDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirFamiliaEnAlcance(tenantId, quien, familiaId, 'todos');
    return this.familias.abrirAccesoPortal(tenantId, familiaId, tutorId, body);
  }

  @Auditar('familias.acceso-portal-password')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('familias/:familiaId/tutores/:tutorId/acceso-portal/password')
  @ApiOperation({ summary: 'Repone la contraseña del portal a un tutor que ya tiene cuenta' })
  async reponerPasswordPortal(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Param('tutorId') tutorId: string,
    @Body() body: AbrirAccesoPortalDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirFamiliaEnAlcance(tenantId, quien, familiaId, 'todos');
    return this.familias.reponerPasswordPortal(tenantId, familiaId, tutorId, body);
  }

  @Auditar('familias.acceso-portal-revocar')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Delete('familias/:familiaId/tutores/:tutorId/acceso-portal')
  @ApiOperation({
    summary: 'Apaga la cuenta de portal del tutor. No borra al tutor ni su historia.',
  })
  async revocarAccesoPortal(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Param('tutorId') tutorId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirFamiliaEnAlcance(tenantId, quien, familiaId);
    return this.familias.revocarAccesoPortal(tenantId, familiaId, tutorId);
  }

  /* ── Vínculo adulto ↔ menor ────────────────────────────────────────────── */

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Post('familias/:familiaId/relaciones')
  @ApiOperation({ summary: 'Vincula tutor y alumno (RelacionTutorAlumno) de la misma familia' })
  async vincular(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Body() body: VincularAlumnoDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirFamiliaEnAlcance(tenantId, quien, familiaId);
    await this.familias.exigirAlumnoEnAlcance(tenantId, quien, body.alumnoId);
    return this.familias.vincularAlumno(tenantId, familiaId, body);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Patch('familias/:familiaId/tutores/:tutorId/alumnos/:alumnoId')
  @ApiOperation({ summary: 'Corrige el parentesco o quién puede consentir por el menor' })
  async actualizarRelacion(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Param('tutorId') tutorId: string,
    @Param('alumnoId') alumnoId: string,
    @Body() body: ActualizarRelacionDto,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirAlumnoEnAlcance(tenantId, quien, alumnoId);
    return this.familias.actualizarRelacion(tenantId, familiaId, tutorId, alumnoId, body);
  }

  // La ruta lleva tutorId y alumnoId —no un id de relación— para que el
  // detalle que guarda la bitácora diga a quién se desvinculó de quién. Un
  // `relacionId` no se puede resolver contra una fila que ya se borró.
  @Auditar('familias.desvincular')
  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Delete('familias/:familiaId/tutores/:tutorId/alumnos/:alumnoId')
  @ApiOperation({ summary: 'Desvincula al adulto del menor. No borra al adulto.' })
  async desvincular(
    @Param('tenantId') tenantId: string,
    @Param('familiaId') familiaId: string,
    @Param('tutorId') tutorId: string,
    @Param('alumnoId') alumnoId: string,
    @Usuario() quien: UsuarioActual,
  ) {
    await this.familias.exigirAlumnoEnAlcance(tenantId, quien, alumnoId);
    return this.familias.desvincularAlumno(tenantId, familiaId, tutorId, alumnoId);
  }
}
