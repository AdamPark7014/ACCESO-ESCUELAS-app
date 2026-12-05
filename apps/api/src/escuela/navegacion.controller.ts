import { Controller, Get, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decoradores/roles.decorator';
import { Usuario } from '../auth/decoradores/usuario.decorator';
import { ROLES_USUARIO } from '../auth/roles';
import type { UsuarioActual } from '../auth/tipos';
import { NavegacionService } from './navegacion.service';

/**
 * B1-NAVEGACION — `GET /tenants/:tenantId/me/navegacion`.
 *
 * La primera petición que hace cualquier cliente al abrir sesión, y la que
 * evita que la política de acceso se copie a mano al teléfono.
 *
 * ── Por qué `@Roles(...ROLES_USUARIO)` y no una lista escrita ──
 *
 * Parece lo mismo que no poner el decorador —`RolesGuard` deja pasar cuando no
 * hay metadata— pero no lo es, y tampoco es lo mismo que teclear los siete
 * roles.
 *
 * Este endpoint **no puede negarle el paso a nadie con sesión válida**. Si
 * mañana entra un octavo rol al enum y alguien olvida añadirlo a una lista
 * escrita a mano, ese rol recibe un 403 **en la petición que le da el menú**:
 * no es que pierda una pantalla, es que se queda sin ninguna y sin saber por
 * qué. Eso ya pasó en NEXARA —un rol entero sin ningún panel, pantalla muerta
 * cuya única salida era cerrar sesión— y es media razón de que este endpoint
 * exista. Derivando la lista del enum, un rol nuevo entra solo.
 *
 * Y se escribe el decorador en vez de omitirlo para que se lea como una
 * decisión y no como un olvido: en esta API una ruta sin `@Roles` es
 * sospechosa por costumbre, y con razón.
 *
 * El `:tenantId` de la ruta no lo usa el handler: está para que `TenantGuard`
 * —que solo actúa si hay `params.tenantId`— confirme que el cliente pregunta
 * por su propio plantel, y para que la ruta se lea igual que las demás.
 */
@ApiTags('navegacion')
@ApiBearerAuth('jwt')
@Roles(...ROLES_USUARIO)
@Controller('tenants/:tenantId')
export class NavegacionController {
  constructor(private readonly navegacion: NavegacionService) {}

  @Get('me/navegacion')
  @ApiOperation({
    summary:
      'Quién soy, mis capacidades ya resueltas y los destinos que me tocan con su etiqueta, su grupo y su orden. Pensado para que un cliente pinte su menú entero sin saber qué es un rol. Nunca devuelve cero destinos.',
  })
  mia(@Param('tenantId') _tenantId: string, @Usuario() quien: UsuarioActual) {
    return this.navegacion.deQuienConAlcance(quien);
  }
}
