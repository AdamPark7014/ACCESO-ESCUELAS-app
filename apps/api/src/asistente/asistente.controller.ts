import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AMBITO_DE_CAPACIDAD } from '@escuela/dominio';
import { Auditar } from '../auditoria/decoradores/auditar.decorator';
import { AuthModule } from '../auth/auth.module';
import { Ambito } from '../auth/decoradores/ambito.decorator';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import type { UsuarioActual } from '../auth/tipos';
import { AsistenteService, type ArchivoDeExcel } from './asistente.service';
import { LIMITES_XLSX } from './xlsx';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SUBIDA = FileInterceptor('archivo', { limits: { fileSize: LIMITES_XLSX.bytes, files: 1 } });
const siConfirma = (v: unknown) => v === '1' || v === 'true';

function descarga(buf: Buffer, nombre: string) {
  return new StreamableFile(buf, { type: XLSX, disposition: `attachment; filename="${nombre}"` });
}

/**
 * Asistente de estructura (alta sin código, bloque 2): grupos, plan de materias y carga académica. Lo hacen
 * administración y dirección, como el resto de los programas y grupos.
 */
@ApiTags('asistente')
@ApiBearerAuth('jwt')
@Controller('tenants/:tenantId/asistente')
export class AsistenteController {
  constructor(private readonly asistente: AsistenteService) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('estado')
  @ApiOperation({ summary: 'Cuánto lleva cada paso del asistente (grupos, plan de materias y carga)' })
  estado(@Param('tenantId') tenantId: string) {
    return this.asistente.estado(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Post('estructura/vista-previa')
  @HttpCode(200)
  @ApiOperation({ summary: '«Se crearán N grupos»: lo que crearía la tabla por nivel, sin escribir' })
  vistaPrevia(@Param('tenantId') tenantId: string, @Body() b: { niveles?: unknown }) {
    return this.asistente.vistaPreviaEstructura(tenantId, b ?? {});
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Auditar('asistente.estructura.crear')
  @Post('estructura')
  @ApiOperation({ summary: 'Crea los grupos del ciclo vigente en lote (los que ya existen no se tocan)' })
  crearEstructura(@Param('tenantId') tenantId: string, @Body() b: { niveles?: unknown; confirmar?: unknown }) {
    return this.asistente.crearEstructura(tenantId, b ?? {});
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('estructura')
  @ApiOperation({ summary: 'La tabla del ciclo vigente como está hoy (grados, letras y cupo por grado)' })
  estructura(@Param('tenantId') tenantId: string) {
    return this.asistente.estructuraActual(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('estructura/ciclo-anterior')
  @ApiOperation({ summary: 'La tabla del ciclo anterior para copiarla (no escribe)' })
  estructuraAnterior(@Param('tenantId') tenantId: string) {
    return this.asistente.estructuraDelCicloAnterior(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('materias')
  @ApiOperation({ summary: 'Plan de materias por nivel y grado (precargado con el de la SEP)' })
  materias(@Param('tenantId') tenantId: string) {
    return this.asistente.materias(tenantId);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Auditar('asistente.materias.guardar')
  @Put('materias')
  @ApiOperation({ summary: 'Guarda el plan de un nivel: agrega materias propias, horas y apagadas' })
  guardarMaterias(@Param('tenantId') tenantId: string, @Body() b: Parameters<AsistenteService['guardarMaterias']>[1]) {
    return this.asistente.guardarMaterias(tenantId, b ?? {});
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('carga')
  @ApiOperation({ summary: 'Tabla grupos × materias de un nivel con el titular de cada celda y las horas por docente' })
  carga(@Param('tenantId') tenantId: string, @Query('nivel') nivel: string) {
    return this.asistente.carga(tenantId, nivel);
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Auditar('asistente.carga.guardar')
  @Put('carga')
  @ApiOperation({ summary: 'Crea un curso por grupo y materia (o reusa el que hay) con su docente titular' })
  guardarCarga(@Param('tenantId') tenantId: string, @Body() b: Parameters<AsistenteService['guardarCarga']>[1]) {
    return this.asistente.guardarCarga(tenantId, b ?? {});
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarProgramas)
  @Get('carga/ciclo-anterior')
  @ApiOperation({ summary: 'Propone la carga del ciclo anterior en los grupos del vigente (no escribe)' })
  cargaAnterior(@Param('tenantId') tenantId: string, @Query('nivel') nivel: string) {
    return this.asistente.cargaDelCicloAnterior(tenantId, nivel);
  }
}

/** Personal desde Excel: crear cuentas es de la administración, como en Usuarios. */
@ApiTags('asistente')
@ApiBearerAuth('jwt')
@Controller('tenants/:tenantId/asistente/personal')
export class AsistentePersonalController {
  constructor(private readonly asistente: AsistenteService) {}

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarUsuarios)
  @Get('plantilla')
  @ApiOperation({ summary: 'Plantilla .xlsx del personal: nombre, correo, puesto y tope de horas' })
  plantilla() {
    return descarga(this.asistente.plantillaPersonal(), 'plantilla-personal.xlsx');
  }

  @Roles('ADMIN', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarUsuarios)
  @Auditar('asistente.personal.importar')
  @Post('importar')
  @HttpCode(200)
  @UseInterceptors(SUBIDA)
  @ApiOperation({ summary: 'Revisa el Excel renglón por renglón; con ?confirmar=1 crea las cuentas e invita' })
  importar(
    @Param('tenantId') tenantId: string,
    @Usuario() quien: UsuarioActual,
    @UploadedFile() archivo: ArchivoDeExcel | undefined,
    @Query('confirmar') confirmar?: string,
  ) {
    return this.asistente.importarPersonal(tenantId, quien, archivo, siConfirma(confirmar));
  }
}

/** Alumnos y familias desde Excel: lo hace quien da de alta alumnos. */
@ApiTags('asistente')
@ApiBearerAuth('jwt')
@Controller('tenants/:tenantId/asistente/alumnos')
export class AsistenteAlumnosController {
  constructor(private readonly asistente: AsistenteService) {}

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarAlumnos)
  @Get('plantilla')
  @ApiOperation({ summary: 'Plantilla .xlsx de alumnos y familias' })
  plantilla() {
    return descarga(this.asistente.plantillaAlumnos(), 'plantilla-alumnos.xlsx');
  }

  @Roles('ADMIN', 'DIRECTOR', 'SUPER_ADMIN')
  @Ambito(...AMBITO_DE_CAPACIDAD.puedeGestionarAlumnos)
  @Auditar('asistente.alumnos.importar')
  @Post('importar')
  @HttpCode(200)
  @UseInterceptors(SUBIDA)
  @ApiOperation({ summary: 'Revisa el Excel renglón por renglón; con ?confirmar=1 crea alumnos, familias y tutores' })
  importar(
    @Param('tenantId') tenantId: string,
    @UploadedFile() archivo: ArchivoDeExcel | undefined,
    @Query('confirmar') confirmar?: string,
  ) {
    return this.asistente.importarAlumnos(tenantId, archivo, siConfirma(confirmar));
  }
}

@Module({
  imports: [AuthModule],
  controllers: [AsistenteController, AsistentePersonalController, AsistenteAlumnosController],
  providers: [AsistenteService],
})
export class AsistenteModule {}
