# Senderos PN Los Quetzales y PN Tapantí — visor

Aplicación web instalable (PWA) para ver en el teléfono los senderos del Parque Nacional Los Quetzales y del Parque Nacional Tapantí-Macizo de la Muerte (sector Tapantí), con:

- tu ubicación actual en el mapa (GPS del teléfono, con círculo de precisión y rumbo);
- perfil altitudinal de cada sendero, con tu posición marcada;
- distancia a lo largo del sendero hasta el inicio y hasta el final;
- tiempo estimado hacia el inicio o hacia el final, según subas o bajes;
- funcionamiento sin conexión (los senderos, el relieve, las curvas y los límites de los dos parques quedan guardados al abrirla una vez);
- cambio de parque, para ver los senderos del otro antes de ir.

Diseñada primero para teléfono (probada a 360 px de ancho). Sin servidor propio: son archivos estáticos para GitHub Pages.

## Uso

1. Abrí [el visor](https://psforestal-rgb.github.io/BTMM-Trails/) con conexión. Si aparece «Hay una versión nueva», tocá el aviso. En **Opciones** (arriba a la derecha) comprobá que diga **Listo sin conexión** antes de salir. Usá el fondo de relieve para tener cobertura local.
2. Podés instalarlo desde el menú del navegador en Android o desde Compartir → Agregar a inicio en iPhone.
3. Tocá el nombre de arriba para elegir el **parque** (PN Los Quetzales o PN Tapantí) y el sendero. También podés cambiar de parque con «Ver PN …» en **Opciones**. Si tu ubicación cae en el otro parque, el visor te lo indica una vez. En Los Quetzales: Ojo de Agua, Barajas (con el desvío al mirador) o Zeledonia. En Tapantí: Principal, Árboles Caídos, Oropéndola, Pava-Catarata (con su desvío) y el Mirador de la Catarata. La primera vista muestra la **ida** y el **total de ida y vuelta** por el mismo camino. En Barajas y Pava-Catarata la ida incluye el desvío de ida y vuelta, y el total lo cuenta una sola vez. Los ramales se miden desde el cruce con su sendero.
4. En el parque, tocá **Mi ubicación** y permití la ubicación precisa. Con selección automática se destaca el sendero cercano. Cuando la lectura es adecuada, las tarjetas indican lo que falta hasta cada extremo y el punto azul aparece también en el perfil. Si elegiste un sendero se mantiene esa selección.
5. Tocá o arrastrá sobre el **perfil altitudinal** para ver la altura y el punto correspondiente del mapa. Con **Perfil** podés plegar o desplegar la gráfica.
6. El ritmo automático ajusta el tiempo a tu avance. En **Opciones** podés elegir uno de los tres ritmos fijos, detener el GPS, cambiar capas, consultar las fuentes o importar un trazado GPX, KML, KMZ o GeoJSON (admite CRTM05 en GeoJSON). Los archivos importados quedan en ese teléfono.

### Modo de prueba (sin estar en el parque)

`?simular=<id>` recorre un sendero con una posición simulada. Podés ajustar `desde` (metros desde el inicio), `velocidad` (m/s, por defecto 1,2) y `desvio` (metros de desplazamiento lateral, para probar «fuera del sendero»).

Ids (se aceptan también con guiones y sin tildes): `ojo-de-agua`, `barajas`, `zeledonia`. En Tapantí se agrega `parque=tapanti`: `principal`, `arboles-caidos`, `oropendola`, `pava-catarata`, `mirador-catarata`, por ejemplo `?parque=tapanti&simular=oropendola`. El parque se elige con `?parque=quetzales` o `?parque=tapanti`; sin ese parámetro abre el último que usaste. [Probar a 500 m del inicio de Barajas](https://psforestal-rgb.github.io/BTMM-Trails/?simular=barajas&desde=500&velocidad=0.9). Esta prueba usa una posición ficticia, sin encender el GPS. Tocá «Simulación · Salir» para volver al visor.

## Página de prueba con la identidad visual nueva

[diseno/](https://psforestal-rgb.github.io/BTMM-Trails/diseno/) es una copia del visor con una identidad visual de prueba: los colores del sitio público del SINAC (verde de la barra `#67a961`, verde oscuro del banner `#407b30`, verde del logo `#779f60`, celeste del logo `#70caed`, cian `#29d8e1` y naranja del programa de turismo `#e6652b`, medidos el 24 de diciembre de 2026 en la página del PN Los Quetzales) y dibujos propios del bosque montano: quetzal macho, danta centroamericana (*Tapirus bairdii*, sin crin), coyote, colibrí garganta de fuego (*Panterpe insignis*), roble con hojas enteras, bromelia, helecho arborescente y sombrilla de pobre. El visor principal no cambia.

- Colores de texto y botones: verde primario `#2a5c22` (texto blanco encima: 7,9 a 1), `#407b30` para etiquetas sobre blanco (5,1 a 1), texto `#1b3317` (13,7 a 1). El verde de la barra del SINAC no alcanza con texto blanco (2,8 a 1) y solo se usa como decoración. El mapa, los senderos, el punto de ubicación, el SOS y los avisos conservan sus colores.
- Animaciones solo en la pantalla de idioma, la bienvenida (neblina, colibrí y colas del quetzal, con pocas repeticiones) y el aviso de descarga (un báculo de helecho); ninguna en el mapa. Con «reducir movimiento» no se anima nada. En idiomas de derecha a izquierda la escena se refleja.
- No choca con el visor principal en el mismo sitio: tiene su propio service worker (alcance `diseno/`), cachés `pnlqd-app-…` y `pnlqd-teselas-v1` (el visor principal solo borra las `pnlq-app-…`), y ajustes guardados aparte (`pnlqd-visor-ajustes`, `pnlqd-visor-importados`), así que pide su propio idioma y su propia aceptación. Lee los datos, Leaflet y los íconos de la carpeta principal; si el teléfono ya tiene el visor principal guardado, reutiliza esas copias y solo baja sus 19 archivos propios. Lleva `noindex` para que los buscadores no la muestren.
- Se arma desde el visor principal con `node tools/construir_diseno.js` (fuentes en `tools/diseno/`); no se edita a mano. `node tools/prueba_diseno.js` comprueba que esté al día, la separación de cachés y ajustes, las huellas, la convivencia de los dos service workers y que «reducir movimiento» apague cada animación. Las 22 pruebas de interfaz pasan también sobre la copia.

## Propuesta de arte en diseno-grok/

[diseno-grok/](https://psforestal-rgb.github.io/BTMM-Trails/diseno-grok/) es otra copia de prueba, con la escena del bosque montano, el báculo de descarga y la paleta SINAC de la propuesta de Grok. No reemplaza `diseno/` ni el visor principal. Se arma con `node tools/construir_diseno_grok.js` (fuentes en `tools/diseno-grok/`). Usa cachés `pnlqg-app-…` y `pnlqg-teselas-v1`, ajustes `pnlqg-visor-…` y un service worker con alcance `diseno-grok/`. `node tools/prueba_diseno_grok.js` comprueba que esté al día y que los tres service workers no se borren las cachés entre sí.

## Página de prueba del rendimiento 1.23.0 en rendimiento/

[rendimiento/](https://psforestal-rgb.github.io/BTMM-Trails/rendimiento/) es una copia de prueba del visor 1.23.0 (mejoras de rendimiento), que se usó para probarla en el teléfono antes de pasarla al visor oficial; desde el 25 de diciembre de 2026 el visor oficial ya es la 1.23.0. Misma apariencia, textos y funciones que el visor; solo cambia que guarda todo aparte: cachés `pnlqr-app-…` y `pnlqr-teselas-v1`, ajustes `pnlqr-visor-…` (idioma, aceptación de las normas y trazados importados) y un service worker con alcance `rendimiento/`. Lee los datos, Leaflet y los íconos de la carpeta principal; `data/<parque>/dem-r.bin` es el mismo archivo que usa el visor oficial. Está fuera de los buscadores. La arma `node tools/construir_rendimiento.js <carpeta del sitio>`, y `node tools/prueba_copia_rendimiento.js <carpeta del sitio>` comprueba que esté al día y que los cuatro service workers no se borren las cachés entre sí. No se edita a mano.

## Fuentes de datos

| Capa | Fuente | Notas |
|---|---|---|
| Senderos, Los Quetzales | Catálogo de la app Mantenimiento de Senderos PNLQ (repositorio BTMM-Senderos, `TRAIL_DATA` en `index.html`), CRTM05. Ojo de Agua y Barajas corregidos en 1.5.0 con un GPX unificado de un Garmin GPSMAP 65s (seis caminatas del 21 jul. al 5 oct. de 2026). Zeledonia redibujado en 1.6.6 con 37 waypoints del mismo GPS (17 dic. 2026) | El repositorio del catálogo no documenta el método de levantamiento. Detalle de qué cambió en «Trazados (1.5.0)» y «Cambios en 1.6.6». |
| Senderos, Tapantí | Shapefile «senderos» (5 archivos POLYLINEZ, CRTM05): recorridos de GPS Garmin grabados el 17 ago. 2022 | Depurados y suavizados en 1.5.0; ver «Trazados (1.5.0)». |
| Límites | SINAC, Áreas Silvestres Protegidas v2023 (PN Los Quetzales = código P28; PN Tapantí-Macizo de la Muerte = código P24; geometría 2019-11-19-001), vía capa ya descargada y documentada en el repositorio ForestAlert | Se dibuja solo el borde de cada área, recortado a la extensión de cada parque (el corte del recorte no se dibuja como límite). Se muestran también las ASP vecinas que entran en el recorte. |
| Elevación | Copernicus GLO-30 DSM (ESA / Airbus), tesela N09 W084 (cubre los dos parques), 1″, alturas sobre EGM2008 | Modelo de **superficie**: bajo bosque incluye parte del dosel. Sirve para la forma del perfil y el desnivel relativo; la cota absoluta puede quedar alta. |
| Mapa base en línea | OpenStreetMap (teselas estándar) y Esri World Imagery | Solo con conexión; se guardan las teselas ya vistas (máx. 1500). No se descargan zonas completas por las políticas de uso de esos servicios. |

No se usan rutas de Wikiloc, AllTrails u otras redes como senderos oficiales.

## Método

- **Proyección:** los senderos en CRTM05 (EPSG:5367) se pasan a WGS84 con PROJ al construir los datos. Para archivos GeoJSON en CRTM05 cargados por la persona, el visor usa su propia Transversa de Mercator (serie de Krüger, k₀ = 0,9999, λ₀ = −84°, FE = 500 000 m; diferencia con PROJ < 1 mm en las pruebas; se ignora el ajuste CR05→WGS84 de 4–20 cm).
- **Orientación:** en Los Quetzales, el inicio de cada sendero es el extremo más cercano al acceso común (centroide de las entradas del catálogo, CRTM05 520010, 1063047). En Tapantí, Principal empieza en la entrada (extremo norte, CRTM05 523656, 1079264); Árboles Caídos, Oropéndola y Pava-Catarata empiezan en su empalme con Principal, y el Mirador de la Catarata en su empalme.
- **Perfil:** remuestreo cada 10 m sobre el trazado, interpolación bilineal en el DEM, media móvil centrada de 50 m (ventana simétrica que se acorta en los extremos). Ascenso y descenso acumulados con histéresis de 2 m. Donde el sendero trae `correccion_z` (hoy solo Zeledonia), se suma al DEM antes de suavizar; ver «Cambios en 1.6.6».
- **Posición sobre el sendero:** proyección ortogonal al segmento más cercano (en un plano local equirrectangular, error < 0,1 % a esta escala). Se calculan distancias restantes con lecturas de menos de 30 s, precisión de hasta 30 m y posición filtrada a 25 m o menos del trazado. En otro caso se muestra el recorrido completo. La distancia lateral no se suma a la distancia a los extremos.
- **Filtro de la ubicación (desde 1.1.0):** filtro de Kalman de posición constante en metros locales. La incertidumbre crece con el tiempo según una velocidad de proceso de máx(2,5 m/s, 2 × la velocidad que informa el GPS); cada lectura pesa según su precisión informada. Se ignora una lectura con precisión peor que 60 m y peor que 3 veces la incertidumbre actual (típico de la ubicación por red), y se reinicia el filtro tras 60 s sin lecturas. Un salto de más de 50 m incompatible con ambas incertidumbres se confirma antes de aceptarlo (desde 1.6.7): el punto se queda en la estimación anterior hasta que una segunda lectura, a no más de máx(20 m, 3 × la precisión combinada) más lo que permite la marcha, lo confirma, y entonces el filtro se reinicia allí; si la lectura siguiente vuelve cerca de la estimación, el salto se olvida; si llegan tres lecturas seguidas lejos de la estimación sin confirmarse entre sí, o pasan más de 20 s, se acepta la última. Las lecturas sin salto se usan como antes, sin espera (en la prueba, 120 lecturas caminando con error de ±8 m y a 6 m/s no retuvieron ninguna). En la prueba sintética (ruido blanco ±15 m, quieto) el error medio baja de 11,3 m a 3,1 m; caminando a 1,2 m/s con lecturas de ±8 m el retraso es de 3,3 m. El ruido real del GPS está correlado en el tiempo, así que la mejora en el campo será menor que en la prueba. `watchPosition` se pide con `maximumAge: 0` (sin posiciones guardadas).
- **Sentido de la marcha (desde 1.1.0):** si en los últimos 30 s la posición proyectada avanzó al menos 15 m (8 m en ramales de menos de 300 m) hacia un extremo, esa tarjeta se resalta en verde.
- **Tiempo:** función de Tobler, v = 6·e^(−3,5·|S + 0,05|) km/h, integrada cada 10 m en el sentido de la marcha. El tiempo de ida y vuelta suma los dos sentidos antes de redondear.
  - **Automático** (predeterminado desde la versión 1.3). Se compara el tiempo de referencia del tramo recorrido con la duración en movimiento, en el sentido observado. Se exigen al menos 15 segundos, 18 m y 1,4 veces la incertidumbre de los extremos, con precisión de hasta 25 m. El factor se estima con hasta ocho tramos y una referencia de 12 s al ritmo inicial para suavizar la transición. Se corta la medición ante pausas detectadas, saltos o interrupciones de la señal. El ritmo se reinicia al cambiar de sendero o detener el GPS. El cálculo se hace en el teléfono.
  - Los tres modos manuales multiplican la velocidad de cada tramo por un factor fijo.
  - **Rápida:** × 1,2, 6 km/h en llano. Factor elegido para este visor; no viene de Tobler.
  - **Normal:** × 1, la función de Tobler tal cual, 5 km/h en llano.
  - **Lenta:** × 0,6, 3 km/h en llano. Es el factor que Tobler (1993) propuso para caminar fuera de camino; sirve con barro, raíces, lluvia o grupos.
  
  El tiempo restante supone una caminata sin paradas. Al actualizar desde 1.2 se conservan las elecciones lenta y rápida. La configuración normal anterior pasa a automática.

Resultados con la caminata normal (datos de 1.6.0; Oropéndola, de 1.6.3; rápida = tiempo ÷ 1,2, lenta = tiempo ÷ 0,6). En Barajas y Pava-Catarata, la longitud, el desnivel y los tiempos incluyen el desvío de ida y vuelta; entre paréntesis, el recorrido completo de ida y vuelta, con el desvío una sola vez:

| Parque | Sendero | Longitud | Inicio → final | Sube / baja | Ida / vuelta |
|---|---|---|---|---|---|
| Los Quetzales | Ojo de Agua (1.11.1, inicio sobre el camino) | 1,53 km | 2982 → 3025 m | 93 / 50 m | 24 / 22 min |
| Los Quetzales | Barajas (con el mirador) | 1,35 km (2,58 km) | 2994 → 3043 m | 106 / 58 m | 23 / 21 min (43 min) |
| Los Quetzales | Zeledonia (1.6.6, perfil ajustado con altímetro) | 491 m | 2983 → 2975 m | 10 / 18 m | 6 / 7 min |
| Tapantí | Principal | 3,68 km | 1275 → 1431 m | 206 / 50 m | 56 / 48 min |
| Tapantí | Árboles Caídos | 2,13 km | 1294 → 1282 m | 244 / 256 m | 52 / 52 min |
| Tapantí | Oropéndola | 1,15 km | 1282 → 1282 m | 31 / 31 m | 15 / 15 min |
| Tapantí | Pava-Catarata (con el desvío) | 489 m (868 m) | 1376 → 1319 m | 3 / 60 m | 7 / 10 min (15 min) |
| Tapantí | Mirador de la Catarata | 25 m | 1431 → 1438 m | 8 / 0 m | 1 / 1 min |

Las elevaciones son del modelo de superficie (ver nota arriba).

## Sin conexión

- El service worker precarga la aplicación y todos los datos (senderos, modelo de elevación, relieve, curvas y límites). La copia está completa solo cuando tiene su registro de huellas, que se escribe y se relee al final (1.23.0); una descarga interrumpida se reanuda donde quedó.
- La página se sirve primero desde lo guardado (desde 1.1.0), para que abra al instante con señal débil; las versiones nuevas se ofrecen con el aviso «Hay una versión nueva».
- Los paneles **Capas** y **Fuentes y método** muestran si todo está guardado, cuántas piezas de OpenStreetMap o de la imagen satelital hay guardadas y si el navegador podría borrar lo guardado por falta de espacio. Instalado en la pantalla de inicio, el visor pide almacenamiento persistente.

## Cambios en 1.23.0: rendimiento (auditoría de la 1.22.0)

Mismo aspecto, mismos textos y mismas funciones; los cálculos, umbrales y tiempos de seguridad (GPS, aviso «Fuera del sendero», SOS) no cambian. El informe con las mediciones está en `docs/rendimiento-1.23.0.md`.

- **Guardado sin conexión fiable.** «Listo sin conexión» aparece solo cuando el service worker escribió y releyó el registro de huellas y comprobó que están todos los archivos (antes bastaba con que llegaran los archivos). Una descarga interrumpida se reanuda con lo ya guardado de esa versión, comprobando la huella de cada archivo; un archivo dañado se vuelve a bajar. Si la primera descarga falla, la página lo dice en lugar de seguir mostrando el avance. Opciones exige el registro para decir «Listo sin conexión».
- **Sin descargas dobles.** La instalación pide cada archivo primero con su dirección normal (la caché HTTP del navegador suele tenerlo, porque la página acaba de pedirlo) y comprueba su huella; si no coincide o falla, lo pide como antes con `?h=` desde la red.
- **Apertura.** Los datos del parque se piden al cargar `js/app.js`, sin esperar el diccionario de otro idioma, y la imagen del relieve empieza a bajar si es el fondo. `meta.json` ya no detiene el mapa. Límites, vías y curvas se bajan y se arman la primera vez que se muestran (siguen en la copia sin conexión).
- **Menos trabajo por lectura del GPS.** El perfil arma su parte fija una vez y en cada lectura reemplaza solo tu punto y lo que se corre para no taparlo; el resumen se escribe una vez; el recorrido completo y el circuito se calculan una vez; las flechas reutilizan sus marcadores; rótulos, flechas y el cursor del perfil se recolocan una vez por fotograma al mover el mapa o arrastrar el dedo. Las lecturas y los avisos siguen procesándose en el momento.
- **Opciones, piezas del mapa y selector.** Opciones no enumera las piezas del mapa (no las muestra); el tope de 1 500 piezas se mantiene leyendo la lista una vez por tanda y no después de cada pieza; el selector reescribe la lista solo si cambió.
- **DEM reversible** (`data/<parque>/dem-r.bin`, formato DEMR v1 descrito en `decodificarDEM`, js/nucleo.js): los mismos valores de `dem.bin` como diferencias con una predicción, en bytes variables; 43 % menos y reconstrucción exacta. `tools/codificar_dem.js` lo escribe y revisa; `construir_datos.py` también. `dem.bin` y `dem.json` no cambian (los leen diseno/ y diseno-grok/).
- **Precarga:** 42 archivos; salen las 5 imágenes de Leaflet, que el visor no usa (sus marcadores son propios). Siguen publicadas para las copias de prueba.
- Pruebas nuevas: `prueba_guardado.js`, `prueba_capas.js`, `prueba_perfil.js` (los 8 senderos y hebreo), casos nuevos en `prueba_sw.js` (escritura final fallida, reintento, copia dañada, copia vieja en la caché HTTP, actualización interrumpida, piezas del mapa) y en `pruebas_nucleo.js` (DEM reversible). Mediciones: `tools/medir_sw.js` y `tools/prueba-interfaz/medir_interfaz.js`.
- `diseno/` y `diseno-grok/` no se tocaron (quedaron fuera de esta revisión): siguen funcionando, pero `node tools/prueba_diseno.js` y `node tools/prueba_diseno_grok.js` ahora fallan porque sus generadores (`construir_diseno.js`, `construir_diseno_grok.js`) no se actualizaron para el visor principal 1.23.0 (una prueba de convivencia aparte, sin esa revisión, pasó), y la copia diseno/ baja aparte `dem.bin` y las imágenes de Leaflet que ya no están en la copia del visor principal.

## Cambios en 1.22.0: aviso «Fuera del sendero» después de avanzar 25 m

A pedido del personal del parque, el aviso de salida del sendero se arma solo después de avanzar al menos 25 m por el sendero desde su inicio de acceso, para asegurar que la persona ya empezó a caminarlo.

- Zona de acceso: los primeros 25 m (`ARMA_AVANCE`, js/app.js) desde un inicio con rótulo «Inicio (acceso)»: Ojo de Agua, Barajas, Zeledonia y Principal. Ahí estar sobre el sendero no arma el aviso, y alejarse hacia un costado cuenta como salir por el acceso (camino, parqueo), igual que más allá del extremo: no avisa y deja el aviso desarmado.
- Fuera de esa zona el aviso funciona igual que antes: se arma a 20 m o menos de un sendero y avisa tras 10 s seguidos a más de 25 m de todos los senderos oficiales.
- Sin zona: los inicios en un empalme con otro sendero (Árboles Caídos, Oropéndola, Pava-Catarata en Tapantí), el ramal al Mirador de la Catarata y todos los finales. El circuito Barajas–Ojo de Agua no cambia: la B y el paso de un sendero a otro quedan fuera de la zona. El aviso de propiedad privada al final de Ojo de Agua tampoco cambia.
- `N.vigiaSendero().actualizar` recibe un quinto valor, `armable` (false en la zona de acceso): sobre el sendero no arma, pero no desarma lo ya armado.
- Pruebas: `pruebas_nucleo.js` (armable) y `prueba_fuera_acceso.js` (nueva, Ojo de Agua y Oropéndola). La prueba nueva falla con la 1.21.1, que avisaba en los primeros metros.

## Cambios en 1.21.0: mejoras de la revisión de UX para turistas (etapas 1 y 2)

Del informe `docs/revision-ux-turistas-2026-12-23.md`, verificado contra el código; el plan completo quedó fuera del repositorio.

- **Idioma del teléfono:** en la primera visita (sin idioma guardado ni `?idioma=`), el visor toma el primero de `navigator.languages` que esté entre los 12, por su código principal (pt-PT → portugués de Brasil, zh-TW → chino simplificado, iw → hebreo). Si hay coincidencia, no sale la pantalla de idioma: la bienvenida abre en ese idioma, con el globo destacado para cambiarlo, y el idioma se guarda al aceptar las normas o al elegirlo en el globo. Si no hay coincidencia, sale la pantalla de idioma con el español marcado, ahora con un degradado y una flecha al pie mientras quede lista abajo. En árabe, hebreo y persa la página abre de derecha a izquierda desde el principio.
- **«Siguiendo tu ubicación»** en lugar de «Siguiendo» en el botón de ubicación.
- **Ubicación denegada:** el mensaje explica cómo volver a permitirla en iPhone (Ajustes → Privacidad y seguridad → Localización) y en Android (candado junto a la dirección → Permisos → Ubicación).
- **Cierre del parque:** los tres avisos sobre el sendero (cierre cerca, llegarías después del cierre, ya cerró) van en una franja fija que se actualiza mientras dure la situación; «Cerrar» la oculta hasta que empeore. Los de último ingreso siguen como aviso breve.
- **Botón «?»** junto a «Mi ubicación» que abre «Cómo leer el mapa».
- **Aviso de traducción:** sale en «Tu visita» y en «Normas del parque», ya no en «En el sendero».
- **Letras:** mínimo 12 px en lo que es información (ejes y rótulos del perfil, rótulos de vías y de desvíos, marca del personal, nombre del parque en la bienvenida); 11 a 11,5 px el nombre del parque en la barra superior; la atribución del mapa sigue en 10 px. A 355 px o menos se oculta el ícono del parque para que quepan los nombres. Las estimaciones de ancho de los rótulos del perfil se ajustaron a 12 px.
- **Enlaces de la bienvenida** con 44 px de alto para tocar, sin cambiar el renglón.
- **Curvas de nivel compactas** (`data/<parque>/curvas.json`, `tools/compactar_curvas.py`): primer punto y diferencias en enteros de 1/100 000 de grado; ningún punto ni curva se quita, y cada punto se mueve como máximo 0,55 m. Los Quetzales: de 1 288 709 a 406 594 bytes (308 a 125 KB comprimidos); Tapantí: de 354 604 a 111 646 bytes (82 a 35 KB). La precarga de los 47 archivos baja de 3,39 a 2,28 MB (de 1,46 a 1,23 MB comprimidos con gzip), medida con los mismos archivos de 1.20.0 y 1.21.0. `construir_datos.py` escribe ya el formato compacto.
- **Avance de la primera descarga:** el service worker avisa cuántos archivos van guardados («Guardando el visor para usarlo sin conexión: 18 de 47 archivos.»), en la pantalla de idioma, en la bienvenida o en un aviso si ya se ve el mapa. Las actualizaciones no lo muestran.
- No se hizo: guardar primero el parque abierto y después el otro (queda como está, los dos a la vez); precargar teselas de OpenStreetMap (su política de uso no lo permite); cambiar el voseo.
- Tres textos nuevos traducidos por Claude (IA), sin revisión de hablantes. Diccionarios: 325 claves por idioma.
- **1.21.1, tras revisar a 360 px en el sitio:** a 11,5 px el nombre del parque se cortaba («PN LOS QUETZA…»): de 381 px para abajo va a 11 px con menos espacio entre letras. La atribución del mapa vuelve a 10 px, porque a 11 px ocupaba tres renglones y quedaba debajo de los botones «?» y «Mi ubicación».
- Pruebas: `prueba_idiomas.js` (9 casos de idioma del teléfono), `prueba_horario.js` (franja), `prueba_sw.js` (avance), `prueba_accesibilidad.js` (botón «?»), `prueba_paneles.js` (mensaje de ubicación denegada). Las pruebas de interfaz fijan el idioma del teléfono en español (`prueba_bienvenida.js`, en uno que no está, para probar la pantalla de idioma).

## Cambios en 1.20.0: avisos según la hora del último ingreso y del cierre

- El visor usa la hora de Costa Rica (UTC−6, sin horario de verano), calculada con el reloj del teléfono, aunque el teléfono esté en otra zona horaria. Si el reloj del teléfono está mal, el aviso también.
- Horas tomadas del horario oficial de cada parque en la página del SINAC (la misma de la bienvenida), guardadas aparte en `PARQUES.<parque>.horas` para no cambiar la firma de las normas aceptadas (no se vuelve a pedir la aceptación). Los Quetzales: cierre 4:00 p. m. y último ingreso 2:00 p. m. Tapantí: cierre 4:00 p. m.; su página no da hora de último ingreso, así que ahí no hay ese aviso.
- **Fuera de un sendero** (solo Los Quetzales): desde las 1:30 p. m., «El último ingreso al parque es a las 2:00 p. m.: faltan {t}.»; desde las 2:00 p. m. y hasta el cierre, «Ya pasó la hora del último ingreso al parque (2:00 p. m.).»
- **Sobre un sendero** (con GPS y ubicación válida), con el tiempo a la salida más rápida a tu ritmo, el mismo de la hoja: si llegarías a la salida a 30 min o menos del cierre, «A las 4:00 p. m. cierra el parque. A tu ritmo, la salida está a ≈ {t}.»; si llegarías después del cierre, «A tu ritmo llegarías a la salida después del cierre (4:00 p. m.). La salida está a ≈ {t}.»; y después del cierre, «El parque ya cerró (4:00 p. m.). La salida está a ≈ {t}.»
- Cada aviso sale una sola vez por sesión, 15 s en la línea de avisos de abajo (se cierra al tocarlo). No sale con la pantalla de idioma o la bienvenida abiertas; se revisa con cada lectura del GPS, al cerrar esas pantallas y cada minuto.
- La hora sale con el formato de cada idioma (2:00 p. m., 2:00 PM, 14:00). Cinco textos nuevos traducidos por Claude (IA), sin revisión de hablantes. Diccionarios: 324 claves por idioma.
- Prueba nueva: `prueba_horario.js` (Los Quetzales y Tapantí, en español, inglés y árabe, con el proceso en la zona horaria de Tokio).

## Cambios en 1.19.0: bienvenida en tres pasos según el momento de la visita

- **Tu visita:** bienvenida, horario, entradas y las recomendaciones del SINAC.
- **En el sendero:** las advertencias del SINAC (Tapantí), con su línea de fuente; después, con la marca «Información del personal del parque», la advertencia de poca señal (los dos parques) y, en Los Quetzales, que pasando el final de Ojo de Agua el camino es propiedad privada; y el botón SOS. En Los Quetzales este paso no tiene texto del SINAC, así que no lleva su línea de fuente.
- **Normas del parque:** lo que no se permite, el llamado a no dejar basura (Los Quetzales) y la aceptación.
- No cambia ningún texto del SINAC ni se pasa nada de una categoría a otra: en Los Quetzales, «Transitar solamente por los senderos» y «No alimentar ni tocar los animales» siguen como recomendaciones, como en la página oficial.
- Texto de aceptación nuevo: «Al continuar, confirmás que leíste la información de la visita y las normas del {parque}, y que estás de acuerdo en cumplirlas.» La firma de las normas aceptadas incluye ese texto, así que se vuelve a pedir la aceptación una vez por parque. «Leerlos» lleva al paso 1.
- Seis textos nuevos (títulos, la marca, la aceptación y la frase de la pregunta) traducidos por Claude (IA), sin revisión de hablantes. Diccionarios: 319 claves por idioma.

## Cambios en 1.18.1: advertencia de poca señal telefónica en los dos parques

- En la bienvenida de Los Quetzales y de Tapantí, el paso «En el parque no se permite» suma la advertencia «En los senderos casi no hay señal telefónica, y algunos proveedores no tienen cobertura en esta zona.» El dato lo dio el personal del parque el 23 de diciembre de 2026; no viene de las páginas del SINAC, y por eso va en un campo aparte (`avisosParque`) y «Fuentes y método» lo aclara.
- Como cambia el texto de la bienvenida de cada parque, a quien ya la había aceptado se le vuelve a pedir la aceptación una vez en cada parque.
- La traducción a los 11 idiomas la hizo Claude (IA) y no la revisaron hablantes. Diccionarios: 315 claves por idioma.

## Cambios en 1.18.0: mejoras de la revisión de uso y accesibilidad de 1.17.1

Se aplicaron las cuatro prioridades que quedaron después de verificar, contra el código y el sitio publicado, una revisión externa de uso, intuitividad y accesibilidad hecha sobre 1.17.1. No cambia ninguna norma, horario, nombre oficial, distancia, tiempo ni las letras I, F y B, ni las palabras del texto de SOS aprobado.

- **SOS.** Al abrir la ventana de emergencia el foco va directo a «Llamar al 9-1-1» (antes iba a «Cerrar»). En el paso 2 aparece «Detener GPS» mientras el GPS está activo, con la misma función que el de Opciones; la ventana sigue abierta y el foco pasa a «Obtener mi ubicación». En el paso 3, «Ver la flecha en el mapa» (solo con la flecha dibujada) cierra SOS y centra el mapa en tu punto, con acercamiento 17 o más, siguiendo la ubicación. El comienzo de cada consejo («Si estás acompañado» y «Si estás solo») va en negrita: es el mismo texto partido en dos (comienzo y resto), y cada idioma usa su traducción ya revisada partida en el mismo lugar. En japonés y chino se quita el espacio entre las dos partes.
- **GPS y batería.** Nueva sección en el primer nivel de Opciones con «Mantener la pantalla encendida», su estado, «Flecha… siempre visible», «Pegar mi punto a la línea del sendero» y «Detener GPS». Se conservan los identificadores y lo guardado en cada teléfono. Capas queda solo con el mapa (fondo, curvas, límites y vías) y el estado sin conexión. «Fuentes y método» ahora manda a Opciones → GPS y batería.
- **Accesibilidad.** El nombre del sendero en Opciones pasa de h1 a h3, con el mismo aspecto. SOS e idioma de la bienvenida y de la pantalla de idioma, y «Ir a los senderos», miden 44 px de alto. Tab y Mayús+Tab no salen de la ventana abierta (paneles, bienvenida, pantalla y panel de idioma). «Idioma original» lleva el lang y el dir del idioma de la interfaz, en el que está escrito. El borde de «Leerlos» y «Atrás» pasa de #d7e4de (1,31:1 sobre blanco) a #6f857b (3,95:1).
- **Cómo leer el mapa.** Nueva ventana desde Opciones con I y F, el punto azul y su círculo de precisión, el punto hueco del punto pegado y el círculo hueco del perfil, las tres flechas hacia la salida, la B (solo en Los Quetzales) y el aviso de propiedad privada al final de Ojo de Agua (solo en Los Quetzales).
- **Instalación.** Opciones explica cómo tenerlo como aplicación en Android e iPhone; la línea se oculta si el visor ya está instalado (`display-mode: standalone` o `navigator.standalone`).
- **«Ir a los senderos»** reemplaza a «Ir directo a los senderos», que no era exacto porque antes pregunta por los deberes. Se reusa la clave y las traducciones que ya existían para ese texto.
- **Aviso de versión nueva:** «Hay una versión nueva ya descargada. Tocá para usarla; no necesita señal.» El aviso solo aparece cuando la versión nueva ya quedó guardada.
- **Traducciones.** Los 12 textos nuevos (títulos, botón de la flecha, aviso de versión, instalación y los seis puntos de «Cómo leer el mapa») los tradujo Claude (IA) a los 11 idiomas y no los revisaron hablantes. Los 14 fragmentos de los consejos de SOS vienen de traducciones que ya estaban revisadas. Diccionarios: 314 claves por idioma.
- Nueva prueba `tools/prueba-interfaz/prueba_accesibilidad.js`; `prueba_emergencia.js` comprueba además el foco en el 9-1-1, «Ver la flecha en el mapa» y «Detener GPS» en SOS, y `prueba_pantalla.js` usa la opción en su nuevo lugar.

## Cambios en 1.17.1: correcciones verificadas de la revisión de localización de 1.17.0

- Se aplicaron 37 de las 38 sustituciones marcadas como seguras en una revisión externa de la localización hecha sobre el commit e3a8213 (persa 18 de 19, portugués 11, inglés, francés, alemán, italiano, ruso y hebreo 1 cada uno, japonés 2), después de cotejar cada una con su clave en español, con el texto anterior y con el uso en `js/app.js`. Entre ellas: en persa, el aviso para iPhone dice que la ubicación se lee al operador; el título «Tu ubicación para dictar» dice que se comunica por teléfono; «Sobre el mapa» ya no se lee «acerca del mapa»; «un trazado» ya no se puede leer «turco»; la salida «pasando por» la letra; y el aviso de riesgo de Tapantí (también en portugués) describe una zona peligrosa ante los fenómenos naturales. En hebreo y japonés la aceptación dice que la persona confirma al continuar. No cambia ninguna norma, horario, distancia ni nombre oficial.
- Persa, árabe y hebreo: el signo ± de la precisión del GPS iba al otro lado de la cifra («8± GPS») en tres textos (distancia al sendero, GPS impreciso y la línea de coordenadas de SOS), porque T() aísla el valor y el ± ya no se une a él. Ahora el ± y su valor van dentro de un aislamiento de izquierda a derecha (U+2066…U+2069) y se ven «GPS ±8». La revisión externa lo señaló en persa; en árabe y hebreo, que no cubrió, se corrigió igual.
- No se aplicó la que quitaba un ZWNJ sin efecto visible en «importado» (persa). Tampoco ninguna de las 12 propuestas que la revisión dejó como dudosas.
- Nueva prueba `node tools/prueba_diccionarios.js`, sin dependencias: sintaxis, claves iguales y sin repetir en los 11 idiomas, marcas `{…}` con sus repeticiones, caracteres invisibles previstos, controles bidireccionales equilibrados antes y después de T(), 9-1-1 y coordenadas aislados en persa y árabe, ± junto a su cifra en persa, árabe y hebreo, cifras latinas, unidades de persa y portugués, nombres oficiales y letras I, F y B, y las frases que arma `js/app.js` (etiquetas «Vas…», salida más rápida, desvíos y paso de un sendero a otro).

## Cambios en 1.17.0: aceptación de las normas y el navegador recuerda idioma y aceptación

- **Aceptación:** al final de la bienvenida y en la pregunta de «Ir directo a los senderos» aparece el texto «Al continuar, confirmás que leíste el horario, las recomendaciones y lo que no se permite en el {parque}, y que estás de acuerdo en cumplirlos.», y el botón dice «Los leí y estoy de acuerdo» (antes «Ir a los senderos» y «Sí, los conozco»). En otro idioma, la pregunta también avisa que vale el texto en español. No hay casilla para marcar: el botón es la aceptación.
- **El navegador recuerda:** el idioma elegido y la aceptación de las normas se guardan en el teléfono (`localStorage`, en los ajustes del visor). Con los dos guardados, el visor abre directo en el mapa. Sin idioma guardado sale la pantalla de idioma; sin aceptación, la bienvenida. La aceptación se guarda por parque, con una firma del texto oficial en español de la bienvenida de ese parque: si ese texto cambia en una versión nueva, la firma cambia y la bienvenida vuelve a salir para aceptarla otra vez. Idioma y bienvenida se vuelven a abrir desde Opciones.
- La aceptación queda solo en ese navegador: el visor no la envía a ningún lado, no identifica a la persona y se pierde si se borran los datos del sitio. No es un registro de quién aceptó ni cuándo.
- Las traducciones de los dos textos nuevos las hizo una IA, sin revisión de hablantes.
- «Fuentes y método» describe este funcionamiento.

## Cambios en 1.16.0: pantalla de idioma al abrir y portugués

- **Lo primero al abrir es elegir idioma.** La pantalla «Idioma · Language» sale antes de la bienvenida (desde 1.17.0, solo mientras el navegador no tenga un idioma guardado), con el último idioma elegido ya marcado: tocarlo sigue a la bienvenida; tocar otro guarda el nuevo idioma y vuelve a abrir el visor en él, directo en la bienvenida. Tiene el botón SOS. No sale en simulación, con `?sinbienvenida`, al recargar por una versión nueva ni cuando la dirección trae `?idioma=` (el idioma ya está elegido). «Idioma · Language» sigue siendo lo primero de Opciones para cambiarlo en cualquier momento.
- **Portugués de Brasil (`pt`, «Português (Brasil)»)** se agrega como duodécimo idioma, con coma decimal, horario en formato de 24 horas, los nombres oficiales en español y los mismos avisos de que vale el texto en español en normas y SOS. Traducción hecha por una IA; nadie que hable portugués la ha revisado.
- 1.16.1 y 1.16.2: la lista de la pantalla de idioma va sin sangría, y en el perfil se omite una marca de distancia cuando su texto no cabe entero junto a la del final (el ancho se estima por el largo del texto, que en persa es mayor: «1.00 کیلومتر»).

## Cambios en 1.15.0: persa y espacio para lenguas indígenas

- **Persa (فارسی, `fa`)** se agrega como undécimo idioma, después del árabe: de derecha a izquierda, con cifras latinas (`fa-IR-u-nu-latn`) para que las coordenadas y el 9-1-1 se lean igual que en español, «متر» y «کیلومتر» como unidades, el «9-1-1» en un aislamiento de izquierda a derecha (como en árabe), los nombres oficiales en español y los mismos avisos de que vale el texto en español. La traducción la hizo una IA siguiendo los criterios de la revisión aplicada en 1.14.0; nadie que hable persa la ha revisado.
- **Lenguas indígenas de Costa Rica (solo el espacio):** `js/idiomas.js` tiene la lista `PREPARADOS` con bribri (`bzd`), cabécar (`cjp`), ngäbere (`gym`), maléku jaíka (`gut`) y buglere (`sab`), con su código ISO 639-3. No tienen diccionario ni ningún texto: no aparecen en el selector y `?idioma=` no las activa. `prueba_idiomas.js` comprueba que sigan así mientras no tengan traducción. Ver «Agregar una lengua indígena».

### Agregar una lengua indígena

Solo con una traducción hecha o revisada por hablantes de la lengua, sobre todo de las normas y de la ventana de emergencia.

1. Con `node tools/textos.js . <ruta a jsdom>` se obtiene la lista de los 296 textos en español (claves). La traducción va en `js/i18n/<código>.js` con la misma forma que los demás diccionarios: `window.Idiomas.agregar('<código>', { _formato: {...}, '<texto en español>': '<traducción>', ... })`. Cada traducción conserva las marcas `{…}` de su clave. Los nombres oficiales (Parque Nacional Los Quetzales, PN Los Quetzales, Carretera Interamericana, Providencia, nombres de senderos) quedan en español.
2. En `js/idiomas.js`, pasar la lengua de `PREPARADOS` a `LISTA`, con `nombre` (como la escriben sus hablantes en el selector), `lang` (el código), `locale` (`es-CR` si los números se escriben como en español) y `dir: 'ltr'`.
3. Agregar `js/i18n/<código>.js` a la lista de precarga en `js/app.js` (`CLAVES_OFFLINE`) y en `sw.js` (`ARCHIVOS`), y a `CODIGOS` en `tools/prueba-interfaz/prueba_idiomas.js`.
4. Subir la versión, correr `node tools/huellas.js` y todas las pruebas, y publicar.

## Cambios en 1.14.0 a 1.14.2: correcciones de la revisión de las traducciones

- Se aplicaron las 442 sustituciones marcadas como seguras en una revisión externa de las nueve traducciones (hecha sobre el commit 2ed3524, con los doce archivos leídos completos), después de cotejar cada una con su clave en español y con el uso en el código. Entre ellas: «quebrada» como arroyo en SOS («no bajar siguiendo el cauce», antes «barrancos» o «valles»), «transitar» sin limitarlo a caminar, mascotas además de animales domésticos, nadar en vez de bañarse, «tocá SOS» para ver las coordenadas, la salida «pasando por» la letra (no «desde» la letra), espacios indivisibles en francés y concordancias.
- Los nombres oficiales quedan en español en todos los idiomas: «Parque Nacional Los Quetzales», «PN Los Quetzales», «Carretera Interamericana», «Interamericana» y Providencia, iguales a los del mapa, los letreros y el texto que se dicta al 9-1-1 (lo que los acompaña se traduce, por ejemplo «(ruta 2)» o «camino a»).
- Árabe: «9-1-1» después de letras árabes se mostraba como «1-1-9» (el algoritmo bidireccional trata esas cifras como arábigas). Cada «9-1-1» del diccionario árabe va ahora en un aislamiento de izquierda a derecha (U+2066…U+2069), con la redacción de la revisión en el resto de la frase; no se adoptó su propuesta de poner el número al principio de cada párrafo.
- No se aplicaron las 31 propuestas que la revisión marcó como dudosas (alcance de «propaganda», «drogas», si «Mirador» es nombre propio, algunas posiciones del signo ± en hebreo y árabe, entre otras).
- Simulación (?simular=, solo para pruebas): el rótulo y su ayuda se traducen, y la ubicación de SOS empieza con «SIMULACIÓN: posición ficticia de prueba, no es una ubicación real.» en el idioma elegido y en español, para que nunca se comparta como real.
- El mensaje «El trazado necesita al menos dos puntos distintos.» (importación) se traduce.
- 1.14.1 cambió el recuadro de la ubicación de SOS a un bloque por renglón con dirección explícita, por una lectura equivocada de una captura reducida. Al ampliar las capturas se vio que 1.14.0 ya mostraba bien las coordenadas y el «9-1-1» en árabe, y que el cambio ponía el punto final de la línea CRTM05 del lado equivocado; 1.14.2 vuelve a la presentación de 1.14.0.

## Cambios en 1.13.0 a 1.13.4: el visor en diez idiomas

- **Idioma · Language** es lo primero de Opciones, y la bienvenida tiene un botón con un globo y el código del idioma (ES, EN…). El panel de idiomas lista el español primero («Idioma original») y luego inglés, francés, alemán, italiano, ruso, hebreo, árabe, japonés y chino simplificado. El idioma no se elige solo: por defecto es el español. Se guarda en el teléfono y se cambia recargando la página (sin perder la posición del GPS más que esos segundos). Si se cambia desde Opciones, la bienvenida no se repite al recargar.
- **El español es el idioma de origen.** Cada texto de la interfaz se escribe en español en el código y se busca en el diccionario del idioma (`js/i18n/<código>.js`, clave = texto en español). Si falta una traducción se muestra el español. Si el diccionario no carga, la interfaz queda entera en español.
- **Avisos de traducción:** cada paso de la bienvenida (horario, recomendaciones y lo que no se permite) dice «Traducción del texto oficial en español. Si hay diferencias, vale el texto en español», y la ventana de emergencia dice lo mismo. El panel de idiomas recuerda que las traducciones son orientativas. «Fuentes y método» queda en español, con un aviso.
- **SOS:** en otro idioma, la ubicación para dictar o enviar va traducida y, debajo, también en español («En español, para el 9-1-1:»), para leerla tal cual al operador.
- **Hebreo y árabe** se muestran de derecha a izquierda (`dir="rtl"`); el mapa y el perfil conservan su orientación. **Japonés, chino, hebreo y árabe** usan las fuentes del sistema del teléfono, que ya traen esos alfabetos: no se descarga ninguna fuente y todo sigue funcionando sin conexión. Los diez idiomas se precargan (unos 270 kB en total).
- Cada idioma tiene su formato de números (separador decimal), de tiempos («1 h 05 min», «1 Std. 05 Min.», «1時間05分»…) y de unidades (en ruso «м/км»; en hebreo y árabe sus propias abreviaturas de metros y kilómetros, para que cifra y unidad no se inviertan al leer de derecha a izquierda). La ubicación en español para el 9-1-1 siempre usa «m».
- De derecha a izquierda, cada dato que se inserta en una frase (nombre de sendero, letra, cifra) va aislado con los caracteres Unicode U+2068…U+2069, las coordenadas van juntas en un aislamiento de izquierda a derecha (no se invierte el orden latitud, longitud) y cada línea de la ubicación para dictar toma su propio sentido, así la parte en español se lee de izquierda a derecha.
- Los nombres de los senderos y lugares (Ojo de Agua, Barajas, Principal…) quedan como están en el parque.
- **Las traducciones se hicieron con ayuda de IA** y no las ha revisado una persona que hable cada idioma. Conviene revisarlas, sobre todo las normas del parque y la ventana de emergencia.
- `tools/textos.js` extrae todos los textos traducibles (296 desde 1.14.0; persa desde 1.15.0 y portugués desde 1.16.0); `prueba_idiomas.js` comprueba que cada diccionario los tenga todos con las mismas marcas `{…}` y que cada idioma abra traducido.

## Cambios en 1.12.0: bienvenida siempre al abrir y pregunta de deberes

- **Siempre al abrir.** Se quitó la casilla «No mostrar al abrir»: la bienvenida sale cada vez que se abre el visor, también al cambiar de parque. Si alguien la había marcado, la opción guardada se borra. No sale en simulación, con `?sinbienvenida` ni en la recarga que aplica una versión nueva (para no interrumpir a media caminata; solo esa vez).
- **«Ir directo a los senderos» pregunta primero:** «¿Conocés los deberes y responsabilidades para ingresar al parque?», con «Sí, los conozco», que va al mapa, y «Leerlos», que va a las recomendaciones (paso 2) y luego a lo que no se permite (paso 3). Escape también muestra la pregunta en lugar de cerrar.
- **SOS en la bienvenida.** La cabecera de la bienvenida tiene su propio botón SOS, que la cierra y abre la ventana de emergencia (con la flecha a la salida).

Prueba: `prueba_bienvenida.js` actualizada.

## Cambios en 1.11.1: inicio de Ojo de Agua, flecha desde SOS y propiedad privada

**Inicio de Ojo de Agua sobre el camino a Providencia.** El inicio quedaba a 9,8 m del eje del camino de OpenStreetMap, del lado oeste, y la línea corría 30 m junto al camino antes de entrar al bosque. Se revisó cuál de los dos estaba corrido:

- **El camino está bien ubicado.** En los 150 m del camino alrededor del inicio, los recorridos del GPSMAP 65s que pasan por él (12 a 15 recorridos, 99 a 111 puntos por tramo de 50 m) quedan en mediana a 1 a 5 m del eje de OpenStreetMap.
- **El inicio del sendero no.** 10 de las 11 pasadas que entran a Ojo de Agua en esos recorridos llegan por el camino y entran a la línea a 27–37 m de su inicio de entonces, a 0–7 m del camino. Solo una pasada (23 oct. 2026) recorre los primeros 30 m, con paradas junto al camino. El inicio del catálogo de BTMM-Senderos está en el camino (a 2,4 m del eje), y la línea corregida con el GPS pasaba a 0,5 m de él, a 29,7 m de su propio inicio: esos 30 m los añadió el promediado de las pasadas que se detuvieron en la orilla del camino.
- **Arreglo:** `tools/depurar_trazados.py` corta Ojo de Agua en la proyección del inicio del catálogo (`INICIO_EN_CATALOGO`, `recortar_al_inicio`; se guarda `recorte_inicio_m` en `fuentes/quetzales/senderos.json`). El inicio queda a 2,4 m del eje del camino. Ojo de Agua pasa de 1 561 a 1 531 m; sube 93 m y baja 50 m (antes 91 y 50, porque el tramo quitado bajaba 2 m); los tiempos no cambian al minuto (24 y 22 min). El I de Barajas queda a 83 m del inicio de Ojo de Agua y B a 846 m. Barajas, Zeledonia y el camino no cambian.

**Flecha hacia la salida desde SOS.** La flecha aparece al tocar SOS y sigue en el mapa al cerrar esa ventana. La ventana de emergencia tiene un paso nuevo, «Camino a la salida», que dice hacia dónde lleva la flecha y con qué tiempo, y un botón para ocultarla o mostrarla. La opción de Capas pasa a «Flecha hacia la salida más rápida siempre visible», apagada al empezar (la opción anterior, encendida, ya no se usa). El estado que deja SOS dura hasta cerrar el visor.

**Propiedad privada al final de Ojo de Agua.** Desde el final de Ojo de Agua el camino sigue por propiedad privada (dato del personal del parque, 22 dic. 2026). `PARQUES.quetzales.privados` marca ese extremo. El aviso usa la misma franja que el de salida del sendero, con el título «Propiedad privada» y el texto «Pasaste el final del sendero Ojo de Agua: estás a N m. Desde aquí el camino sigue por propiedad privada. Regresá al sendero.». Aparece si:

- el GPS tiene ±30 m o mejor;
- venías por Ojo de Agua en sus últimos 150 m (quien llega por fuera, por ejemplo desde un camino, no lo recibe);
- el punto del sendero más cercano es su final y estás a más de 25 m de él durante 10 s seguidos.

Se quita al volver a 20 m o menos del sendero. «Cerrar» lo oculta hasta volver al sendero y salir otra vez. El aviso de salida del sendero sigue igual (no avisa más allá de los extremos).

Pruebas: `prueba_privado.js` (nueva) y `prueba_flecha.js` (flecha al tocar SOS, ocultar, «siempre visible»).

## Cambios en 1.11.0: simbología de las vías y toque en el sendero

- Carretera Interamericana y camino a Providencia con líneas enteras, más anchas y algo transparentes (carretera gris de 8 px al 55 %, camino café de 6 px al 60 %), debajo de los senderos. Ya no abren ventana.
- Un toque en el mapa fuera de un sendero ya no abre nada (antes mostraba elevación y coordenadas WGS84/CRTM05 de cualquier punto). Un toque sobre un sendero lo elige y abre una ventana en el punto más cercano de la línea con: nombre del sendero (y del desvío, si el punto está en él), distancia y tiempo al inicio y al final con el ritmo vigente (los desvíos ya visitados o solo de ida se descuentan como en las tarjetas), y altitud del perfil. Las coordenadas para emergencias siguen en el botón SOS.
- Prueba nueva: `prueba_toque.js`.

## Cambios en 1.10.0 a 1.10.3: carretera Interamericana y camino a Providencia

- En Los Quetzales se dibujan la carretera Interamericana (ruta 2, gris) y el camino a Providencia (café, de lastre; en OpenStreetMap se llama «Calle Los Quetzales»), con rótulo.
- Fuente: OpenStreetMap, leído el 22 de diciembre de 2026 con la API de OSM y Nominatim: vías 31735054 (Interamericana), 114471467, 860760090 y 860760089 (camino). © colaboradores de OpenStreetMap, licencia ODbL 1.0; el archivo `data/quetzales/vias.geojson` conserva esa licencia y el mapa muestra la atribución.
- La Interamericana está simplificada a unos 9 m y el tramo de Providencia a unos 3 m (simplificación de Nominatim); el tramo junto a los senderos (vía 860760089) conserva todos sus puntos. Todo se recorta a la extensión del parque. `tools/construir_vias.py` reconstruye el archivo.
- Se guardan con el visor y se ven sin conexión. Son de referencia: no cuentan para el sendero activo, las distancias, la flecha ni el aviso de salida. Casilla en Capas → «Sobre el mapa» (no aparece en Tapantí).
- 1.10.1 a 1.10.3: los rótulos de las dos vías quedan dentro de la vista inicial del parque a 360 px, sin tapar los de Zeledonia ni Ojo de Agua.
- Prueba nueva: `prueba_vias.js`.

## Cambios en 1.9.0 a 1.9.2: pantalla de bienvenida

- Al abrir aparece una pantalla de bienvenida de tres pasos («Siguiente», «Atrás» e «Ir directo a los senderos»): bienvenida con horario y compra de entradas, recomendaciones, y lo que no se permite en el parque, con el botón SOS al final.
- El texto de cada parque está en `PARQUES.<parque>.bienvenida` (js/app.js) y sale solo de la página oficial del parque en el sitio del SINAC, consultada el 22 de diciembre de 2026 (PNLQ: sinac.go.cr/es/ac/accvc/pnlq; Tapantí: sinac.go.cr/es/ac/accvc/pntpmm). Cada paso cita esa fuente. Las tarifas no se copian porque cambian; se enlaza el sistema de compra en línea.
- Se muestra una vez por parque y sesión; «No mostrar al abrir» la apaga (se guarda en los ajustes) y Opciones → «Bienvenida y normas del parque» la vuelve a abrir. No aparece en simulación (`?simular=`) ni con `?sinbienvenida`.
- 1.9.1: arriba dice «Paso 1 de 3» (a 360 px el nombre del parque con el número no cabía).
- 1.9.2: «Ir a los senderos» en una sola línea a 360 px, y el aviso «Hay una versión nueva» queda encima de la bienvenida.
- Prueba nueva: `prueba_bienvenida.js` (con `quetzales` y `tapanti`).

## Cambios en 1.8.0 a 1.8.4: botón de emergencias y punto B

- Botón rojo **SOS** arriba, junto a Opciones. Abre la pantalla **Emergencia** con el texto aprobado por la administración del parque el 22 de diciembre de 2026:
  1. **Llamar al 9-1-1** (enlace `tel:911`). Desde un Android compatible, el 9-1-1 recibe la ubicación durante la llamada (anunciado por el Sistema de Emergencias 9-1-1 en noviembre de 2026); desde iPhone todavía no.
  2. **Tu ubicación para dictar**: parque y sendero, la salida más rápida con distancia y tiempo (o la distancia al sendero si estás fuera), coordenadas WGS84 con la precisión y la hora de la lectura, y CRTM05. Funciona sin conexión. Botones **Copiar** y **Enviar por mensaje** (menú de compartir del teléfono, o un SMS si no hay). Si el GPS está apagado, **Obtener mi ubicación** lo enciende.
  3. Qué hacer **si estás acompañado** y **si estás solo**.
- El texto está en `index.html` (`#p-emergencia`); la ubicación la arma `textoUbicacion()` en `js/app.js`. No agrega archivos a la precarga.
- 1.8.1: el nombre del parque en el botón de arriba ya no se parte en dos líneas a 360 px con el botón SOS, y la etiqueta de la flecha queda encima de las flechas.
- 1.8.3 y 1.8.4: el punto B también se ve con Barajas elegido: en el mapa su letra queda junto a la F (sin taparla: con Barajas elegido se oculta el puntito de la B, que coincide con la F), y en el perfil de Barajas aparece en el final (antes solo se veía en el perfil de Ojo de Agua).
- 1.8.2: la etiqueta de la flecha se coloca en el primero de cuatro lugares (al lado contrario a tu punto, abajo, arriba o al otro lado de cada flecha) que no tape ninguna flecha ni tu punto y quepa en la pantalla.
- Prueba nueva: `prueba_emergencia.js` (texto aprobado completo, `tel:911`, sin GPS, esperando lectura, sobre Barajas, fuera del sendero, copiar y enviar).

## Cambios en 1.7.0 a 1.7.3: flecha hacia la salida más rápida y salida de Tapantí

- **Flecha hacia la salida más rápida (1.7.1 a 1.7.3: espaciado según el acercamiento).** Con GPS válido sobre un sendero, tres flechas sobre la línea delante de tu punto, a 36, 72 y 108 px en la pantalla (al menos 14, 30 y 46 m de sendero; más juntas si el sendero termina antes), con la etiqueta del lado contrario a tu punto o debajo de la flecha si no cabe, señalan hacia dónde caminar para salir antes; la última dice, por ejemplo, «Más rápido: salida por I · ≈ 6 min». Se elige el lado con menor tiempo estimado al ritmo actual (o menor distancia si no hay perfil) entre los lados que llevan a la salida: en el sendero de la salida, su inicio; en los demás senderos del circuito, cada extremo que cae sobre él; en un sendero fuera del circuito (Zeledonia), su inicio. Las flechas siguen la línea del sendero y saltan un desvío ya visitado (el mirador de Barajas) o de solo ida. Opción en **Capas → GPS**, activada por defecto. Sin GPS, con GPS de más de ±30 m o a más de 25 m del sendero no se dibujan.
- **Salida de Tapantí.** La salida es el inicio de Principal (la entrada del parque). Árboles Caídos (sus dos extremos), Oropéndola, Pava-Catarata y el ramal Mirador de la Catarata (su inicio) empiezan sobre Principal, a 0,0 m de su línea en los datos: con GPS, sus tarjetas suman el tramo de Principal desde el empalme hasta la entrada, y al pasar de uno a Principal el visor lo detecta como en Los Quetzales. Por ejemplo, en Árboles Caídos a 80 m de su final la salida por F (≈ 20 min) es más rápida que por I.
- Prueba nueva: `prueba_flecha.js` (lado elegido y rumbo de cada flecha en los dos parques, salto del mirador visitado, opción apagada y GPS impreciso).

## Cambios en 1.6.9: circuito Barajas–Ojo de Agua con distancia y tiempo a la salida

- Barajas empieza sobre Ojo de Agua a 83 m de su inicio (el «I» de Barajas) y termina sobre Ojo de Agua en B, a 846 m (113 y 876 m antes de 1.11.1). Muchas personas entran por Barajas y salen por Ojo de Agua, o al revés. Se toma como **salida** el inicio de Ojo de Agua (el acceso).
- **En Barajas con GPS**, cada tarjeta da la distancia, el tiempo y el desnivel hasta la salida por ese lado: lo que falta de Barajas hasta su extremo (con el mirador si todavía no se visitó) más el tramo de Ojo de Agua desde ese empalme hasta su inicio, al mismo ritmo. Las tarjetas dicen «Salida por B» y «Salida por I»; la del sentido de la marcha dice «Vas a la salida por B» (o por I) y debajo, por ejemplo, «B a 230 m, luego 846 m por Ojo de Agua». En Ojo de Agua la tarjeta del inicio dice «A la salida».
- **Paso de un sendero al otro.** Con selección automática, al pasar por un empalme (a 60 m o menos de él) el visor cambia de sendero, avisa «Pasaste de Barajas a Ojo de Agua en el punto B» (o «en el inicio de Barajas») y conserva el ritmo medido; antes el ritmo automático se reiniciaba con cada cambio de sendero. Con Barajas u Ojo de Agua elegido a mano, si la persona sigue por el otro sendero desde un empalme (a más de 25 m del elegido y a 25 m o menos del otro), la selección pasa al otro en vez de quedar «fuera del sendero». El sentido de la marcha en el sendero nuevo se mide como siempre: en la prueba se notó tras 23 m.
- **Sin GPS**, en Opciones, Barajas y Ojo de Agua muestran el circuito completo desde la salida: 2,34 km y el tiempo entrando por cada lado, al ritmo elegido.
- Se define en `PARQUES.quetzales.circuito` (`js/app.js`). Prueba nueva: `prueba_circuito.js` (entrar por Barajas, entrar por Ojo de Agua y Barajas elegido a mano: cambio de sendero a 7 m de cada empalme, sentido tras 23 m, distancias a la salida dentro de 12 m de las verdaderas, ritmo conservado y sin aviso de salida). `prueba_sentido.js`, `prueba_desvios.js` y `prueba_paneles.js` cuentan ahora el tramo de Ojo de Agua en Barajas.
- Sin probar todavía en el parque con GPS real.

## Cambios en 1.6.8: punto de referencia B (final de Barajas sobre Ojo de Agua)

- El final de Barajas cae sobre la línea de Ojo de Agua (a 0,0 m de ella en los datos), a 846 m del inicio de Ojo de Agua y a 685 m de su final (876 m del inicio antes de 1.11.1). Ese punto lleva ahora la letra **B** en el mapa: un punto blanco con borde café y la B en un círculo café, visible con cualquier sendero elegido. Al tocarlo se abre una ventana con su nombre («B · Final de Barajas»), las distancias a los extremos de Ojo de Agua y la altura del modelo. En el perfil de Ojo de Agua una línea punteada con la B marca el mismo punto, y la F de Barajas se llama «Final · punto B sobre Ojo de Agua».
- La posición se toma del final del trazado de Barajas, así sigue al dato si se redibuja; si alguna vez quedara a más de 10 m de Ojo de Agua, la B no se dibuja y la prueba lo avisa. Se define en `PARQUES.quetzales.referencias` (`js/app.js`).
- Prueba nueva: `prueba_referencias.js` (posición, ventana, perfil de Ojo de Agua, F de Barajas, Zeledonia y Tapantí sin referencias).

## Cambios en 1.6.7: actualizaciones livianas, saltos del GPS confirmados y pantalla encendida

- **Actualizaciones livianas.** `sw.js` lleva una huella de cada archivo precargado (los primeros 16 caracteres del SHA-256 de su contenido, en `HUELLAS`), que genera `node tools/huellas.js`. Al instalar una versión nueva, el service worker copia de la versión guardada los archivos cuya huella no cambió y baja solo los demás; la página `./` e `index.html` se bajan una vez. Cada archivo, bajado o copiado, se comprueba contra su huella antes de guardarlo, y si la dirección normal da una copia que no coincide (vieja, del navegador o de la CDN), el archivo se pide con la huella en la consulta (`?h=`) y `cache: 'reload'` (desde 1.23.0 se prueba primero la dirección normal, que suele estar en la caché HTTP). Si algo no coincide, la instalación falla y sigue la versión anterior completa. El registro de huellas se escribe al final, así una caché a medias nunca sirve de fuente. Una actualización que cambia `js/app.js` e `index.html` baja unos 100 KB sin comprimir (unos 31 KB comprimidos), en lugar de 2,8 MB (1,3 MB comprimidos). La 1.6.6 y las anteriores no tienen registro de huellas: el paso a la 1.6.7 baja todo una última vez.
- **Saltos del GPS confirmados.** Ver «Filtro de la ubicación» en el método. En la interfaz, una sola lectura a 875 m no mueve el punto ni cambia las distancias, y dos seguidas sí.
- **Pantalla encendida con el GPS activo.** Con la pantalla apagada o el visor en segundo plano, el navegador deja de entregar lecturas del GPS a la página; una página web no puede seguir el GPS con la pantalla bloqueada. Por eso, mientras el GPS está activo y el visor a la vista, se pide mantener la pantalla encendida (Screen Wake Lock), activado por defecto y con opción en **Capas → GPS**. El sistema suelta ese pedido al salir del visor, al bloquear el teléfono o con ahorro de batería, y al volver se pide de nuevo (también tras un toque, por si el navegador lo exige). Se suelta al detener el GPS o al apagar la opción. Gasta más batería. Lo admiten Chrome 84+, Safari 16.4+ (en la app instalada en la pantalla de inicio de iPhone, desde iOS 18.4) y Firefox 126+; donde no, la opción lo dice.
- Pruebas nuevas: dos pruebas del filtro (salto aislado, caminata sin retenciones, tres lecturas lejanas, confirmación tardía); la huella de cada archivo en `pruebas_nucleo.js`; `tools/prueba_sw.js`, que ejecuta `sw.js` con una caché y una red simuladas (primera instalación, actualización que baja 2 de 34 archivos y reutiliza el resto byte a byte, contenido viejo rechazado, paso desde una versión sin huellas, apertura sin red); `prueba_pantalla.js` (pedido, salida y regreso al visor, opción, GPS detenido y navegador sin Wake Lock), y el salto de una y dos lecturas en `prueba_paneles.js`.
- Sin probar todavía: modo avión, GPS bajo dosel y pantalla encendida en un teléfono real.

## Cambios en 1.6.6: Zeledonia redibujado con waypoints y perfil ajustado con altímetro

- **Fuente:** un GPX de waypoints del Garmin GPSMAP 65s del 17 dic. 2026, marcados a mano a lo largo del sendero (39 en total). Se toman los que caen a 15 m o menos del trazado anterior, en orden de hora, hasta el que llega más lejos: los 37 de la ida (uno cada 14 m en promedio). Los 2 marcados al volver quedan fuera. Son los vértices del trazado nuevo, unidos en orden, sin suavizar ni simplificar, para conservar las vueltas (`linea_de_waypoints` y opción `--zeledonia` en `tools/depurar_trazados.py`). El GPX no está en el repositorio; `fuentes/quetzales/senderos.json` guarda el resultado.
- **Comparación con el trazado anterior (catálogo, que coincide con un track de este GPS del 16 oct. 2022 a 2 m o menos):** los waypoints quedan a una mediana de 3,0 m y un máximo de 10,6 m del trazado anterior. Las diferencias están en los primeros 100 m: al inicio el sendero baja unos 25 m hacia el sur antes de girar al oeste (el track grabado el mismo día muestra lo mismo) y entre los metros 65 y 95 aparece un zigzag. Del metro 100 al final todo coincide a menos de 5 m.
- **Límite:** los tramos del zigzag miden de 4 a 9 m, del orden del error del GPS bajo el bosque, así que su forma exacta no está comprobada con una segunda grabación. El ruido de posición también alarga algo la línea: 491,5 m frente a 462,7 m del catálogo; la cifra publicada para el sendero (La República, 13 nov. 2019) es 480 m.
- **Perfil, forma ajustada con el altímetro:** el GPS guarda la altura de su altímetro barométrico en cada punto. Se usan las lecturas del track y de los waypoints de esa caminata de ida y vuelta que caen a 12 m o menos del trazado nuevo: 64 de la ida y 23 de la vuelta (4 quedan fuera: los últimos del track, unos 30 m al norte del inicio). El nivel absoluto del altímetro cambia de un día a otro (esa caminata quedó en promedio 4,8 m por encima del modelo a la ida y 6,2 m a la vuelta), así que a cada pasada se le resta su diferencia media y solo queda la forma. Esas diferencias se promedian en tramos de 20 m (de 2 a 6 lecturas por tramo) y dan 25 nodos de entre −5,6 y +5,9 m, que `tools/construir_datos.py` guarda como `correccion_z` en `senderos.geojson`. El visor (`prepararSendero` con `correccionZ`) suma al modelo la corrección interpolada entre nodos antes de suavizar. Con la línea nueva el perfil queda en 2983 → 2975 m, sube 10 m y baja 18 m, ida 6 min 22 s y vuelta 6 min 47 s con la caminata normal. Solo con el modelo serían 2977 → 2971 m, sube 16 y baja 22, ida 6 min 57 s y vuelta 7 min 08 s; con el trazado anterior y el modelo eran sube 13 y baja 20, 6 min 46 s y 6 min 54 s. El nivel medio del perfil sigue siendo el del modelo (sobre el perfil, la corrección promedia −0,3 m).
- **Fiabilidad del perfil:** la ida y la vuelta coinciden en la forma con una desviación de 2,0 m (20 pares de lecturas a 8 m o menos una de otra; máximo 4,5 m), pero es una sola caminata y un tramo de 20 m puede depender de 2 lecturas. En Ojo de Agua y Barajas el perfil sigue solo con el modelo (decisión del 16 dic. 2026). Las lecturas proyectadas (distancia desde el inicio, altura y pasada, sin coordenadas) quedan en `fuentes/quetzales/senderos.json`; el GPX no está en el repositorio.

## Cambios en 1.6.5: hacia qué extremo vas

Las dos tarjetas dan siempre la distancia y el tiempo estimado al inicio y al final del sendero (en un ramal, al cruce y a su punta). El sentido de la marcha se detecta solo, desde 1.1.1, con el avance sobre el sendero; nunca se elige a mano. Antes se marcaba apenas con un borde verde y un punto, y desaparecía al detenerse 30 s.

- La tarjeta del extremo hacia el que se camina dice «Vas al final» o «Vas al inicio» (en un ramal, «Vas al cruce» o «Vas » y el nombre de su punta), con una flecha, y la otra queda atenuada. La línea sobre las tarjetas cambia de «Desde aquí · GPS ±N m» a «Vas al final · GPS ±N m».
- El sentido se conserva en las paradas y en los cortes breves de señal o de precisión, hasta 10 min desde la última medición. Se borra al cambiar de sendero o detener el GPS. Antes de caminar unos metros no se marca ninguna tarjeta.
- La media vuelta se nota antes: `sentidoMarcha` (`js/nucleo.js`) mira, en los últimos 30 s, cuánto se avanzó desde el punto más bajo de la posición en el sendero y cuánto se retrocedió desde el más alto, y si pasaron las dos cosas manda el extremo más reciente. El umbral sigue siendo 15 m (8 m en senderos de menos de 300 m). En la prueba, con GPS simulado de ±5 m, el cambio se notó tras 17 a 20 m de regreso (11 m en el ramal de 25 m del mirador de la catarata); antes, caminando a 1,2 m/s sin detenerse al dar la vuelta, hacían falta unos 27 m (25,5 m por la ventana de 30 s más el retraso del filtro).
- Pruebas nuevas: media vuelta y ruido de ±4 m en `sentidoMarcha`, y `prueba_sentido.js`, que en los 8 senderos camina hacia el final, se detiene 5 min, regresa, se detiene 11 min y vuelve a caminar.

## Cambios en 1.6.4: el desvío de Pava-Catarata solo a la ida

- El desvío de **Pava-Catarata** se hace solo en la ida: el regreso al inicio no pasa por él. Con ubicación, «Al inicio» nunca lo cuenta, aunque no se haya visitado (antes, sin visitarlo, se contaba para hacerlo al volver). «Al final» lo sigue contando mientras falte hacerlo, igual que antes. En el desvío de Barajas al mirador no cambia nada: sin visitarlo, todavía cuenta hacia el inicio para hacerlo al volver.
- Se marca en los datos con `solo_ida` en el hito del desvío (`tools/depurar_trazados.py`, que pasa a `data/tapanti/senderos.geojson` con `tools/construir_datos.py`); `omitirDesvios` en `js/nucleo.js` lo aplica.
- La lista de senderos dice «Incluye ida y vuelta al final del desvío (111 m), solo a la ida» y el resumen del perfil «Regreso ≈ … sin pasar por el desvío». Las cifras sin ubicación no cambian (ida 489 m, ida y vuelta 868 m con el desvío una sola vez).
- Pruebas nuevas: `omitirDesvios` con un desvío solo de ida (antes, en y después del desvío, visitado o no) y, en `prueba_desvios.js`, una caminata por Barajas y por Pava-Catarata sin entrar al desvío.

## Cambios en 1.6.3: Oropéndola sin cruces

Oropéndola son dos vueltas, una del lado de la calle y otra junto al río, unidas por un tramo de 68 m que se caminó de ida y de vuelta en la misma grabación. En el shapefile, las dos pasadas de ese tramo comparten sus dos extremos (CRTM05 523788,0 1078089,3 y 523743,5 1078135,8) y entre ellos se separan hasta 13,6 m, con un pico de 13 m en la ida. Suavizadas por separado, la línea se cruzaba a sí misma 4 veces.

- Las dos pasadas del tramo se promedian en una sola línea central (bandas de 12, 9 y 7 m, |cos| ≥ 0,7, suavizado de 2 m) y la vuelta recorre esos mismos vértices en orden inverso (`unificar_tramo_doble` en `tools/depurar_trazados.py`). El resto se suaviza como antes (2,5 m), por partes, con los extremos fijos en los del tramo.
- Oropéndola pasa de 1 175 a 1 153 m (sale el pico y el temblor entre pasadas) y ya no se cruza. Inicio y final siguen en el mismo empalme con Principal (1282 m); sube y baja 31 m; 15 min de ida con la caminata normal.
- No es un desvío: el tramo no se puede omitir para completar el circuito, así que no se sombrea en el perfil ni se descuenta del regreso. La posición sigue la ida y la vuelta del tramo por continuidad, igual que en una curva cerrada.
- Comparación: OpenStreetMap dibuja la vuelta del lado de la calle (coincide a pocos metros) y el comienzo del tramo doble; no tiene la vuelta del río. No se copió geometría de OpenStreetMap ni de servicios de usuarios (komoot, AllTrails).

## Cambios en 1.6.1 y 1.6.2: rótulos que no se tapan

- El nombre del sendero en el mapa va a mitad del tramo más largo fuera de los desvíos (en Pava-Catarata la mitad del trazado caía dentro del desvío y tapaba «Final del desvío») y se oculta si choca con el nombre de la punta de un desvío (1.6.2 corrige la elección del tramo, que en 1.6.1 seguía usando la mitad del trazado).
- En el perfil, el nombre del desvío va sobre la curva; si ahí tapa el punto de tu ubicación o no cabe, va debajo de la curva o en el borde libre del gráfico.

## Cambios en 1.6.0: desvíos de ida y vuelta dentro del sendero

- El **desvío al mirador** es parte de **Barajas** y el **desvío** de **Pava-Catarata** es parte de ese sendero. Cada uno se recorre de ida y de vuelta sobre los mismos vértices, insertado en el empalme (`incrustar_ida_y_vuelta` en `tools/depurar_trazados.py`): Barajas pasa de 1 231 a 1 350 m (2 × 59,4 m) y Pava-Catarata de 378 a 489 m (2 × 55,7 m), en CRTM05. Ya no se listan como ramales aparte.
- La punta de cada desvío lleva un punto con su nombre en el mapa («Mirador», «Final del desvío»), y en el perfil el tramo del desvío va sombreado con una línea punteada en la punta. La lista de senderos dice «Incluye ida y vuelta al mirador (119 m)» o «… al final del desvío (111 m)».
- **Posición en el tramo que el sendero pisa dos veces:** la proyección usa la posición anterior (de hace 2 min o menos) y, entre los tramos a 4 m o menos del más cercano, elige el de menor costo: el avance de s, el triple si es retroceso, más dos veces la distancia a la línea. Así sigue la ida hasta la punta y la vuelta después, y en un vértice no se queda en el tramo anterior.
- **Visita al desvío:** cuenta como visitado al llegar a 5 m de la punta, al cruzarla, o al dar media vuelta antes (alejarse 8 m del punto más avanzado de esa pasada). Desde entonces la posición sigue por el tramo de regreso, sin saltar de la ida a la vuelta al salir, y el desvío ya no se cuenta en las distancias, tiempos y desniveles hacia ninguno de los dos extremos durante 4 h. Sin visitarlo, el desvío cuenta hacia el final y también hacia el inicio (la visita se cuenta una vez, en la ida o en el regreso); desde 1.6.4, el de Pava-Catarata no cuenta nunca hacia el inicio, porque se hace solo a la ida.
- **Sin ubicación:** «Ida» es el sendero entero con el desvío de ida y vuelta; «Ida y vuelta» lo cuenta una sola vez (el regreso no lo repite), y el resumen da el regreso sin repetir el desvío.
- La punta del desvío cuenta como un extremo para el aviso de salida: quien se para más allá del final del desvío (en el mirador) no recibe el aviso.
- Pruebas nuevas: continuidad en un desvío sintético con ruido de GPS de ±1 a ±4 m (error de distancia ≤ ruido + 1 m lejos de la punta y ≤ 18 m a 15 m o menos de ella), media vuelta antes de la punta en los dos sentidos, `omitirDesvios`, `recorridoCompleto`, la simetría exacta de los vértices de ida y vuelta en los datos reales y una caminata con GPS de prueba por los dos desvíos en la interfaz (`prueba_desvios.js`).

## Cambios en 1.5.0: PN Tapantí y trazados corregidos

- **PN Tapantí** con la misma estética: relieve sombreado, curvas cada 20 m (maestras cada 100 m) y límite SINAC (P24) en línea violeta discontinua. Recorte de datos: 83,805–83,755 °O, 9,715–9,780 °N (zona de senderos con 2 a 3 km de margen; el parque completo tiene 58 000 ha).
- **Cambio de parque** desde el panel que abre el nombre de arriba («Parque y sendero») y desde Opciones («Ver PN …»). El cambio recarga el visor con `?parque=…`, vuelve a la selección automática de sendero y funciona sin conexión: los datos de los dos parques se precargan (con la aplicación, unos 2,9 MB en total). Los trazados importados se muestran en el parque donde caen; los que no caen en ninguno, en los dos.
- Los textos de los ramales (botón de arriba, aviso de salida, tarjeta «Al mirador») salen de los datos de cada ramal, no del código.

### Trazados (1.5.0)

Herramientas: `tools/depurar_trazados.py` (pasos por sendero) y `tools/trazados.py` (operaciones geométricas), en CRTM05. Las entradas crudas (shapefile de Tapantí y GPX) no están en el repositorio porque traen otros recorridos y puntos de trabajo; `fuentes/<parque>/senderos.json` guarda el resultado, con la fuente, el método y las longitudes de cada sendero. Figuras de control con `--figuras`.

**Tapantí** (todos los trazados nuevos, del shapefile de 2022):

- Limpieza de cada grabación: se unen los tramos consecutivos (huecos de hasta 15 m; hasta 35 m al unir las tres pasadas que forman la línea de referencia de Principal); una nube de puntos de parada (6 m, 4 puntos o más) se reemplaza por su centro; se quitan idas y vueltas de menos de 20 m y rizos que se cruzan a sí mismos de menos de 60 m.
- **Principal** (3,68 km; 8,26 km de grabación cruda en 5 pasadas): las pasadas se promedian con la mediana de sus cruces sobre la normal de una línea de referencia (suavizada 4 m), en cuatro iteraciones con bandas de 20, 14, 10 y 8 m, y solo con cruces casi perpendiculares (|cos| ≥ 0,7). Suavizado gaussiano final de 2 m. En tramos rectos el GPS grabó pocos puntos: hay vértices separados hasta 107 m donde la grabación tampoco tiene puntos intermedios.
- **Árboles Caídos** (2,13 km) y **Oropéndola** (1,18 km en 1.5.0; 1,15 km desde 1.6.3): una sola pasada, suavizado gaussiano de 2,5 m. Conservan parte del temblor del GPS que no se puede promediar. Sus extremos se ajustan a la línea de Principal (0,2 a 4,4 m).
- **Pava-Catarata** (378 m) y su **desvío** (56 m): ida y vuelta en la misma grabación, promediadas (bandas de 12, 9 y 7 m). El archivo no distingue los dos brazos del final: el corto hacia el oeste quedó como «desvío» (desde 1.6.0 es parte de Pava-Catarata). Empalmes ajustados 10,3 m y 5,1 m.
- **Mirador de la Catarata** (25 m): tramo corto al final de Principal, sin suavizado apreciable.
- Por qué se conservan las curvas cerradas: el suavizado final (σ de 2 a 2,5 m) solo redondea detalles de pocos metros, y el promedio usa la mediana, que no corta una curva cuando una sola pasada la recorta.

**Los Quetzales** (GPX del GPSMAP 65s, caminatas del 21 jul., 29 jul., 19 ago., 16 sep., 24 sep. y 5 oct. de 2026, con sus puntos de paso del mismo día):

- **Ojo de Agua:** reemplazado entero (cobertura del GPS 100 %). Pasa de 1 503 a 1 561 m (1 531 m desde 1.11.1, ver más abajo). El nuevo trazado se aleja del anterior hasta 21 m; el 90 % de sus puntos queda a 7,5 m o menos.
- **Barajas:** reemplazado salvo sus primeros ~33 m, desde el empalme con Ojo de Agua junto al acceso, que siguen como en el catálogo. Pasa de 1 373 a 1 231 m; se aleja del anterior hasta 13 m (90 % a 8,4 m o menos). Se conserva el zigzag cerrado de la ladera (CRTM05 ~520 260–520 290 E, 1 062 470–1 062 530 N), que el catálogo y los puntos de paso del 5 oct. muestran. En el tramo medio el catálogo tenía zigzags de 10 a 15 m que cuatro caminatas y los puntos de paso no muestran; quedan fuera.
- **Barajas · desvío al mirador** y **Zeledonia:** sin cambios, porque el GPS no los recorrió (cobertura 37 % y 6 %). Zeledonia se redibujó después, en 1.6.6, con waypoints marcados a lo largo del sendero. El inicio del desvío se movió 6,6 m para quedar sobre el nuevo Barajas, y los extremos de Barajas 1,2 m (junto al acceso) y 6 m (al sur) para quedar sobre Ojo de Agua.
- Método: los puntos de cada caminata a 25 m o menos del sendero (y más cerca de él que de los otros senderos, para que en un empalme no se mezclen) forman pasadas. En cada tramo de 20 m la línea base sigue la pasada con los puntos más seguidos, y se mantiene en ella mientras la cubre: así entran enteras las curvas cerradas que esa pasada grabó. Luego se centra en la mediana de las pasadas (bandas de 10, 8 y 6 m; solo segmentos de 25 m o menos, porque las cuerdas largas cortan las curvas) y se suaviza 2 m.
- Límite: en estas caminatas los puntos del GPS quedaron separados entre unos 20 y 70 m. Una curva más corta que esa separación puede no verse, y la longitud puede quedar corta. En Barajas, las mismas caminatas medidas punto a punto suman todavía menos que el trazado nuevo en el mismo tramo, así que su longitud real puede ser algo mayor que 1,23 km.

## Cambios en 1.4.0 y 1.4.1

- 1.4.1: con el aviso visible, el mapa deja tu punto debajo del aviso (antes podía quedar tapado a 360 px) y el texto es más corto.

- **Ubicación en el perfil siempre visible.** Sobre el sendero, punto azul lleno como antes. A más de 25 m del trazado o con precisión peor que ±30 m, el perfil marca con un círculo hueco el punto del sendero más cercano, con la razón: «Estás a 40 m» (naranja) o «GPS ±45 m» (azul punteado). Hasta 500 m del trazado; más lejos no se marca.
- **Punto pegado a la línea del sendero** (Opciones → «Pegar mi punto a la línea del sendero», activado de inicio). Si la lectura es reciente (≤ 30 s), tiene ±30 m o mejor y queda a 25 m o menos del trazado, el punto azul se dibuja en la proyección ortogonal sobre el segmento más cercano. La lectura del GPS se sigue viendo como un punto hueco unido por una línea punteada, y el círculo de precisión queda alrededor de ella. El seguimiento del mapa centra el punto pegado. Las distancias y tiempos ya se calculaban desde esa proyección; no cambian.
- **Aviso de salida del sendero** con botón «Cerrar». Reglas:
  - Distancia al sendero oficial más cercano (no solo al elegido), en línea recta desde la posición filtrada.
  - Aparece tras 10 s seguidos a más de 25 m, con lecturas de ±30 m o mejor. Un pico de menos de 10 s no avisa.
  - Solo después de haber estado a 20 m o menos de un sendero, para no avisar mientras alguien llega desde el parqueo o la carretera.
  - No avisa si el punto más cercano es el inicio o el final de un trazado (la persona está más allá del extremo: acceso, parqueo, fin del ramal).
  - Se oculta solo al volver a 20 m o menos (histéresis de 5 m contra el parpadeo). «Cerrar» lo oculta hasta que se vuelva al sendero; una salida nueva lo muestra otra vez.
  - Con una lectura imprecisa o antigua no se decide nada: no se arma, no se cuenta tiempo y no se oculta por regreso.
  - El texto de distancia se reescribe solo cuando cambia 5 m o más, para que los lectores de pantalla no lo repitan a cada lectura.
- La simulación acepta `desvio` perpendicular al trazado (positivo a la izquierda en el sentido del perfil) y `rampa=<s>`, que lleva el desvío de 0 al valor indicado y de vuelta en ciclos de 2 × rampa, para probar salida y regreso. Ejemplo: `?simular=barajas&desde=400&velocidad=1.2&desvio=45&rampa=40`. Con `pasado=<m>` (1.12.1) la posición se queda en el final del sendero y se aleja de él en la dirección de sus últimos 10 m, también con `rampa`, para ver el aviso de propiedad privada: `?simular=ojo-de-agua&pasado=45&rampa=60`.

### Límites del método

- Entre vértices el trazado es una recta; hay tramos de hasta 139 m entre vértices (desde 1.5.0: hasta 57 m en Los Quetzales y 107 m en Tapantí). La proyección sobre el segmento es exacta respecto de esa recta, pero en una curva real que el trazado no recoge, el punto pegado y la distancia del aviso pueden diferir algunos metros del camino.
- Con precisión de ±30 m, una distancia de 25 m está dentro del error del GPS. Por eso el aviso espera 10 s seguidos y se apaga a 20 m. Bajo dosel denso puede haber avisos sin haber salido o demoras para avisar.
- El texto del aviso no cita una norma concreta. Si el parque quiere citar el reglamento o la ley, hay que reemplazar la frase en `js/app.js` (función `pintarAdvertencia`).

## Cambios en 1.3.0 y 1.3.1

- El límite del parque se dibuja con una línea violeta discontinua. Se ocultan los nombres parcialmente cubiertos por controles y se permite que los créditos del mapa ocupen dos líneas.
- Mapa y perfil visibles al abrir, tarjetas de ida y total antes de caminar y distancias a ambos extremos con GPS.
- Estimación adaptable a la pendiente y al avance. Controles secundarios reunidos en Opciones.
- Avisos de posición imprecisa o antigua y comprobación de todos los recursos de la aplicación para uso sin conexión.
- Se conservan los trazados, el modelo de superficie, las capas y el almacenamiento de archivos de la versión anterior.

## Cambios en 1.2.0 y 1.2.1

- Caminata **rápida, normal o lenta** en lugar de los cuatro ritmos anteriores (ver «Tiempo»).
- La hoja inferior abre **compacta**: nombre del sendero, posición y las dos tarjetas con distancia y tiempo a inicio y fin, en unos 140 px de alto a 360 px de ancho (menos de una quinta parte de la pantalla). El perfil, la caminata y los detalles se abren con «Perfil ▴» o tocando el asa, y se cierran con «Menos ▾»; abierta llega como máximo a la mitad de la pantalla. Se recuerda la última elección.
- Tarjetas de inicio y fin más bajas en los dos estados; con caminata rápida o lenta el tiempo lo indica, por ejemplo «≈ 38 min (lenta)», porque en la hoja compacta el selector no se ve.

## Cambios en 1.1.0 (revisión de diseño, uso, ubicación y modo sin conexión)

- El mapa encuadra y centra tu posición en la parte que no tapa la hoja inferior; la escala y la atribución quedan sobre la hoja.
- Hoja más baja (perfil de 120 px, máximo 55 % de la pantalla; 50 % desde 1.2.0) y se recuerda si la dejaste plegada.
- Nombres de los senderos sobre el mapa desde el acercamiento 14 (el desvío al mirador desde el 17); el sendero activo lleva un borde blanco que lo distingue y se lee sobre la imagen satelital.
- En pantallas táctiles se ocultan los botones + y − (el zoom se hace con dos dedos).
- Textos más claros: «sube X m · baja Y m» en vez de flechas, ritmo «Normal» en vez de «Tobler», elevaciones marcadas como «(modelo)».
- Filtro de la ubicación, aviso de precisión baja (> ±30 m), lecturas por red descartadas y se corrigió que el aviso «Buscando señal GPS…» no se ocultaba al llegar la primera posición.
- Tarjeta resaltada según el sentido de la marcha (desde 1.6.5 dice «Vas al final» o «Vas al inicio»).
- Aviso de simulación más pequeño, fuera del centro del mapa.

## Estructura

```
index.html, css/, js/          interfaz
js/nucleo.js                   cálculos (proyección, perfil, tiempos); también corre en Node
js/importar.js                 lectura de GPX/KML/KMZ/GeoJSON
js/idiomas.js, js/i18n/        idiomas: el español es el origen; un diccionario por idioma
sw.js, manifest.webmanifest    PWA y modo sin conexión
data/quetzales/, data/tapanti/ datos precalculados de cada parque (no requieren ninguna API en el campo)
tools/depurar_trazados.py      depura y suaviza los trazados (Tapantí) y corrige Los Quetzales con el GPX
tools/trazados.py              operaciones geométricas de la depuración
tools/construir_datos.py       genera data/<parque>/ desde fuentes/<parque>/senderos.json
tools/pruebas_nucleo.js        pruebas de los cálculos y de los datos de los dos parques
tools/huellas.js               escribe en sw.js la huella de cada archivo precargado
tools/prueba_sw.js             prueba del service worker con caché y red simuladas
tools/medir_sw.js              mide peticiones y bytes de la instalación (simulación, para comparar versiones)
tools/codificar_dem.js         escribe y revisa data/<parque>/dem-r.bin (DEM reversible) desde dem.bin
tools/construir_rendimiento.js arma la copia de prueba rendimiento/ en la carpeta del sitio
tools/prueba_copia_rendimiento.js prueba esa copia junto al visor oficial y a las de diseño
tools/construir_diseno.js      arma diseno/ (identidad visual de prueba) desde el visor principal
tools/prueba_diseno.js         prueba de diseno/ y de su convivencia con el visor principal
diseno/                        página de prueba con la identidad visual nueva (generada)
tools/construir_diseno_grok.js arma diseno-grok/ (propuesta de arte) desde el visor principal
tools/prueba_diseno_grok.js    prueba de diseno-grok/ y de su convivencia con los otros dos visores
diseno-grok/                   propuesta de arte del bosque montano (generada)
tools/textos.js                lista los textos traducibles de la interfaz
tools/prueba-interfaz/          pruebas de la interfaz en jsdom
fuentes/quetzales/             catálogo CRTM05 original y trazados depurados
fuentes/tapanti/               trazados depurados (CRTM05)
vendor/leaflet/                Leaflet 1.9.4 (BSD-2)
```

## Regenerar los datos

Requiere Python 3 con `numpy`, `pyproj`, `tifffile`, `imagecodecs`, `matplotlib`, `shapely`, `pyshp` y `Pillow`.

```
# DEM: tesela pública de Copernicus GLO-30
curl -o cop30_N09_W084.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N09_00_W084_00_DEM/Copernicus_DSM_COG_10_N09_00_W084_00_DEM.tif

# 1. Trazados (solo si cambian las entradas crudas, que no están en el repositorio)
python3 tools/depurar_trazados.py \
  --tapanti carpeta_del_shapefile_senderos \
  --quetzales fuentes/quetzales/catalogo_crtm05_btmm-senderos.json \
  --gpx GPSMAP65s_unificado.gpx \
  --zeledonia Waypoints_17-DIC-26.gpx \
  --zeledonia-alt Track_2026-12-17_133405.gpx \
  --salida fuentes

# 2. Datos de cada parque
for p in quetzales tapanti; do
  python3 tools/construir_datos.py --parque $p \
    --senderos fuentes/$p/senderos.json \
    --asp cr-asp-sinac-2023.geojson \
    --dem cop30_N09_W084.tif \
    --salida data/$p
done
```

Después de cambiar datos o código, subí `VERSION` en `sw.js` y en `js/app.js` y ejecutá `node tools/huellas.js` para actualizar las huellas de `sw.js`; así los teléfonos reciben la versión nueva (aparece el aviso «Hay una versión nueva») y bajan solo lo que cambió. `pruebas_nucleo.js` falla si alguna huella quedó vieja.

## Pruebas

```
node tools/huellas.js --revisar
node tools/pruebas_nucleo.js
node tools/prueba_sw.js
node tools/prueba_diccionarios.js
node tools/prueba_diseno.js
node tools/prueba_diseno_grok.js
```

## Licencias y atribución

- Código del visor: este repositorio (BTMM-Trails).
- Leaflet 1.9.4 © Volodymyr Agafonkin y colaboradores, licencia BSD-2-Clause (`vendor/leaflet/LICENSE`).
- Copernicus DEM GLO-30: «produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved», licencia de uso libre de Copernicus DEM.
- Límites: Sistema Nacional de Áreas de Conservación (SINAC), Costa Rica.
- Mapa base: © colaboradores de OpenStreetMap (ODbL); imagen © Esri, Maxar, Earthstar Geographics.

Prueba de la interfaz sin navegador (jsdom; no prueba el diseño visual ni el GPS real):

```
cd tools/prueba-interfaz && npm install jsdom@24
node prueba_paneles.js "$(cd ../.. && pwd)"
node prueba_ui.js "$(cd ../.. && pwd)" '?simular=barajas&velocidad=40'
node prueba_ui.js "$(cd ../.. && pwd)" '?parque=tapanti&simular=pava-catarata&velocidad=40'
node prueba_parques.js "$(cd ../.. && pwd)"
node prueba_desvios.js "$(cd ../.. && pwd)"
node prueba_sentido.js "$(cd ../.. && pwd)"
node prueba_pantalla.js "$(cd ../.. && pwd)"
node prueba_pantalla.js "$(cd ../.. && pwd)" sin-wakelock
node prueba_referencias.js "$(cd ../.. && pwd)"
node prueba_referencias.js "$(cd ../.. && pwd)" tapanti
node prueba_circuito.js "$(cd ../.. && pwd)"
node prueba_flecha.js "$(cd ../.. && pwd)"
node prueba_emergencia.js "$(cd ../.. && pwd)"
node prueba_bienvenida.js "$(cd ../.. && pwd)" quetzales
node prueba_bienvenida.js "$(cd ../.. && pwd)" tapanti
node prueba_vias.js "$(cd ../.. && pwd)"
node prueba_privado.js "$(cd ../.. && pwd)"
node prueba_toque.js "$(cd ../.. && pwd)"
node prueba_idiomas.js "$(cd ../.. && pwd)"
node prueba_accesibilidad.js "$(cd ../.. && pwd)"
node prueba_horario.js "$(cd ../.. && pwd)"
node prueba_fuera_acceso.js "$(cd ../.. && pwd)"
node prueba_guardado.js "$(cd ../.. && pwd)"
node prueba_capas.js "$(cd ../.. && pwd)"
node prueba_perfil.js "$(cd ../.. && pwd)"
```

Mediciones antes y después (simulación en jsdom; no equivalen a un teléfono): `node medir_interfaz.js <raíz> salida.json estados.json` cuenta lo que hace cada lectura del GPS y guarda el estado visible, para comparar dos versiones; `TAMANO=360x780` simula el tamaño de pantalla.
