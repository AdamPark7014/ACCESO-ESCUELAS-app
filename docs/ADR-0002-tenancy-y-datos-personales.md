# ADR-0002 — Multi-tenant local y biométricos fuera de nuestra base

**Estado:** aceptado · **Fecha:** al crear el proyecto

## Contexto

Una cuenta de Hik-Connect for Teams es de **una empresa**, no una plataforma
multi-cliente: no hay sub-cuentas ni aislamiento por API. Si damos servicio a
varios clientes, el aislamiento lo tenemos que construir nosotros.

Por otro lado, rostro y huella son **datos personales sensibles** bajo la
LFPDPPP publicada en el DOF el 20-mar-2025: exigen consentimiento **expreso y
por escrito**, y las multas se **duplican** cuando el incumplimiento involucra
datos sensibles.

## Decisión

1. El modelo local tiene `Tenant`, y `Sitio`/`Persona`/`Visita` cuelgan de él.
   Cada `Sitio` mapea a un área de HCT (`hctAreaId`). El aislamiento es nuestro.
2. **Nunca guardamos plantillas biométricas.** Guardamos `hctPersonId` y punto.
   El rostro y la huella viven en HCT y en el equipo; nosotros no los copiamos.
3. `Persona` lleva `consintioBiometricos` + fecha. Sin ese consentimiento
   capturado, el flujo de enrolamiento no debe permitir subir rostro ni huella.
4. El QR de un pase temporal **no se persiste**: es una credencial de acceso.
   Se devuelve una vez y se puede volver a pedir a HCT.

## Consecuencias

- Un borrado de persona tiene que ejecutarse en los dos lados: `persons/delete`
  en HCT y el borrado local. Si solo borras local, el rostro sigue en el equipo.
- Falta confirmar con SYSCOM si una cuenta HCT puede servir a N clientes con
  aislamiento por área, o si hace falta una cuenta y un par AK/SK por cliente.
  Esa respuesta cambia el costeo y quizá este ADR.
