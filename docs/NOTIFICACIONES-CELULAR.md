# Notificación al celular: «ya está en la escuela»

Decisión de Adam, 28-12-2026: **«App con notificación, y correo»**. WhatsApp queda para «no llegó».

El código está completo en el servidor, Android y iPhone. Sin las llaves de abajo no suena nada y el aviso sale solo
por correo: ni el servidor ni las apps fallan. Ninguna llave va al repositorio; viven en `C:\dev\secrets\quillslate`.

## 1. Android: proyecto de Firebase (gratis)

1. En <https://console.firebase.google.com> crea un proyecto. Google Analytics no hace falta.
2. Agrega una app **Android** con el paquete `mx.accesoescuelas.movil` y descarga `google-services.json`. No se copia
   al repositorio; de ahí salen cuatro datos.
3. Ponlos en `apps/movil-nativo/android/local.properties` (Git lo ignora):

   | Propiedad | De dónde sale en `google-services.json` |
   |---|---|
   | `FCM_APP_ID` | `client[0].client_info.mobilesdk_app_id` |
   | `FCM_API_KEY` | `client[0].api_key[0].current_key` |
   | `FCM_PROYECTO` | `project_info.project_id` |
   | `FCM_REMITENTE` | `project_info.project_number` |

   Con solo algunos de los cuatro, el paquete de tienda no se genera. Con ninguno, sale sin notificaciones y lo avisa.
4. En Configuración del proyecto, Cuentas de servicio, genera una **llave privada** (otro JSON). Esa es la del servidor:
   en base64 y en una sola línea va en `FCM_CUENTA_DE_SERVICIO` del `.env` del servidor.

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("cuenta-de-servicio.json"))
   ```

La versión de pruebas usa otro paquete (`mx.accesoescuelas.movil.debug`): para que suene ahí hay que darla de alta como
segunda app en el mismo proyecto de Firebase y usar sus datos.

## 2. iPhone: llave de Apple

Va directo por Apple, sin Firebase. Requiere la cuenta de Apple Developer que también pide el App Store.

1. En <https://developer.apple.com/account>, Identifiers, activa **Push Notifications** en `mx.accesoescuelas.movil`.
   Los perfiles de firma hechos antes hay que generarlos otra vez.
2. En Keys crea una llave con **Apple Push Notifications service**. El `.p8` se descarga una sola vez.
3. En el `.env` del servidor: `APNS_LLAVE` (el `.p8` en base64), `APNS_LLAVE_ID`, `APNS_EQUIPO_ID` y
   `APNS_APP_ID=mx.accesoescuelas.movil`. `APNS_ENTORNO=pruebas` solo si la app se instaló desde Xcode.

## 3. En el servidor

- `AVISOS_ACCESO_CANALES` tiene que quedar **vacío** (o `INAPP,PUSH,CORREO`). Si dice `INAPP`, no sale ni el correo.
- Orden: migración, API, y después las apps.
- **Correo:** es uno por niño, por tutor, por entrada y por salida. 500 niños con un tutor son unos 1,000 al día y
  20,000 al mes. Si el plan de correo no alcanza, `INAPP,PUSH` lo quita sin tocar código.

## Cómo se comporta

- La notificación sale además del correo, no en vez de él. Cada familia lo cambia en «Cómo te avisamos».
- Si el correo falla se reintenta solo el correo: el teléfono no vuelve a sonar (`Notificacion.pushEn`).
- A un teléfono apagado no le llega tarde: caduca a la hora, igual que el aviso.
- Cada teléfono recibe lo de quien tiene la sesión. Al cerrar sesión deja de recibir; si entra otra cuenta, pasa a ella.
  Si la sesión solo venció, sigue recibiendo. Tras cambiar la contraseña hay que volver a entrar.
- Desinstalar la app da de baja el teléfono en el siguiente envío.
- El permiso se pide una vez, cuando la familia ya ve a sus hijos. Si lo negó, «Cómo te avisamos» lo dice y lleva a los
  ajustes.
- Android usa el id de instalación de Firebase (FID), no el token de registro: Google lo está retirando
  (<https://firebase.google.com/docs/cloud-messaging/migrate/tokens-to-fids>).

El texto lleva el nombre del niño y la hora, y pasa por Google o Apple: están en el anexo de subencargados de
`CONTRATO-ENCARGO.md`. En Android, con «ocultar contenido» en la pantalla de bloqueo no se ve el nombre.
