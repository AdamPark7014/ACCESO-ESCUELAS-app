/**
 * Atajos sobre los endpoints de HCT que se usan en casi todo proyecto.
 *
 * Regla: si necesitas algo que no está aquí, NO lo inventes — búscalo en
 * HIKVISION-apps/docs/API-DOCS/HIKVISION/HikConnect-Team/README.md y agrégalo
 * con su tabla de parámetros a la vista. El `llms-full.txt` está incompleto.
 */
import type { HctClient } from './client';
import type {
  Area,
  Camara,
  ClaveBluetooth,
  Paginado,
  PaseTemporal,
  ProtocoloVideo,
  Puerta,
  RegistroDePaso,
  TokenDeStreaming,
} from './types';

export function crearApi(c: HctClient) {
  return {
    /* -------------------------------------------------------------- recursos */

    areas: (pageIndex = 1, pageSize = 100) =>
      c.post<Paginado<Area>>('/api/hccgw/resource/v1/areas/get', { pageIndex, pageSize }),

    camarasDeArea: (areaId: string, pageIndex = 1, pageSize = 100) =>
      c.post<Paginado<Camara>>('/api/hccgw/resource/v1/areas/cameras/get', {
        areaId,
        pageIndex,
        pageSize,
      }),

    puertasDeArea: (areaId: string, pageIndex = 1, pageSize = 100) =>
      c.post<Paginado<Puerta>>('/api/hccgw/resource/v1/areas/doors/get', {
        areaId,
        pageIndex,
        pageSize,
      }),

    dispositivos: (pageIndex = 1, pageSize = 100) =>
      c.post<Paginado<unknown>>('/api/hccgw/resource/v1/devices/get', { pageIndex, pageSize }),

    /* ---------------------------------------------------------------- video */

    /**
     * protocol 1=EZOPEN (necesita el JS SDK), 2=HLS, 3=RTMP.
     * HLS/RTMP solo H.264 y FALLAN si el equipo trae cifrado de stream.
     */
    urlEnVivo: (opts: {
      resourceId: string;
      deviceSerial: string;
      protocol?: ProtocoloVideo;
      quality?: '1' | '2';
      expireTime?: number;
    }) =>
      c.post<{ url: string; expireTime: number }>('/api/hccgw/video/v1/live/address/get', {
        type: '1',
        protocol: opts.protocol ?? 2,
        quality: opts.quality ?? '1',
        expireTime: opts.expireTime ?? 600,
        resourceId: opts.resourceId,
        deviceSerial: opts.deviceSerial,
      }),

    /** Token para el JSDecoder / EZUIKit del navegador. Vigencia 7 días. */
    tokenDeStreaming: () =>
      c.get<TokenDeStreaming>('/api/hccgw/platform/v1/streamtoken/get'),

    /* ------------------------------------------------------------- personas */

    departamentos: (pageIndex = 1, pageSize = 100) =>
      c.post<Paginado<unknown>>('/api/hccgw/person/v1/groups/search', { pageIndex, pageSize }),

    personas: (pageIndex = 1, pageSize = 100) =>
      c.post<Paginado<unknown>>('/api/hccgw/person/v1/persons/list', { pageIndex, pageSize }),

    /** Alta de persona + rostro + PIN en una sola llamada. */
    altaRapidaPersona: (payload: unknown) =>
      c.post('/api/hccgw/person/v1/persons/quick/add', payload),

    borrarPersona: (personId: string) =>
      c.post('/api/hccgw/person/v1/persons/delete', { personId }),

    /** README §5.8.17 — `clientLocalTime` es requerido; respuesta usa `qrCodeData`. */
    qrDePersona: (personId: string) =>
      c.post<{ code?: string; qrCodeData?: string }>('/api/hccgw/person/v1/persons/qrcode', {
        personId,
        clientLocalTime: new Date().toISOString(),
      }),

    /* ------------------------------------------------------ niveles de acceso */

    /** README §5.7.4 — body `accessLevelSearchRequest` (pageIndex/pageSize). */
    nivelesDeAcceso: (pageNum = 1, pageSize = 100) =>
      c.post<{
        total?: number;
        accessLevelList?: Array<{ accessLevelId: string; name?: string; doorCount?: number }>;
        accessLevelResponse?: {
          accessLevelList?: Array<{ accessLevelId: string; name?: string; doorCount?: number }>;
        };
      }>('/api/hccgw/acspm/v1/accesslevel/list', {
        accessLevelSearchRequest: {
          pageIndex: pageNum,
          pageSize,
          searchCriteria: { accessLevelName: '', associateResInfoList: [] },
        },
      }),

    asignarNivelAPersona: (payload: unknown) =>
      c.post('/api/hccgw/acspm/v1/accesslevel/person/add', payload),

    quitarNivelAPersona: (payload: unknown) =>
      c.post('/api/hccgw/acspm/v1/accesslevel/person/delete', payload),

    /** README §5.7.8 — sincroniza la lista completa de niveles de la persona. */
    modificarNivelDePersona: (payload: unknown) =>
      c.post('/api/hccgw/acspm/v1/accesslevel/person/modify', payload),

    /* ------------------------------------------------------------ visitantes */

    /**
     * OJO: `name` solo letras, números y guion bajo — los caracteres especiales
     * rompen el push de la credencial a ciertos equipos.
     */
    paseTemporal: (opts: {
      name: string;
      openCount: number;
      startTime: string;
      endTime: string;
      alIds: string[];
    }) =>
      c.post<PaseTemporal>('/api/hccgw/vims/v1/tempauth/add', {
        ...opts,
        clientLocalTime: new Date().toISOString(),
      }),

    listarPasesTemporales: (pageNum = 1, pageSize = 100) =>
      c.post<Paginado<PaseTemporal>>('/api/hccgw/vims/v1/tempauth/list', { pageNum, pageSize }),

    borrarPaseTemporal: (id: string) =>
      c.post('/api/hccgw/vims/v1/tempauth/delete', { id }),

    /* --------------------------------------------------------------- accesos */

    /**
     * `elementlist` es un arreglo de IDs de puerta (strings).
     *
     * NO existe la contraparte: este cliente abre y no cierra, a propósito.
     * Un torniquete escolar está en la ruta de evacuación de cientos de
     * menores; la liberación de emergencia es del hardware (entrada de alarma
     * de incendio) y ningún endpoint nuestro debe poder retener a nadie.
     * Antes de agregar un `controlType` de cierre, lee docs/ADR-0010.
     */
    abrirPuerta: (doorIds: string[]) =>
      c.post('/api/hccgw/acs/v1/remote/control', { elementlist: doorIds, controlType: 1 }),

    /** Clave AES para abrir por Bluetooth desde la app móvil. Única y permanente. */
    claveBluetooth: () => c.get<ClaveBluetooth>('/api/hccgw/acs/v1/encryptinfo/get'),

    registrosDePaso: (opts: {
      beginTime: string;
      endTime: string;
      pageIndex?: number;
      pageSize?: number;
    }) =>
      c.post<Paginado<RegistroDePaso>>('/api/hccgw/acs/v1/event/certificaterecords/search', {
        pageIndex: opts.pageIndex ?? 1,
        pageSize: opts.pageSize ?? 200,
        searchCriteria: { beginTime: opts.beginTime, endTime: opts.endTime },
      }),

    /* ------------------------------------------------------------- asistencia */

    reporteDeAsistencia: (payload: unknown) =>
      c.post('/api/hccgw/attendance/v1/report/totaltimecard/list', payload),

    /* -------------------------------------------------- estacionamiento y BI */

    lecturasDePlacas: (payload: unknown) =>
      c.post('/api/hccgw/bi/v1/anpr/passing/record/search', payload),

    controlarBarrera: (payload: unknown) =>
      c.post('/api/hccgw/bi/v1/anpr/barrierGate/control', payload),

    aforo: (payload: unknown) => c.post('/api/hccgw/bi/v1/store/report/peopleflow', payload),

    /* ---------------------------------------------------------------- eventos */

    suscribirseAMensajes: (payload: unknown = {}) =>
      c.post('/api/hccgw/mq/v1/rawmsg/subscribe', payload),

    /** Sondeo recomendado cada 500 ms. Siempre confirma con `completarMensajes`. */
    obtenerMensajes: (payload: unknown = {}) =>
      c.post<{ list?: unknown[] }>('/api/hccgw/mq/v1/rawmsg/messages', payload),

    completarMensajes: (payload: unknown) =>
      c.post('/api/hccgw/mq/v1/rawmsg/messages/complete', payload),

    /** ATENCIÓN: activar webhook puede APAGAR el sondeo. Ver ADR-0001. */
    guardarWebhook: (callbackUrl: string, signSecret?: string) =>
      c.post('/api/hccgw/webhook/v1/config/save', {
        callbackUrl,
        retryTimes: 3,
        retryDelay: 1000,
        ...(signSecret ? { signSecret } : {}),
      }),

    consultarWebhook: () => c.post('/api/hccgw/webhook/v1/config/query', {}),

    borrarWebhook: () => c.post('/api/hccgw/webhook/v1/config/delete', {}),

    /* ------------------------------------------------------------- plataforma */

    /** Cuotas contratadas vs consumidas. Avisa antes de topar licencia. */
    paqueteDeServicio: () => c.get('/api/hccgw/platform/v1/servicepackage'),

    /** Cualquier comando ISAPI que la nube no exponga como endpoint propio. */
    isapi: (opts: {
      method: 'GET' | 'POST' | 'PUT' | 'DELETE';
      url: string;
      id: string;
      body?: string;
    }) =>
      c.post('/api/hccgw/proxy/v1/isapi/proxypass', {
        contentType: 'application/xml',
        body: '',
        ...opts,
      }),
  };
}

export type HctApi = ReturnType<typeof crearApi>;
