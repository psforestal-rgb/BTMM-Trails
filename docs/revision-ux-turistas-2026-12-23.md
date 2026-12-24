# Revisión de BTMM Trails desde la mirada del turista

## Repositorio
- **psforestal-rgb/BTMM-Trails**: https://github.com/psforestal-rgb/BTMM-Trails
- Sitio publicado: https://psforestal-rgb.github.io/BTMM-Trails/
- Versión revisada: 1.20.0 (último commit `6fb9ee9`). El sitio publicado es idéntico al repositorio.
- Hice una revisión de solo lectura y no modifiqué nada. La copia local en `/workspace/btmm-trails/repo` sigue sin cambios.

## Qué es la herramienta
Es una **aplicación web instalable (PWA)** para teléfonos. Muestra los senderos de dos parques:
- **PN Los Quetzales**: Ojo de Agua, Barajas y Zeledonia.
- **PN Tapantí**: Principal, Árboles Caídos, Oropéndola, Pava-Catarata y Mirador de la Catarata.

Está hecha con HTML, CSS y JavaScript sin compilar, sobre Leaflet 1.9.4, y se sirve como archivos estáticos en GitHub Pages. No usa servidor propio ni servicios de datos en línea para los senderos. Ofrece:
- la ubicación por GPS, con las distancias y los tiempos a cada extremo y a la salida;
- un perfil altitudinal;
- flechas hacia la salida más rápida;
- avisos si te salís del sendero, de propiedad privada al final de Ojo de Agua y de horario de cierre;
- un botón **SOS** que llama al 9-1-1 y muestra las coordenadas para dictarlas;
- **12 idiomas**, con hebreo, árabe y persa de derecha a izquierda;
- funcionamiento **sin conexión**;
- importación de trazados GPX, KML, KMZ o GeoJSON.

**Cómo lo probé:** lo ejecuté en local con Chrome sin interfaz, en pantallas de 360×740, 320×568 y horizontal de 740×360. Recorrí el flujo completo: pantalla de idioma, los 3 pasos de la bienvenida, el salto con «Ir a los senderos», el mapa, la lista de senderos, Opciones, la leyenda, Capas y SOS. Usé el modo de simulación, un GPS emulado con permiso y otro con permiso denegado, y una recarga sin conexión. Pasaron todas las pruebas automáticas del repositorio: las de cálculos, las del service worker, las de diccionarios y las 17 de interfaz.

## Veredicto
Es una herramienta **muy bien pensada para orientarse y actuar en una emergencia dentro del sendero**. Funciona sin señal, está en muchos idiomas, tiene un SOS claro y da avisos útiles.

Donde queda corta es en lo que el turista necesita **antes de empezar a caminar**:
- qué tan difícil es cada sendero y cómo está el terreno;
- si es apto para niños, personas mayores o sillas de ruedas;
- qué llevar y qué va a ver.

Además, la primera descarga es pesada, la entrada hasta el mapa es larga y varias letras son pequeñas para personas mayores.

## Fortalezas
1. **Seguridad y emergencias.** El botón SOS está visible en la pantalla de idioma, en la bienvenida y en el mapa. Incluye:
   - «Llamar al 9-1-1»;
   - la ubicación lista para dictar: parque, sendero, distancia y tiempo a la salida, y coordenadas WGS84 y CRTM05;
   - la versión en español para el operador;
   - los botones Copiar y Enviar;
   - consejos para quien está acompañado o solo;
   - flechas hacia la salida.

   También avisa que casi no hay señal telefónica, que después del final de Ojo de Agua hay propiedad privada y cuándo llega el cierre o el último ingreso.
2. **Idiomas.** Hay 12, la elección se recuerda y la pantalla inicial es clara. Los idiomas de derecha a izquierda están bien resueltos, con el 9-1-1 y las coordenadas aislados para que no se inviertan. Los nombres oficiales se mantienen en español, igual que en los rótulos del parque.
3. **Modo sin conexión.** Comprobé que, tras abrirlo una vez, abre sin red con los senderos, el relieve y el perfil. El fondo de relieve siempre está disponible sin conexión, y en Capas se informa el estado de lo guardado.
4. **Información del sendero durante la caminata.** Muestra la distancia y el tiempo a cada extremo o a la salida, el desnivel, la precisión del GPS y el sentido de marcha. El ritmo se ajusta al avance real y los tiempos dicen «sin paradas».
5. **Accesibilidad base.** Hay ventanas modales con el foco atrapado, botones con nombre accesible, avisos anunciados a lectores de pantalla y objetivos táctiles de al menos 44 px en los controles principales. No se prohíbe ampliar la página, los contrastes de texto medidos cumplen, y hay una leyenda «Cómo leer el mapa».
6. **Privacidad.** No hay analítica, cookies ni servicios de terceros, salvo las teselas de OpenStreetMap y Esri cuando se elige ese fondo. La ubicación y los ajustes quedan solo en el teléfono.
7. **Normas con fuente.** El horario, las recomendaciones y las prohibiciones vienen de la página oficial del SINAC, con la fecha en que se consultó.

## Problemas y recomendaciones

### A. Preparación y claridad para elegir sendero
- **Alta — No hay dificultad, tipo de terreno, pendiente máxima ni accesibilidad del sendero.** La lista solo da distancia, desnivel y tiempo (por ejemplo, «1.53 km · ↑ 93 m · ↓ 50 m · one way ≈ 24 min»). Una familia con niños, una persona mayor o alguien con movilidad reducida no sabe si el sendero le sirve. El perfil muestra la forma, pero no las escaleras, el barro, las raíces ni las pasarelas.
  - *Recomendación:* agregar a cada sendero una ficha breve con dificultad (fácil, moderado o difícil), superficie y terreno, pendiente máxima, aptitud para niños o personas mayores, si hay escaleras o zonas resbalosas, y puntos de interés. Validarla con el personal del parque.
- **Media — Falta información sobre qué llevar y sobre servicios.** En Los Quetzales las recomendaciones solo hablan de ropa cómoda y calzado cerrado; en Tapantí sí se menciona llevar capa, repelente y bloqueador. No se indica agua, linterna, baños, agua potable ni clima.
  - *Recomendación:* un bloque «Antes de salir» con lo que conviene llevar y los servicios disponibles, marcado como información del personal del parque, igual que el aviso de señal.
- **Media — No hay contenido de biodiversidad ni cultural.** Siendo el PN Los Quetzales, no hay nada sobre el quetzal, la flora, la fauna o la historia del lugar.
  - *Recomendación:* puntos de interés con foto y un texto corto, pensados también para familias y niños. Se pueden guardar sin conexión.
- **Baja — Las letras I, F y B no se explican al llegar al mapa.** La leyenda existe, pero está escondida en Opciones → «Cómo leer el mapa».
  - *Recomendación:* mostrar un «?» discreto en el mapa o un aviso breve la primera vez que se abre.

### B. Primera impresión y entrada
- **Media — Son demasiados pasos antes del mapa.** En la primera visita se pasa por: elegir idioma, paso 1, paso 2, paso 3 con la aceptación, y recién ahí el mapa. «Ir a los senderos» lleva igual a una pregunta de aceptación. Además, cada vez que cambia el texto de la bienvenida se vuelve a pedir la aceptación, lo que ya pasó en 1.17, 1.18.1 y 1.19.
  - *Recomendación:* mantener la aceptación si el parque lo exige, pero poner horario, último ingreso y aviso de señal en una tarjeta visible en el mapa. Así se pueden acortar los pasos sin perder la información clave.
- **Media — En la pantalla de idioma, japonés y chino quedan fuera de la vista a 360×740.** La lista se desplaza (835 px de contenido en 674 px visibles), pero no hay ninguna señal de que siga hacia abajo. Un visitante japonés o chino podría creer que su idioma no está.
  - *Recomendación:* poner primero el idioma del navegador (`navigator.language`, que hoy no se usa), mostrar los nombres en dos columnas o con filas más bajas, o agregar un degradado o flecha que indique que se puede desplazar.
- **Baja — «Ir a los senderos» parece un enlace secundario.** Está subrayado en la esquina superior derecha, y compite poco con «Siguiente».
- **Baja — El español usa voseo** («Conocés», «confirmás», «Permití», «Detenete»). Para turistas de España, México u otros países suena regional, aunque se entiende.
  - *Recomendación:* usar una forma neutra con «tú» o impersonal («¿Conoces…?», «Permite el acceso…»).
- **Baja — Los avisos de traducción se repiten mucho.** «Traducción del texto oficial en español. Si hay diferencias, vale el texto en español» aparece en cada paso de la bienvenida y en SOS, y ocupa espacio.
  - *Recomendación:* mostrarlo una sola vez por pantalla.

### C. Sin conexión, rendimiento y datos
- **Alta — La primera descarga es pesada.** El service worker precarga 47 archivos, unos **3,4 MB sin comprimir y unos 1,45 MB comprimidos**. Lo más pesado son las curvas de nivel de Los Quetzales (`data/quetzales/curvas.geojson`, 1,29 MB, unos 309 KB comprimido), el modelo de elevación y la imagen de relieve (unos 590 KB entre los dos). Eso ocurre justo donde hay poca señal, muchas veces al llegar, y hay que abrirlo **antes** de entrar.
  - *Recomendación:*
    - simplificar o recortar las curvas, o guardarlas en formato binario o TopoJSON comprimido;
    - precargar primero lo esencial (aplicación, senderos y relieve) y las curvas y el otro parque después;
    - promover con QR en la entrada o la boletería que se abra e instale antes, con wifi, y mostrar el progreso de la descarga.
- **Media — Los fondos de OpenStreetMap y satélite solo quedan sin conexión si se recorrieron antes a mano** (Capas lo explica). Un turista que no lo sepa verá el mapa en blanco sin señal.
  - *Recomendación:* cuando haya conexión, precargar automáticamente las teselas de la zona de los senderos en los niveles de zoom útiles, si las políticas de uso lo permiten; si no, dejar el relieve como fondo predeterminado, como ya ocurre.
- **Baja — Safari en iPhone puede borrar lo guardado** de sitios que no se usan durante unos 7 días. Conviene recomendar instalarlo en la pantalla de inicio, algo que Opciones ya explica.

### D. Accesibilidad (personas mayores, baja visión, lectores de pantalla)
- **Media — Hay textos pequeños.** El nombre del parque en el botón superior mide 10,5 px, los rótulos de las vías y los ejes del perfil 11,5 px, y la atribución 10 px (`css/estilos.css`, líneas 24 y siguientes). Además, todos los tamaños están en px, así que la preferencia de tamaño de letra del navegador no los agranda.
  - *Recomendación:* subir a 12 px o más lo que sea información, y usar rem para respetar el tamaño de letra del sistema. Opcionalmente, ofrecer un modo «letra grande».
- **Media — Los nombres se cortan en pantallas de 320 px.** Se ve «PN LOS QUETZ…» y «Ojo de A…».
- **Media — El mapa y el perfil no se pueden usar con teclado ni con lector de pantalla.** El mapa tiene `role="application"` y las líneas de los senderos no reciben foco ni tienen etiqueta (`tabindex` nulo). El perfil (`#perfil`, `index.html` línea 89) es `role="img"` y solo responde al toque o arrastre.
  - *Recomendación:* la lista de senderos ya ofrece una alternativa accesible, así que conviene anunciarla mejor. Al perfil se le podría agregar un resumen textual (distancia, desnivel y altitud mínima y máxima) y manejo con flechas del teclado.
- **Baja — Si se deniega la ubicación, el mensaje no dice cómo activarla.** Muestra «Ubicación denegada. Permití el acceso…» (`js/app.js` línea 819) sin explicar cómo hacerlo en iPhone o Android. Para un turista poco técnico, eso es un callejón sin salida.
  - *Recomendación:* agregar pasos breves según el sistema.
- **Baja — Las casillas de «GPS y batería» miden 20×20 px.** La etiqueta completa sí se puede tocar, así que el impacto es menor.
- **Baja — Los enlaces «serviciosenlinea.sinac.go.cr» y «Ver la página» miden unos 22 y 17 px de alto**, menos de los 44 px recomendados.

### E. Idiomas, unidades y confianza
- **Alta — Las traducciones las hizo una IA y ningún hablante nativo las revisó.** El propio README lo dice para todos los idiomas, incluidos los textos nuevos de 1.17 a 1.20. Esto es delicado en las normas y en el SOS.
  - *Recomendación:* revisión por hablantes nativos, empezando por inglés, SOS y normas. Guardar un registro de qué textos ya se revisaron.
- **Media — Solo hay unidades métricas.** Los visitantes de EE. UU. piensan en millas y pies.
  - *Recomendación:* una opción km/mi, o mostrar ambas unidades en inglés cuando el sistema esté configurado en imperial.
- **Baja — Los idiomas con alfabetos no latinos dejan nombres y referencias en español.** Es una decisión razonable, pero conviene explicarla en la ayuda.

### F. Mapa, GPS y detalles técnicos
- **Baja — El botón «Mi ubicación» pasa a decir «Siguiendo» / «Following»** cuando el GPS está activo (`js/app.js` línea 1541; `js/i18n/en.js` línea 237). Es ambiguo: no queda claro qué se sigue.
  - *Recomendación:* «Centrar en mí» o «Siguiendo mi ubicación».
- **Baja — En SOS, la línea CRTM05** es útil para el personal del parque, pero confunde a un turista. Podría ir como dato secundario.
- **Baja — El enlace de respaldo `sms:?&body=`** (`js/app.js` línea 1714) solo se usa si el navegador no tiene `navigator.share`. En algunos Android el formato `sms:?body=` es más compatible. Conviene probarlo en un Android real.
- **Baja — Los avisos de horario duran 15 s y salen una sola vez por sesión** (según el README de 1.20.0). Un aviso de cierre o de llegada después del cierre es crítico: debería quedarse visible, o poder volver a consultarse, mientras dure la condición.

## Mejoras rápidas
1. Poner primero en la pantalla de idioma el idioma del navegador, y hacer visible que la lista sigue hacia abajo.
2. Agregar en la lista de senderos una etiqueta de dificultad y una nota corta de terreno o aptitud.
3. Subir los textos de 10 a 11,5 px y pasar los tamaños a rem.
4. Explicar en el mensaje de ubicación denegada cómo volver a permitirla, según el sistema.
5. Renombrar «Siguiendo» a «Centrar en mí».
6. Dejar fijo el aviso de cierre o de llegada tarde mientras dure la condición.
7. Reducir el peso de `curvas.geojson` de Los Quetzales y mostrar el progreso de la descarga sin conexión.
8. Poner un «?» de leyenda en el mapa.
9. Revisar con hablantes nativos las traducciones de SOS y de las normas, empezando por inglés.

## Lo que no pude comprobar
- No probé en teléfonos reales (iPhone o Android), ni el GPS real bajo el bosque, ni la instalación en la pantalla de inicio, ni las llamadas `tel:911`.
- No probé lectores de pantalla reales (VoiceOver o TalkBack).
- No evalué la calidad de las traducciones como hablante nativo.
- No hay personas usuarias reales en la prueba; las observaciones salen del código, de las capturas y del comportamiento en Chrome.
- Como la revisión fue a las 10:30 p. m. hora de Costa Rica, los avisos de «el parque ya cerró» que aparecen en las capturas son el comportamiento esperado, no un error.

Capturas y scripts de prueba: `/workspace/btmm-trails/qa/shots/`.
