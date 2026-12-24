#!/usr/bin/env python3
"""Curvas de nivel en formato compacto (1.21.0).

Convierte data/<parque>/curvas.geojson (FeatureCollection de MultiLineString con propiedades elev_m y maestra) en
data/<parque>/curvas.json, que el visor lee (js/app.js, curvasGeoJSON):

    {"formato": "curvas-delta-1", "escala": 100000,
     "curvas": [[elev_m, maestra (1/0), línea, línea, ...], ...]}

Cada línea es [x0, y0, dx1, dy1, dx2, dy2, ...]: el primer punto y luego la diferencia con el anterior, en enteros de
1/100000 grados (≈ 1,1 m). Ningún punto ni curva se quita; cada punto se mueve como máximo 0,5/100000 grados
(≈ 0,55 m en longitud y latitud), menos que la simplificación de ~3 m con que se generan las curvas.

Uso: python3 -I tools/compactar_curvas.py entrada.geojson salida.json
     construir_datos.py usa compactar() directamente.
"""
import json
import sys

ESCALA = 100000


def compactar(fc):
    curvas = []
    for f in fc["features"]:
        g = f["geometry"]
        lineas = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        fila = [int(f["properties"]["elev_m"]), 1 if f["properties"].get("maestra") else 0]
        for l in lineas:
            q = [(round(x * ESCALA), round(y * ESCALA)) for x, y in l]
            d = [q[0][0], q[0][1]]
            for i in range(1, len(q)):
                d += [q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]]
            fila.append(d)
        curvas.append(fila)
    return {"formato": "curvas-delta-1", "escala": ESCALA, "curvas": curvas}


def guardar(fc, salida):
    with open(salida, "w", encoding="utf-8") as f:
        json.dump(compactar(fc), f, separators=(",", ":"))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    with open(sys.argv[1], encoding="utf-8") as f:
        guardar(json.load(f), sys.argv[2])
