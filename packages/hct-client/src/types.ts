/** Tipos de la OpenAPI de Hik-Connect for Teams V2.15.0. */

export interface Area {
  areaId: string;
  areaName: string;
  parentAreaId?: string;
}

export interface Camara {
  resourceId: string;
  cameraName: string;
  deviceSerial: string;
  cameraNo: number;
}

export interface Puerta {
  resourceId: string;
  doorName: string;
  deviceSerial?: string;
}

export interface Paginado<T> {
  total?: number;
  totalCount?: number;
  totalNum?: number;
  list?: T[];
}

/** Un registro de paso: la traza auditable de quién entró, cuándo y por dónde. */
export interface RegistroDePaso {
  personId?: string;
  personName?: string;
  eventTime?: string;
  doorId?: string;
  doorName?: string;
  eventType?: number;
  swipeAuthResult?: number;
}

export interface PaseTemporal {
  id: string;
  name?: string;
  /** QR en base64 (PNG sin el prefijo data:) */
  code: string;
  /** Contraseña de respaldo por si el lector de QR falla */
  password: string;
  accessLevelList?: Array<{ accessLevelId: string; accessLevelName?: string }>;
}

export interface TokenDeStreaming {
  appKey: string;
  appToken: string;
  streamAreaDomain: string;
  expireTime: string;
}

/** Clave AES para abrir puertas por Bluetooth desde una app móvil. */
export interface ClaveBluetooth {
  encryptType: string;
  authData: string;
  vector: string;
  loopCount: number;
}

export type ProtocoloVideo = 1 | 2 | 3; // 1=EZOPEN, 2=HLS, 3=RTMP
