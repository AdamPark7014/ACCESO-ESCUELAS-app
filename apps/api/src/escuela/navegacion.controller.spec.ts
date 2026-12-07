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

// Sin base: la política del menú no la consulta; solo la dirección de cuenta pregunta su alcance (ver abajo).
const alcancesFalsos = { asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) } };
const servicio = new NavegacionService(alcancesFalsos as never);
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

  it.each([...ROLES_USUARIO])('%s recibe al menos un destino', async (rol) => {
    const nav = await controlador.mia('t-1', usuario(rol));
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
  it('el plantel que viaja es el del usuario, no el de la ruta', async () => {
    // `TenantGuard` ya garantizó que coinciden para todo el mundo menos
    // SUPER_ADMIN. Copiar el de la ruta le pondría un plantel a quien no tiene
    // ninguno y rompería el contrato de `IdentidadNavegacion.tenantId`.
    expect((await controlador.mia('t-1', usuario('DIRECTOR'))).usuario.tenantId).toBe('t-1');
    expect((await controlador.mia('t-9', usuario('SUPER_ADMIN'))).usuario.tenantId).toBeNull();
  });

  it('el rol viaja legible, no como constante de enum', async () => {
    // La ficha del menú del teléfono pinta esto tal cual. `TUTOR` en
    // mayúsculas de enum es el mismo defecto que se quitó de la bitácora.
    expect((await controlador.mia('t-1', usuario('TUTOR'))).usuario.rolEtiqueta).toBe('Familia');
    expect((await controlador.mia('t-1', usuario('OPERADOR'))).usuario.rolEtiqueta).toBe('Operación');
  });

  it('el expediente de familia viaja para el tutor y es null para el resto', async () => {
    expect((await controlador.mia('t-1', usuario('TUTOR'))).usuario.tutorId).toBe('tut-1');
    expect((await controlador.mia('t-1', usuario('DOCENTE'))).usuario.tutorId).toBeNull();
  });

  it('un nombre ausente sale como null, nunca como undefined', async () => {
    // `UsuarioActual.nombre` es opcional; `IdentidadNavegacion.nombre` no lo
    // es. Sin normalizar, la clave desaparecería de la respuesta al
    // serializar y un cliente estricto se quedaría sin el campo.
    const nav = await controlador.mia('t-1', usuario('ADMIN', { nombre: undefined }));
    expect(nav.usuario.nombre).toBeNull();
    expect(Object.keys(nav.usuario)).toContain('nombre');
  });

  it('la respuesta entera sobrevive a JSON.stringify sin perder nada', async () => {
    // Los destinos guardan predicados en el paquete. Si dejaran de limpiarse,
    // `JSON.stringify` los tiraría en silencio y el cliente recibiría destinos
    // a medias.
    const nav = await controlador.mia('t-1', usuario('DIRECTOR'));
    expect(JSON.parse(JSON.stringify(nav))).toEqual(nav);
  });
});

describe('el tutor, que es quien estrena el endpoint', () => {
  let nav: Awaited<ReturnType<typeof controlador.mia>>;
  beforeAll(async () => {
    nav = await controlador.mia('t-1', usuario('TUTOR'));
  });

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

/**
 * Una dirección con nivel o carrera ve en Cobranza solo los adeudos de su recorte, en lectura (Adam, 05-12-2026), y
 * no ve en su menú lo que la API le niega (Colegiaturas). Ningún papel ve un módulo que luego le contesta 403.
 */
describe('la dirección recortada recibe un menú que la API le cumple', () => {
  const claves = (nav: { destinos: { clave: string }[] }) => nav.destinos.map((d) => d.clave);
  const NO_TIENE = ['puedeCobrar', 'puedeCondonar', 'puedePagar', 'puedeAdministrarColegiaturas', 'puedeCobrarColegiaturas'];
  const conFilas = (filas: unknown[]) =>
    new NavegacionService({ asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue(filas) } } as never);

  it('con nivel asignado: Cobranza sí (lectura), Colegiaturas no, y no cobra ni condona', async () => {
    const nav = await conFilas([{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }]).deQuienConAlcance(usuario('DIRECTOR'));
    expect(claves(nav)).toContain('cobranza');
    expect(claves(nav)).not.toContain('colegiaturas');
    expect(nav.destacados).not.toContain('colegiaturas');
    expect(nav.capacidades.puedeVerCargos).toBe(true);
    for (const c of NO_TIENE) expect(nav.capacidades[c as keyof typeof nav.capacidades]).toBe(false);
    expect(claves(nav)).toContain('alumnos');
    expect(claves(nav)).toContain(nav.inicio);
  });

  it('sin nivel ni carrera asignados: tampoco Cobranza (la API le contesta que pida su nivel)', async () => {
    const nav = await conFilas([]).deQuienConAlcance(usuario('DIRECTOR'));
    expect(claves(nav)).not.toContain('cobranza');
    expect(claves(nav)).not.toContain('colegiaturas');
    expect(nav.capacidades.puedeVerCargos).toBe(false);
  });

  it('si la base falla, se cierra: el menú sale sin Colegiaturas y no truena', async () => {
    const rota = new NavegacionService({ asignacionDeAlcance: { findMany: jest.fn().mockRejectedValue(new Error('caída')) } } as never);
    const nav = await rota.deQuienConAlcance(usuario('DIRECTOR'));
    expect(claves(nav)).not.toContain('colegiaturas');
    expect(nav.capacidades.puedeCondonar).toBe(false);
  });

  it('pregunta con el plantel y la cuenta de quien pide, solo asignaciones vigentes', async () => {
    const findMany = jest.fn().mockResolvedValue([{ papel: 'COORDINADOR_NIVEL', nivel: 'PRIMARIA', programaId: null }]);
    await new NavegacionService({ asignacionDeAlcance: { findMany } } as never).deQuienConAlcance(usuario('DIRECTOR'));
    expect(findMany).toHaveBeenCalledTimes(1);
    const { where } = findMany.mock.calls[0][0];
    expect(where.tenantId).toBe('t-1');
    expect(where.usuarioId).toBe('u-1');
    expect(where.desde).toBeDefined();
  });

  it('administración, rectoría y caja conservan todo y no tocan la base', async () => {
    const findMany = jest.fn();
    const servicioSinBase = new NavegacionService({ asignacionDeAlcance: { findMany } } as never);
    for (const rol of ['ADMIN', 'RECTOR', 'CAJA'] as const) {
      const nav = await servicioSinBase.deQuienConAlcance(usuario(rol));
      expect(nav).toEqual(servicio.deQuien(usuario(rol)));
    }
    // Un papel que entra «como» dirección tampoco se recorta.
    const como = await servicioSinBase.deQuienConAlcance(usuario('DIRECTOR', { rolReal: 'RECTOR' }));
    expect(como).toEqual(servicio.deQuien(usuario('DIRECTOR', { rolReal: 'RECTOR' })));
    expect(findMany).not.toHaveBeenCalled();
  });
});

/**
 * Bloque 5: Oferta, Planes de estudio y Citas solo en un colegio con nivel de oferta libre, con la misma regla que
 * la web (`ofertaLibre` de /auth/yo). La forma de la respuesta no cambia.
 */
describe('universidad solo donde hay oferta libre', () => {
  const UNIVERSIDAD = ['oferta', 'planes-estudio', 'citas-inscripcion'];
  const claves = (nav: { destinos: { clave: string }[] }) => nav.destinos.map((d) => d.clave);
  const conNiveles = (count: jest.Mock) =>
    new NavegacionService({ asignacionDeAlcance: { findMany: jest.fn().mockResolvedValue([]) }, nivelDeEscuela: { count } } as never);

  it('colegio solo K-12: administración no ve Oferta, Planes ni Citas, y sus capacidades se apagan', async () => {
    const count = jest.fn().mockResolvedValue(0);
    const nav = await conNiveles(count).deQuienConAlcance(usuario('ADMIN'));
    for (const c of UNIVERSIDAD) expect(claves(nav)).not.toContain(c);
    for (const c of UNIVERSIDAD) expect(nav.destacados).not.toContain(c);
    expect(nav.capacidades.puedeGestionarOferta).toBe(false);
    expect(nav.capacidades.puedeGestionarCitas).toBe(false);
    expect(claves(nav)).toContain(nav.inicio);
    expect(Object.keys(nav).sort()).toEqual(Object.keys(servicio.deQuien(usuario('ADMIN'))).sort());
    expect(count).toHaveBeenCalledWith({ where: { tenantId: 't-1', organizacion: 'OFERTA_LIBRE' } });
  });

  it('colegio con universidad: el menú queda igual que el de su rol', async () => {
    const nav = await conNiveles(jest.fn().mockResolvedValue(1)).deQuienConAlcance(usuario('ADMIN'));
    expect(nav).toEqual(servicio.deQuien(usuario('ADMIN')));
    for (const c of UNIVERSIDAD) expect(claves(nav)).toContain(c);
  });

  it('si la base no contesta, el menú no se cae: queda como el del rol', async () => {
    const nav = await conNiveles(jest.fn().mockRejectedValue(new Error('caída'))).deQuienConAlcance(usuario('ADMIN'));
    expect(nav).toEqual(servicio.deQuien(usuario('ADMIN')));
  });

  it('quien no tiene nada de universidad en su menú no hace la consulta', async () => {
    const count = jest.fn();
    for (const rol of ['TUTOR', 'ALUMNO', 'DOCENTE'] as const) await conNiveles(count).deQuienConAlcance(usuario(rol));
    expect(count).not.toHaveBeenCalled();
  });
});
