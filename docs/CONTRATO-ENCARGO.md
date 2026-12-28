# Contrato de encargo de tratamiento de datos personales

> **PLANTILLA — NO ES ASESORÍA LEGAL.**  
> Este documento es un borrador operativo para el piloto ACCESO-ESCUELAS.  
> Debe ser revisado y adaptado por un abogado de privacidad antes de firmarse con cualquier colegio.  
> Referencias de producto: [INVESTIGACION.md](./INVESTIGACION.md), [ADR-0002](./ADR-0002-tenancy-y-datos-personales.md), [ADR-0005](./ADR-0005-consentimiento-menores.md), [ADR-0009](./ADR-0009-cuenta-hct-por-colegio.md).

---

## 1. Partes

| Rol LFPDPPP | Parte | Descripción breve |
| --- | --- | --- |
| **Responsable** | La Escuela / Colegio (el “Cliente”) | Decide finalidades del tratamiento (acceso al plantel, asistencia, avisos a tutores, aula, cobranza de plataforma). |
| **Encargado** | ACCESO-ESCUELAS (operador de la plataforma SaaS) | Trata datos personales **solo** conforme a instrucciones documentadas del Responsable y a este contrato. |
| **Subencargado / nube** | Hikvision — Hik-Connect for Teams (HCT), vía canal SYSCOM región México | Almacena y procesa credenciales biométricas (rostro/huella) y eventos de acceso en la nube HCT. |

Otras pasarelas (p. ej. Stripe, Mercado Pago, WhatsApp Cloud) solo intervienen si el Responsable activa esos canales; se listan en anexo de subencargados.

---

## 2. Objeto y finalidades

El Encargado prestará el servicio de plataforma K-12 (acceso, asistencia, portal familia, aula y cobro híbrido) y, en ese marco, tratará datos personales para:

1. Identificar alumnos, tutores y personal en el sistema local.
2. Enrolar y sincronizar personas en HCT **únicamente** tras consentimiento del representante legal cuando haya biométricos de menores.
3. Registrar eventos de acceso/asistencia proyectados desde HCT (polling; webhook HCT apagado salvo decisión escrita — ADR-0001).
4. Notificar a tutores (INAPP, notificación al celular y correo; WhatsApp/SMS solo si hay configuración y base legal).
5. Gestionar cargos de plataforma y pagos según `politicaCobro` del tenant.
6. Atender solicitudes **ARCO** que el Responsable canalice al Encargado.

Quedan **excluidas** finalidades no documentadas (marketing de terceros, venta de bases, perfilado comercial ajeno al servicio escolar).

---

## 3. Categorías de datos

| Categoría | Ejemplos | Notas |
| --- | --- | --- |
| Identificación | nombre, CURP (si se captura), grado/grupo | Minimización: solo lo necesario para el ciclo escolar. |
| Contacto tutor | teléfono, correo | Para avisos y portal familia. |
| Biométricos | rostro / huella en dispositivo y HCT | **Sensibles en el diseño del producto** (fail-closed). El Encargado **no** guarda plantillas ni `photoData` en Postgres ni en almacenamiento propio. |
| Eventos de acceso | marca temporal, puerta, resultado | Retención mínima alineada a política del Responsable y a `BITACORA_RETENCION_DIAS`. |
| Académicos | cursos, tareas, calificaciones/boleta | Sin afirmar certificación SEP. |
| Cobranza | cargos, estado de pago, referencias de pasarela | Sin CFDI/IEDU en el alcance base del producto. |
| Consentimientos | tipo, fecha, `avisoHash`, firmante | Prueba de consentimiento expreso (ADR-0005). |

---

## 4. Menores de edad

1. El Responsable garantiza que el tratamiento de datos de alumnos menores cuenta con base legal y, cuando aplique biométricos, con **consentimiento expreso del representante legal** (LFPDPPP art. 8; vía representante — arts. ARCO aplicables).
2. El Encargado **bloquea** el enrolamiento facial/huella sin `Consentimiento` vigente de tipo facial/biométrico ligado al aviso versionado.
3. Revocación del consentimiento: el Encargado apaga el flag local y ejecuta (o facilita) el borrado/desenrolamiento en HCT según instrucciones; el Responsable no debe asumir que borrar solo en la app elimina el rostro del equipo.
4. Preescolar: se contempla credencial alterna (p. ej. QR de tutor) cuando el facial no sea viable (`credencialAlterna`).

---

## 5. Instrucciones al Encargado (biometría y almacenamiento)

El Responsable instruye de forma explícita:

1. **No persistir** plantillas biométricas, imágenes de enrolamiento ni `photoData` en bases o buckets del Encargado.
2. Persistir solo identificadores de vínculo (p. ej. `hctPersonId`), metadatos de consentimiento y eventos necesarios.
3. Credenciales HCT (`AK`/`SK`) solo en entorno servidor del Encargado; el navegador **nunca** habla con Hikvision.
4. Cuenta HCT: preferir **una cuenta por colegio** en producción hasta confirmación SYSCOM de aislamiento por área (ADR-0009). No compartir `AK`/`SK` entre tenants de producción.
5. Región: cuenta y licencias HCT vía **SYSCOM México** (`ius.hikcentralconnect.com`). Licencias tipo `HCT-ACCESO-1P-1A` solo aplican en esa región.

---

## 6. Transferencias y subencargados

| Destinatario | Ubicación / medio | Datos | Condición |
| --- | --- | --- | --- |
| Hikvision HCT | Nube HCT (cuenta región México; infraestructura del fabricante puede implicar transferencias internacionales) | Identidad de persona en HCT, biométricos, eventos | El Responsable autoriza a HCT como subencargado de nube. El Encargado documentará el alcance en el aviso de privacidad del colegio. |
| SYSCOM | Canal comercial/soporte México | Datos de cuenta/licencia, tickets | No es destino de plantillas escolares. |
| Pasarelas de pago | Según proveedor elegido | Datos de cobro / tokens | Solo si el Responsable activa cobro `FAMILIA`/`HIBRIDO` con pasarela real. |
| Meta WhatsApp Cloud | API Graph | Teléfono y texto de aviso | Opcional; sin `WHATSAPP_*` no hay envío. |
| Google Firebase Cloud Messaging | Notificación al celular (Android) | Identificador de la app instalada y texto de aviso (nombre del alumno y hora) | Opcional; sin `FCM_CUENTA_DE_SERVICIO` no hay envío. |
| Apple Push Notification service | Notificación al celular (iPhone) | Identificador del teléfono y texto de aviso (nombre del alumno y hora) | Opcional; sin `APNS_*` no hay envío. |

El Encargado no sustituirá ni añadirá subencargados materiales sin aviso razonable al Responsable, salvo urgencia de seguridad.

---

## 7. Derechos ARCO — relojes operativos

El Responsable es el punto de contacto frente al titular/tutor. El Encargado auxilia con plazos internos alineados al patrón operativo del producto (inspirado en ClinicOS; **ajustar a dictamen legal**):

| Fase | Plazo objetivo interno | Acción del Encargado |
| --- | --- | --- |
| Acuse / clasificación | **≤ 5 días hábiles** desde que el Responsable notifica la solicitud | Registrar `SolicitudArco` (o equivalente), tipo (Acceso, Rectificación, Cancelación, Oposición), tenant, alumno/tutor. |
| Respuesta sustantiva | **20 días hábiles** desde la recepción (art. 31) | Entregar extracto, corregir, o preparar cancelación/oposición según tipo. |
| Ejecución de lo concedido | **15 días hábiles** desde que se comunica la respuesta (art. 31) | Aplicar lo resuelto y dejar constancia. |
| Prórroga justificada | **una sola vez, por un periodo igual** (art. 31) | Solo con motivo documentado, avisada dentro del plazo original y notificada al Responsable. |
| Cancelación con biométricos | Dentro del mismo reloj | Coordinar borrado local **y** en HCT/dispositivo; dejar constancia de ejecución o impedimento técnico. |

El aviso de privacidad del Responsable debe estar **versionado**; cambios materiales exigen nuevo consentimiento cuando afecten biométricos (`avisoHash`).

---

## 8. Seguridad y bitácora

1. Acceso a la API con autenticación; aislamiento lógico por `Tenant` (TenantGuard).
2. Bitácora de acciones administrativas; purga según `BITACORA_RETENCION_DIAS` (omisión típica 365).
3. Retención de eventos de acceso: la mínima indispensable acordada con el Responsable (F4).
4. Incidentes con datos personales: el Encargado notificará al Responsable **sin dilación indebida** tras conocer el incidente, con hechos conocidos, datos afectados y medidas.

---

## 9. Obligaciones del Responsable (Escuela)

1. Definir y publicar el aviso de privacidad aplicable a padres/tutores y personal.
2. Obtener y custodiar la base legal / consentimientos; no pedir al Encargado enrolar sin ellos.
3. Designar un contacto de privacidad para ARCO y para este contrato.
4. No solicitar al Encargado almacenar plantillas “por si acaso”.
5. Cotizar y mantener licencias HCT/SYSCOM adecuadas al número de puertas/personas.

---

## 10. Obligaciones del Encargado (ACCESO-ESCUELAS)

1. Tratar solo conforme a instrucciones documentadas.
2. Confidencialidad del personal con acceso.
3. Asistir en ARCO, DPIA/dictámenes y auditorías razonables.
4. Al terminar el servicio: devolver o destruir datos personales del tenant según instrucción escrita, salvo retención legal; coordinar baja en HCT de personas del colegio.
5. No usar los datos para fines propios ajenos al servicio.

---

## 11. Duración y terminación

Vigente mientras exista el servicio contratado para el tenant. A la terminación: plan de salida (exportes acordados, baja HCT, destrucción de copias) en plazo acordado (sugerido: 30 días naturales, salvo retención legal).

---

## 12. Anexos sugeridos (a completar por abogado + operaciones)

- **A.** Aviso de privacidad versionado del colegio (hash/versión).  
- **B.** Inventario de tratamientos y puertas/`Sitio` HCT.  
- **C.** Lista de subencargados y regiones.  
- **D.** Matriz ARCO (canales, plantillas de respuesta).  
- **E.** Contactos (privacidad escuela, privacidad operador, soporte SYSCOM).

---

## 13. Firmas (placeholder)

| | Responsable (Escuela) | Encargado (ACCESO-ESCUELAS) |
| --- | --- | --- |
| Nombre | | |
| Cargo | | |
| Fecha | | |
| Firma | | |

---

*Fin de la plantilla. No sustituye dictamen LFPDPPP ni contrato comercial del piloto.*
