import { CAPACIDADES, capacidadesDe, destinosDe } from '@escuela/dominio';
import { CLAVE_ROLES } from '../auth/decoradores/roles.decorator';
import { ROLES_USUARIO, type RolUsuario } from '../auth/roles';
import type { UsuarioActual } from '../auth/tipos';
import { NavegacionController } from './navegacion.controller';
import { NavegacionService } from './navegacion.service';

/* ══════════════════════════════════════════════════════════════════════════
   B1-NAVEGACION — `GET /tenants/:tenantId/me/navegacion`

   La prueba de que la web y esta respuesta dicen lo mismo vive en
   `packages/dominio/src/acceso.spec.ts`, que ejecuta el `permisosDe()` real
   del navegador. Aquí se prueba lo que es propio del servidor: que el handler
   no le niegue el paso a nadie con sesión, que no invente identidad, y que la
   respuesta salga entera.
   ══════════════════════════════════════════════════════════════════════════ */

const servicio = new NavegacionService();
const controlador = new NavegacionController(servicio);

function usuario(rol: RolUsuario, extra: Partial<UsuarioActual> = {}): UsuarioActual {
  return {
    id: 'u-1',
    email: 'alguien@colegio.mx',
    nombre: 'Alguien Apellido',
    rol,
    tenantId: rol === 'SUPER_ADMIN' ? null : 't-1',
    tutorId: rol === 'TUTOR' ? 'tut-1' : null,
    ...extra,
  };
}

describe('NavegacionController — a nadie con sesión se le niega su menú', () => {
  it('la ruta es la que van a teclear Android e iOS', () => {
    // La URL es el contrato con dos clientes que aún no existen. Cambiarla no
    // rompe ninguna compilación: rompe una app ya publicada en una tienda, que
    // tarda días en poder corregirse.
    expect(Reflect.getMetadata('path', NavegacionController)).toBe('tenants/:tenantId');
    expect(Reflect.getMetadata('path', NavegacionController.prototype.mia)).toBe('me/navegacion');
    // RequestMethod.GET
    expect(Reflect.getMetadata('method', NavegacionController.prototype.mia)).toBe(0);
  });

  it('admite TODOS los roles del enum, y la lista se deriva, no se teclea', () => {
    const roles: string[] = Reflect.getMetadata(CLAVE_ROLES, NavegacionController);

    // Esta es la prueba que importa del decorador. Si mañana entra un octavo
    // rol y la lista estuviera escrita a mano, ese rol recibiría un 403 en la
    // petición que le da el menú: no perdería una pantalla, se quedaría sin
    // ninguna. Es el incidente de NEXARA —un rol entero sin ningún panel— y
    // medio motivo de que este endpoint exista.
    expect([...roles].sort()).toEqual([...ROLES_USUARIO].sort());
    expect(roles).toHaveLength(ROLES_USUARIO.length);
  });

  it.each([...ROLES_USUARIO])('%s recibe al menos un destino', (rol) => {
    const nav = controlador.mia('t-1', usuario(rol));
    expect(nav.destinos.length).toBeGreaterThan(0);
    expect(nav.grupos.length).toBeGreaterThan(0);
    expect(nav.destacados.length).toBeGreaterThan(0);
    // Arrancar en un sitio que su propio menú no ofrece sería otra pantalla
    // muerta, con más pasos.
    expect(nav.destinos.map((d) => d.clave)).toContain(nav.inicio);
  });
});

describe('NavegacionService — la política no se decide aquí', () => {
  it.each([...ROLES_USUARIO])(
    '%s: las capacidades son las de la matriz compartida, sin retoques',
    (rol) => {
      // Si esta prueba se rompe es porque el servicio empezó a opinar. En ese
      // momento la matriz vuelve a existir dos veces y todo esto fue para nada.
      expect(servicio.deQuien(usuario(rol)).capacidades).toEqual(capacidadesDe(rol));
    },
  );

  it.each([...ROLES_USUARIO])('%s: los destinos son los de la matriz compartida', (rol) => {
    expect(servicio.deQuien(usuario(rol)).destinos).toEqual(destinosDe(rol));
  });

  it('las capacidades van completas, con su `false` explícito', () => {
    // Una clave ausente llega al cliente como `undefined`: falsy, botón
    // escondido, nadie se entera. Un `false` explícito es información.
    const capacidades = servicio.deQuien(usuario('RECEPCION')).capacidades;
    expect(Object.keys(capacidades).sort()).toEqual([...CAPACIDADES].sort());
    expect(Object.values(capacidades).every((v) => typeof v === 'boolean')).toBe(true);
  });
});

describe('la identidad sale del token, no de la URL', () => {
  it('el plantel que viaja es el del usuario, no el de la ruta', () => {
    // `TenantGuard` ya garantizó que coinciden para todo el mundo menos
    // SUPER_ADMIN. Copiar el de la ruta le pondría un plantel a quien no tiene
    // ninguno y rompería el contrato de `IdentidadNavegacion.tenantId`.
    expect(controlador.mia('t-1', usuario('DIRECTOR')).usuario.tenantId).toBe('t-1');
    expect(controlador.mia('t-9', usuario('SUPER_ADMIN')).usuario.tenantId).toBeNull();
  });

  it('el rol viaja legible, no como constante de enum', () => {
    // La ficha del menú del teléfono pinta esto tal cual. `TUTOR` en
    // mayúsculas de enum es el mismo defecto que se quitó de la bitácora.
    expect(controlador.mia('t-1', usuario('TUTOR')).usuario.rolEtiqueta).toBe('Familia');
    expect(controlador.mia('t-1', usuario('OPERADOR')).usuario.rolEtiqueta).toBe('Operación');
  });

  it('el expediente de familia viaja para el tutor y es null para el resto', () => {
    expect(controlador.mia('t-1', usuario('TUTOR')).usuario.tutorId).toBe('tut-1');
    expect(controlador.mia('t-1', usuario('DOCENTE')).usuario.tutorId).toBeNull();
  });

  it('un nombre ausente sale como null, nunca como undefined', () => {
    // `UsuarioActual.nombre` es opcional; `IdentidadNavegacion.nombre` no lo
    // es. Sin normalizar, la clave desaparecería de la respuesta al
    // serializar y un cliente estricto se quedaría sin el campo.
    const nav = controlador.mia('t-1', usuario('ADMIN', { nombre: undefined }));
    expect(nav.usuario.nombre).toBeNull();
    expect(Object.keys(nav.usuario)).toContain('nombre');
  });

  it('la respuesta entera sobrevive a JSON.stringify sin perder nada', () => {
    // Los destinos guardan predicados en el paquete. Si dejaran de limpiarse,
    // `JSON.stringify` los tiraría en silencio y el cliente recibiría destinos
    // a medias.
    const nav = controlador.mia('t-1', usuario('DIRECTOR'));
    expect(JSON.parse(JSON.stringify(nav))).toEqual(nav);
  });
});

describe('el tutor, que es quien estrena el endpoint', () => {
  const nav = controlador.mia('t-1', usuario('TUTOR'));

  it('entra por su familia y no por un panel que no es suyo', () => {
    expect(nav.inicio).toBe('mi-familia');
    expect(nav.destinos.map((d) => d.ruta)).not.toContain('/');
  });

  it('no ve el padrón de alumnos, pero sí puede abrir el expediente de sus hijos', () => {
    // El hueco conocido: `/alumnos` no es suyo y el expediente
    // `/alumnos/:alumnoId` sí. Por eso son dos capacidades y por eso
    // `puedeVerExpediente` viaja aunque no haya destino de menú que la use.
    expect(nav.destinos.map((d) => d.ruta)).not.toContain('/alumnos');
    expect(nav.capacidades.puedeVerAlumnos).toBe(false);
    expect(nav.capacidades.puedeVerExpediente).toBe(true);
  });

  it('cabe en la barra inferior de un teléfono', () => {
    expect(nav.destacados.length).toBeLessThanOrEqual(4);
    expect(new Set(nav.destacados).size).toBe(nav.destacados.length);
  });
});
