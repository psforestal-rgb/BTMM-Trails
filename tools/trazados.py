"""Depuración de trazados GPS de senderos (coordenadas proyectadas en metros, CRTM05).

Lo usa tools/depurar_trazados.py. Cada función hace una sola corrección y está pensada
para no borrar curvas reales: se quitan paradas, idas y vueltas de pocos metros y rizos,
se promedian las pasadas repetidas y se suaviza poco (sigma de 2 a 3 m)."""
import math
import numpy as np


def longitud(p):
    p = np.asarray(p, float)
    return float(np.hypot(*np.diff(p, axis=0).T).sum()) if len(p) > 1 else 0.0


def acumulada(p):
    d = np.hypot(*np.diff(p, axis=0).T)
    return np.concatenate([[0.0], np.cumsum(d)])


def remuestrear(p, paso):
    p = np.asarray(p, float)
    s = acumulada(p)
    if s[-1] == 0:
        return p[:1].copy()
    n = max(int(math.ceil(s[-1] / paso)), 1)
    t = np.linspace(0, s[-1], n + 1)
    # quitar duplicados exactos de s para interp
    m = np.concatenate([[True], np.diff(s) > 1e-9])
    return np.column_stack([np.interp(t, s[m], p[m, 0]), np.interp(t, s[m], p[m, 1])])


def encadenar(piezas, salto=15.0):
    """Une piezas consecutivas (en el orden del archivo) cuyo final toca el inicio de la siguiente."""
    pasadas, actual = [], None
    for pz in piezas:
        pz = np.asarray(pz, float)
        if len(pz) == 0:
            continue
        if actual is not None and math.dist(actual[-1], pz[0]) <= salto:
            actual = np.vstack([actual, pz[1:] if math.dist(actual[-1], pz[0]) < 1e-6 else pz])
        else:
            if actual is not None:
                pasadas.append(actual)
            actual = pz.copy()
    if actual is not None:
        pasadas.append(actual)
    return pasadas


def colapsar_paradas(p, radio=6.0, minimo=4):
    """Sustituye cada racimo de lecturas tomadas casi en el mismo sitio (parada con el GPS
    encendido) por su punto medio. Un racimo es una serie de >= minimo puntos seguidos
    que no se alejan más de `radio` del primero."""
    p = np.asarray(p, float)
    out, i, n = [], 0, len(p)
    while i < n:
        j = i + 1
        while j < n and math.dist(p[j], p[i]) <= radio:
            j += 1
        if j - i >= minimo:
            out.append(p[i:j].mean(axis=0))
        else:
            out.append(p[i])
            j = i + 1
        i = j
    return np.array(out)


def quitar_lazos(p, recto=3.0, camino=20.0):
    """Quita idas y vueltas cortas (el trazo vuelve a menos de `recto` m de un punto anterior
    tras recorrer menos de `camino` m): temblor del GPS o pasos fuera de la línea. Una
    curva cerrada real no vuelve al mismo punto, así que se conserva."""
    p = [tuple(x) for x in np.asarray(p, float)]
    cambio = True
    while cambio:
        cambio = False
        s = acumulada(np.array(p))
        i = 0
        nuevo = []
        while i < len(p):
            nuevo.append(p[i])
            mejor = None
            j = i + 2
            while j < len(p) and s[j] - s[i] <= camino:
                if math.dist(p[i], p[j]) <= recto and (s[j] - s[i]) > 2.5 * max(math.dist(p[i], p[j]), 0.5):
                    mejor = j
                j += 1
            if mejor is not None:
                i = mejor + 1  # se salta el lazo; p[mejor] ≈ p[i]
                cambio = True
            else:
                i += 1
        p = nuevo
    return np.array(p)


def tangentes(p, medio=4):
    n = len(p)
    t = np.zeros_like(p)
    for i in range(n):
        a, b = max(0, i - medio), min(n - 1, i + medio)
        v = p[b] - p[a]
        L = np.hypot(*v)
        t[i] = v / L if L > 0 else (t[i - 1] if i else np.array([1.0, 0.0]))
    return t


def _intersecciones(o, nrm, seg_a, seg_b, ancho):
    """Intersecta la recta o + t·nrm (|t|<=ancho) con segmentos [a,b]. Devuelve (t, idx)."""
    d = seg_b - seg_a
    # resolver o + t n = a + u d
    den = nrm[0] * (-d[:, 1]) - nrm[1] * (-d[:, 0])
    rx, ry = seg_a[:, 0] - o[0], seg_a[:, 1] - o[1]
    with np.errstate(divide="ignore", invalid="ignore"):
        t = (rx * (-d[:, 1]) - ry * (-d[:, 0])) / den
        u = (nrm[0] * ry - nrm[1] * rx) / den
    ok = (np.abs(den) > 1e-12) & (u >= 0) & (u <= 1) & (np.abs(t) <= ancho)
    return t[ok], np.nonzero(ok)[0]


def curva_media(ref, pasadas, anchos=(30, 20, 14, 10, 8), paso=2.0, min_votos=1, cos_min=0.5,
                ventana_med=5, ventana_med2=3, fijar_extremos=False, largo_max=None):
    """Línea central de varias pasadas: cada estación de la referencia se mueve sobre su
    normal hasta la mediana de los cruces con las pasadas cercanas. Con largo_max, si en
    una estación hay cruces con tramos de pasada de hasta largo_max m, solo cuentan esos:
    un GPS que guarda un punto cada 40 m corta las curvas cerradas con cuerdas, y una pasada
    con puntos más seguidos (o con waypoints marcados en la curva) las describe mejor.
    Devuelve (línea, votos por estación de la última iteración)."""
    c = remuestrear(ref, paso)
    segs = []
    for ps in pasadas:
        ps = np.asarray(ps, float)
        if len(ps) > 1:
            segs.append((ps[:-1], ps[1:]))
    if not segs:
        return c, np.zeros(len(c), int)
    A = np.vstack([s[0] for s in segs]); B = np.vstack([s[1] for s in segs])
    D = B - A
    LD = np.hypot(*D.T)
    U = D / np.where(LD > 0, LD, 1)[:, None]
    votos = np.zeros(len(c), int)
    for ancho in anchos:
        tg = tangentes(c, medio=max(2, int(round(6 / paso))))
        nrm = np.column_stack([-tg[:, 1], tg[:, 0]])
        off = np.full(len(c), np.nan)
        votos = np.zeros(len(c), int)
        for i in range(len(c)):
            # prefiltro por caja
            o = c[i]
            m = ((np.minimum(A[:, 0], B[:, 0]) <= o[0] + ancho) & (np.maximum(A[:, 0], B[:, 0]) >= o[0] - ancho) &
                 (np.minimum(A[:, 1], B[:, 1]) <= o[1] + ancho) & (np.maximum(A[:, 1], B[:, 1]) >= o[1] - ancho))
            idx = np.nonzero(m)[0]
            if len(idx) == 0:
                continue
            t, k = _intersecciones(o, nrm[i], A[idx], B[idx], ancho)
            if len(t) == 0:
                continue
            cosang = np.abs(U[idx[k]] @ tg[i])
            sel = cosang >= cos_min
            t, k = t[sel], k[sel]
            if largo_max is not None and len(t):
                cortos = LD[idx[k]] <= largo_max
                if cortos.any():
                    t = t[cortos]
            if len(t) < min_votos:
                continue
            votos[i] = len(t)
            off[i] = np.median(t)
        # rellenar huecos interpolando (hasta 10 m), si no, 0
        n = len(c)
        idx = np.arange(n)
        valido = ~np.isnan(off)
        if valido.sum() == 0:
            break
        rel = np.interp(idx, idx[valido], off[valido])
        # donde el hueco es grande, decaer a 0
        dist_valido = np.array([np.min(np.abs(idx[valido] - j)) for j in idx]) * paso
        rel = np.where(dist_valido <= 10, rel, 0.0)
        # suavizado del desplazamiento: mediana y luego media móvil
        rel = _filtro(rel, ventana_med, np.median)
        rel = _filtro(rel, ventana_med2, np.mean)
        if fijar_extremos:
            rel[0] = 0; rel[-1] = 0
        c = c + nrm * rel[:, None]
        c = quitar_cruces(c, max_lazo=60.0)
        c = quitar_lazos(c, recto=3.0, camino=25.0)
        c = remuestrear(c, paso)
    return c, votos


def _filtro(v, w, f):
    if w <= 1:
        return v
    h = w // 2
    out = np.empty_like(v)
    for i in range(len(v)):
        out[i] = f(v[max(0, i - h):i + h + 1])
    return out


def suavizar(p, sigma=2.0, paso=1.0, fijar_extremos=True):
    """Suavizado gaussiano sobre la longitud (sigma en metros)."""
    q = remuestrear(p, paso)
    if sigma <= 0 or len(q) < 3:
        return q
    r = int(math.ceil(3 * sigma / paso))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) * paso / sigma) ** 2)
    k /= k.sum()
    x = np.convolve(np.pad(q[:, 0], r, mode="edge"), k, "valid")
    y = np.convolve(np.pad(q[:, 1], r, mode="edge"), k, "valid")
    out = np.column_stack([x, y])
    if fijar_extremos:
        out[0], out[-1] = q[0], q[-1]
    return out


def douglas_peucker(p, tol):
    from shapely.geometry import LineString
    return np.array(LineString(p).simplify(tol, preserve_topology=False).coords)


def proyectar(linea, punto):
    from shapely.geometry import LineString, Point
    L = LineString(linea)
    s = L.project(Point(punto))
    q = L.interpolate(s)
    return s, np.array([q.x, q.y]), L.distance(Point(punto))


def cortar(linea, s0, s1):
    from shapely.geometry import LineString
    from shapely.ops import substring
    return np.array(substring(LineString(linea), s0, s1).coords)


def giros(p, escala=10.0):
    """Cambio de rumbo acumulado (grados) en ventanas de ±escala m: mide cuánto se conservan
    las curvas cerradas."""
    q = remuestrear(p, 1.0)
    h = int(escala)
    out = []
    for i in range(h, len(q) - h):
        a = q[i] - q[i - h]; b = q[i + h] - q[i]
        la, lb = np.hypot(*a), np.hypot(*b)
        if la and lb:
            out.append(math.degrees(math.acos(max(-1, min(1, (a @ b) / (la * lb))))))
    return np.array(out)


def quitar_cruces(p, max_lazo=60.0):
    """Corta los rizos: si la línea se cruza a sí misma y el tramo entre los dos cruces mide
    menos de max_lazo m, se reemplaza por el punto de cruce. Los rizos cortos son artefactos
    (el sendero no se cruza a sí mismo en tan poco recorrido)."""
    p = np.asarray(p, float)
    cambio = True
    while cambio:
        cambio = False
        s = acumulada(p)
        n = len(p)
        for i in range(n - 1):
            a, b = p[i], p[i + 1]
            j = i + 2
            while j < n - 1 and s[j] - s[i + 1] <= max_lazo:
                c, d = p[j], p[j + 1]
                r = b - a; q = d - c
                den = r[0] * q[1] - r[1] * q[0]
                if abs(den) > 1e-12:
                    t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den
                    u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
                    if 0 < t < 1 and 0 < u < 1:
                        x = a + t * r
                        p = np.vstack([p[:i + 1], x[None, :], p[j + 1:]])
                        cambio = True
                        break
                j += 1
            if cambio:
                break
    return p


def columna(viejo, pasadas, dmax=25.0, tramo=20.0, minimo=40.0, otras=()):
    """Arma una línea a lo largo de `viejo` con los recorridos de GPS que lo siguen: en cada
    tramo de `tramo` m se usa la pasada que lo cubre con los puntos más seguidos (puntos por
    metro), y se sigue con la misma mientras lo cubra. Se toman índices seguidos de la pasada,
    así que sus curvas cerradas pasan enteras aunque `viejo` no las tenga. Donde ninguna
    pasada cubre, se usa `viejo`. Un punto solo cuenta si está más cerca de `viejo` que de
    las `otras` líneas: en un empalme, la pasada que se fue por el otro sendero no se mete
    en este. Devuelve (línea, [(s0, s1, n_pasada o -1)])."""
    from shapely.geometry import LineString, Point
    L = LineString(viejo)
    total = L.length
    cand = []
    for k, p in enumerate(pasadas):
        p = np.asarray(p, float)
        d = np.array([L.distance(Point(q)) for q in p])
        s = np.array([L.project(Point(q)) for q in p])
        dentro = d <= dmax
        for O in otras:
            LO = LineString(O)
            dentro &= d <= np.array([LO.distance(Point(q)) for q in p]) + 3.0
        i = 0
        while i < len(p):
            if not dentro[i]:
                i += 1
                continue
            j = i
            while j + 1 < len(p) and dentro[j + 1]:
                j += 1
            q, sq = p[i:j + 1], s[i:j + 1]
            if len(q) >= 3 and abs(sq[-1] - sq[0]) >= minimo:
                if sq[-1] < sq[0]:
                    q, sq = q[::-1], sq[::-1]
                largo = longitud(q)
                cand.append({"k": k, "p": q, "s": sq, "a": float(np.min(sq)), "b": float(np.max(sq)),
                             "dens": len(q) / max(largo, 1.0)})
            i = j + 1
    n = int(math.ceil(total / tramo))
    eleccion, actual = [], None
    for t in range(n):
        a, b = t * tramo, min((t + 1) * tramo, total)
        cubren = [c for c in cand if c["a"] <= a + 1 and c["b"] >= b - 1]
        if actual is not None and actual in cubren:
            eleccion.append(actual)
            continue
        actual = max(cubren, key=lambda c: c["dens"]) if cubren else None
        eleccion.append(actual)
    piezas, informe = [], []
    t = 0
    while t < n:
        c = eleccion[t]
        u = t
        while u + 1 < n and eleccion[u + 1] is c:
            u += 1
        a, b = t * tramo, min((u + 1) * tramo, total)
        if c is None:
            from shapely.ops import substring
            piezas.append(np.array(substring(L, a, b).coords))
            informe.append((round(a), round(b), -1))
        else:
            i0 = int(np.argmax(c["s"] >= a)) if (c["s"] >= a).any() else 0
            i1 = int(len(c["s"]) - 1 - np.argmax(c["s"][::-1] <= b)) if (c["s"] <= b).any() else len(c["s"]) - 1
            if t == 0:
                i0 = 0
            if u == n - 1:
                i1 = len(c["s"]) - 1
            if i1 > i0:
                piezas.append(c["p"][i0:i1 + 1])
            informe.append((round(a), round(b), c["k"]))
        t = u + 1
    linea = piezas[0]
    for pz in piezas[1:]:
        linea = np.vstack([linea, pz])
    return linea, informe
