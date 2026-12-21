#!/usr/bin/env python3
"""Lee house-model.json, valida la geometría y dibuja los planos SVG."""
import json, pathlib, sys
BASE = pathlib.Path(__file__).resolve().parent
M = json.loads((BASE.parent / "04_MODELO_ARQUITECTONICO/house-model.json").read_text())
W, D = M["terreno"]["ancho"], 15
TE, TI = M["muros"]["exterior"], M["muros"]["interior"]
HAB = {"dormitorio", "suite", "oficina", "gimnasio", "living", "comedor"}
FILL = dict(living="#efe3cd", comedor="#efe3cd", cocina="#e8d9bd", dormitorio="#ddc7a6", suite="#d2b48c",
            oficina="#d9cdb4", gimnasio="#c9c2b4", bano="#cfdcdd", toilette="#cfdcdd", lavadero="#d5dada", vestidor="#ded3c3",
            hall="#f4efe5", acceso="#f4efe5", escalera="#c8a97a", vacio="#2a2c30", patio="#8fa876")
EPS = 1e-6

def shared(a, b):
    """Tramo de borde común entre dos rectángulos: (largo, x0, y0, x1, y1)."""
    ax0, ay0, ax1, ay1 = a; bx0, by0, bx1, by1 = b
    for x in (ax0, ax1):
        if abs(x - (bx1 if x == ax0 else bx0)) < EPS:
            lo, hi = max(ay0, by0), min(ay1, by1)
            if hi > lo: return (hi - lo, x, lo, x, hi)
    for y in (ay0, ay1):
        if abs(y - (by1 if y == ay0 else by0)) < EPS:
            lo, hi = max(ax0, bx0), min(ax1, bx1)
            if hi > lo: return (hi - lo, lo, y, hi, y)
    return (0, 0, 0, 0, 0)

def net(r):
    x0, y0, x1, y1 = r
    w = x1 - x0 - (TE if x0 < EPS else TI / 2) - (TE if x1 > W - EPS else TI / 2)
    d = y1 - y0 - (TE if y0 < EPS else TI / 2) - (TE if y1 > D - EPS else TI / 2)
    return w, d

def validate(key, o):
    err = []
    floors = {f: {a["id"]: a for a in o["plantas"][f]["ambientes"]} for f in ("PB", "PA")}
    for f, rooms in floors.items():
        L = list(rooms.values()); area = 0
        for i, a in enumerate(L):
            x0, y0, x1, y1 = a["rect"]; area += (x1 - x0) * (y1 - y0)
            if x0 < -EPS or y0 < -EPS or x1 > W + EPS or y1 > D + EPS: err.append(f"{f} {a['id']}: fuera de 10x15")
            for b in L[i + 1:]:
                u0, v0, u1, v1 = b["rect"]
                if min(x1, u1) - max(x0, u0) > EPS and min(y1, v1) - max(y0, v0) > EPS:
                    err.append(f"{f}: {a['id']} se superpone con {b['id']}")
            mn = min(net(a["rect"]))
            req = dict(dormitorio=2.7, suite=3.2, bano=1.1, toilette=1.1, escalera=2.1, cocina=3.0, living=4.0, oficina=2.6, gimnasio=2.6).get(a["tipo"], 0.9)
            if mn < req - EPS: err.append(f"{f} {a['nombre']}: lado libre {mn:.2f} m < {req}")
        if abs(area - W * D) > 0.01: err.append(f"{f}: los ambientes suman {area:.2f} m2 y no 150")
    edges = {}
    for f, fl in o["plantas"].items():
        for kind, need in (("abiertos", 0.9), ("puertas", 0.9)):
            for a, b in fl[kind]:
                s = shared(floors[f][a]["rect"], floors[f][b]["rect"])[0]
                if s < need - EPS: err.append(f"{f}: paso {a}-{b} de {s:.2f} m")
                edges.setdefault((f, a), []).append((f, b)); edges.setdefault((f, b), []).append((f, a))
    edges.setdefault(("PB", "esc"), []).append(("PA", "esc")); edges.setdefault(("PA", "esc"), []).append(("PB", "esc"))
    seen, todo = set(), [("PB", "acceso")]
    while todo:
        n = todo.pop()
        if n not in seen: seen.add(n); todo += edges.get(n, [])
    for f, rooms in floors.items():
        for i, a in rooms.items():
            if a["tipo"] not in ("vacio", "patio") and (f, i) not in seen: err.append(f"{f} {a['nombre']}: sin acceso")
            if a["tipo"] in HAB:
                r = a["rect"]
                light = r[1] < EPS or r[3] > D - EPS or any(shared(r, p["rect"])[0] > 1 for p in rooms.values() if p["tipo"] == "patio")
                if not light: err.append(f"{f} {a['nombre']}: sin fachada ni patio")
    if floors["PB"]["esc"]["rect"] != floors["PA"]["esc"]["rect"]: err.append("escalera no coincide")
    v, l = floors["PA"]["vacio"]["rect"], floors["PB"]["living"]["rect"]
    if not (v[0] >= l[0] and v[1] >= l[1] and v[2] <= l[2] and v[3] <= l[3]): err.append("vacío fuera del living")
    types = [a["tipo"] for r in floors.values() for a in r.values()]
    nbed = types.count("dormitorio") + types.count("suite")
    if nbed != 4: err.append(f"{nbed} dormitorios")
    if types.count("bano") != 4: err.append(f"{types.count('bano')} baños")
    if types.count("vestidor") != 4: err.append(f"{types.count('vestidor')} vestidores")
    if types.count("toilette") != 1: err.append("falta toilette social")
    doors = [(f, d) for f, fl in o["plantas"].items() for d in fl["puertas"] + fl["abiertos"]]
    for bed, own in o["privados"].items():
        f = next(f for f, r in floors.items() if bed in r)
        group = {bed, *own}
        got, todo = set(), [bed]
        while todo:
            n = todo.pop(); got.add(n)
            for g, (a, b) in doors:
                if g == f and n in (a, b):
                    m = b if n == a else a
                    if m in group and m not in got: todo.append(m)
        if got != group: err.append(f"{bed}: baño o vestidor no conectado")
        bath = own[1]
        if any(g == f and bath in d and not set(d) <= group for g, d in doors): err.append(f"{bath}: no es privado de {bed}")
    for t in ("oficina", "gimnasio", "lavadero", "vestidor"):
        if t not in types: err.append(f"falta {t}")
    # escalera: dos tramos + descanso dentro de la caja
    e = M["escalera"]; run = (e["contrahuellas"] // 2) * e["huella"] + e["ancho_tramo"]
    sw, sd = net(floors["PB"]["esc"]["rect"])
    if sd < run - EPS or sw < 2 * e["ancho_tramo"] - EPS: err.append(f"escalera no entra: {sw:.2f}x{sd:.2f}, pide {2*e['ancho_tramo']}x{run:.2f}")
    return [f"{key}: {x}" for x in err]

def validate_site():
    err = []
    im = M["implantacion"]; prev = 0
    for k in ("acceso", "vivienda", "quincho", "patio"):
        if im[k][0] != prev: err.append(f"implantación: hueco antes de {k}")
        prev = im[k][1]
    if prev != M["terreno"]["largo"]: err.append("implantación no suma 40")
    cars = [c["rect"] for c in M["vehiculos"]]
    if len(cars) != 3 or any(c[3] > im["acceso"][1] or c[2] > W for c in cars): err.append("vehículos no entran")
    q = M["quincho"]; eq = {e["n"]: e["rect"] for e in q["equipos"]}
    pool = eq["Pool 7 pies"]; h = q["holgura_taco"]
    z = [pool[0] - h, pool[1] - h, pool[2] + h, pool[3] + h]
    for n, r in eq.items():
        if n != "Pool 7 pies" and min(z[2], r[2]) - max(z[0], r[0]) > EPS and min(z[3], r[3]) - max(z[1], r[1]) > EPS:
            err.append(f"tacos golpean {n}")
    if z[1] < q["rect"][1] or z[3] > q["rect"][3]: err.append("tacos golpean muro/borde")
    p = M["patio"]["piscina"]
    if (round(p[2] - p[0], 2), round(p[3] - p[1], 2)) != (3.5, 8): err.append("piscina no es 3,5x8")
    if min(p[0], W - p[2], p[1] - 26, 40 - p[3]) < 1: err.append("sin circulación alrededor de la piscina")
    return err

def areas(o):
    pa = o["plantas"]["PA"]["ambientes"]; pb = o["plantas"]["PB"]["ambientes"]
    s = lambda L, t: sum((a["rect"][2]-a["rect"][0])*(a["rect"][3]-a["rect"][1]) for a in L if a["tipo"] in t)
    return dict(PB=150 - s(pb, ("patio",)), PA=150 - s(pa, ("vacio", "patio")), vacio=s(pa, ("vacio",)), quincho=50)

K = 40  # px por metro
def txt(x, y, t, s=11, c="#1b1c1e", w=400):
    return f'<text x="{x:.0f}" y="{y:.0f}" font-size="{s}" fill="{c}" font-weight="{w}" text-anchor="middle">{t}</text>'
def box(r, fill, stroke="none", sw=0, dy=0, extra=""):
    return f'<rect x="{r[0]*K:.1f}" y="{(r[1]+dy)*K:.1f}" width="{(r[2]-r[0])*K:.1f}" height="{(r[3]-r[1])*K:.1f}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" {extra}/>'
def line(x0, y0, x1, y1, c, w, extra=""):
    return f'<line x1="{x0*K:.1f}" y1="{y0*K:.1f}" x2="{x1*K:.1f}" y2="{y1*K:.1f}" stroke="{c}" stroke-width="{w}" {extra}/>'
def svg(vb, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" font-family="-apple-system,Helvetica,sans-serif">{body}</svg>'

def plan(o, f):
    fl = o["plantas"][f]; rooms = {a["id"]: a for a in fl["ambientes"]}
    s = [box(a["rect"], FILL[a["tipo"]], "#24252a", TI * K) for a in rooms.values()]
    for a, b in fl["abiertos"]:
        L, x0, y0, x1, y1 = shared(rooms[a]["rect"], rooms[b]["rect"])
        dx, dy = (0.06, 0) if y0 == y1 else (0, 0.06)
        s.append(line(x0 + dx, y0 + dy, x1 - dx, y1 - dy, FILL[rooms[a]["tipo"]], TI * K + 1))
    for a, b in fl["puertas"]:
        L, x0, y0, x1, y1 = shared(rooms[a]["rect"], rooms[b]["rect"])
        dw = min(0.8, L - 0.1); ux, uy = (x1 - x0) / L, (y1 - y0) / L
        px, py = x0 + ux * (L - dw) / 2, y0 + uy * (L - dw) / 2
        s.append(line(px, py, px + ux * dw, py + uy * dw, "#fbf7ef", TI * K + 2))
        s.append(line(px, py, px + uy * dw, py + ux * dw, "#8a6b3f", 1.5))
    s.append(box([0, 0, W, D], "none", "#111215", TE * K))
    if f == "PB": s.append(line(4.3, 0, 5.5, 0, "#c9a25e", 9))
    for a in rooms.values():
        r = a["rect"]; t = a["tipo"]
        for y, on in ((0, r[1] < EPS), (D, r[3] > D - EPS)):
            if on and t in HAB | {"cocina", "vacio"}:
                s.append(line(r[0] + .35, y, r[2] - .35, y, "#4f8fb0", 5))
        if t == "escalera":
            for i in range(9): s.append(line(r[0] + .1, r[1] + 1.1 + i * .28, r[2] - .1, r[1] + 1.1 + i * .28, "#6d5433", 1))
        cx, cy = (r[0] + r[2]) / 2 * K, (r[1] + r[3]) / 2 * K
        w, d = net(r); narrow = w < 2.0; c = "#f4efe5" if t == "vacio" else "#1b1c1e"
        rot = f'<g transform="rotate(-90 {cx:.0f} {cy:.0f})">' if narrow else "<g>"
        dims = "" if t in ("vacio",) else txt(cx, cy + 12, f"{w:.2f} × {d:.2f}".replace(".", ","), 10, c) + ("" if narrow else txt(cx, cy + 24, f"{w*d:.1f} m²".replace(".", ","), 10, c))
        s.append(rot + txt(cx, cy - 2, a["nombre"], 10 if narrow or len(a["nombre"]) > 13 else 12, c, 600) + dims + "</g>")
    b = o["balcon"]
    if f == "PA":
        s.append(box(b, "#b9996b", "#111215", 2)); s.append(txt((b[0]+b[2])/2*K, (b[1]+b[3])/2*K+4, "Balcón suite", 11, w=600))
    s.append(txt(W/2*K, -62, "◂ calle ▸", 12, "#8a8d93"))
    s.append(txt(W/2*K, (D + 2.0)*K, "10,00 m (frente) × 15,00 m (fondo)", 12, "#8a8d93"))
    return svg(f"-12 -80 {W*K+24} {(D+2.3)*K+80}", "".join(s))

def site(o):
    s = [box([0, 0, W, 40], "#8fa876", "#111215", 3), box([0, 0, W, 6], "#b9b4aa")]
    for c in M["vehiculos"]: s.append(box(c["rect"], "#4a4d55", extra='rx="18"'))
    s += [box([0, 6, W, 21], "#ddc7a6", "#111215", 4), txt(200, 13.3*K, "VIVIENDA 10 × 15", 16, w=700), txt(200, 14.1*K, "2 plantas", 12)]
    s.append(box(M["quincho"]["rect"], "#c8a97a", "#111215", 2))
    for e in M["quincho"]["equipos"]:
        s.append(box(e["rect"], "#2f6b4a" if "Pool" in e["n"] else "#5b4a35"))
    q = M["quincho"]["equipos"][3]["rect"]; h = M["quincho"]["holgura_taco"]
    s.append(box([q[0]-h, q[1]-h, q[2]+h, q[3]+h], "none", "#2f6b4a", 1.5, extra='stroke-dasharray="5 4"'))
    s.append(txt(200, 21.55*K, "QUINCHO 10 × 5", 13, w=700))
    p = M["patio"]
    s += [box(p["solarium"], "#c9ad84"), box(p["piscina"], "#4fa8c4", "#efe3cd", 8), box(p["mascotas"], "#76935f"),
          txt((p["piscina"][0]+p["piscina"][2])/2*K, 32.6*K, "3,5 × 8", 13, w=700), txt(2.7*K, 31.3*K, "Solárium", 12),
          txt(200, 38.8*K, "Jardín para mascotas", 12)]
    for y0, y1, t in ((0, 6, "6 m"), (6, 21, "15 m"), (21, 26, "5 m"), (26, 40, "14 m")):
        s += [line(-.5, y0, -.5, y1, "#8a8d93", 1), line(-.7, y0, -.3, y0, "#8a8d93", 1), line(-.7, y1, -.3, y1, "#8a8d93", 1),
              txt(-1.3*K, (y0+y1)/2*K+4, t, 13, "#8a8d93")]
    s.append(txt(200, -14, "CALLE · frente 10 m", 13, "#8a8d93"))
    return svg(f"-80 -36 {W*K+96} {40*K+48}", "".join(s))

if __name__ == "__main__":
    errors = validate_site()
    for k, o in M["opciones"].items(): errors += validate(k, o)
    if errors: print("\n".join(errors)); sys.exit(1)
    (BASE / "implantacion.svg").write_text(site(None))
    for k, o in M["opciones"].items():
        for f in ("PB", "PA"): (BASE / f"opcion_{k}_{f}.svg").write_text(plan(o, f))
        print(k, o["nombre"], {a: round(b, 1) for a, b in areas(o).items()})
    print("Validación OK")
