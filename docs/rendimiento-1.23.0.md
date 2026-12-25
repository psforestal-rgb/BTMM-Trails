# Informe de implementación: rendimiento del visor 1.23.0

Actualización del 25 de diciembre de 2026: después de probar la copia de prueba `rendimiento/` en un teléfono Android, la 1.23.0 se fusionó en main y se publicó como visor oficial. Ese mismo día se quitaron del sitio la copia de prueba `rendimiento/` y sus herramientas (`tools/construir_rendimiento.js` y `tools/prueba_copia_rendimiento.js`), que siguen en la rama `rendimiento/1.23.0` y en el historial, y las otras dos páginas de prueba (`diseno/` y `diseno-grok/`) con sus generadores, que siguen en el historial del repositorio. El resto del informe se escribió antes de esa prueba y se deja como estaba.

Este informe acompaña la rama `rendimiento/1.23.0`, que parte del commit auditado 90c31f0 (visor 1.22.0) y aplica las mejoras de la auditoría de rendimiento del 24 de diciembre de 2026. La rama no está fusionada con main ni publicada: el sitio sigue sirviendo la 1.22.0.

El trabajo se limitó al visor de la raíz. No cambian el HTML, el CSS, los textos ni los diccionarios de los 12 idiomas (comprobado con `git diff` y con `tools/textos.js`, que da la misma lista de textos que en la 1.22.0). Tampoco cambian los umbrales ni los tiempos de seguridad: 25 m y 10 s del aviso «Fuera del sendero», 25 m de avance desde el acceso, 20 m de regreso, ±30 m de precisión baja, 30 s de vencimiento de la lectura, salto de 50 m, horario, SOS y Wake Lock.

## Qué es medición, qué es simulación y qué no se probó

Ninguna cifra de este informe viene de un teléfono. Los tamaños de archivo y los bytes con gzip son medidas exactas de los archivos. Las peticiones y los bytes de la instalación salen de una simulación del service worker en Node (`tools/medir_sw.js`), con Cache Storage, caché HTTP y red simuladas; los bytes de la simulación cuentan con gzip -9 todo lo que no es imagen, como hace GitHub Pages según la auditoría (que midió en GitHub que `dem.bin` llega con gzip). Las cifras de la interfaz salen de jsdom (`tools/prueba-interfaz/medir_interfaz.js`), que ejecuta el código del visor pero no dibuja: los conteos de operaciones son exactos para ese código, y los milisegundos solo sirven para comparar las dos versiones en este servidor, nunca como tiempo de un teléfono.

No se probó en un teléfono real, ni en Safari o iOS, ni con GPS bajo dosel, ni en modo avión en el campo, ni se midió batería. Tampoco se tomaron capturas de pantalla de la rama: el navegador que tengo disponible solo abre direcciones publicadas, y la rama no se publicó por pedido tuyo. En lugar de las capturas, la rama no cambia ni el HTML ni el CSS, y una comparación en jsdom de todo el estado visible (la hoja con el perfil y las tarjetas, la ventana SOS, el aviso de salida, las flechas y los rótulos) durante 60 lecturas del GPS y después de acercar y alejar el mapa dio un resultado idéntico al de la 1.22.0 en Barajas y en Principal, con pantalla simulada de 360×780, 390×844 y apaisada de 780×360 (en apaisado el visor usa la hoja lateral). Esa comparación no ve colores ni posiciones de dibujo; por eso conviene una revisión visual en un teléfono antes de publicar.

## Rama y commits

La rama es `rendimiento/1.23.0`, con un commit por etapa:

1. a9837fb, etapa 1: guardado sin conexión fiable.
2. 0f44410, etapa 2: la instalación reutiliza lo que la página ya bajó.
3. 47e85ce, etapa 3: apertura sin esperas innecesarias.
4. c77ae0d, etapa 4: menos trabajo por lectura del GPS.
5. 1fb5521, etapa 5: Opciones, limpieza de piezas del mapa y selector.
6. 57aed0f, etapa 6: DEM reversible y precarga sin imágenes de Leaflet.
7. 1e2c0d3, versión 1.23.0, huellas y documentación.
8. El commit de este informe y de la medición de importaciones.

## Comparación antes y después

| Medición | 1.22.0 | 1.23.0 | Tipo |
|---|---|---|---|
| Archivos de la copia sin conexión | 47 | 42 | archivos |
| Primera instalación sin nada en el navegador | 46 peticiones, ~1 235 KB | 41 peticiones, ~1 067 KB | simulación |
| Primera instalación después de abrir el mapa (español, Los Quetzales) | 46 peticiones, ~1 235 KB | 22 peticiones, ~355 KB | simulación |
| Reintento tras un corte en el último archivo | 46 peticiones, ~1 235 KB | 1 petición, ~27 KB | simulación |
| Falla al escribir el registro final | anuncia «Listo sin conexión» | no lo anuncia; dice «Mapa sin guardar» | simulación y jsdom |
| Opciones con todos los archivos pero sin registro | «Listo sin conexión» | «Mapa sin guardar» | jsdom |
| DEM de Los Quetzales | 347 598 B (303 795 con gzip) | 199 217 B (177 854 con gzip) | archivo |
| DEM de Tapantí | 86 376 B (74 931 con gzip) | 50 158 B (44 809 con gzip) | archivo |
| Datos pedidos antes del mapa, diccionario inglés con 300 ms de demora | a los 403 ms | a los 47 ms | jsdom |
| meta.json retenido | el mapa no aparece | el mapa aparece; la fecha llega después | jsdom |
| Capas apagadas en Capas | 3 archivos pedidos al abrir | 0 | jsdom |
| Perfil armado entero, 60 lecturas (Barajas / Principal) | 60 / 60 (271 800 / 555 660 caracteres) | 0 / 0 | jsdom |
| Escrituras del resumen, 60 lecturas | 180 / 120 | 0 / 0 | jsdom |
| Cálculos hacia los extremos, 60 lecturas en Barajas | 600 | 180 | jsdom |
| recorridoCompleto, 60 lecturas | 120 / 60 | 0 / 0 | jsdom |
| Marcadores de flecha creados, 60 lecturas y un acercamiento | 198 | 0 (se reutilizan) | jsdom |
| Medidas del perfil al arrastrar 10 veces en un fotograma | 10 | 1 | jsdom |
| Tiempo medio por lectura (Barajas / Principal) | 17,6 / 15,6 ms | 14,4 / 13,5 ms | jsdom en este servidor, no teléfono |
| Lecturas de la lista de piezas, 24 piezas nuevas con 1 500 guardadas | 24 lecturas, 36 024 entradas | 1 lectura, 1 524 entradas | simulación |
| Opciones: listas leídas | 2 (1 de piezas) | 0 | jsdom |
| Selector: escrituras de la lista al elegir a mano | 2 | 1 | jsdom |

Las proyecciones sobre los senderos siguen siendo las mismas (360 y 600 en las 60 lecturas): no se tocó la proyección de continuidad ni la del aviso de salida.

La decodificación del DEM nuevo tarda 3,5 ms en Los Quetzales y 0,8 ms en Tapantí en Node en este servidor; en un teléfono será más lenta, pero se hace una vez al abrir el parque.

## Qué se hizo en cada etapa

**Etapa 1, guardado fiable.** El service worker anuncia la copia completa solo después de escribir el registro de huellas, releerlo y comprobar que están todos los archivos; la página dice «Listo sin conexión» solo con esa confirmación o cuando la instalación termina. Antes bastaba con que llegaran los archivos, y si el registro no llegaba a escribirse (por ejemplo, sin espacio) el aviso era falso. Una instalación interrumpida se reanuda con lo ya guardado de esa misma versión, comprobando la huella de cada archivo antes de usarlo; un archivo dañado se vuelve a bajar. Al empezar se quita el registro, así una caché a medio rehacer nunca figura como completa. La instalación espera a que cada archivo termine antes de fallar, para que quede guardado todo lo que sí llegó. Si la primera instalación falla, la página cambia el avance por «Mapa sin guardar…», un texto que ya existía en los 12 idiomas. Opciones exige el registro para decir «Listo sin conexión». Una actualización fallida no toca la versión en uso, que sigue sirviendo sin red. También se corrigió un detalle encontrado al probar: una descarga fallida se repetía una vez sin querer, porque el manejo de errores de la copia previa también abarcaba la descarga.

**Etapa 2, sin descargas dobles.** Cada archivo se pide primero con su dirección normal, la misma que usó la página, que el navegador suele tener en su caché HTTP. Se comprueba siempre su huella; si no coincide (una copia vieja del navegador o de la CDN) o la petición falla, se pide como antes, con `?h=` y `cache: 'reload'`. Así se mantiene la protección contra copias viejas, que la auditoría pedía no quitar.

**Etapa 3, apertura.** Los datos del parque no dependen del idioma, así que se piden apenas carga `js/app.js`, mientras llega el diccionario. El parque y el fondo se leen de la dirección y de los ajustes igual que lo hace la interfaz; si no coincidieran, la precarga simplemente no se usa. La imagen del relieve empieza a bajar si es el fondo elegido. `meta.json`, que solo usa «Fuentes y método», ya no detiene el mapa. Límites, vías y curvas se bajan y se arman la primera vez que se muestran; sus archivos siguen en la copia sin conexión, así que se pueden encender sin señal.

**Etapa 4, cada lectura del GPS.** El perfil arma su parte fija (guías, ejes, área, línea, cursor y zona de toque) una vez por sendero y tamaño, y en cada lectura reemplaza solo tu punto y las letras y nombres de desvíos que se corren para no taparlo, y solo si cambiaron. El resultado es el mismo SVG, elemento por elemento, que si se armara entero; una prueba lo compara en los 8 senderos. El resumen de la hoja se arma y se escribe una vez. El recorrido completo y el circuito Barajas–Ojo de Agua se calculan una vez, porque no dependen de la posición. Las flechas hacia la salida reutilizan sus marcadores. Rótulos y flechas se recolocan una vez por fotograma al mover o acercar el mapa, y el cursor del perfil una vez por fotograma al arrastrar. Cada lectura del GPS, el aviso de salida, el de propiedad privada, el horario y el SOS se siguen procesando en el momento, sin esperas.

**Etapa 5, Opciones, piezas del mapa y selector.** Opciones ya no enumera las piezas del mapa guardadas, porque ahí no muestra su número (Capas e Información sí). El tope de 1 500 piezas se mantiene con una cuenta de las piezas nuevas: la lista se lee solo si puede pasarse el tope, una vez por tanda, y se borran las más antiguas como antes. Durante el segundo de espera de una tanda la caché puede tener unas pocas piezas de más. El selector reescribe la lista solo si cambió.

**Etapa 6, DEM y precarga.** El visor usa `dem-r.bin`: los mismos valores de `dem.bin` (decímetros en enteros de 16 bits) guardados como diferencias con una predicción (izquierda más arriba menos diagonal), en zigzag y en bytes variables. Es un 43 % más liviano, reconstruye exactamente los 216 987 valores de los dos parques y da las mismas elevaciones. El formato tiene cabecera e identificador de versión; un archivo dañado se rechaza entero y la página pide entonces `dem.bin` con conexión. `dem.bin` y `dem.json` no cambian porque los leen las copias de prueba. `tools/codificar_dem.js` escribe y revisa el archivo, y `tools/construir_datos.py` lo escribe también, con los mismos bytes (comprobado). La copia sin conexión deja fuera las 5 imágenes de Leaflet: el visor no las usa, porque todos sus marcadores son propios.

## Pruebas ejecutadas

En la 1.22.0, antes de empezar: las 22 corridas de interfaz en jsdom, 32 pruebas del núcleo, 7 del service worker, 24 de diccionarios y las huellas, todas bien. En la 1.23.0, al final: 25 corridas de interfaz (las 22 de antes y 3 nuevas), 35 del núcleo, 14 del service worker, 24 de diccionarios, huellas al día y la misma lista de textos. Después de cada etapa se corrió la batería completa y se midió antes de hacer el commit; ninguna etapa rompió una prueba existente, y ninguna prueba se debilitó.

Las pruebas nuevas cubren lo que pediste: escritura final fallida, reintento, contenido dañado en una copia a medias, copia vieja en la caché HTTP, actualización interrumpida, reapertura sin red, tope de piezas del mapa (`prueba_sw.js`); el aviso de guardado y Opciones (`prueba_guardado.js`); capas que se cargan al mostrarse en los dos parques, `meta.json` retenido y el selector (`prueba_capas.js`); y el perfil por partes comparado con el armado entero en los 8 senderos y en hebreo, dentro y fuera del sendero, con GPS impreciso y con la lectura vencida, más las flechas con SOS (`prueba_perfil.js`). En el núcleo se agregaron la exactitud del DEM, elevaciones iguales, archivos dañados rechazados y que `dem-r.bin` esté al día. Las pruebas existentes ya cubrían los 8 senderos, desvíos, empalmes, ritmos, GPS impreciso y vencido, avisos, SOS, RTL e importaciones, y siguen pasando.

Las importaciones grandes solo se midieron, como pediste: en jsdom, un GPX de 20 000 puntos (1,3 MB) se leyó en 0,6 a 0,8 s, preparar su perfil tomó unos 30 ms y guardarlo ocupa 611 KB del almacenamiento del navegador. Ese código no cambió.

## Estado de cada recomendación

**H1, icono pedido dos veces:** sin cambios. La auditoría no encontró un arreglo seguro sin quitar el favicon o el icono del manifiesto, y quitar cualquiera cambia la apariencia en el navegador o al instalar.

**H2, coordenadas a 6 decimales:** descartada. Ahorraría unos 2,8 KB con gzip y movería los vértices hasta 0,08 m; pediste conservar la precisión cartográfica, y el beneficio no justifica cambiar las coordenadas.

**H3, imágenes de Leaflet:** hecha (etapa 6).

**H4, relieve JPEG con menos calidad:** descartada. Cambia la imagen del fondo predeterminado, y pediste conservar exactamente la apariencia.

**H5, minificar:** descartada. Exige un paso de construcción para la publicación, que hoy sirve el repositorio tal cual, y el código publicado dejaría de ser legible; sería una dependencia nueva.

**H6, iconos en paleta:** descartada, porque cambia los colores del icono de instalación.

**H7, doble descarga:** hecha (etapa 2), con la variante prudente que sugería la propia auditoría.

**H8, DEM:** hecha (etapa 6), con un formato que comprime algo más que la mejor opción medida por la auditoría (en Los Quetzales, 177 854 frente a 196 667 bytes con gzip) y que ahorra también sin compresión.

**H9, curvas en binario:** pendiente. Ahorraría unos 22 KB con gzip, menos que lo hecho, y necesita otro decodificador y otra migración. Conviene hacerla junto con una próxima regeneración de datos, si la querés.

**H10, propiedades no usadas:** descartada. Documentan el origen de los datos y ahorran menos de 2 KB.

**H11, perfil entero en cada lectura:** hecha (etapa 4), con la prueba de equivalencia que pedía la auditoría por su riesgo.

**H12, dos proyecciones:** se mantuvo a propósito. La proyección de continuidad (que sigue el sendero desde la posición anterior) y el punto más cercano que usa el aviso de salida son cálculos distintos, como pediste distinguirlos; unificarlos ahorraría menos de 0,1 ms y pondría en riesgo el aviso.

**H13, seguimiento y rótulos:** hecha en lo que no toca el seguimiento: rótulos y flechas una vez por fotograma (etapa 4).

**H14, diccionario:** hecha de otra forma (etapa 3). No se adelantó el diccionario en el HTML, que sí cambiaría `index.html`; se adelantaron los datos, que son lo que pesa.

**H15, SVG y Canvas:** sin cambios; la auditoría no encontró beneficio y el toque sobre el sendero depende del SVG.

**H16, temporizadores:** sin cambios; son funciones protegidas.

Del informe HTML: lo de los grupos A, B, C y D quedó hecho, salvo la codificación binaria de curvas (H9, pendiente). La compresión reversible del DEM se midió y se aplicó; las importaciones grandes se midieron sin cambiarlas.

## Pendientes y advertencias

`node tools/prueba_diseno.js` y `node tools/prueba_diseno_grok.js` fallan en la rama, porque sus generadores no se actualizaron para el visor 1.23.0 (están fuera de este trabajo). Una versión de esas pruebas sin la revisión del generador pasó: los tres service workers siguen sin borrarse las cachés entre sí y las copias abren sin red. La única diferencia es que `diseno/` ahora baja por su cuenta `dem.bin` y las imágenes de Leaflet (7 archivos, unos 440 KB sin comprimir) cuando el visor principal ya está guardado, porque esos archivos ya no están en la copia del visor principal. Si un día vuelven al diseño, hay que regenerar las copias.

Antes de publicar conviene probar en al menos un Android y un iPhone: que aparezca «Listo sin conexión» al terminar la primera descarga, que el visor abra en modo avión con los dos parques, que el perfil y las flechas se vean igual mientras caminás, y que la versión nueva se ofrezca con «Hay una versión nueva» a quien ya tiene la 1.22.0. Los teléfonos con la 1.22.0 instalada leen el `sw.js` nuevo al abrir, bajan en la actualización solo los archivos que cambiaron (`js/app.js`, `js/nucleo.js` y los dos `dem-r.bin`) y reutilizan el resto por huella.

## Archivos

Cambiaron `js/app.js`, `js/nucleo.js`, `sw.js`, `README.md`, `tools/construir_datos.py`, `tools/prueba_sw.js` y `tools/pruebas_nucleo.js`. Son nuevos `data/quetzales/dem-r.bin`, `data/tapanti/dem-r.bin`, `tools/codificar_dem.js`, `tools/medir_sw.js`, `tools/prueba-interfaz/medir_interfaz.js`, `tools/prueba-interfaz/medir_importar.js`, `tools/prueba-interfaz/prueba_guardado.js`, `tools/prueba-interfaz/prueba_capas.js`, `tools/prueba-interfaz/prueba_perfil.js` y este informe.
