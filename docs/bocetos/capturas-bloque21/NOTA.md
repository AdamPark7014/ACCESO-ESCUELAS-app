# Capturas del bloque 21: rediseño de la inscripción universitaria

Fecha: 2026-12-09. Emulador Android `nexara_phone` (1080×2400, 420 dpi), API local y base desechable con la cuenta de
alumno de la universidad de prueba. Las PNG están a mitad de tamaño.

Decisión de Adam (09-12-2026): «Sí, baja en tono neutro». Los cuatro cambios:

1. Cada sección en una fila compacta con el botón tonal a la derecha (un solo botón lleno: la sección sugerida).
2. Sin barra de navegación inferior en esta pantalla: solo la barra fija de totales y la flecha atrás arriba.
3. El estado de la inscripción en una línea y «Mis materias inscritas» plegada al abrir.
4. «Dar de baja» en gris tonal, igual en claro y oscuro, con la confirmación de créditos y costo antes y después y
   «Deshacer». Ningún aviso va en verde, ámbar ni rojo: son del semáforo de acceso (Tema.kt y Tema.swift).

| Archivo | Qué muestra |
|---|---|
| `android/{claro,oscuro}-01-abierta-plegada.png` | Al abrir: estado en una línea, inscritas plegadas, primera acción a la vista |
| `-02-inscritas-desplegadas` | Inscritas abiertas, «Dar de baja» gris tonal |
| `-03-filas-y-choque` | Filas compactas; el choque y la sección que sí cabe en un solo aviso con ícono |
| `-04-mas-materias` | Prerrequisito: un solo motivo por materia, sin listar secciones |
| `-05-confirmar-baja` | Confirmación con NRC, horario y cifras antes → después |
| `-06-aviso-deshacer` | «Baja de Álgebra · 8 de 20 créditos» con «Deshacer» |
| `-07-esperando` | Mientras se guarda: la barra dice «Guardando…» y su avance corre |
| `-08-deshacer-hecho` | «Volvió Álgebra · 14 de 20 créditos» |
| `-11-horizontal` | Teléfono horizontal: título en una línea, barra de totales en una fila, columna de 640 dp |

iOS no se pudo capturar: no hay Mac y los minutos de GitHub Actions están agotados. El código SwiftUI es espejo del de
Android y pasó una revisión en frío contra las firmas del repo; no se compiló.

Capataz §2g, con un revisor frío distinto en cada ronda: 7, 7, 8.2 y 8.2/10. La cuarta ronda (pulido pedido el 10-12)
dejó bien los botones grises con orilla de 3:1 o más, los íconos de choque (calendario) y bloqueo (candado), la rejilla
«Antes | Después», la línea base y los números tabulares de los totales, una sola familia de grises cálidos y «Deshacer»
en azul claro. El tema se cerró ahí, sin llegar a 10. Detalle en `.ai/RELEVO.md`.
