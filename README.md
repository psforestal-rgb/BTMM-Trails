# Senderos PN Los Quetzales — visor

Aplicación web instalable (PWA) para ver los senderos del Parque Nacional Los Quetzales en el teléfono, con:

- tu ubicación actual en el mapa (GPS del teléfono, con círculo de precisión y rumbo);
- perfil altitudinal de cada sendero, con tu posición marcada;
- distancia a lo largo del sendero hasta el inicio y hasta el final;
- tiempo estimado hacia el inicio o hacia el final, según subas o bajes;
- funcionamiento sin conexión (los senderos, el relieve, las curvas y los límites quedan guardados al abrirla una vez).

Diseñada primero para teléfono (probada a 360 px de ancho). Sin servidor propio: son archivos estáticos para GitHub Pages.

## Uso

1. Abrí [el visor](https://psforestal-rgb.github.io/BTMM-Trails/) con conexión. Si aparece «Hay una versión nueva», tocá el aviso. En **Opciones** (arriba a la derecha) comprobá que diga **Listo sin conexión** antes de salir. Usá el fondo de relieve para tener cobertura local.
2. Podés instalarlo desde el menú del navegador en Android o desde Compartir → Agregar a inicio en iPhone.
3. Tocá el nombre de arriba para elegir Ojo de Agua, Barajas, su ramal al mirador o Zeledonia. La primera vista muestra la **ida** y el **total de ida y vuelta** por el mismo camino. El ramal se mide desde el cruce con Barajas.
4. En el parque, tocá **Mi ubicación** y permití la ubicación precisa. Con selección automática se destaca el sendero cercano. Cuando la lectura es adecuada, las tarjetas indican lo que falta hasta cada extremo y el punto azul aparece también en el perfil. Si elegiste un sendero se mantiene esa selección.
5. Tocá o arrastrá sobre el **perfil altitudinal** para ver la altura y el punto correspondiente del mapa. Con **Perfil** podés plegar o desplegar la gráfica.
6. El ritmo automático ajusta el tiempo a tu avance. En **Opciones** podés elegir uno de los tres ritmos fijos, detener el GPS, cambiar capas, consultar las fuentes o importar un trazado GPX, KML, KMZ o GeoJSON (admite CRTM05 en GeoJSON). Los archivos importados quedan en ese teléfono.

### Modo de prueba (sin estar en el parque)

`?simular=<id>` recorre un sendero con una posición simulada. Podés ajustar `desde` (metros desde el inicio), `velocidad` (m/s, por defecto 1,2) y `desvio` (metros de desplazamiento lateral, para probar «fuera del sendero»).

Ids (se aceptan también con guiones y sin tildes): `ojo-de-agua`, `barajas`, `barajas-mirador`, `zeledonia`. [Probar a 500 m del inicio de Barajas](https://psforestal-rgb.github.io/BTMM-Trails/?simular=barajas&desde=500&velocidad=0.9). Esta prueba usa una posición ficticia, sin encender el GPS. Tocá «Simulación · Salir» para volver al visor.

## Fuentes de datos

| Capa | Fuente | Notas |
|---|---|---|
| Senderos | Catálogo de la app Mantenimiento de Senderos PNLQ (repositorio BTMM-Senderos, `TRAIL_DATA` en `index.html`), CRTM05 | El repositorio no documenta el método de levantamiento. Vértices separados hasta ~140 m (Ojo de Agua): el trazado es aproximado y en curvas cerradas la distancia puede quedar corta. |
| Límites | SINAC, Áreas Silvestres Protegidas v2023 (PNLQ = código P28, geometría 2019-11-19-001), vía capa ya descargada y documentada en el repositorio ForestAlert | Se muestran también las ASP vecinas que entran en el recorte. |
| Elevación | Copernicus GLO-30 DSM (ESA / Airbus), tesela N09 W084, 1″, alturas sobre EGM2008 | Modelo de **superficie**: bajo bosque incluye parte del dosel. Sirve para la forma del perfil y el desnivel relativo; la cota absoluta puede quedar alta. |
| Mapa base en línea | OpenStreetMap (teselas estándar) y Esri World Imagery | Solo con conexión; se guardan las teselas ya vistas (máx. 1500). No se descargan zonas completas por las políticas de uso de esos servicios. |

No se usan rutas de Wikiloc, AllTrails u otras redes como senderos oficiales.

## Método

- **Proyección:** los senderos en CRTM05 (EPSG:5367) se pasan a WGS84 con PROJ al construir los datos. Para archivos GeoJSON en CRTM05 cargados por la persona, el visor usa su propia Transversa de Mercator (serie de Krüger, k₀ = 0,9999, λ₀ = −84°, FE = 500 000 m; diferencia con PROJ < 1 mm en las pruebas; se ignora el ajuste CR05→WGS84 de 4–20 cm).
- **Orientación:** el inicio de cada sendero es el extremo más cercano al acceso común (centroide de las entradas del catálogo, CRTM05 520010, 1063047). El ramal al mirador empieza en el empalme con Barajas.
- **Perfil:** remuestreo cada 10 m sobre el trazado, interpolación bilineal en el DEM, media móvil centrada de 50 m (ventana simétrica que se acorta en los extremos). Ascenso y descenso acumulados con histéresis de 2 m.
- **Posición sobre el sendero:** proyección ortogonal al segmento más cercano (en un plano local equirrectangular, error < 0,1 % a esta escala). Se calculan distancias restantes con lecturas de menos de 30 s, precisión de hasta 30 m y posición filtrada a 25 m o menos del trazado. En otro caso se muestra el recorrido completo. La distancia lateral no se suma a la distancia a los extremos.
- **Filtro de la ubicación (desde 1.1.0):** filtro de Kalman de posición constante en metros locales. La incertidumbre crece con el tiempo según una velocidad de proceso de máx(2,5 m/s, 2 × la velocidad que informa el GPS); cada lectura pesa según su precisión informada. Se ignora una lectura con precisión peor que 60 m y peor que 3 veces la incertidumbre actual (típico de la ubicación por red), y se reinicia el filtro tras 60 s sin lecturas o ante un salto incompatible con ambas incertidumbres. En la prueba sintética (ruido blanco ±15 m, quieto) el error medio baja de 11,3 m a 3,1 m; caminando a 1,2 m/s con lecturas de ±8 m el retraso es de 3,3 m. El ruido real del GPS está correlado en el tiempo, así que la mejora en el campo será menor que en la prueba. `watchPosition` se pide con `maximumAge: 0` (sin posiciones guardadas).
- **Sentido de la marcha (desde 1.1.0):** si en los últimos 30 s la posición proyectada avanzó al menos 15 m (8 m en ramales de menos de 300 m) hacia un extremo, esa tarjeta se resalta en verde.
- **Tiempo:** función de Tobler, v = 6·e^(−3,5·|S + 0,05|) km/h, integrada cada 10 m en el sentido de la marcha. El tiempo de ida y vuelta suma los dos sentidos antes de redondear.
  - **Automático** (predeterminado desde la versión 1.3). Se compara el tiempo de referencia del tramo recorrido con la duración en movimiento, en el sentido observado. Se exigen al menos 15 segundos, 18 m y 1,4 veces la incertidumbre de los extremos, con precisión de hasta 25 m. El factor se estima con hasta ocho tramos y una referencia de 12 s al ritmo inicial para suavizar la transición. Se corta la medición ante pausas detectadas, saltos o interrupciones de la señal. El ritmo se reinicia al cambiar de sendero o detener el GPS. El cálculo se hace en el teléfono.
  - Los tres modos manuales multiplican la velocidad de cada tramo por un factor fijo.
  - **Rápida:** × 1,2, 6 km/h en llano. Factor elegido para este visor; no viene de Tobler.
  - **Normal:** × 1, la función de Tobler tal cual, 5 km/h en llano.
  - **Lenta:** × 0,6, 3 km/h en llano. Es el factor que Tobler (1993) propuso para caminar fuera de camino; sirve con barro, raíces, lluvia o grupos.
  
  El tiempo restante supone una caminata sin paradas. Al actualizar desde 1.2 se conservan las elecciones lenta y rápida. La configuración normal anterior pasa a automática.

Resultados con la caminata normal (datos actuales; rápida = tiempo ÷ 1,2, lenta = tiempo ÷ 0,6):

| Sendero | Longitud | Inicio → final | Sube / baja | Ida / vuelta |
|---|---|---|---|---|
| Ojo de Agua | 1,50 km | 2982 → 3023 m | 90 / 49 m | 23 / 22 min |
| Barajas | 1,37 km | 2995 → 3043 m | 100 / 51 m | 23 / 21 min |
| Barajas · desvío al mirador | 54 m | 3087 → 3090 m | 3 / 0 m | 1 / 1 min |
| Zeledonia | 463 m | 2978 → 2970 m | 13 / 20 m | 7 / 7 min |

Las elevaciones son del modelo de superficie (ver nota arriba).

## Sin conexión

- El service worker precarga la aplicación y todos los datos (senderos, modelo de elevación, relieve, curvas y límites).
- La página se sirve primero desde lo guardado (desde 1.1.0), para que abra al instante con señal débil; las versiones nuevas se ofrecen con el aviso «Hay una versión nueva».
- Los paneles **Capas** y **Fuentes y método** muestran si todo está guardado, cuántas piezas de OpenStreetMap o de la imagen satelital hay guardadas y si el navegador podría borrar lo guardado por falta de espacio. Instalado en la pantalla de inicio, el visor pide almacenamiento persistente.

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
- La simulación acepta `desvio` perpendicular al trazado (positivo a la izquierda en el sentido del perfil) y `rampa=<s>`, que lleva el desvío de 0 al valor indicado y de vuelta en ciclos de 2 × rampa, para probar salida y regreso. Ejemplo: `?simular=barajas&desde=400&velocidad=1.2&desvio=45&rampa=40`.

### Límites del método

- Entre vértices el trazado es una recta; hay tramos de hasta 139 m entre vértices. La proyección sobre el segmento es exacta respecto de esa recta, pero en una curva real que el trazado no recoge, el punto pegado y la distancia del aviso pueden diferir algunos metros del camino.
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
- Tarjeta resaltada con «Vas hacia acá» según el sentido de la marcha.
- Aviso de simulación más pequeño, fuera del centro del mapa.

## Estructura

```
index.html, css/, js/          interfaz
js/nucleo.js                   cálculos (proyección, perfil, tiempos); también corre en Node
js/importar.js                 lectura de GPX/KML/KMZ/GeoJSON
sw.js, manifest.webmanifest    PWA y modo sin conexión
data/                          datos precalculados (no requieren ninguna API en el campo)
tools/construir_datos.py       genera data/ desde las fuentes
tools/pruebas_nucleo.js        pruebas de los cálculos
fuentes/                       trazados de origen (CRTM05)
vendor/leaflet/                Leaflet 1.9.4 (BSD-2)
```

## Regenerar los datos

Requiere Python 3 con `numpy`, `pyproj`, `tifffile`, `imagecodecs`, `matplotlib`, `shapely` y `Pillow`.

```
# DEM: tesela pública de Copernicus GLO-30
curl -o cop30_N09_W084.tif https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N09_00_W084_00_DEM/Copernicus_DSM_COG_10_N09_00_W084_00_DEM.tif

python3 tools/construir_datos.py \
  --senderos fuentes/senderos_crtm05_btmm-senderos.json \
  --asp cr-asp-sinac-2023.geojson \
  --dem cop30_N09_W084.tif \
  --salida data
```

Después de cambiar datos o código, subí `VERSION` en `sw.js` y en `js/app.js` para que los teléfonos reciban la versión nueva (aparece el aviso «Hay una versión nueva»).

## Pruebas

```
node tools/pruebas_nucleo.js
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
```
