# ADR-0009 — Una cuenta HCT por colegio (tenant) hasta confirmar aislamiento

**Estado:** aceptado (provisional) · **Fecha:** 2026-09-03  
**Relacionado:** [ADR-0002](./ADR-0002-tenancy-y-datos-personales.md), [INVESTIGACION.md](./INVESTIGACION.md), [CONTRATO-ENCARGO.md](./CONTRATO-ENCARGO.md)

## Contexto

Hik-Connect for Teams es una cuenta de **una empresa**, no una plataforma multi-cliente con subcuentas. El aislamiento lógico en ACCESO-ESCUELAS (`Tenant`, `TenantGuard`, áreas/`Sitio`) **no** equivale a aislamiento contractual ni de credenciales en HCT.

ADR-0002 dejó abierto confirmar con SYSCOM si una sola cuenta HCT puede servir a N colegios aislados solo por área. Mientras esa confirmación no exista por escrito:

- Un error de mapeo de `hctAreaId`, un listado mal filtrado o una fuga de `AK`/`SK` expondría personas y biométricos de **varios** planteles.
- Licencias y cuotas (plan gratis documentado: 100 usuarios / 10 puertas; extras `HCT-ACCESO-1P-1A`) se contabilizan por cuenta.
- Webhook HCT (si algún día se activa) es **una** configuración por cuenta (ADR-0001): mezclar tenants en la misma cuenta complica el modo de eventos.

Costo de referencia de licencia extra (reventa, **no** lista SYSCOM): SKU **`HCT-ACCESO-1P-1A`** (1 puerta, cupo amplio de personas, 1 año, **solo región México**). Cotizar siempre con SYSCOM antes de costear un plantel.

## Decisión

1. **Producción / piloto vendible:** **una cuenta HCT por colegio (`Tenant`)**, creada en **región México** (canal SYSCOM; API `ius.hikcentralconnect.com`).
2. **No compartir** el par `HCT_APP_KEY` / `HCT_SECRET_KEY` (AK/SK) entre tenants de producción. Cada colegio tiene su propio secreto en el entorno del Encargado.
3. El aislamiento por área HCT dentro de **una** cuenta queda reservado a:
   - un solo colegio con varios edificios/`Sitio`, o
   - demos internas **no productivas**, tras riesgo aceptado por escrito.
4. Escalar puertas/personas del plantel con licencias **`HCT-ACCESO-1P-1A`** (y video aparte si aplica), no “prestando” cupo de otra escuela.
5. Revisar este ADR cuando SYSCOM confirme por escrito el modelo de aislamiento multi-cliente por área (o ofrezca subcuentas). Hasta entonces, ADR-0002 se interpreta en el sentido de esta decisión.

## Consecuencias

- **Operación:** más cuentas que provisionar, más `hik:doctor` por plantel, más renovaciones de licencia.
- **Costo:** N colegios ⇒ N bases de cuenta + extras `HCT-ACCESO-1P-1A` por puertas por encima del cupo gratis de cada cuenta.
- **Producto:** el multi-tenant de la app sigue existiendo; el secreto HCT deja de ser “global de plataforma” en producción (configuración por tenant o despliegue dedicado).
- **Privacidad / contrato de encargo:** cada Responsable (escuela) tiene trazabilidad clara de subencargado HCT; facilita ARCO y baja al terminar el servicio.
- **Pendiente:** ticket/correo a SYSCOM pidiendo confirmación de aislamiento por área entre clientes distintos; si responden que es seguro y soportado, abrir ADR-0010 o enmendar este.
