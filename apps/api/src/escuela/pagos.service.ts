import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { EstadoCargo, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BitacoraService } from '../auditoria/bitacora.service';
import { alcanceParaListar, dondeAlumno } from './alcance-direccion';
import { patronDeBusqueda } from './dominio/busqueda';
import { mensajePagoRecibido } from './mensajeria/plantilla-acceso';
import { NotificacionesService, tutoresDestino } from './notificaciones.service';
import type { UsuarioActual } from '../auth/tipos';

export type ProveedorCheckout = 'STRIPE' | 'MERCADOPAGO' | 'DEMO';

/**
 * El mismo mínimo que exige condonar. No es una coincidencia: condonar y dar
 * un cargo por pagado sin cobrarlo son el mismo acto contable —hacer
 * desaparecer una deuda de $300 sin que entre dinero— y el rastro que dejan
 * tiene que pesar lo mismo.
 */
export const MINIMO_MOTIVO = 8;

/** Quién puede hacer desaparecer una deuda: condonar y simular, la misma lista. */
const ROLES_QUE_CANCELAN_DEUDA = ['ADMIN', 'DIRECTOR', 'SUPER_ADMIN'];

/**
 * Ventana de la firma de Stripe. Sin esto, una firma válida capturada una vez
 * sirve para siempre: el mismo aviso reenviado dentro de un año vuelve a pasar
 * la verificación. Stripe lo documenta como paso obligatorio, no opcional.
 */
const TOLERANCIA_FIRMA_SEGUNDOS = 300;

/** El `where` de los cargos que ve quien pregunta: su plantel y, si aplica, sus hijos o su nivel o carrera. */
type AlcanceDeCargos = {
  tenantId: string;
  alumnoId?: { in: string[] };
  alumno?: Prisma.AlumnoWhereInput;
};

@Injectable()
export class PagosService {
  private readonly logger = new Logger(PagosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly bitacora: BitacoraService,
    @Optional() private readonly notificaciones?: NotificacionesService,
  ) {}

  private stripeKey(): string {
    return (this.config.get<string>('STRIPE_SECRET_KEY') ?? '').trim();
  }

  private stripeWebhookSecret(): string {
    return (this.config.get<string>('STRIPE_WEBHOOK_SECRET') ?? '').trim();
  }

  private mpToken(): string {
    return (this.config.get<string>('MERCADOPAGO_ACCESS_TOKEN') ?? '').trim();
  }

  private mpWebhookSecret(): string {
    return (this.config.get<string>('MERCADOPAGO_WEBHOOK_SECRET') ?? '').trim();
  }

  /** Evita colgar workers si Stripe/MP no responden. */
  private timeoutPasarelaMs(): number {
    return Number(this.config.get('PASARELA_TIMEOUT_MS', 15_000)) || 15_000;
  }

  private fetchPasarela(url: string, init: RequestInit): Promise<Response> {
    return fetch(url, { ...init, signal: AbortSignal.timeout(this.timeoutPasarelaMs()) });
  }

  private webBase(): string {
    const port = this.config.get<string>('WEB_PORT') ?? '3000';
    return (this.config.get<string>('PUBLIC_WEB_URL') ?? `http://localhost:${port}`).replace(
      /\/$/,
      '',
    );
  }

  private enProduccion(): boolean {
    return (this.config.get<string>('NODE_ENV') ?? '').trim().toLowerCase() === 'production';
  }

  /** Interruptor explícito. Vacío = apagado: la omisión nunca enciende nada. */
  private simulacionHabilitada(): boolean {
    const v = (this.config.get<string>('PAGOS_SIMULACION') ?? '').trim().toLowerCase();
    return v === '1' || v === 'true' || v === 'si' || v === 'sí';
  }

  /** ¿El colegio tiene con qué cobrar de verdad por esta pasarela? */
  private hayPasarela(proveedor: ProveedorCheckout): boolean {
    if (proveedor === 'STRIPE') return this.stripeKey().length > 0;
    if (proveedor === 'MERCADOPAGO') return this.mpToken().length > 0;
    return true;
  }

  /**
   * LA SIMULACIÓN ES UNA DECISIÓN, NO UN ACCIDENTE DE CONFIGURACIÓN.
   *
   * Aquí vivía `resolverProveedorEfectivo`, que sustituía STRIPE por DEMO
   * cuando faltaba la llave. Esa línea convertía la CARENCIA de configuración
   * en la orden «da el cargo por pagado»: un colegio recién instalado —el
   * estado de todos al principio— saldaba cargos de verdad sin cobrarlos, y en
   * la base el resultado era indistinguible de un pago real. Para la familia
   * ya estaba cortado; para el personal seguía vivo, y comprobado en vivo: un
   * ADMIN pidiendo STRIPE recibía 201 y el cargo de $300 pasaba a PAGADO.
   *
   * Se sustituye por tres candados, en este orden, porque cada uno tapa un
   * fallo distinto del anterior:
   *
   *  1. **No hay degradación silenciosa.** Pedir una pasarela sin credenciales
   *     es 503 para todo el mundo. Si pides cobrar, o se cobra o falla; nunca
   *     se convierte solo en «pagado». Simular hay que pedirlo por su nombre.
   *  2. **`PAGOS_SIMULACION` la enciende.** Apagado por omisión, que es lo
   *     contrario de hoy: hoy la simulación aparece cuando falta configuración
   *     y mañana solo aparece cuando alguien la escribió a propósito. Sí,
   *     rompe el atajo de piloto hasta que alguien ponga la variable — ese es
   *     justo el punto: el piloto sigue existiendo, pero como decisión firmada.
   *  3. **En producción no existe, ni con la variable puesta.** Un despliegue
   *     a medias no puede activarla por descuido, y el precedente ya está en
   *     `auth.service.ts`, que aborta el arranque si el JWT_SECRET es el de
   *     ejemplo. La variable protege del olvido; esto protege del error.
   *
   * Y para que quede rastro, no solo permiso: motivo obligatorio como en
   * condonar (el rol también es el mismo — un OPERADOR de caseta no puede
   * borrar una deuda de $300), entrada propia en la bitácora con quién y por
   * qué, y `PagoIntento.proveedor = 'DEMO'` en la fila, que es lo que permite
   * distinguir después un cobro simulado de uno real.
   *
   * @returns el motivo ya recortado, para no volver a limpiarlo.
   */
  private assertSimulacionPermitida(actor: UsuarioActual, motivo: string): string {
    if (actor.rol === 'TUTOR') {
      throw new ForbiddenException('Esa forma de pago no está disponible para familias');
    }
    if (!ROLES_QUE_CANCELAN_DEUDA.includes(actor.rol)) {
      throw new ForbiddenException(
        'Solo ADMIN o DIRECTOR pueden dar un cargo por pagado sin cobrarlo',
      );
    }
    if (this.enProduccion()) {
      throw new ForbiddenException(
        'La simulación de pagos no existe en producción. Cobra por la pasarela, o condona el cargo con su motivo.',
      );
    }
    if (!this.simulacionHabilitada()) {
      throw new ForbiddenException(
        'La simulación de pagos está apagada en este servidor. Se enciende a propósito con PAGOS_SIMULACION=1, nunca por descuido.',
      );
    }
    const limpio = (motivo ?? '').trim();
    if (limpio.length < MINIMO_MOTIVO) {
      throw new BadRequestException(
        `Dar un cargo por pagado sin cobrarlo exige un motivo de al menos ${MINIMO_MOTIVO} caracteres`,
      );
    }
    return limpio;
  }

  private async tutorIdEfectivo(actor: UsuarioActual): Promise<string | null> {
    if (actor.tutorId) return actor.tutorId;
    const u = await this.prisma.usuario.findUnique({
      where: { id: actor.id },
      select: { tutorId: true },
    });
    return u?.tutorId ?? null;
  }

  private async assertPuedeCheckout(
    actor: UsuarioActual,
    cargo: {
      tenantId: string;
      estado: string;
      quienPaga: string;
      alumnoId: string;
    },
  ) {
    // Vencer no borra la deuda: un cargo VENCIDO también se puede pagar
    // (el webhook ya lo saldaba; el checkout lo negaba).
    if (cargo.estado !== 'PENDIENTE' && cargo.estado !== 'VENCIDO') {
      throw new BadRequestException('El cargo no está pendiente de pago');
    }
    if (actor.rol === 'TUTOR') {
      if (cargo.quienPaga !== 'FAMILIA') {
        throw new ForbiddenException('Solo puedes pagar cargos a cargo de la familia');
      }
      const tutorId = await this.tutorIdEfectivo(actor);
      if (!tutorId) throw new ForbiddenException('Tu cuenta no está ligada a un tutor');
      const relacion = await this.prisma.relacionTutorAlumno.findUnique({
        where: { tutorId_alumnoId: { tutorId, alumnoId: cargo.alumnoId } },
      });
      if (!relacion) {
        throw new ForbiddenException('No puedes pagar cargos de este alumno');
      }
      return;
    }
    const staff = ['ADMIN', 'DIRECTOR', 'SUPER_ADMIN', 'OPERADOR'];
    if (!staff.includes(actor.rol)) {
      throw new ForbiddenException('No puedes iniciar un pago');
    }
  }

  /**
   * El alcance del que pregunta. Un TUTOR solo ve los cargos de sus hijos; una dirección con nivel o carrera,
   * solo los de los alumnos de ese recorte (Adam, 05-12-2026: en Cobranza ve únicamente los adeudos y la
   * morosidad de su nivel o carrera, en lectura); todo lo demás, el plantel entero. `null` = no ve nada. Una
   * dirección sin asignación recibe el 403 que dice a quién pedirla.
   */
  private async alcanceDeCargos(
    tenantId: string,
    actor: UsuarioActual,
  ): Promise<AlcanceDeCargos | null> {
    const where: AlcanceDeCargos = { tenantId };
    if (actor.rol === 'TUTOR') {
      const tutorId = await this.tutorIdEfectivo(actor);
      if (!tutorId) return null;
      const relaciones = await this.prisma.relacionTutorAlumno.findMany({
        where: { tutorId },
        select: { alumnoId: true },
      });
      where.alumnoId = { in: relaciones.map((r) => r.alumnoId) };
    } else {
      const direccion = await alcanceParaListar(this.prisma, tenantId, actor);
      if (direccion.tipo !== 'TODO') where.alumno = dondeAlumno(direccion);
    }
    return where;
  }

  /**
   * Un cargo PAGADO por simulación es, en la fila, idéntico a uno cobrado de
   * verdad: mismo estado, misma fecha. Lo único que los distingue es el
   * intento que lo saldó, y por eso el intento se lee y se expone aquí en vez
   * de dejar que cada pantalla lo deduzca por su cuenta —o no lo deduzca—.
   *
   * Ese pendiente está cerrado: **`CargoPlataforma.pagoSimulado` ya existe** y
   * es la respuesta buena, porque es un hecho de la fila y no una inferencia.
   * La deducción por el intento se conserva **solo como respaldo** para los
   * cargos que se saldaron antes de que la columna existiera: en esas filas la
   * bandera es `false` y el único rastro sigue siendo el `PagoIntento` DEMO.
   * Cuando no queden cargos de aquella época, esta segunda mitad sobra.
   */
  private esSimulado(cargo: {
    estado: string;
    pagoSimulado?: boolean;
    intentos: Array<{ proveedor: string; estado: string }>;
  }): boolean {
    if (cargo.pagoSimulado) return true;
    return (
      cargo.estado === 'PAGADO' &&
      cargo.intentos.some((i) => i.proveedor === 'DEMO' && i.estado === 'PAGADO')
    );
  }

  /**
   * Totales del alcance COMPLETO, a propósito ignorando el filtro por estado.
   *
   * Es lo que necesita la pantalla: «cobrado / por cobrar / condonado» no debe
   * moverse cuando el usuario filtra la tabla por «vencidos». Hoy la web los
   * suma en el navegador sobre los 201 cargos enteros; en cuanto se pagine,
   * esa suma pasa a ser la de una página y miente sin avisar.
   */
  private async totalesDeCargos(where: AlcanceDeCargos) {
    const [grupos, simulados] = await Promise.all([
      this.prisma.cargoPlataforma.groupBy({
        by: ['estado'],
        where,
        _count: { _all: true },
        _sum: { montoCentavos: true },
      }),
      /* Cuánto de lo «cobrado» no cobró nada. Sin esto, un colegio que pilotó
         con simulación no tiene forma de saber cuánto dinero no existe.

         El `OR` no es redundancia: tiene que decidir **igual que `esSimulado`**
         o la tabla y el indicador se contradicen. `pagoSimulado` es la verdad
         desde que existe la columna; el intento DEMO es el único rastro de los
         cargos que se saldaron antes de que existiera. Si aquí faltara una de
         las dos mitades, habría filas marcadas «pagado sin cobro» que no
         suman en el total, que es la peor clase de descuadre: el que solo se
         nota contando a mano. */
      this.prisma.cargoPlataforma.aggregate({
        where: {
          ...where,
          estado: 'PAGADO',
          OR: [
            { pagoSimulado: true },
            { intentos: { some: { proveedor: 'DEMO', estado: 'PAGADO' } } },
          ],
        },
        _count: { _all: true },
        _sum: { montoCentavos: true },
      }),
    ]);

    const porEstado: Record<string, { cargos: number; centavos: number }> = {};
    for (const g of grupos) {
      porEstado[g.estado] = { cargos: g._count._all, centavos: g._sum.montoCentavos ?? 0 };
    }
    const de = (e: string) => porEstado[e] ?? { cargos: 0, centavos: 0 };

    return {
      cargos: grupos.reduce((s, g) => s + g._count._all, 0),
      emitidoCentavos: grupos.reduce((s, g) => s + (g._sum.montoCentavos ?? 0), 0),
      cobradoCentavos: de('PAGADO').centavos,
      // Vencido sigue siendo dinero por cobrar: la deuda no se borra al vencer.
      porCobrarCentavos: de('PENDIENTE').centavos + de('VENCIDO').centavos,
      condonadoCentavos: de('CONDONADO').centavos,
      /** De lo «cobrado», lo que en realidad nadie pagó. */
      simuladoCentavos: simulados._sum.montoCentavos ?? 0,
      simuladoCargos: simulados._count._all,
      porEstado,
    };
  }

  /**
   * GET /cobranza/cargos — compatible hacia atrás por contrato.
   *
   * Sin `pagina` ni `porPagina` devuelve el arreglo completo, exactamente como
   * hasta hoy (201 cargos en la base sembrada), porque la web los consume
   * enteros y los suma en el navegador. Con cualquiera de los dos devuelve el
   * sobre `{ total, pagina, porPagina, lista }`: quien pagina PIERDE la
   * colección y necesita que el servidor le diga los agregados, o pinta cifras
   * falsas.
   *
   * El sobre es DELIBERADAMENTE el mismo dialecto que `dto/paginacion.dto.ts`
   * y `BitacoraService.consultar` —mismos nombres, mismo tope de 500, misma
   * regla de cuándo aparece—: dos formas de paginar en la misma API le cuestan
   * un día a quien escribe el cliente. Cobranza añade dos campos y no cambia
   * ninguno: `paginas` y `totales`, que es dinero y solo aquí hace falta.
   *
   * `estado` filtra en las dos formas; los totales no lo aplican (ver arriba).
   */
  /**
   * Los alumnos cuyo nombre o familia casan con lo tecleado, **sin que los
   * acentos estorben**.
   *
   * Esto era `contains` + `mode: 'insensitive'`, que en Postgres ignora
   * mayúsculas y **no** acentos. Medido en el padrón sembrado: `?q=martinez`
   * devolvía 0 y `?q=Martínez` devolvía 20, con 165 de 202 alumnos llevando
   * acento o eñe. Es decir, el buscador de cobranza fallaba para el 82 % de
   * las familias — y nadie teclea tildes en un cuadro de búsqueda.
   *
   * Va en consulta cruda porque Prisma no sabe plegar acentos. El resto del
   * filtro —estado, ciclo, alcance del tutor— lo sigue armando Prisma con los
   * identificadores que salen de aquí. Ver `dominio/busqueda.ts`.
   */
  private async alumnosQueCasan(tenantId: string, q: string): Promise<string[]> {
    const patron = patronDeBusqueda(q);
    const filas = await this.prisma.$queryRaw<Array<{ id: string }>>`
      select a."id"
        from "Alumno" a
        join "Persona" p on p."id" = a."personaId"
        left join "Familia" f on f."id" = a."familiaId"
       where a."tenantId" = ${tenantId}
         and (
              translate(lower(p."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
           or translate(lower(f."nombre"), 'áéíóúüñ', 'aeiouun') like ${patron} escape '\'
         )
    `;
    return filas.map((f) => f.id);
  }

  async listarCargos(
    tenantId: string,
    actor: UsuarioActual,
    opciones: {
      pagina?: number;
      porPagina?: number;
      estado?: string;
      cicloId?: string;
      q?: string;
    } = {},
  ) {
    const alcance = await this.alcanceDeCargos(tenantId, actor);
    const pagina = Math.max(Math.trunc(opciones.pagina ?? 1) || 1, 1);
    const porPagina = Math.min(Math.max(Math.trunc(opciones.porPagina ?? 50) || 50, 1), 500);
    const pide = opciones.pagina !== undefined || opciones.porPagina !== undefined;
    const q = opciones.q?.trim();

    if (!alcance) {
      return pide
        ? {
            total: 0,
            pagina,
            porPagina,
            lista: [],
            paginas: 0,
            totales: {
              cargos: 0,
              emitidoCentavos: 0,
              cobradoCentavos: 0,
              porCobrarCentavos: 0,
              condonadoCentavos: 0,
              simuladoCentavos: 0,
              simuladoCargos: 0,
              porEstado: {},
            },
          }
        : [];
    }

    const where: Prisma.CargoPlataformaWhereInput = {
      ...alcance,
      ...(opciones.estado ? { estado: opciones.estado as EstadoCargo } : {}),
      ...(opciones.cicloId ? { cicloId: opciones.cicloId } : {}),
      // Dentro de `AND`, no al mismo nivel: `alcance` ya trae `alumnoId` para
      // un TUTOR —sus hijos y nadie más— y esparcirlo aquí lo SUSTITUIRÍA. Un
      // papá buscando un apellido vería los cargos de todo el colegio. Los dos
      // filtros tienen que sumarse, no reemplazarse.
      ...(q ? { AND: [{ alumnoId: { in: await this.alumnosQueCasan(tenantId, q) } }] } : {}),
    };
    // Una dirección recortada lee adeudos y nada más: ni los intentos de pago (enlaces y referencias de la pasarela).
    const soloLectura = alcance.alumno !== undefined;
    const filaDeLista = <C extends { intentos: unknown[] } & Parameters<PagosService['esSimulado']>[0]>(c: C) => ({
      ...c,
      ...(soloLectura ? { intentos: [] } : {}),
      simulado: this.esSimulado(c),
    });
    const consulta = {
      where,
      include: {
        alumno: {
          include: {
            // Solo el nombre: caja ve los cargos y no el estado del rostro del menor (decisión b, 05-12-2026).
            persona: { select: { nombre: true } },
            familia: { select: { id: true, nombre: true } },
          },
        },
        ciclo: true,
        intentos: { orderBy: { creadoEn: 'desc' as const }, take: 3 },
      },
      orderBy: { creadoEn: 'desc' as const },
    };

    if (!pide) {
      const cargos = await this.prisma.cargoPlataforma.findMany(consulta);
      return cargos.map(filaDeLista);
    }

    // Totales del alcance (sin q/estado/ciclo de la tabla): KPIs del plantel.
    const [cargos, total, totales] = await Promise.all([
      this.prisma.cargoPlataforma.findMany({
        ...consulta,
        skip: (pagina - 1) * porPagina,
        take: porPagina,
      }),
      this.prisma.cargoPlataforma.count({ where }),
      this.totalesDeCargos(alcance),
    ]);

    return {
      total,
      pagina,
      porPagina,
      lista: cargos.map(filaDeLista),
      paginas: Math.ceil(total / porPagina),
      totales,
    };
  }

  /**
   * La cuota de acceso de los hijos de este tutor, para la app: solo la que le toca a la familia, y con qué
   * pasarelas se puede pagar aquí. Sin pasarelas la app lo dice en vez de ofrecer un botón que contesta 503.
   */
  async cuotaDeLaFamilia(tenantId: string, actor: UsuarioActual) {
    const mediosEnLinea = (['STRIPE', 'MERCADOPAGO'] as const).filter((p) => this.hayPasarela(p));
    const alcance = await this.alcanceDeCargos(tenantId, actor);
    if (!alcance) return { cargos: [], mediosEnLinea };
    const cargos = await this.prisma.cargoPlataforma.findMany({
      where: { ...alcance, quienPaga: 'FAMILIA', estado: { in: ['PENDIENTE', 'VENCIDO', 'PAGADO'] } },
      select: {
        id: true,
        alumnoId: true,
        estado: true,
        montoCentavos: true,
        moneda: true,
        pagadoEn: true,
        alumno: { select: { persona: { select: { nombre: true } } } },
        ciclo: { select: { nombre: true } },
      },
      orderBy: { creadoEn: 'desc' },
    });
    return {
      cargos: cargos.map(({ alumno, ciclo, ...c }) => ({
        ...c,
        alumno: alumno.persona?.nombre ?? null,
        descripcion: `Cuota de acceso ${ciclo?.nombre ?? ''}`.trim(),
      })),
      mediosEnLinea,
    };
  }

  /**
   * Cómo quedó el pago de una cuota al volver de la pasarela. Si el aviso todavía no llega se le pregunta a ella,
   * por el mismo camino que la conciliación: la familia no espera las tres horas del repaso automático.
   */
  async estadoDeCuota(tenantId: string, cargoId: string, actor: UsuarioActual) {
    const alcance = await this.alcanceDeCargos(tenantId, actor);
    const leer = () =>
      this.prisma.cargoPlataforma.findFirst({
        where: { AND: [alcance ?? {}, { id: cargoId, tenantId, quienPaga: 'FAMILIA' }] },
        select: {
          estado: true,
          intentos: {
            orderBy: { creadoEn: 'desc' },
            take: 1,
            select: { id: true, proveedor: true, idExterno: true, estado: true },
          },
        },
      });
    let cargo = alcance ? await leer() : null;
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    const intento = cargo.intentos[0];
    if (cargo.estado !== 'PAGADO' && intento?.estado === 'PENDIENTE' && intento.idExterno) {
      await this.conciliarUno(intento, tenantId, { revisados: 0, aplicados: 0, sinPago: 0, errores: 0 });
      cargo = (await leer()) ?? cargo;
    }
    const estado =
      cargo.estado === 'PAGADO' || cargo.estado === 'CONDONADO'
        ? 'PAGADO'
        : (cargo.intentos[0]?.estado ?? 'CANCELADO');
    return { cargoId, estado };
  }

  /** A dónde regresa la pasarela. Quien paga desde la app no tiene sesión en el navegador: `/pago-listo` no la pide. */
  private vuelta(cargoId: string, pago: 'ok' | 'cancel' | 'fail' | 'pending', origen?: string): string {
    return origen === 'APP'
      ? `${this.webBase()}/pago-listo?pago=${pago}`
      : `${this.webBase()}/cobranza?pago=${pago}&cargo=${cargoId}`;
  }

  async checkout(
    tenantId: string,
    cargoId: string,
    proveedorSolicitado: ProveedorCheckout,
    actor: UsuarioActual,
    motivo = '',
    origen?: string,
  ) {
    const cargo = await this.prisma.cargoPlataforma.findFirst({
      where: { id: cargoId, tenantId },
      include: { alumno: { include: { persona: { select: { nombre: true } } } } },
    });
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    await this.assertPuedeCheckout(actor, cargo);

    /**
     * Simular hay que pedirlo por su nombre, y entonces se juzga con
     * `assertSimulacionPermitida`: rol, entorno, interruptor y motivo.
     * Para un TUTOR eso es siempre 403, que es la mitad del agujero que se
     * cerró probando la API en vivo (la otra mitad, la caída silenciosa a
     * DEMO, ya no existe para nadie).
     */
    if (proveedorSolicitado === 'DEMO') {
      const razon = this.assertSimulacionPermitida(actor, motivo);
      return this.checkoutDemo(tenantId, cargo, actor, razon);
    }

    /**
     * Pedir cobrar sin credenciales ya no se convierte en «pagado»: falla.
     * Dos mensajes porque son dos lectores: la familia necesita saber qué
     * hacer (ir a administración); el personal, qué falta (la pasarela).
     */
    if (!this.hayPasarela(proveedorSolicitado)) {
      throw new ServiceUnavailableException(
        actor.rol === 'TUTOR'
          ? 'El colegio todavía no tiene activado el cobro en línea. Paga en administración del plantel y ellos lo registran.'
          : `El colegio no tiene configurada la pasarela ${proveedorSolicitado}. Conéctala antes de cobrar: el cargo se queda pendiente a propósito.`,
      );
    }

    if (proveedorSolicitado === 'STRIPE') {
      return this.checkoutStripe(tenantId, cargo, origen);
    }
    return this.checkoutMercadoPago(tenantId, cargo, origen);
  }

  /**
   * Marcar PAGADO sin cobrar. Deja tres rastros, no uno:
   *  · la fila `PagoIntento` con `proveedor = 'DEMO'`, que es lo que después
   *    permite separar lo simulado de lo cobrado (`esSimulado`);
   *  · una entrada propia en la bitácora con quién, qué cargo, cuánto y por
   *    qué — el equivalente de `condonadoPorId`/`motivoCondonacion`, que aquí
   *    no existen como columnas;
   *  · el aviso en la respuesta, para que ninguna pantalla lo confunda.
   */
  private async checkoutDemo(
    tenantId: string,
    cargo: { id: string; montoCentavos: number; moneda: string },
    actor: UsuarioActual,
    motivo: string,
  ) {
    const idempotencyKey = `demo:${cargo.id}`;
    const existente = await this.prisma.pagoIntento.findUnique({
      where: { idempotencyKey },
    });
    if (existente) {
      const actualizado = await this.prisma.cargoPlataforma.update({
        where: { id: cargo.id },
        data: {
          estado: 'PAGADO',
          pagadoEn: new Date(),
          // El reintento vuelve a sellar el cargo: si la fila se saldó antes
          // de que existieran estos campos, esta es la ocasión de marcarla.
          pagoSimulado: true,
          motivoPago: motivo,
          registradoPorId: actor.id,
        },
      });
      if (existente.estado !== 'PAGADO') {
        await this.prisma.pagoIntento.update({
          where: { id: existente.id },
          data: { estado: 'PAGADO' },
        });
      }
      await this.registrarSimulacion(tenantId, cargo, actor, motivo, true);
      return {
        modo: 'DEMO' as const,
        proveedor: 'DEMO' as const,
        simulado: true as const,
        intento: { ...existente, estado: 'PAGADO' },
        cargo: actualizado,
        mensaje: 'Pago DEMO idempotente: cargo ya marcado PAGADO',
        advertencia: 'No entró dinero. El cargo figura pagado por simulación.',
      };
    }

    const [intento, cargoPagado] = await this.prisma.$transaction([
      this.prisma.pagoIntento.create({
        data: {
          tenantId,
          cargoId: cargo.id,
          proveedor: 'DEMO',
          estado: 'PAGADO',
          idempotencyKey,
          idExterno: `demo-${cargo.id}`,
        },
      }),
      this.prisma.cargoPlataforma.update({
        where: { id: cargo.id },
        data: {
          estado: 'PAGADO',
          pagadoEn: new Date(),
          /* El hecho vive en la fila, no en una deducción.
             Antes esto había que averiguarlo uniendo con `PagoIntento` y
             buscando uno con proveedor DEMO: en la tabla de cargos, $300
             simulados y $300 cobrados de verdad eran indistinguibles. Los
             tres campos son el espejo de los de condonación porque son el
             mismo acto contable visto desde otro lado. */
          pagoSimulado: true,
          motivoPago: motivo,
          registradoPorId: actor.id,
        },
      }),
    ]);

    await this.registrarSimulacion(tenantId, cargo, actor, motivo, false);

    return {
      modo: 'DEMO' as const,
      proveedor: 'DEMO' as const,
      simulado: true as const,
      intento,
      cargo: cargoPagado,
      mensaje: 'Pago DEMO: cargo marcado PAGADO sin pasarela',
      advertencia: 'No entró dinero. El cargo figura pagado por simulación.',
    };
  }

  private async registrarSimulacion(
    tenantId: string,
    cargo: { id: string; montoCentavos: number; moneda: string },
    actor: UsuarioActual,
    motivo: string,
    repetido: boolean,
  ) {
    this.logger.warn(
      `SIMULACIÓN: ${actor.email} dio por pagado el cargo ${cargo.id} (${cargo.montoCentavos / 100} ${cargo.moneda}) sin cobrar. Motivo: ${motivo}`,
    );
    await this.bitacora.registrar({
      usuario: actor,
      tenantId: actor.tenantId ?? tenantId,
      accion: 'cobranza.pago-simulado',
      metodo: 'POST',
      ruta: `/api/tenants/${tenantId}/cobranza/cargos/${cargo.id}/checkout`,
      exito: true,
      codigo: 201,
      duracionMs: 0,
      detalle: {
        cargoId: cargo.id,
        montoCentavos: cargo.montoCentavos,
        moneda: cargo.moneda,
        motivo,
        repetido,
        advertencia: 'Cargo dado por pagado sin que entrara dinero.',
      },
    });
  }

  private async checkoutStripe(
    tenantId: string,
    cargo: {
      id: string;
      montoCentavos: number;
      moneda: string;
      alumno: { persona: { nombre: string } | null };
    },
    origen?: string,
  ) {
    const key = this.stripeKey();
    // Defensa en profundidad: `checkout` ya lo comprobó. Lo que cambió es el
    // desenlace — antes esto caía a DEMO y saldaba el cargo; ahora falla, que
    // es lo único honesto cuando no hay con qué cobrar.
    if (!key) {
      throw new ServiceUnavailableException('El colegio no tiene configurada la pasarela STRIPE');
    }

    const abierta = await this.sesionAbierta(cargo.id, 'STRIPE');
    if (abierta) {
      return {
        modo: 'STRIPE' as const,
        proveedor: 'STRIPE' as const,
        intento: abierta,
        checkoutUrl: abierta.checkoutUrl as string,
        mensaje: 'Sesión Stripe Checkout abierta (se reutiliza)',
      };
    }
    await this.cerrarSesionesViejas(cargo.id);
    // Una llave por intento: con `stripe:{cargo}` una sesión vencida no se
    // podía reintentar en 24 h (Stripe devuelve la respuesta guardada).
    const idempotencyKey = `stripe:${cargo.id}:${randomBytes(6).toString('hex')}`;
    const intento = await this.crearIntentoUnico(tenantId, cargo.id, 'STRIPE', idempotencyKey);
    const expiraEn = new Date(Date.now() + 60 * 60_000);

    const body = new URLSearchParams();
    body.set('mode', 'payment');
    body.set('success_url', this.vuelta(cargo.id, 'ok', origen));
    body.set('cancel_url', this.vuelta(cargo.id, 'cancel', origen));
    body.set('client_reference_id', intento.id);
    body.set('metadata[cargoId]', cargo.id);
    body.set('metadata[intentoId]', intento.id);
    body.set('metadata[tenantId]', tenantId);
    body.set('line_items[0][price_data][currency]', cargo.moneda.toLowerCase());
    body.set('line_items[0][price_data][unit_amount]', String(cargo.montoCentavos));
    body.set(
      'line_items[0][price_data][product_data][name]',
      `QuillSlate — ${cargo.alumno.persona?.nombre ?? cargo.id}`,
    );
    body.set('line_items[0][quantity]', '1');
    body.set('expires_at', String(Math.floor(expiraEn.getTime() / 1000)));

    const res = await this.fetchPasarela('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': idempotencyKey,
      },
      body,
    });
    const data = (await res.json()) as {
      id?: string;
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.id || !data.url) {
      await this.prisma.pagoIntento.update({
        where: { id: intento.id },
        data: { estado: 'FALLIDO' },
      });
      throw new BadRequestException(data.error?.message ?? 'Stripe rechazó la sesión de checkout');
    }

    const actualizado = await this.prisma.pagoIntento.update({
      where: { id: intento.id },
      data: { idExterno: data.id, checkoutUrl: data.url, expiraEn },
    });

    return {
      modo: 'STRIPE' as const,
      proveedor: 'STRIPE' as const,
      intento: actualizado,
      checkoutUrl: data.url,
      mensaje: 'Sesión Stripe Checkout creada',
    };
  }

  private async checkoutMercadoPago(
    tenantId: string,
    cargo: {
      id: string;
      montoCentavos: number;
      moneda: string;
      alumno: { persona: { nombre: string } | null };
    },
    origen?: string,
  ) {
    const token = this.mpToken();
    if (!token) {
      throw new ServiceUnavailableException(
        'El colegio no tiene configurada la pasarela MERCADOPAGO',
      );
    }

    const abierta = await this.sesionAbierta(cargo.id, 'MERCADOPAGO');
    if (abierta) {
      return {
        modo: 'MERCADOPAGO' as const,
        proveedor: 'MERCADOPAGO' as const,
        intento: abierta,
        checkoutUrl: abierta.checkoutUrl as string,
        mensaje: 'Preferencia Mercado Pago abierta (se reutiliza)',
      };
    }
    await this.cerrarSesionesViejas(cargo.id);
    const idempotencyKey = `mp:${cargo.id}:${randomBytes(6).toString('hex')}`;
    const intento = await this.crearIntentoUnico(tenantId, cargo.id, 'MERCADOPAGO', idempotencyKey);
    const expiraEn = new Date(Date.now() + 24 * 60 * 60_000);
    const apiPublica = (this.config.get<string>('PUBLIC_API_URL') ?? '').replace(/\/+$/, '');

    const payload = {
      external_reference: intento.id,
      metadata: { cargoId: cargo.id, intentoId: intento.id, tenantId },
      items: [
        {
          title: `QuillSlate — ${cargo.alumno.persona?.nombre ?? cargo.id}`,
          quantity: 1,
          currency_id: cargo.moneda,
          unit_price: cargo.montoCentavos / 100,
        },
      ],
      back_urls: {
        success: this.vuelta(cargo.id, 'ok', origen),
        failure: this.vuelta(cargo.id, 'fail', origen),
        pending: this.vuelta(cargo.id, 'pending', origen),
      },
      auto_return: 'approved',
      // Sin esto había que dar de alta el webhook a mano en el panel de MP.
      notification_url: apiPublica ? `${apiPublica}/api/webhooks/pagos/mercadopago` : undefined,
      expires: true,
      expiration_date_to: expiraEn.toISOString(),
    };

    const res = await this.fetchPasarela('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      id?: string;
      init_point?: string;
      sandbox_init_point?: string;
      message?: string;
    };
    if (!res.ok || !data.id) {
      await this.prisma.pagoIntento.update({
        where: { id: intento.id },
        data: { estado: 'FALLIDO' },
      });
      throw new BadRequestException(data.message ?? 'Mercado Pago rechazó la preferencia');
    }

    const checkoutUrl = data.init_point ?? data.sandbox_init_point ?? null;
    const actualizado = await this.prisma.pagoIntento.update({
      where: { id: intento.id },
      data: { idExterno: String(data.id), checkoutUrl, expiraEn },
    });

    return {
      modo: 'MERCADOPAGO' as const,
      proveedor: 'MERCADOPAGO' as const,
      intento: actualizado,
      checkoutUrl: data.init_point ?? data.sandbox_init_point,
      mensaje: 'Preferencia Mercado Pago creada',
    };
  }

  /** Una sesión de la pasarela que sigue abierta (con al menos 5 minutos por delante). */
  private async sesionAbierta(cargoId: string, proveedor: 'STRIPE' | 'MERCADOPAGO') {
    return this.prisma.pagoIntento.findFirst({
      where: {
        cargoId,
        proveedor,
        estado: 'PENDIENTE',
        checkoutUrl: { not: null },
        expiraEn: { gt: new Date(Date.now() + 5 * 60_000) },
      },
      orderBy: { creadoEn: 'desc' },
    });
  }

  /**
   * Crea el intento abierto del cargo. El índice único parcial (un solo
   * intento CREADO o PENDIENTE por cargo) hace que dos «Pagar» a la vez no
   * abran dos sesiones cobrables: el segundo recibe 409.
   */
  private async crearIntentoUnico(
    tenantId: string,
    cargoId: string,
    proveedor: 'STRIPE' | 'MERCADOPAGO',
    idempotencyKey: string,
  ) {
    try {
      return await this.prisma.pagoIntento.create({
        data: { tenantId, cargoId, proveedor, estado: 'PENDIENTE', idempotencyKey },
      });
    } catch (e) {
      if ((e as { code?: string })?.code === 'P2002') {
        throw new ConflictException(
          'Ya se está abriendo un pago de este cargo. Espera unos segundos.',
        );
      }
      throw e;
    }
  }

  /**
   * Antes de abrir una sesión nueva cierra TODAS las abiertas del cargo, de
   * cualquier pasarela, para que no queden dos enlaces cobrables. Solo marca
   * CANCELADO lo que la pasarela confirmó cerrado; si una ya se pagó, aplica
   * el pago; si hay un pago en curso (vale de OXXO), no abre otra.
   */
  private async cerrarSesionesViejas(cargoId: string, ahora = new Date()) {
    const viejas = await this.prisma.pagoIntento.findMany({
      where: { cargoId, estado: { in: ['CREADO', 'PENDIENTE'] } },
      select: { id: true, idExterno: true, proveedor: true, creadoEn: true, tenantId: true },
    });
    for (const v of viejas) {
      if (!v.idExterno) {
        // Otra petición la está abriendo ahora mismo: no se le pisa.
        if (ahora.getTime() - v.creadoEn.getTime() < 60_000) {
          throw new ConflictException(
            'Ya se está abriendo un pago de este cargo. Espera unos segundos.',
          );
        }
      } else if (v.proveedor === 'STRIPE') {
        await this.cerrarSesionStripe(v.id, v.idExterno, v.tenantId);
      } else if (v.proveedor === 'MERCADOPAGO') {
        await this.cerrarPreferenciaMp(v.id, v.idExterno, v.tenantId);
      }
      await this.prisma.pagoIntento.updateMany({
        where: { id: v.id, estado: { in: ['CREADO', 'PENDIENTE'] } },
        data: { estado: 'CANCELADO' },
      });
    }
  }

  private async cerrarSesionStripe(intentoId: string, sesionId: string, tenantId: string) {
    const key = this.stripeKey();
    if (!key)
      throw new ServiceUnavailableException('Sin llave de Stripe para cerrar la sesión anterior.');
    const exp = await this.fetchPasarela(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sesionId)}/expire`,
      { method: 'POST', headers: { Authorization: `Bearer ${key}` } },
    );
    if (exp.ok) return;
    // No se pudo expirar: ¿por qué? Se pregunta antes de abrir otra.
    const res = await this.fetchPasarela(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sesionId)}`,
      { headers: { Authorization: `Bearer ${key}` } },
    );
    const ses = (await res.json().catch(() => ({}))) as {
      status?: string;
      payment_status?: string;
      amount_total?: number;
      currency?: string;
      id?: string;
    };
    if (!res.ok) throw new ServiceUnavailableException('Stripe no respondió; intenta de nuevo.');
    if (ses.payment_status === 'paid') {
      await this.aplicarPagoConfirmado(intentoId, {
        canal: 'pagoswebhook.stripe',
        montoCentavos: ses.amount_total,
        moneda: ses.currency,
        referencia: ses.id,
        tenantId,
      });
      throw new ConflictException('Este cargo ya se pagó. Recarga la página.');
    }
    if (ses.status === 'expired') return;
    // complete + unpaid = vale de OXXO o transferencia en camino.
    throw new ConflictException(
      'Hay un pago en proceso para este cargo (por ejemplo un vale de OXXO). Espera a que se acredite o venza.',
    );
  }

  private async cerrarPreferenciaMp(intentoId: string, preferenciaId: string, tenantId: string) {
    const token = this.mpToken();
    if (!token)
      throw new ServiceUnavailableException(
        'Sin token de Mercado Pago para cerrar la preferencia anterior.',
      );
    // Si ya hubo un pago aprobado, se aplica en vez de abrir otra.
    const busq = await this.fetchPasarela(
      `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(intentoId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!busq.ok)
      throw new ServiceUnavailableException('Mercado Pago no respondió; intenta de nuevo.');
    const d = (await busq.json().catch(() => ({}))) as {
      results?: Array<{
        id: number;
        status?: string;
        transaction_amount?: number;
        currency_id?: string;
      }>;
    };
    const aprobado = d.results?.find((r) => r.status === 'approved');
    if (aprobado) {
      await this.aplicarPagoConfirmado(intentoId, {
        canal: 'pagoswebhook.mercadopago',
        montoCentavos:
          typeof aprobado.transaction_amount === 'number'
            ? Math.round(aprobado.transaction_amount * 100)
            : undefined,
        moneda: aprobado.currency_id,
        referencia: String(aprobado.id),
        tenantId,
      });
      throw new ConflictException('Este cargo ya se pagó. Recarga la página.');
    }
    if (d.results?.some((r) => r.status === 'pending' || r.status === 'in_process')) {
      throw new ConflictException(
        'Hay un pago en proceso para este cargo (por ejemplo en OXXO). Espera a que se acredite o venza.',
      );
    }
    // La preferencia sigue cobrable hasta su fecha: se vence ya.
    const put = await this.fetchPasarela(
      `https://api.mercadopago.com/checkout/preferences/${encodeURIComponent(preferenciaId)}`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expires: true, expiration_date_to: new Date().toISOString() }),
      },
    );
    if (!put.ok)
      throw new ServiceUnavailableException(
        'No se pudo cerrar el enlace anterior de Mercado Pago.',
      );
  }

  /**
   * Conciliación: pregunta a la pasarela por los intentos que siguen
   * pendientes, por si se perdió el aviso (webhook caído, servidor reiniciado).
   * Lo que esté pagado se aplica por el mismo camino que un webhook.
   */
  async conciliar(tenantId: string, actor: UsuarioActual, ahora = new Date()) {
    if (!['ADMIN', 'DIRECTOR', 'SUPER_ADMIN'].includes(actor.rol)) {
      throw new ForbiddenException('La conciliación la corre administración o dirección.');
    }
    return this.conciliarPlantel(tenantId, ahora);
  }

  /**
   * Cada tres horas, para que un aviso perdido de la pasarela no deje como
   * deudora a una familia que ya pagó. Antes dependía de que alguien pulsara
   * «Conciliar». Va desfasada de la de colegiaturas (minuto 17).
   */
  @Cron('47 */3 * * *')
  async conciliarTodos(ahora = new Date()): Promise<void> {
    if (!this.stripeKey() && !this.mpToken()) return;
    try {
      const planteles = await this.prisma.pagoIntento.findMany({
        where: {
          proveedor: { in: ['STRIPE', 'MERCADOPAGO'] },
          estado: { in: ['PENDIENTE', 'CANCELADO', 'FALLIDO'] },
          idExterno: { not: null },
          creadoEn: { gte: new Date(ahora.getTime() - 7 * 86_400_000) },
        },
        select: { tenantId: true },
        distinct: ['tenantId'],
      });
      for (const p of planteles) {
        const r = await this.conciliarPlantel(p.tenantId, ahora);
        if (r.aplicados > 0) this.logger.warn(`[${p.tenantId}] ${r.aplicados} pago(s) recuperados al conciliar.`);
      }
    } catch (e) {
      this.logger.error(`Conciliación automática: ${(e as Error).message}`);
    }
  }

  private async conciliarPlantel(tenantId: string, ahora: Date) {
    // También los cancelados y fallidos recientes: un pago pudo entrar a una
    // sesión ya cancelada aquí y el aviso perderse.
    const pendientes = await this.prisma.pagoIntento.findMany({
      where: {
        tenantId,
        estado: { in: ['PENDIENTE', 'CANCELADO', 'FALLIDO'] },
        idExterno: { not: null },
        proveedor: { in: ['STRIPE', 'MERCADOPAGO'] },
        creadoEn: {
          gte: new Date(ahora.getTime() - 7 * 86_400_000),
          lte: new Date(ahora.getTime() - 10 * 60_000),
        },
      },
      orderBy: { creadoEn: 'desc' },
      take: 100,
    });
    const resumen = { revisados: 0, aplicados: 0, sinPago: 0, errores: 0 };
    // De cinco en cinco: 100 consultas en fila con 15 s de tope serían 25 min.
    for (let k = 0; k < pendientes.length; k += 5) {
      await Promise.all(
        pendientes.slice(k, k + 5).map((i) => this.conciliarUno(i, tenantId, resumen)),
      );
    }
    return resumen;
  }

  private async conciliarUno(
    i: { id: string; proveedor: string; idExterno: string | null; estado: string },
    tenantId: string,
    resumen: { revisados: number; aplicados: number; sinPago: number; errores: number },
  ) {
    {
      resumen.revisados++;
      try {
        if (i.proveedor === 'STRIPE') {
          const key = this.stripeKey();
          if (!key) {
            resumen.errores++;
            return;
          }
          const res = await this.fetchPasarela(
            `https://api.stripe.com/v1/checkout/sessions/${i.idExterno}`,
            {
              headers: { Authorization: `Bearer ${key}` },
            },
          );
          const s = (await res.json()) as {
            payment_status?: string;
            status?: string;
            amount_total?: number;
            currency?: string;
            id?: string;
          };
          if (res.ok && s.payment_status === 'paid') {
            const r = await this.aplicarPagoConfirmado(i.id, {
              canal: 'pagoswebhook.stripe',
              montoCentavos: s.amount_total,
              moneda: s.currency,
              referencia: s.id,
              tenantId,
            });
            if (r.aplicado) resumen.aplicados++;
          } else if (res.ok && s.status === 'expired') {
            await this.prisma.pagoIntento.updateMany({
              where: { id: i.id, estado: 'PENDIENTE' },
              data: { estado: 'CANCELADO' },
            });
            resumen.sinPago++;
          } else resumen.sinPago++;
        } else {
          const token = this.mpToken();
          if (!token) {
            resumen.errores++;
            return;
          }
          const res = await this.fetchPasarela(
            `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(i.id)}&status=approved`,
            { headers: { Authorization: `Bearer ${token}` } },
          );
          const d = (await res.json()) as {
            results?: Array<{ id: number; transaction_amount?: number; currency_id?: string }>;
          };
          const pago = res.ok ? d.results?.[0] : undefined;
          if (pago) {
            const r = await this.aplicarPagoConfirmado(i.id, {
              canal: 'pagoswebhook.mercadopago',
              montoCentavos:
                typeof pago.transaction_amount === 'number'
                  ? Math.round(pago.transaction_amount * 100)
                  : undefined,
              moneda: pago.currency_id,
              referencia: String(pago.id),
              tenantId,
            });
            if (r.aplicado) resumen.aplicados++;
          } else resumen.sinPago++;
        }
      } catch {
        resumen.errores++;
      }
    }
  }

  /** Comprobante de un cargo pagado: lo que la familia guarda y caja puede reimprimir. */
  async comprobante(tenantId: string, cargoId: string, actor: UsuarioActual) {
    const alcance = await this.alcanceDeCargos(tenantId, actor);
    if (!alcance) throw new ForbiddenException('No puedes ver este comprobante');
    const cargo = await this.prisma.cargoPlataforma.findFirst({
      where: { id: cargoId, ...alcance },
      include: {
        alumno: { select: { persona: { select: { nombre: true } } } },
        ciclo: { select: { nombre: true } },
        tenant: { select: { nombre: true } },
        intentos: { where: { estado: 'PAGADO' }, orderBy: { pagadoEn: 'asc' }, take: 1 },
      },
    });
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    if (cargo.estado !== 'PAGADO')
      throw new BadRequestException('Este cargo todavía no está pagado.');
    const intento = cargo.intentos[0];
    return {
      folio: (intento?.id ?? cargo.id).slice(-10).toUpperCase(),
      colegio: cargo.tenant.nombre,
      alumno: cargo.alumno?.persona?.nombre ?? null,
      concepto: `Cuota de plataforma ${cargo.ciclo?.nombre ?? ''}`.trim(),
      montoCentavos: intento?.montoCentavos ?? cargo.montoCentavos,
      moneda: cargo.moneda,
      pagadoEn: intento?.pagadoEn ?? cargo.pagadoEn,
      medio: intento?.proveedor ?? (cargo.pagoSimulado ? 'DEMO' : null),
      referencia: intento?.referenciaExterna ?? null,
      /** Un pago DEMO no es comprobante de nada: la pantalla lo marca. */
      simulado: Boolean(cargo.pagoSimulado || intento?.proveedor === 'DEMO'),
    };
  }

  async condonar(tenantId: string, cargoId: string, motivo: string, actor: UsuarioActual) {
    const roles = ['ADMIN', 'DIRECTOR', 'SUPER_ADMIN'];
    if (!roles.includes(actor.rol)) {
      throw new ForbiddenException('Solo ADMIN o DIRECTOR pueden condonar');
    }
    const limpio = (motivo ?? '').trim();
    if (limpio.length < 8) {
      throw new BadRequestException('El motivo de condonación debe tener al menos 8 caracteres');
    }

    const cargo = await this.prisma.cargoPlataforma.findFirst({
      where: { id: cargoId, tenantId },
    });
    if (!cargo) throw new NotFoundException('Cargo no encontrado');
    if (cargo.estado === 'CONDONADO') {
      return cargo;
    }
    if (cargo.estado === 'PAGADO') {
      throw new BadRequestException('No se puede condonar un cargo ya pagado');
    }
    // Que no quede un enlace cobrable de un cargo que ya no se debe. Si hay
    // un pago en curso o ya entró, se avisa en vez de condonar a ciegas.
    await this.cerrarSesionesViejas(cargo.id);

    return this.prisma.cargoPlataforma.update({
      where: { id: cargo.id },
      data: {
        estado: 'CONDONADO',
        motivoCondonacion: limpio,
        condonadoEn: new Date(),
        condonadoPorId: actor.id,
      },
    });
  }

  /**
   * Aplica una confirmación de cobro que llegó de fuera. Es el único punto por
   * donde el dinero de verdad cambia el estado de un cargo, así que aquí no
   * vale «actualizar y ya»: hay cuatro desenlaces que NO son un pago normal y
   * los cuatro se veían igual antes de esto —un `update` a PAGADO y silencio—.
   *
   *  · **El mismo aviso dos veces.** Stripe reintenta por diseño, y un aviso
   *    puede llegar tarde. Se corta por el estado del intento: el segundo pase
   *    no escribe nada. (Ya era así; se conserva y se prueba.)
   *  · **El cargo ya estaba PAGADO por OTRO intento.** Eso no es un duplicado
   *    del aviso: es dinero cobrado dos veces a la misma familia. Antes se
   *    pisaba `pagadoEn` y el segundo cobro desaparecía del sistema. Ahora el
   *    intento se cierra —para no reprocesarlo— pero el cargo no se toca y
   *    queda un renglón de fallo en la bitácora: alguien tiene que devolver
   *    $300.
   *  · **El cargo estaba CONDONADO.** El colegio perdonó la deuda y aun así
   *    entró el dinero. Flipar a PAGADO borraría de la vista una condonación
   *    que sí ocurrió; dejarlo callado esconde un cobro indebido. Se conserva
   *    CONDONADO y se marca el conflicto.
   *  · **El importe no cuadra.** Si el aviso dice que se pagaron $1 de un
   *    cargo de $300, no se salda nada. Es la comprobación que separa un
   *    cobro de una manipulación.
   */
  async aplicarPagoConfirmado(
    intentoId: string,
    aviso: {
      canal: 'pagoswebhook.stripe' | 'pagoswebhook.mercadopago';
      montoCentavos?: number;
      moneda?: string;
      referencia?: string;
      /** El plantel que dice el metadata del pago; tiene que ser el del intento. */
      tenantId?: string;
    },
  ): Promise<{
    aplicado: boolean;
    resultado:
      | 'aplicado'
      | 'sin-intento'
      | 'aviso-repetido'
      | 'cobro-duplicado'
      | 'cargo-condonado'
      | 'monto-no-cuadra'
      | 'tenant-no-cuadra';
    intentoId?: string;
    cargoId?: string;
  }> {
    const intento = await this.prisma.pagoIntento.findUnique({
      where: { id: intentoId },
      include: { cargo: true },
    });
    if (!intento) {
      this.logger.warn(`Aviso de cobro para un intento inexistente: ${intentoId}`);
      return { aplicado: false, resultado: 'sin-intento' };
    }

    const cargo = intento.cargo;
    const conflicto = async (
      resultado: 'cobro-duplicado' | 'cargo-condonado' | 'monto-no-cuadra' | 'tenant-no-cuadra',
      mensaje: string,
      detalle: Record<string, unknown>,
    ) => {
      this.logger.error(`REVISAR COBRO (${resultado}) intento ${intento.id}: ${mensaje}`);
      await this.bitacora.registrar({
        tenantId: intento.tenantId,
        accion: aviso.canal,
        metodo: 'POST',
        ruta: `/api/webhooks/pagos/${aviso.canal === 'pagoswebhook.stripe' ? 'stripe' : 'mercadopago'}`,
        exito: false,
        codigo: 409,
        duracionMs: 0,
        detalle: {
          resultado,
          mensaje,
          intentoId: intento.id,
          cargoId: intento.cargoId,
          referencia: aviso.referencia,
          ...detalle,
        },
      });
      return { aplicado: false, resultado, intentoId: intento.id, cargoId: intento.cargoId };
    };

    if (aviso.tenantId !== undefined && aviso.tenantId !== intento.tenantId) {
      return conflicto('tenant-no-cuadra', 'El aviso dice otro plantel que el del intento', {
        recibidoTenantId: aviso.tenantId,
      });
    }

    // El importe se comprueba ANTES que nada: un aviso que no cuadra no debe
    // ni cerrar el intento.
    if (
      aviso.montoCentavos !== undefined &&
      (aviso.montoCentavos !== cargo.montoCentavos ||
        (aviso.moneda !== undefined && aviso.moneda.toUpperCase() !== cargo.moneda.toUpperCase()))
    ) {
      return conflicto('monto-no-cuadra', 'El importe confirmado no coincide con el cargo', {
        esperadoCentavos: cargo.montoCentavos,
        esperadoMoneda: cargo.moneda,
        recibidoCentavos: aviso.montoCentavos,
        recibidoMoneda: aviso.moneda,
      });
    }

    if (intento.estado === 'PAGADO') {
      this.logger.log(`Aviso repetido para el intento ${intento.id}: no se escribe nada`);
      return {
        aplicado: false,
        resultado: 'aviso-repetido',
        intentoId: intento.id,
        cargoId: intento.cargoId,
      };
    }

    if (cargo.estado === 'CONDONADO') {
      await this.prisma.pagoIntento.update({
        where: { id: intento.id },
        data: { estado: 'PAGADO' },
      });
      return conflicto('cargo-condonado', 'Entró un pago de un cargo ya condonado', {
        condonadoEn: cargo.condonadoEn,
        motivoCondonacion: cargo.motivoCondonacion,
        montoCentavos: cargo.montoCentavos,
      });
    }

    if (cargo.estado === 'PAGADO') {
      await this.prisma.pagoIntento.update({
        where: { id: intento.id },
        data: { estado: 'PAGADO' },
      });
      return conflicto('cobro-duplicado', 'El cargo ya estaba pagado por otro intento', {
        pagadoEn: cargo.pagadoEn,
        montoCentavos: cargo.montoCentavos,
      });
    }

    // PENDIENTE o VENCIDO: vencer no borra la deuda, y el dinero llegó.
    // updateMany condicional: dos webhooks concurrentes no saldan dos veces.
    const saldado = await this.prisma.$transaction(async (tx) => {
      const cargoOk = await tx.cargoPlataforma.updateMany({
        where: {
          id: intento.cargoId,
          estado: { in: ['PENDIENTE', 'VENCIDO'] },
        },
        data: { estado: 'PAGADO', pagadoEn: new Date() },
      });
      const intentoOk = await tx.pagoIntento.updateMany({
        where: { id: intento.id, estado: { not: 'PAGADO' } },
        data: {
          estado: 'PAGADO',
          pagadoEn: new Date(),
          montoCentavos: aviso.montoCentavos ?? cargo.montoCentavos,
          referenciaExterna: aviso.referencia ?? null,
        },
      });
      return cargoOk.count === 1 && intentoOk.count === 1;
    });

    if (!saldado) {
      const fresco = await this.prisma.cargoPlataforma.findUnique({
        where: { id: intento.cargoId },
      });
      if (fresco?.estado === 'PAGADO') {
        await this.prisma.pagoIntento.updateMany({
          where: { id: intento.id, estado: { not: 'PAGADO' } },
          data: { estado: 'PAGADO' },
        });
        return {
          aplicado: false,
          resultado: 'aviso-repetido',
          intentoId: intento.id,
          cargoId: intento.cargoId,
        };
      }
      if (fresco?.estado === 'CONDONADO') {
        return conflicto('cargo-condonado', 'Entró un pago de un cargo ya condonado', {
          condonadoEn: fresco.condonadoEn,
          motivoCondonacion: fresco.motivoCondonacion,
          montoCentavos: fresco.montoCentavos,
        });
      }
      this.logger.warn(`No se pudo saldar el cargo ${intento.cargoId} (carrera de webhook)`);
      return {
        aplicado: false,
        resultado: 'aviso-repetido',
        intentoId: intento.id,
        cargoId: intento.cargoId,
      };
    }

    await this.bitacora.registrar({
      tenantId: intento.tenantId,
      accion: aviso.canal,
      metodo: 'POST',
      ruta: `/api/webhooks/pagos/${aviso.canal === 'pagoswebhook.stripe' ? 'stripe' : 'mercadopago'}`,
      exito: true,
      codigo: 200,
      duracionMs: 0,
      detalle: {
        resultado: 'aplicado',
        intentoId: intento.id,
        cargoId: intento.cargoId,
        montoCentavos: cargo.montoCentavos,
        moneda: cargo.moneda,
        estadoAnterior: cargo.estado,
        referencia: aviso.referencia,
      },
    });
    await this.avisarPagoRecibido(intento.id, intento.tenantId, cargo);

    return {
      aplicado: true,
      resultado: 'aplicado',
      intentoId: intento.id,
      cargoId: intento.cargoId,
    };
  }

  /** Nunca rompe el cobro: el dinero ya quedó registrado aunque el aviso falle. */
  private async avisarPagoRecibido(
    intentoId: string,
    tenantId: string,
    cargo: { alumnoId: string; montoCentavos: number },
  ): Promise<void> {
    if (!this.notificaciones) return;
    try {
      const alumno = await this.prisma.alumno.findUnique({
        where: { id: cargo.alumnoId },
        select: { persona: { select: { nombre: true } }, tutores: { include: { tutor: true } } },
      });
      if (!alumno) return;
      const mensaje = mensajePagoRecibido(cargo.montoCentavos, { alumno: alumno.persona.nombre });
      for (const tutor of tutoresDestino(alumno.tutores)) {
        await this.notificaciones.encolar({
          tenantId,
          tutorId: tutor.id,
          alumnoId: cargo.alumnoId,
          tipo: 'COBRO',
          ...mensaje,
          claveUnica: `pago:${intentoId}:${tutor.id}`,
        });
      }
    } catch (e) {
      this.logger.warn(`Pago ${intentoId} aplicado, pero no se pudo avisar: ${(e as Error).message}`);
    }
  }

  /**
   * Verifica Stripe-Signature (v1) sobre el cuerpo crudo.
   * @see https://docs.stripe.com/webhooks/signatures
   */
  verificarFirmaStripe(
    rawBody: Buffer | string,
    header: string | undefined,
    secretoPropio?: string,
  ) {
    // `secretoPropio`: el del endpoint de Connect (eventos de las cuentas de los colegios).
    const secret = secretoPropio === undefined ? this.stripeWebhookSecret() : secretoPropio.trim();
    if (!secret) {
      throw new UnauthorizedException(
        secretoPropio === undefined
          ? 'STRIPE_WEBHOOK_SECRET no configurado'
          : 'STRIPE_CONNECT_WEBHOOK_SECRET no configurado',
      );
    }
    if (!header) throw new UnauthorizedException('Falta Stripe-Signature');

    const partes = Object.fromEntries(
      header.split(',').map((p) => {
        const [k, ...rest] = p.split('=');
        return [k.trim(), rest.join('=').trim()];
      }),
    );
    const ts = partes.t;
    const v1 = partes.v1;
    if (!ts || !v1) throw new UnauthorizedException('Stripe-Signature malformada');

    /**
     * Sin ventana, una firma válida vale para siempre: quien capture UN aviso
     * legítimo puede reenviarlo cuando quiera y volverá a pasar. La firma
     * demuestra quién lo escribió, no cuándo — el reloj lo pone esta línea.
     */
    const segundos = Number(ts);
    if (!Number.isFinite(segundos)) {
      throw new UnauthorizedException('Stripe-Signature con marca de tiempo inválida');
    }
    // Vacío o basura = el valor por omisión. Solo un `0` explícito la apaga,
    // y eso hay que escribirlo a mano sabiendo lo que se apaga.
    const crudo = String(this.config.get<string>('STRIPE_TOLERANCIA_SEGUNDOS') ?? '').trim();
    const pedida = crudo === '' ? NaN : Number(crudo);
    const tolerancia = Number.isFinite(pedida) ? pedida : TOLERANCIA_FIRMA_SEGUNDOS;
    const desfase = Math.abs(Date.now() / 1000 - segundos);
    if (tolerancia > 0 && desfase > tolerancia) {
      throw new UnauthorizedException(
        `Stripe-Signature caducada: ${Math.round(desfase)} s de desfase`,
      );
    }

    const payload = typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8');
    const firmado = `${ts}.${payload}`;
    const esperada = createHmac('sha256', secret).update(firmado, 'utf8').digest('hex');
    const a = Buffer.from(esperada);
    const b = Buffer.from(v1);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Firma Stripe inválida');
    }
  }

  /**
   * Si hay MERCADOPAGO_WEBHOOK_SECRET, valida HMAC x-signature (ts + v1).
   * En producción sin secreto: fail-closed (401). En no-prod sin secreto:
   * exige presencia de x-signature y deja constancia del gap en logs.
   */
  verificarFirmaMercadoPago(
    headers: Record<string, string | string[] | undefined>,
    dataId?: string,
    secretoPropio?: string,
  ) {
    const pick = (n: string) => {
      const v = headers[n] ?? headers[n.toLowerCase()];
      return Array.isArray(v) ? v[0] : v;
    };
    const xSignature = pick('x-signature');
    const xRequestId = pick('x-request-id');
    // `secretoPropio`: el de la app Marketplace (avisos de colegiaturas).
    const secret = secretoPropio?.trim() || this.mpWebhookSecret();

    if (!xSignature) {
      throw new UnauthorizedException('Falta x-signature de Mercado Pago');
    }

    if (!secret) {
      if (this.enProduccion()) {
        throw new UnauthorizedException(
          'MERCADOPAGO_WEBHOOK_SECRET vacío: el webhook no se acepta en producción',
        );
      }
      this.logger.warn(
        'GAP MERCADOPAGO: MERCADOPAGO_WEBHOOK_SECRET vacío — solo se exige x-signature presente; no hay HMAC.',
      );
      return;
    }

    const partes = Object.fromEntries(
      xSignature.split(',').map((p) => {
        const [k, ...rest] = p.split('=');
        return [k.trim(), rest.join('=').trim()];
      }),
    );
    const ts = partes.ts;
    const v1 = partes.v1;
    if (!ts || !v1) throw new UnauthorizedException('x-signature malformada');

    const manifest = `id:${dataId ?? ''};request-id:${xRequestId ?? ''};ts:${ts};`;
    const esperada = createHmac('sha256', secret).update(manifest).digest('hex');
    const a = Buffer.from(esperada);
    const b = Buffer.from(v1);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Firma Mercado Pago inválida');
    }
  }

  /**
   * Qué eventos de Stripe significan «entró el dinero».
   *
   * `checkout.session.completed` NO significa cobrado. Con OXXO —que en México
   * es la mitad del negocio— la sesión se completa cuando se imprime el vale, y
   * el pago llega días después o no llega nunca: `payment_status` viene
   * `unpaid`. Dar eso por pagado saldaba cargos contra un vale que nadie fue a
   * pagar. Lo que confirma el efectivo es `async_payment_succeeded`.
   */
  async procesarWebhookStripe(evento: {
    type?: string;
    data?: { object?: Record<string, unknown> };
  }) {
    const tipo = evento.type ?? '';
    const obj = evento.data?.object ?? {};
    // Una sesión que venció o un pago OXXO que no se hizo: el intento queda
    // marcado para que la pantalla diga la verdad y se pueda reintentar.
    if (tipo === 'checkout.session.expired' || tipo === 'checkout.session.async_payment_failed') {
      const meta = (obj.metadata ?? {}) as Record<string, string>;
      const id =
        meta.intentoId ??
        (typeof obj.client_reference_id === 'string' ? obj.client_reference_id : undefined);
      if (id) {
        await this.prisma.pagoIntento.updateMany({
          where: { id, estado: { in: ['CREADO', 'PENDIENTE'] } },
          data: { estado: tipo === 'checkout.session.expired' ? 'CANCELADO' : 'FALLIDO' },
        });
      }
      return { ok: true, tipo, marcado: Boolean(id) };
    }
    const esSesion =
      tipo === 'checkout.session.completed' || tipo === 'checkout.session.async_payment_succeeded';
    if (!esSesion && tipo !== 'payment_intent.succeeded') {
      return { ignorado: true, tipo };
    }

    if (esSesion && obj.payment_status !== undefined && obj.payment_status !== 'paid') {
      this.logger.log(
        `Stripe ${tipo} con payment_status=${String(obj.payment_status)}: el cargo sigue pendiente`,
      );
      return { ignorado: true, tipo, motivo: 'pago-no-confirmado' };
    }

    const meta = (obj.metadata ?? {}) as Record<string, string>;
    const intentoId =
      meta.intentoId ??
      (typeof obj.client_reference_id === 'string' ? obj.client_reference_id : undefined);
    if (!intentoId) {
      this.logger.warn(`Webhook Stripe ${tipo} sin intentoId`);
      return { ignorado: true, motivo: 'sin-intento' };
    }

    const bruto = esSesion ? obj.amount_total : obj.amount_received;
    const salida = await this.aplicarPagoConfirmado(intentoId, {
      canal: 'pagoswebhook.stripe',
      montoCentavos: typeof bruto === 'number' ? bruto : undefined,
      moneda: typeof obj.currency === 'string' ? obj.currency : undefined,
      referencia: typeof obj.id === 'string' ? obj.id : undefined,
      tenantId: typeof meta.tenantId === 'string' ? meta.tenantId : undefined,
    });
    return { ok: salida.aplicado, tipo, ...salida };
  }

  async procesarWebhookMercadoPago(body: {
    data?: { id?: string | number };
    type?: string;
    action?: string;
  }) {
    const paymentId = body.data?.id;
    if (!paymentId) return { ignorado: true, motivo: 'sin-payment-id' };
    // Con notification_url llegan también merchant_order y otros: solo interesa el pago.
    if (body.type && body.type !== 'payment')
      return { ignorado: true, motivo: `tipo-${body.type}` };

    const token = this.mpToken();
    if (!token) {
      this.logger.warn('Webhook MP recibido sin MERCADOPAGO_ACCESS_TOKEN — no se consulta el pago');
      return { ignorado: true, motivo: 'sin-token' };
    }

    const res = await this.fetchPasarela(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new BadRequestException('No se pudo consultar el pago en Mercado Pago');
    }
    const pago = (await res.json()) as {
      status?: string;
      external_reference?: string;
      transaction_amount?: number;
      currency_id?: string;
    };
    // Una tarjeta rechazada no cierra la preferencia: la familia puede
    // reintentar con otra en el mismo enlace, así que el intento sigue abierto.
    if (pago.status === 'rejected' || pago.status === 'cancelled') {
      return { ok: false, status: pago.status };
    }
    if (pago.status !== 'approved' || !pago.external_reference) {
      return { ok: false, status: pago.status };
    }

    // MP habla en pesos con decimales; aquí todo son centavos enteros.
    const salida = await this.aplicarPagoConfirmado(pago.external_reference, {
      canal: 'pagoswebhook.mercadopago',
      montoCentavos:
        typeof pago.transaction_amount === 'number'
          ? Math.round(pago.transaction_amount * 100)
          : undefined,
      moneda: pago.currency_id,
      referencia: String(paymentId),
    });
    return { ok: salida.aplicado, ...salida };
  }
}
