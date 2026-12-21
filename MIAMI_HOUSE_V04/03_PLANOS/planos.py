#!/usr/bin/env python3
"""Lee house-model.json, verifica geometría y superficies y dibuja planos, implantación y corte."""
import json, pathlib, sys
BASE = pathlib.Path(__file__).resolve().parent
M = json.loads((BASE.parent / "04_MODELO_GEOMETRICO/house-model.json").read_text())
TE, TI, E = M["muros"]["exterior"], M["muros"]["interior"], 1e-6
OBJ = dict(master=(25,30), dormitorio=(18,22), living=(40,50), cocina=(22,28), oficina=(12,15), gimnasio=(15,20))
OBJ_SUITE = {"s1": dict(vestidor=(10,14), bano=(10,12), total=(45,56))}
OBJ_SEC = dict(vestidor=(6,8), bano=(7,9), total=(31,39))
FILL = dict(living="#efe3cd", cocina="#e8d9bd", dormitorio="#ddc7a6", master="#d2b48c", oficina="#d9cdb4", gimnasio="#c9c2b4",
            bano="#cfdcdd", bano_visitas="#cfdcdd", lavadero="#d5dada", vestidor="#ded3c3", circulacion="#f4efe5", escalera="#c8a97a", vacio="#3a3d43")

def overlap(a0, a1, b0, b1): return max(0, min(a1, b1) - max(a0, b0))
def shared(a, b):
    for ax in (0, 1):
        o = 1 - ax
        for c, d in ((a[ax], b[ax+2]), (a[ax+2], b[ax])):
            if abs(c - d) < E:
                L = overlap(a[o], a[o+2], b[o], b[o+2])
                if L > E: return ax, c, max(a[o], b[o]), L
    return None

def sides(r, rooms, opened):
    """Por cada lado, tramos (desde, hasta, tipo) con tipo 'ext', 'int' o 'open'."""
    out = []
    for ax in (0, 1):
        o = 1 - ax
        for k, c in ((ax, r["rect"][ax]), (ax+2, r["rect"][ax+2])):
            lo, hi = r["rect"][o], r["rect"][o+2]
            near = [b for b in rooms if b is not r and abs(b["rect"][ax+2 if k == ax else ax] - c) < E and overlap(lo, hi, b["rect"][o], b["rect"][o+2]) > E]
            segs = [(max(lo, b["rect"][o]), min(hi, b["rect"][o+2]), "open" if frozenset((r["id"], b["id"])) in opened else "int") for b in near]
            cur = lo
            for s, e, _ in sorted(segs):
                if s > cur + E: segs.append((cur, s, "ext"))
                cur = max(cur, e)
            if cur < hi - E: segs.append((cur, hi, "ext"))
            out.append((ax, k, c, segs))
    return out
TH = dict(ext=TE, int=TI/2, open=0)
def net_area(r, rooms, opened):
    x0, z0, x1, z1 = r["rect"]; a = (x1-x0)*(z1-z0)
    for ax, k, c, segs in sides(r, rooms, opened): a -= sum((e-s)*TH[t] for s, e, t in segs)
    return a
def net_dims(r, rooms, opened):
    sd = {k: max((TH[t] for s, e, t in segs), default=0) for ax, k, c, segs in sides(r, rooms, opened)}
    x0, z0, x1, z1 = r["rect"]
    return x1-x0-sd[0]-sd[2], z1-z0-sd[1]-sd[3]

def floor_data(o, f):
    fl = o[f]; rooms = fl["ambientes"]; opened = {frozenset(p) for p in fl["abiertos"]}
    return fl, rooms, opened

def table(o):
    """Cuadro de superficies por planta. útiles + circulación + escalera + vacío + muros = bruta."""
    out = {}
    for f in ("PB", "PA"):
        fl, rooms, op = floor_data(o, f)
        gross = sum((r["rect"][2]-r["rect"][0])*(r["rect"][3]-r["rect"][1]) for r in rooms)
        t = dict(bruta=gross, utiles=0, circulacion=0, escalera=0, vacio=0, filas={})
        for r in rooms:
            a = net_area(r, rooms, op)
            key = r["tipo"] if r["tipo"] in ("circulacion", "escalera", "vacio") else "utiles"
            t[key] += a
            if key == "utiles":
                name = "Living-comedor" if r["tipo"] == "living" else r["nombre"]
                t["filas"][name] = t["filas"].get(name, 0) + a
        t["muros"] = gross - t["utiles"] - t["circulacion"] - t["escalera"] - t["vacio"]
        out[f] = t
    return out

def suites(o):
    out = {}
    for f in ("PB", "PA"):
        fl, rooms, op = floor_data(o, f)
        for r in rooms:
            if r["suite"]:
                s = out.setdefault(r["suite"], dict(dormitorio=0, vestidor=0, bano=0, paso=0, planta=f))
                k = dict(master="dormitorio", dormitorio="dormitorio", vestidor="vestidor", bano="bano", circulacion="paso")[r["tipo"]]
                s[k] += net_area(r, rooms, op)
    for s in out.values(): s["total"] = s["dormitorio"] + s["vestidor"] + s["bano"] + s["paso"]
    return dict(sorted(out.items()))

def warnings(o):
    """Superficies fuera del objetivo del pedido (tolerancia 0,3 m²)."""
    w = []
    def chk(n, v, rg):
        if v < rg[0]-0.3: w.append(f"{n}: {v:.1f} m², por debajo de {rg[0]}".replace(".", ","))
    for k, s in suites(o).items():
        ob = OBJ_SUITE.get(k, OBJ_SEC); n = "Master" if k == "s1" else "Suite " + k[1]
        chk(n + " dormitorio", s["dormitorio"], OBJ["master" if k == "s1" else "dormitorio"])
        for p in ("vestidor", "bano", "total"): chk(f"{n} {'baño' if p == 'bano' else p}", s[p], ob[p])
    t = table(o); names = dict(living="Living-comedor", cocina="Cocina", oficina="Oficina", gimnasio="Gimnasio")
    for k, n in names.items(): chk(n, sum(t[f]["filas"].get(n, 0) for f in t), OBJ[k])
    return w

def check(key, o):
    err = []; edges = {}
    depth = o["casa_fondo"]
    for f in ("PB", "PA"):
        fl, rooms, op = floor_data(o, f); by = {r["id"]: r for r in rooms}
        for i, a in enumerate(rooms):
            x0, z0, x1, z1 = a["rect"]
            lim = depth if f == "PB" else depth + M["quincho_fondo"]
            if x0 < 0 or z0 < 0 or x1 > 10+E or z1 > lim+E: err.append(f"{f} {a['id']}: fuera de límites")
            for b in rooms[i+1:]:
                if overlap(x0, x1, b["rect"][0], b["rect"][2]) > E and overlap(z0, z1, b["rect"][1], b["rect"][3]) > E: err.append(f"{f}: {a['id']} pisa {b['id']}")
        for kind in ("puertas", "abiertos"):
            for a, b in fl[kind]:
                s = shared(by[a]["rect"], by[b]["rect"])
                if not s or s[3] < 0.95: err.append(f"{f}: no hay paso {a}-{b}")
                edges.setdefault((f, a), []).append((f, b)); edges.setdefault((f, b), []).append((f, a))
        for r in rooms:
            if r["tipo"] in ("master", "dormitorio", "oficina", "gimnasio", "cocina"):
                if not any(t == "ext" and ax == 1 and (c < E or c > 14.9) for ax, k, c, segs in sides(r, rooms, op) for s, e, t in segs if e-s > 1.2):
                    err.append(f"{f} {r['nombre']}: sin ventana a frente o fondo")
            if r["tipo"] in ("bano", "vestidor") and r["suite"]:
                other = [p for p in fl["puertas"] if r["id"] in p and any(by[q]["suite"] != r["suite"] for q in p)]
                if other: err.append(f"{f} {r['id']}: no es privado")
    edges.setdefault(("PB", "esc"), []).append(("PA", "esc")); edges.setdefault(("PA", "esc"), []).append(("PB", "esc"))
    seen, todo = set(), [("PB", "acceso")]
    while todo:
        n = todo.pop()
        if n not in seen: seen.add(n); todo += edges.get(n, [])
    for f in ("PB", "PA"):
        for r in o[f]["ambientes"]:
            if r["tipo"] != "vacio" and (f, r["id"]) not in seen: err.append(f"{f} {r['nombre']}: sin acceso")
    g = {f: {r["id"]: r for r in o[f]["ambientes"]} for f in ("PB", "PA")}
    if g["PB"]["esc"]["rect"] != g["PA"]["esc"]["rect"]: err.append("la escalera no coincide")
    for v in o["PA"]["ambientes"]:
        if v["tipo"] == "vacio":
            x0, z0, x1, z1 = v["rect"]
            cov = sum(overlap(x0, x1, r["rect"][0], r["rect"][2]) * overlap(z0, z1, r["rect"][1], r["rect"][3]) for r in o["PB"]["ambientes"] if r["tipo"] == "living")
            if abs(cov - (x1-x0)*(z1-z0)) > 0.01: err.append("vacío fuera del living")
    types = [r["tipo"] for f in ("PB", "PA") for r in o[f]["ambientes"]]
    for t, n in (("bano", 3), ("bano_visitas", 1), ("vestidor", 3), ("cocina", 1), ("oficina", 1), ("gimnasio", 1), ("lavadero", 1)):
        if types.count(t) != n: err.append(f"{t}: {types.count(t)} en vez de {n}")
    if types.count("master") + types.count("dormitorio") != 3: err.append("no son 3 dormitorios")
    for f, t in table(o).items():
        if abs(t["utiles"]+t["circulacion"]+t["escalera"]+t["vacio"]+t["muros"]-t["bruta"]) > 0.01: err.append("el cuadro no cierra")
    q1 = 6 + depth + M["quincho_fondo"]
    if q1 + M["piscina"][1] + 2 > 40: err.append("la piscina no entra")
    return [f"{key}: {x}" for x in err]

# ---------- dibujo ----------
K = 40
def T(x, y, s, size=11, c="#1b1c1e", w=400, rot=False):
    r = f' transform="rotate(-90 {x*K:.0f} {y*K:.0f})"' if rot else ""
    return f'<text x="{x*K:.0f}" y="{y*K:.0f}" font-size="{size}" fill="{c}" font-weight="{w}" text-anchor="middle"{r}>{s}</text>'
def Bx(x0, z0, x1, z1, fill="none", stroke="none", sw=0, rx=0, extra=""):
    return f'<rect x="{x0*K:.1f}" y="{z0*K:.1f}" width="{(x1-x0)*K:.1f}" height="{(z1-z0)*K:.1f}" rx="{rx*K:.1f}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'
def Ln(x0, z0, x1, z1, c="#555", w=1, extra=""): return f'<line x1="{x0*K:.1f}" y1="{z0*K:.1f}" x2="{x1*K:.1f}" y2="{z1*K:.1f}" stroke="{c}" stroke-width="{w}" {extra}/>'
def num(v, d=2): return f"{v:.{d}f}".replace(".", ",")
def svg(vb, body): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" font-family="-apple-system,Helvetica,sans-serif">{body}</svg>'

def furniture(r, fl):
    """Símbolos a escala. Camas king 1,93x2,03; ducha 1,20 o más; bidet tradicional."""
    x0, z0, x1, z1 = r["rect"]; x0 += .1; z0 += .1; x1 -= .1; z1 -= .1
    F = lambda a, b, c, d, rx=.04, f="#ffffff": Bx(a, b, c, d, f, "#6b6459", 1, rx, 'opacity=".75"')
    s = []; t = r["tipo"]; cx, cz = (x0+x1)/2, (z0+z1)/2
    if t in ("master", "dormitorio"):
        w = 1.93 if t == "master" else 1.6; bx = x1 - 2.03
        s += [F(bx, cz-w/2, x1, cz+w/2, .08), F(x1-.55, cz-w/2+.1, x1-.1, cz-.05, .1), F(x1-.55, cz+.05, x1-.1, cz+w/2-.1, .1), F(x1-.5, cz-w/2-.55, x1, cz-w/2-.05), F(x1-.5, cz+w/2+.05, x1, cz+w/2+.55)]
    elif t in ("bano", "bano_visitas"):
        W, D = x1-x0, z1-z0; along_z = D >= W
        P = (lambda u0, v0, u1, v1, rx=.04, f="#ffffff": F(x0+v0, z0+u0, x0+v1, z0+u1, rx, f)) if along_z else (lambda u0, v0, u1, v1, rx=.04, f="#ffffff": F(x0+u0, z0+v0, x0+u1, z0+v1, rx, f))
        L, S = max(W, D), min(W, D); sh = 1.2 if t == "bano" else .8
        s.append(P(L-sh, 0, L, S if S <= 1.8 else 1.5, .02, "#bfe0e6"))
        if L - sh >= 1.45: s += [P(.12, 0, .52, .65, .18), P(.75, 0, 1.13, .56, .18)]
        else: s += [P(.02, 0, .4, .55, .18), P(.45, 0, .8, .5, .18)]
        vw = min(1.6, L-sh-.2) if r["suite"] == "s1" else min(.9, L-sh-.2)
        s.append(P(.1, S-.45, .1+vw, S, .03, "#d8c6a8"))
    elif t == "vestidor":
        s += [F(x0, z0+.05, x0+.55, z1-.05, .02, "#c9b597")]
        if x1-x0 > 2.3: s += [F(x1-.55, z0+.05, x1, z1-.05, .02, "#c9b597")]
    elif t == "cocina":
        s += [F(x1-.65, z0+.2, x1, z1-.6, .02, "#8f8578"), F(x0+1.0, cz-1.2, x0+1.9, cz+1.2, .05, "#e9e2d4")]
        s += [F(x0+.55, cz-1+i*.6, x0+.9, cz-1+i*.6+.35, .17) for i in range(4)]
    elif r["id"] == "living":
        tz = z1-2.2
        s += [F(cx-.55, tz-1.4, cx+.55, tz+1.4, .1, "#c9a87a")] + [F(cx-1.0, tz-1.3+i*.68, cx-.55, tz-1.3+i*.68+.5, .1) for i in range(4)] + [F(cx+.55, tz-1.3+i*.68, cx+1.0, tz-1.3+i*.68+.5, .1) for i in range(4)]
        s += [F(cx-1.3, z0+.4, cx+1.3, z0+1.35, .2, "#e4d9c3"), F(cx-.6, z0+1.75, cx+.6, z0+2.35, .1, "#c9a87a")]
    elif t == "oficina":
        s += [F(cx-.9, cz, cx+.9, cz+.75, .03, "#c9a87a"), F(cx-.3, cz-.65, cx+.3, cz-.1, .2), F(x0, z0+.3, x0+.35, z1-.3, .01, "#c9b597")]
    elif t == "gimnasio":
        s += [F(x0+.3, z0+.3, x0+1.2, z0+2.3, .08, "#77736c"), F(x0+1.6, z0+.4, x0+2.2, z0+1.6, .1, "#77736c"), F(x1-1.4, z0+.2, x1-.2, z0+1.4, .02, "#77736c"), F(x1-2.3, z0+.8, x1-1.7, z0+2.2, .08, "#77736c")]
    elif t == "lavadero":
        s += [F(x0+.05, z0+.05, x0+.68, z0+.68), F(x0+.75, z0+.05, x0+1.38, z0+.68)]
    return "".join(s)

def plan(o, f):
    fl, rooms, op = floor_data(o, f); by = {r["id"]: r for r in rooms}
    zmax = max(r["rect"][3] for r in rooms); s = [Bx(*r["rect"], FILL[r["tipo"]]) for r in rooms]
    s += [furniture(r, fl) for r in rooms]
    for r in rooms:
        for ax, k, c, segs in sides(r, rooms, op):
            for a, b, t in segs:
                if t == "open": continue
                off = (TE/2 if t == "ext" else 0) * (1 if k == ax else -1)
                pts = (c+off, a, c+off, b) if ax == 0 else (a, c+off, b, c+off)
                s.append(Ln(*pts, "#15161a", (TE if t == "ext" else TI)*K, 'stroke-linecap="square"'))
                if t == "ext" and ax == 1 and b-a > 1.4 and r["tipo"] in ("master","dormitorio","oficina","gimnasio","cocina","living","vacio"):
                    s.append(Ln(a+.35, c+off, b-.35, c+off, "#6fb6d4", 5))
    for a, b in fl["puertas"]:
        ax, c, lo, L = shared(by[a]["rect"], by[b]["rect"])
        w = 1.6 if {a, b} == {"living", "cocina"} else .8; w = min(w, L-.1); p = lo+(L-w)/2
        x0, z0 = (c, p) if ax == 0 else (p, c); x1, z1 = (c, p+w) if ax == 0 else (p+w, c)
        s.append(Ln(x0, z0, x1, z1, "#f6f0e4", TI*K+2))
        if w > 1: s.append(Ln(x0, z0, x1, z1, "#2b2d31", 2, 'stroke-dasharray="10 4"'))
        else: s.append(Ln(x0, z0, x0+(w if ax == 0 else 0), z0+(w if ax == 1 else 0), "#8a6b3f", 1.6))
    if f == "PB": s.append(Ln((by["acceso"]["rect"][0]+by["acceso"]["rect"][2])/2-.6, .1, (by["acceso"]["rect"][0]+by["acceso"]["rect"][2])/2+.6, .1, "#c9a25e", 10))
    e = by.get("esc")
    if e:
        x0, z0, x1, z1 = e["rect"]; z = z0+.1
        for i in range(9): s.append(Ln(x0+.2, z+i*.28, x1-.06, z+i*.28, "#6d5433", 1))
        s.append(Ln((x0+x1)/2+.04, z, (x0+x1)/2+.04, z+2.24, "#6d5433", 2))
    seen = set()
    for r in rooms:
        x0, z0, x1, z1 = r["rect"]; t = r["tipo"]
        if r["id"].startswith(("living_", "vacio_")): continue
        cx, cz = (x0+x1)/2, (z0+z1)/2; w, d = net_dims(r, rooms, op); narrow = (x1-x0) < 2.3
        area = net_area(r, rooms, op)
        if t == "living": area = sum(net_area(q, rooms, op) for q in rooms if q["tipo"] == "living")
        col = "#f4efe5" if t == "vacio" else "#111215"
        line2 = "" if t == "vacio" else (f"{num(area,1)} m²" if t in ("living","circulacion","escalera") else f"{num(w)}×{num(d)} · {num(area,1)} m²")
        g = T(cx, cz-.05, r["nombre"] if t != "vacio" else "Vacío", 11, col, 700, narrow) if not narrow else T(cx-.14, cz, r["nombre"], 10, col, 700, True)
        g2 = T(cx, cz+.33, line2, 10, col) if not narrow else T(cx+.2, cz, line2, 9, col, 400, True)
        s.append(f'<g style="paint-order:stroke;stroke:{FILL[t]};stroke-width:3px">{g}{g2}</g>')
    if f == "PA":
        b = o["balcon"]; s += [Bx(*b, "#b9996b", "#15161a", 2), T((b[0]+b[2])/2, (b[1]+b[3])/2+.1, "Balcón master", 11, w=700)]; zmax = max(zmax, b[3])
    # cotas
    def chain(vals, pos, axis):
        out = []
        for a, b in zip(vals, vals[1:]):
            if axis == 0: out += [Ln(a, pos, b, pos, "#77736c"), Ln(a, pos-.1, a, pos+.1, "#77736c"), Ln(b, pos-.1, b, pos+.1, "#77736c"), T((a+b)/2, pos-.12, num(b-a), 10, "#55514a")]
            else: out += [Ln(pos, a, pos, b, "#77736c"), Ln(pos-.1, a, pos+.1, a, "#77736c"), Ln(pos-.1, b, pos+.1, b, "#77736c"), T(pos-.12, (a+b)/2, num(b-a), 10, "#55514a", 400, True)]
        return "".join(out)
    xs = sorted({v for r in rooms for v in (r["rect"][0], r["rect"][2]) if r["rect"][1] < E})
    zs = sorted({v for r in rooms for v in (r["rect"][1], r["rect"][3]) if r["rect"][2] > 10-E})
    zf = max(r["rect"][3] for r in rooms)
    s += [T(5, -1.55, "◂ CALLE ▸", 12, "#77736c"), chain(xs, -.45, 0), chain([0, 10], -1.05, 0), chain(zs, 10.55, 1), chain([0, zf], 11.15, 1)]
    for i in range(5): s.append(Bx(i, zmax+.5, i+1, zmax+.65, "#15161a" if i % 2 == 0 else "#ffffff", "#15161a", 1))
    s += [T(0, zmax+1.05, "0", 10), T(5, zmax+1.05, "5 m", 10)]
    return svg(f"-14 -72 {11.7*K} {(zmax+1.2)*K+76}", "".join(s))

def site(o):
    d = o["casa_fondo"]; q0, q1 = 6+d, 6+d+M["quincho_fondo"]
    s = [Bx(0, 0, 10, 40, "#8fa876", "#15161a", 3), Bx(0, 0, 10, 6, "#b9b4aa")]
    for x in (.25, 5.25, 7.75): s += [Bx(x, .35, x+2.0, 5.65, "#4a4d55", rx=.45), T(x+1.0, 3.1, "2,00×5,30", 9, "#ffffff", rot=True)]
    s += [Bx(2.6, 0, 4.9, 6, "#d8cfbd"), T(3.75, 3, "ingreso peatonal 2,30", 10, rot=True)]
    s += [Bx(0, 6, 10, q0, "#ddc7a6", "#15161a", 4), T(5, 6+d/2, f"VIVIENDA 10 × {d}", 16, w=700)]
    s += [Bx(0, q0, 10, q1, "#c8a97a", "#15161a", 2), Bx(0, q0+.2, .8, q1-.3, "#5b4a35"), Bx(1.8, q0+1.3, 2.4, q0+3.7, "#5b4a35"),
          Bx(3.96, q0+2, 5.94, q0+2.99, "#2f6b4a"), Bx(2.51, q0+.55, 7.39, q0+4.44, "none", "#2f6b4a", 1.5, extra='stroke-dasharray="5 4"'), Bx(7.8, q0+1, 8.7, q0+4, "#8a7a62", rx=.2),
          T(5, q0+.45, "QUINCHO 10 × 5", 13, w=700)]
    b = o["balcon"]; 
    if o is M["opciones"]["A"]: s += [Bx(4.4, q0, 10, q0+5, "none", "#7a2e2e", 2, extra='stroke-dasharray="9 5"'), T(7.2, q0+4.75, "master arriba", 11, "#7a2e2e")]
    p0 = q1+1.2
    s += [Bx(5.3, p0, 8.8, p0+8, "#4fa8c4", "#efe3cd", 8), T(7.05, p0+4, "3,5 × 8", 13, w=700), Bx(1.2, p0+.5, 4.2, p0+6, "#c9ad84"), T(2.7, p0+3.2, "Solárium", 12),
          T(5, 39.3, "jardín · mascotas", 12)]
    for a, c, t in ((0, 6, "6"), (6, q0, str(d)), (q0, q1, "5"), (q1, 40, str(40-q1))):
        s += [Ln(-.5, a, -.5, c, "#77736c"), Ln(-.7, a, -.3, a, "#77736c"), Ln(-.7, c, -.3, c, "#77736c"), T(-1.15, (a+c)/2+.1, t+" m", 13, "#55514a")]
    s += [T(5, -.35, "CALLE · 10 m", 13, "#55514a"), Ln(10.6, 0, 10.6, 40, "#77736c"), T(11.1, 20, "40,00 m", 13, "#55514a", rot=True)]
    return svg(f"-70 -32 {10*K+130} {40*K+44}", "".join(s))

def section(o):
    """Corte longitudinal de los 40 m (x = profundidad del terreno)."""
    d = o["casa_fondo"]; q0, q1 = 6+d, 6+d+5; G = 7.0  # suelo en el dibujo
    s = [Ln(0, G, 40, G, "#15161a", 3)]
    R = lambda a, b, h0, h1, f="#ddc7a6": Bx(a, G-h1, b, G-h0, f, "#15161a", 2)
    s += [R(6, q0, 0, 2.7, "#efe3cd"), R(6, q0, 3.0, 5.7, "#efe3cd"), R(6, q0, 2.7, 3.0, "#8a8378"), R(6, q0, 5.7, 6.2, "#8a8378")]
    vz = [r["rect"] for r in o["PA"]["ambientes"] if r["id"] == "vacio"][0]
    s += [Bx(6+vz[1], G-3.0, 6+vz[3], G-2.7, "#efe3cd"), T(6+(vz[1]+vz[3])/2, G-2.75, "doble altura", 11)]
    top = q0+5 if o is M["opciones"]["A"] else q0
    s += [R(q0, q1, 2.7, 3.0, "#a58a62"), Ln(q1-.2, G, q1-.2, G-2.7, "#15161a", 5), T((q0+q1)/2, G-1.2, "quincho", 12)]
    if top > q0: s += [R(q0, top, 3.0, 5.7, "#efe3cd"), R(q0, top, 5.7, 6.2, "#8a8378"), T((q0+top)/2, G-4.2, "master", 12)]
    s += [Bx(q1+1.2, G, q1+9.2, G+1.4, "#4fa8c4"), T(q1+5.2, G+.8, "piscina", 11), T(3, G-.3, "autos", 12)]
    for a, b, t in ((0, 6, "6"), (6, q0, str(d)), (q0, q1, "5"), (q1, 40, str(40-q1))):
        s += [Ln(a, G+2, b, G+2, "#77736c"), Ln(a, G+1.8, a, G+2.2, "#77736c"), Ln(b, G+1.8, b, G+2.2, "#77736c"), T((a+b)/2, G+1.75, t+" m", 13, "#55514a")]
    s += [T(20, G+2.9, "40,00 m", 14, "#55514a")]
    return svg(f"-10 0 {40*K+20} {(G+3.1)*K:.0f}", "".join(s))

if __name__ == "__main__":
    errors = [e for k, o in M["opciones"].items() for e in check(k, o)]
    if errors: print("\n".join(errors)); sys.exit(1)
    for k, o in M["opciones"].items():
        for n, data in (("PB", plan(o, "PB")), ("PA", plan(o, "PA")), ("implantacion", site(o)), ("corte", section(o))):
            (BASE / f"opcion_{k}_{n}.svg").write_text(data)
        t = table(o)
        print(k, o["nombre"], {f: {a: round(b, 1) for a, b in v.items() if a != "filas"} for f, v in t.items()})
        print("  suites", {a: {x: (round(y, 1) if x != "planta" else y) for x, y in s.items()} for a, s in suites(o).items()})
        print("  ambientes", {n: round(a, 1) for v in t.values() for n, a in v["filas"].items() if n in ("Living-comedor","Cocina","Oficina","Gimnasio","Lavadero","Baño visitas")})
        print("  avisos", warnings(o))
    print("Geometría OK")
