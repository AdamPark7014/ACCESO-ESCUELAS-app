'use client';

import * as React from 'react';
import LockIcon from '@mui/icons-material/LockOutlined';

import { MENSAJE_DIRECCION_SIN_ALCANCE } from '@escuela/dominio';
import { useUsuario } from '../../components/sesion-guard';
import { EstadoVacio, Pagina, usePermisos } from '../../components/ui';
import { Administracion } from './_piezas/administracion';
import { EstadoDeCuenta } from './_piezas/estado-cuenta';

/**
 * Una ruta, dos pantallas.
 *
 * `/cobranza` la abren dos personas con preguntas opuestas: la administradora
 * quiere saber cuánto falta por cobrar en el plantel, y el papá cuánto debe
 * él. La API ya las distingue —`listarCargos` recorta al tutor por sus hijos—
 * pero la interfaz no lo hacía: enseñaba a los dos la vista del colegio, con
 * un resumen que al tutor le responde 403 y un botón de emitir cargos que
 * nunca iba a poder pulsar.
 *
 * El reparto se hace aquí y no dentro de cada bloque para que ninguna de las
 * dos vistas tenga que llevar condicionales de rol por dentro: cada una está
 * escrita para una sola persona.
 */
export function PantallaCobranza() {
  const permisos = usePermisos();
  const usuario = useUsuario();

  if (permisos.esTutor) return <EstadoDeCuenta />;

  // RECEPCION no está en `PagosController`: la API le responde 403 en
  // `/cobranza/cargos`. El menú tampoco le ofrece Cobranza, así que solo se
  // llega aquí escribiendo la dirección — y entonces vale más explicarlo que
  // provocar un rechazo del servidor para enseñar el mismo mensaje.
  if (!permisos.puedeVerCargos) {
    // Una dirección sin nivel ni carrera asignados no ve ningún adeudo hasta que se le asigne uno.
    const sinAsignar = usuario?.rol === 'DIRECTOR' && usuario.direccionAlcance === 'SIN_ASIGNAR';
    return (
      <Pagina titulo="Cobranza">
        <EstadoVacio
          icono={<LockIcon />}
          titulo="Tu cuenta no ve la cobranza"
          descripcion={
            sinAsignar
              ? MENSAJE_DIRECCION_SIN_ALCANCE
              : 'El dinero del colegio lo llevan dirección y administración. Si necesitas consultar un cargo, pídeselo a quien lleve la cobranza del plantel.'
          }
        />
      </Pagina>
    );
  }

  return <Administracion />;
}
