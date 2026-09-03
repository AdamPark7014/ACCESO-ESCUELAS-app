# ADR-0010 — Evacuación: el software nunca cierra una salida

**Estado:** aceptado · **Fecha:** 2026-09-03

## Contexto

Un torniquete en la puerta de un colegio es un obstáculo físico en la ruta de evacuación de
varios cientos de menores. La normativa mexicana de salidas de emergencia exige que las
rutas estén libres y que las puertas abran con una operación simple de empuje, sin
candados ni mecanismos que dependan de una credencial.

Hasta ahora el proyecto no tenía ninguna decisión escrita al respecto. El motor de acceso
niega el paso en varios supuestos —alumno inactivo, dispositivo caído, falta de
consentimiento— y esas negativas son correctas **para entrar**. Nada documentaba qué pasa
al salir, ni impedía que alguien, con buena intención, agregara mañana un endpoint para
«bloquear el plantel» durante una contingencia.

Ese endpoint es exactamente lo que no debe existir.

## Decisión

1. **Ninguna interfaz de este sistema expone una operación de cierre.** El cliente de la
   plataforma del fabricante tiene apertura remota y no tiene su contraparte. No se agrega.
2. **La liberación de emergencia es del hardware, no del software.** El torniquete se
   cablea a la alarma de incendio del plantel por su entrada dedicada, de modo que los
   brazos caen y el paso queda libre aunque la red, la nube, nuestra API o la corriente de
   los lectores estén caídas. El modelo de referencia, DS-K3G411LXR, trae esa entrada.
   Un carril que no esté cableado así **no se instala**.
3. **Una negativa del motor de acceso nunca significa retener a nadie.** Es la decisión de
   si el marcaje cuenta y si el torniquete debe girar para dejar entrar. En sentido de
   salida el paso es libre y el evento se registra para la asistencia.
4. **Cuando el sistema no sabe, la puerta física manda.** Si la nube no responde o el
   dispositivo está mudo, el resultado es que no registramos el marcaje, y el vigilante
   abre. Nunca al revés.
5. **La prueba de evacuación es parte de la puesta en marcha**, con el simulacro del propio
   plantel, y se documenta en el runbook antes de dar el carril por recibido.

## Consecuencias

Se renuncia deliberadamente a funciones que un cliente podría pedir: confinamiento remoto,
bloqueo por alerta, retener a un alumno en la puerta. Si alguna vez hay un caso de negocio
real para algo así, exige una decisión nueva, revisión legal y la firma de protección civil
del plantel; no se resuelve agregando un método al cliente.

A cambio, la respuesta a la pregunta del director —«¿y si se incendia?»— es que el sistema
no participa: los brazos caen por hardware.
