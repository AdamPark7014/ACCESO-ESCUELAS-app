/**
 * Primitivos compartidos del panel.
 *
 * Todo se importa desde aquí: `import { Pagina, Kpi, useAviso } from '@/components/ui';`
 *
 * Antes de escribir un componente nuevo en una pantalla, mira si ya está aquí.
 * Los doce estados vacíos idénticos y las tres formas de enseñar un error del
 * código anterior no nacieron por gusto: nacieron porque no había dónde mirar.
 *
 * La guía viva de todo esto está en `/estilo`.
 */

export { Pagina, Seccion, type PropsPagina } from './pagina';
export { Kpi, FilaKpis, type PropsKpi, type TonoKpi } from './kpi';
export { EstadoVacio, type PropsEstadoVacio } from './estado-vacio';
export { IrAlInicio } from './ir-al-inicio';
export { Cargando, FilasEsqueleto, KpisEsqueleto } from './cargando';
export { EstadoError, type PropsEstadoError } from './estado-error';
export {
  ProveedorConfirmar,
  useConfirmar,
  type OpcionesConfirmar,
  type ResultadoConfirmar,
} from './confirmar';
export { Tabla, type PropsTabla, type GridColDef } from './tabla';
export { ProveedorAvisos, useAviso, type TipoAviso } from './avisos';
export { usePermisos, permisosDe, rolLegible, ETIQUETA_ROL, type Permisos } from './permisos';
export { Iniciales, inicialesDe, colorDeNombre, type PropsIniciales } from './iniciales';
export { ProveedorDensidad, useDensidad } from './densidad';
export { EtiquetaAcceso, type EstadoAcceso } from './etiqueta-acceso';
export { SoloLector, ESTILO_SOLO_LECTOR } from './solo-lector';
export { Correo } from './correo';
export { IconoModulo } from './icono-modulo';
