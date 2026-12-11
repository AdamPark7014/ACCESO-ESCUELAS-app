# Capturas de App Store: iPhone

Pendientes. En esta carpeta no hay ninguna captura de iPhone a propósito: no se inventan ni se arman a mano a partir de
las de Android. Cuando toque, las genera el flujo de GitHub Actions `.github/workflows/ios-capturas.yml`, que arranca el
servidor simulado (`scripts/capturas-ios/servidor-simulado.mjs`, datos de ficción) y corre en el simulador de iOS las
pruebas de interfaz de `apps/movil-nativo/ios/UITests/CapturasUITests.swift`. De cada pantalla guarda el PNG en el
`.xcresult` del flujo y, con `CAPTURAS_DIR`, también como archivo.

Las capturas salen del flujo como artefacto `capturas-ios`. Ojo: el flujo arranca el servidor sin `SIM_MEDIOS=STRIPE`,
así que «Pagos» sale sin botón de pago en línea (con la nota «El colegio todavía no recibe pagos en línea»); para que
salga con botón hay que agregar esa variable al paso del servidor en `ios-capturas.yml`.

Las pruebas recorren la familia (Hoy, Pagos, Avisos, Más, Justificantes, Privacidad, Cómo te avisamos, día del hijo y
«Avisar que no va»), el alumno y el maestro (jornada y un grupo abierto).

Antes de subir algo a App Store Connect hay que:

1. Correr `ios-capturas.yml` desde `main` con el código nuevo (el diseño de iOS se rehízo en este bloque y no se ha
   compilado todavía, solo está revisado a mano).
2. Revisar cada PNG a ojo (texto cortado, botones tapados, datos de ficción) y pasar el capataz de diseño.
3. Pasarlas a los tamaños que pide App Store Connect para iPhone y guardarlas aquí, junto con un `LEEME.md` como el de
   `docs/store/android/play/telefono/LEEME.md`.

La publicación a las tiendas es solo desde GitHub Actions y nunca antes de que el capataz dé 10/10.
