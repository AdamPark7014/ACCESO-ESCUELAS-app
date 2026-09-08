import { Injectable } from '@nestjs/common';
import { resolverNavegacion, type Navegacion } from '@escuela/dominio';
import type { UsuarioActual } from '../auth/tipos';

/**
 * B1-NAVEGACION — el menú, resuelto por el servidor.
 *
 * ── Por qué este servicio no hace nada ──
 *
 * Y es deliberado. Toda la política vive en `@escuela/dominio/acceso`, que
 * comparten el servidor y la web; aquí solo se traduce `UsuarioActual` —lo que
 * el guard dejó colgado de la petición— al `QuienNavega` que espera esa
 * función pura. En el momento en que este archivo empiece a decidir quién ve
 * qué, la matriz vuelve a existir dos veces y todo esto habrá sido para nada.
 *
 * ── Por qué no toca la base ──
 *
 * No hay una sola consulta, y no es un atajo: todo lo que la respuesta
 * necesita —id, correo, nombre, rol, plantel y expediente de familia— ya lo
 * revalidó `AuthService.validarToken()` contra la base al montar el guard.
 * Volver a preguntar sería leer dos veces lo mismo en la petición que **más**
 * se repite del producto: es la primera que hace cualquier cliente al abrir, y
 * la app del padre la hará en cada arranque en frío.
 *
 * El efecto secundario bueno es que la navegación sigue en pie aunque Postgres
 * esté caído: quien ya tiene token ve su menú y falla —si falla— la pantalla
 * concreta que abra, no el chasis entero.
 */
@Injectable()
export class NavegacionService {
  /**
   * Todo lo que un cliente necesita para pintar su navegación sin saber qué es
   * un rol: quién es, sus capacidades ya resueltas y sus destinos con etiqueta,
   * grupo y orden.
   *
   * No recibe el `tenantId` de la ruta a propósito. El plantel que sale en la
   * respuesta es el **del usuario** —`null` solo para SUPER_ADMIN, como dice
   * `IdentidadNavegacion`—, no el de la URL. El de la URL ya lo comprobó
   * `TenantGuard`, y copiarlo aquí le pondría un plantel a un
   * superadministrador que no tiene ninguno.
   */
  deQuien(quien: UsuarioActual): Navegacion {
    return resolverNavegacion({
      id: quien.id,
      email: quien.email,
      nombre: quien.nombre ?? null,
      rol: quien.rol,
      tenantId: quien.tenantId,
      tutorId: quien.tutorId ?? null,
    });
  }
}
