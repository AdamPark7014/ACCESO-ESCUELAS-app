# Capturas de Google Play: teléfono

Ocho capturas de la app de Android de QuillSlate («solo accesos»), de 1080 x 1920 px, PNG, sin transparencia. Salen
del emulador contra el servidor simulado, así que todo lo que se ve es de ficción: no hay datos de personas ni de un
colegio reales (familia, hijos, grupos, importes y avisos son los de `scripts/capturas-ios/servidor-simulado.mjs`).
La barra de estado va limpia: 9:41, Wi-Fi lleno y batería al 100 %.

| Archivo | Qué muestra |
| --- | --- |
| `01-hoy-hijos-entrando.png` | «Hoy» de la familia: cuántos de sus hijos ya entraron, lo que debe, cada hijo con su entrada y los días sin entrada del periodo con el paso directo a justificar. |
| `02-aviso-entrada-salida.png` | «Avisos»: quién entró y quién salió (entrada y salida con su propio ícono), por día, con lo no leído marcado. |
| `03-dia-del-hijo.png` | El día de un hijo: ayer, con la hora de entrada y de salida, y las flechas para ir al día anterior o al siguiente. |
| `04-pagos.png` | «Pagos»: lo que se debe, lo vencido, los recibos ya pagados y el botón de pago en línea por tarjeta. |
| `05-justificante.png` | «Avisar que no va»: quién, cuándo y por qué, y el botón que se enciende cuando el aviso está completo. |
| `06-privacidad-rostro.png` | «Privacidad y rostro»: el aviso de privacidad y el permiso de cada hijo para entrar con la cara, con la opción de retirarlo. |
| `07-jornada-maestro.png` | «Mi jornada» del maestro: cuántos alumnos entraron hoy, filtros por quién falta o llegó tarde y sus grupos. Solo consulta. |
| `08-como-te-avisamos.png` | «Cómo te avisamos»: por cada tipo de aviso, si se quiere y por dónde (en la app, WhatsApp, SMS, correo, teléfono). |

## Cómo regenerarlas

Todo se corre desde `C:\dev\apps\ACCESO-ESCUELAS-app` en PowerShell. No hace falta ninguna contraseña real: el
servidor simulado acepta cualquier contraseña para las cuentas de simulación.

1. Servidor simulado, con el pago en línea encendido (sin esto `04-pagos.png` no tiene botón de pago):

   ```powershell
   $env:SIM_MEDIOS = 'STRIPE'
   node scripts/capturas-ios/servidor-simulado.mjs servir --puerto 4010
   ```

   Para ver el estado de alarma del maestro («lector sin señal») se arranca además con `SIM_DIA_SIN_PASOS=1`; las
   ocho capturas de esta carpeta se hicieron **sin** esa variable.

2. APK de depuración apuntando al servidor simulado (`10.0.2.2` es el equipo anfitrión visto desde el emulador):

   ```powershell
   Set-Location apps\movil-nativo\android
   .\gradlew.bat assembleDebug --offline "-PAPI_BASE_URL_DEBUG=http://10.0.2.2:4010/api"
   adb install -r app\build\outputs\apk\debug\app-debug.apk
   ```

3. Emulador de 1080 x 2400 (Android 14). Se fuerza el tamaño de Play y el reloj de la barra de estado:

   ```powershell
   adb shell wm size 1080x1920
   adb shell settings put global sysui_demo_allowed 1
   adb shell am broadcast -a com.android.systemui.demo -e command enter
   adb shell am broadcast -a com.android.systemui.demo -e command clock -e hhmm 0941
   adb shell am broadcast -a com.android.systemui.demo -e command battery -e level 100 -e plugged false
   adb shell am broadcast -a com.android.systemui.demo -e command network -e wifi show -e level 4 -e fully true
   adb shell am broadcast -a com.android.systemui.demo -e command notifications -e visible false
   ```

   El día de las capturas es el del servidor simulado (que cuenta «hoy» con el reloj del equipo): «Ayer», «9 dic» y
   los días sin entrada salen de ahí. Si se regeneran otro día, la fecha de la barra y de los avisos cambia.

4. Cuentas de simulación (tema claro, tamaño de letra normal, `adb shell pm clear mx.accesoescuelas.movil.debug` entre
   una cuenta y otra):

   - Familia: `patricia.flores0@familia.sim.quillslate.com`. Capturas 01 a 06 y 08.
   - Maestro: `docente01@sim.quillslate.com`. Captura 07.

5. Recorrido de la familia, una captura por pantalla: «Hoy» (01), pestaña «Avisos» (02), pestaña «Pagos» (04), de vuelta
   en «Hoy» la tarjeta de Diego y la flecha de «día anterior» (03), «Avisar que no va» de Héctor con el motivo
   «Enfermedad» elegido (05), pestaña «Más» y «Privacidad y rostro» (06), y «Cómo te avisamos» (08). Se captura con
   `adb exec-out screencap -p > archivo.png`.

6. Al terminar se devuelve el emulador a como estaba:

   ```powershell
   adb shell wm size reset
   adb shell am broadcast -a com.android.systemui.demo -e command exit
   ```

Se revisan una por una a ojo antes de subirlas. Subir a Play Console no es parte de este paso: las tiendas se publican
solo desde GitHub Actions, y solo con el visto bueno del capataz de diseño.
