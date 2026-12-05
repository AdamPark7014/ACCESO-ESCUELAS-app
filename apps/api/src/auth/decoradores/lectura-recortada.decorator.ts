import { SetMetadata } from '@nestjs/common';

export const CLAVE_LECTURA_RECORTADA = 'lecturaRecortadaPorAlcance';

/**
 * Esta ruta de dinero SÍ la puede abrir una dirección con nivel o carrera, porque su servicio recorta lo que
 * lee a los alumnos de ese alcance (los datos, los totales y los KPIs). `PlantelEnteroGuard` niega a esa
 * dirección toda ruta de dinero que no lleve esta marca: es lectura, nunca escritura, y el servicio que la
 * recibe tiene que aplicar `alcanceParaListar` + `dondeAlumno`. Poner la marca sin recortar abre datos de otros
 * niveles.
 *
 * Decisión de Adam, 05-12-2026: en Cobranza la dirección ve solo los adeudos y la morosidad de su recorte.
 */
export const LecturaRecortada = () => SetMetadata(CLAVE_LECTURA_RECORTADA, true);
