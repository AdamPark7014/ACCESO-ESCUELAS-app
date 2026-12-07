import { Injectable } from '@nestjs/common';
import {
  direccionConAlcance,
  navegacionDeDireccion,
  navegacionSegunOfertaLibre,
  resolverNavegacion,
  traeDestinosDeUniversidad,
  type Navegacion,
  type TipoAlcanceDireccion,
} from '@escuela/dominio';
import type { UsuarioActual } from '../auth/tipos';
import { PrismaService } from '../prisma/prisma.service';
import { alcanceDeLaDireccion } from './alcance-direccion';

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
 *
 * ── La única excepción: la dirección con nivel o carrera ──
 *
 * `deQuienConAlcance` hace UNA consulta indexada, y solo si quien pregunta es una dirección de cuenta, para
 * quitarle del menú lo que `PlantelEnteroGuard` le niega (Cobranza, Colegiaturas). Ningún papel ve un módulo
 * que luego le contesta 403 (Adam, 05-12-2026). La política sigue en `@escuela/dominio`
 * (`navegacionDeDireccion`); aquí solo se averigua el alcance. Si la consulta falla, la dirección conserva su
 * menú sin el dinero: se cierra, no se abre.
 *
 * ── Y la universidad (bloque 5) ──
 *
 * Oferta, Planes de estudio y Citas solo salen si el colegio tiene un nivel con oferta libre, igual que en la web
 * (`navegacionSegunOfertaLibre` en `@escuela/dominio`). Es UN `count` indexado y solo cuando el menú trae algo de
 * universidad (administración o dirección). Si la consulta falla, el menú queda como está: las pantallas mismas
 * dicen «Esta escuela no tiene universidad», y la navegación no se cae por la base.
 */
@Injectable()
export class NavegacionService {
  constructor(private readonly prisma: PrismaService) {}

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

  /** `deQuien`, y para una dirección de cuenta sin el dinero de todo el plantel mientras su alcance sea parcial. */
  async deQuienConAlcance(quien: UsuarioActual): Promise<Navegacion> {
    const completa = this.deQuien(quien);
    const nav = navegacionSegunOfertaLibre(completa, await this.ofertaLibreDe(quien, completa));
    if (!direccionConAlcance(quien)) return nav;
    return navegacionDeDireccion(nav, await this.alcanceDe(quien));
  }

  /** ¿El colegio tiene universidad? `null` si no hace falta saberlo o si la base no contesta. */
  private async ofertaLibreDe(quien: UsuarioActual, nav: Navegacion): Promise<boolean | null> {
    if (!quien.tenantId || !traeDestinosDeUniversidad(nav)) return null;
    try {
      const n = await this.prisma.nivelDeEscuela.count({ where: { tenantId: quien.tenantId, organizacion: 'OFERTA_LIBRE' } });
      return n > 0;
    } catch {
      return null;
    }
  }

  private async alcanceDe(quien: UsuarioActual): Promise<TipoAlcanceDireccion> {
    if (!quien.tenantId) return 'SIN_ASIGNAR';
    try {
      return (await alcanceDeLaDireccion(this.prisma, quien.tenantId, quien)).tipo;
    } catch {
      return 'RECORTADO';
    }
  }
}
