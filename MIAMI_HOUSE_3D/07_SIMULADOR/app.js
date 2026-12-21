import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const M = await (await fetch('house-model.json')).json();
const OPT = M.opciones.A, HY = 6, FH = M.alturas.piso_a_piso, $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, 0.08, 300);
const pmrem = new THREE.PMREMGenerator(renderer);

/* ---------- materiales ---------- */
THREE.DefaultLoadingManager.onProgress = (_, n, total) => { const e = document.getElementById('pct'); if (e) e.textContent = Math.round(n / total * 100) + ' %'; };
const tl = new THREE.TextureLoader();
async function tex(name, srgb) {
  try { const t = await tl.loadAsync(`assets/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
  catch { return null; }
}
async function pbr(key, { color = 0xffffff, rough = 1, metal = 0, scale = 1.5, flat } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const [d, n, r] = await Promise.all([tex(key + '_diff', true), tex(key + '_nor'), tex(key + '_rough')]);
  if (d) m.map = d; else if (flat) m.color.set(flat);
  if (n) m.normalMap = n; if (r) m.roughnessMap = r;
  m.userData.scale = scale; return m;
}
function std0() { const m = new THREE.MeshStandardMaterial({ roughness: 1 }); m.userData.scale = 2; return m; }
const std = (color, rough = 0.6, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
const [wood, walnut, tile, marble, stone, plaster, concrete, grass, asphalt, deck, fabric] = await Promise.all([
  pbr('wood', { scale: 1.8, flat: 0x9a6f47 }), pbr('walnut', { scale: 1.2, color: 0x8f9a80, flat: 0x5d3a22 }), pbr('tile', { scale: 2.4, color: 0xfff4e4, rough: 0.55, flat: 0xd8ccb8 }),
  pbr('marble', { scale: 1.8, color: 0xf6ead6, rough: 0.35, flat: 0xe6dccb }), pbr('stone', { scale: 2, color: 0xf3e6cf, flat: 0xc9b48f }), pbr('plaster', { scale: 2, flat: 0xeeeae2 }),
  pbr('concrete', { scale: 2.5, flat: 0x9b988f }), std0('grass'), pbr('asphalt', { scale: 4, flat: 0x3a3b3d }), pbr('deck', { scale: 1.6, flat: 0x8a6440 }),
  pbr('fabric', { scale: 0.8, color: 0xd9cfbd, flat: 0xcabfae })]);
const black = std(0x141518, 0.45, 0.6), steel = std(0xb9bcc0, 0.28, 0.9), white = std(0xf3efe7, 0.8), ceramic = std(0xfbfaf7, 0.12), dark = std(0x26272b, 0.5, 0.2);
const linen = std(0xf1ece2, 0.95), throwM = std(0x8c7358, 0.95), felt = std(0x1f6b45, 0.95), leather = std(0x6a4630, 0.55), brick = std(0x8a4b36, 0.9);
const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfd8dd, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.18, envMapIntensity: 2, side: THREE.DoubleSide, depthWrite: false });
const glow = std(0xfff1d6, 0.5, 0, { emissive: 0xffc47a, emissiveIntensity: 0.15 }), screen = std(0x08090c, 0.15, 0.4);

plaster.map = null; plaster.color.set(0xf0ebe1); plaster.normalScale.set(0.35, 0.35);
tile.map = marble.map; tile.color.set(0xe9dcc4); tile.userData.scale = 1.2; tile.roughness = 0.7;
{ const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#4c7a30'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) { g.strokeStyle = `hsl(${85 + Math.random() * 30} ${40 + Math.random() * 20}% ${22 + Math.random() * 24}%)`; const x = Math.random() * 256, y = Math.random() * 256; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 4 - 2, y - 3 - Math.random() * 4); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; grass.map = t; grass.color.set(0xffffff); grass.roughnessMap = null; grass.normalMap = null; grass.userData.scale = 1.4; }

/* ---------- geometría ---------- */
const layers = { site: new THREE.Group(), gf: new THREE.Group(), uf: new THREE.Group(), roof: new THREE.Group() };
Object.values(layers).forEach(g => scene.add(g));
const batch = {}; const colliders = []; const doors = []; const lamps = [];
const X = mx => 5 - mx; // x del plano (izq. a der. desde la calle) -> mundo
function push(layer, mat, geo) { const k = layer + '|' + mat.uuid; (batch[k] ||= { layer, mat, list: [] }).list.push(geo.index ? geo.toNonIndexed() : geo); }
function uvBox(geo, s) { // UV en metros
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, u / s, v / s);
  }
}
function collide(x0, z0, x1, z1, y0, y1) { const c = { x0: X(Math.max(x0, x1)), x1: X(Math.min(x0, x1)), z0, z1, y0, y1 }; colliders.push(c); return c; }
/* caja en coordenadas de plano: x0..x1, z0..z1 (fondo del terreno), y0..y1 */
function box(layer, mat, x0, z0, x1, z1, y0, y1, { solid = false, round = 0 } = {}) {
  const w = x1 - x0, d = z1 - z0, h = y1 - y0; if (w <= 0.001 || d <= 0.001 || h <= 0.001) return;
  const g = round ? new RoundedBoxGeometry(w, h, d, 3, Math.min(round, w / 2.1, h / 2.1, d / 2.1)) : new THREE.BoxGeometry(w, h, d);
  g.translate(X((x0 + x1) / 2), (y0 + y1) / 2, (z0 + z1) / 2); uvBox(g, mat.userData.scale || 1); push(layer, mat, g);
  if (solid) collide(x0, z0, x1, z1, y0, y1);
}
function cyl(layer, mat, x, z, y0, y1, r0, r1 = r0, seg = 20) { const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, seg); g.translate(X(x), (y0 + y1) / 2, z); push(layer, mat, g); }
function ball(layer, mat, x, z, y, r, sy = 1) { const g = new THREE.SphereGeometry(r, 16, 12); g.scale(1, sy, 1); g.translate(X(x), y, z); push(layer, mat, g); }

/* ---------- muros a partir del modelo ---------- */
const EPS = 1e-6;
function walls(floor) {
  const fl = OPT.plantas[floor], rooms = fl.ambientes, layer = floor === 'PB' ? 'gf' : 'uf', y0 = floor === 'PB' ? 0 : FH, top = y0 + (floor === 'PB' ? FH : 2.95);
  const by = id => rooms.find(r => r.id === id);
  const open = new Set(fl.abiertos.flatMap(([a, b]) => [a + '|' + b, b + '|' + a]));
  const holes = []; // {axis,c,a,b,sill,head,kind}
  for (const [a, b] of fl.puertas) {
    const [p, q] = [by(a).rect, by(b).rect];
    for (const axis of [0, 1]) for (const c of [p[axis], p[axis + 2]]) {
      if (Math.abs(c - (c === p[axis] ? q[axis + 2] : q[axis])) > EPS) continue;
      const o = 1 - axis, lo = Math.max(p[o], q[o]), hi = Math.min(p[o + 2], q[o + 2]);
      if (hi - lo < 0.5) continue;
      const w = Math.min(0.8, hi - lo - 0.1), s = lo + (hi - lo - w) / 2;
      holes.push({ axis, c, a: s, b: s + w, sill: 0, head: 2.2, kind: 'door' });
    }
  }
  const facadeTypes = ['dormitorio', 'suite', 'oficina', 'gimnasio', 'living', 'comedor', 'cocina', 'vacio'];
  for (const r of rooms) for (const [y, on] of [[0, r.rect[1] < EPS], [15, r.rect[3] > 15 - EPS]]) {
    if (!on || !facadeTypes.includes(r.tipo)) continue;
    const slide = (floor === 'PB' && y === 15) || (r.id === 'suite');
    holes.push({ axis: 1, c: y, a: r.rect[0] + 0.3, b: r.rect[2] - 0.3, sill: slide ? 0 : r.tipo === 'cocina' ? 1.1 : r.tipo === 'vacio' ? 0.1 : 0.45, head: 2.55, kind: slide ? 'slide' : 'window' });
  }
  if (floor === 'PB') holes.push({ axis: 1, c: 0, a: 4.3, b: 5.5, sill: 0, head: 2.7, kind: 'main' });
  for (const axis of [0, 1]) {
    const o = 1 - axis, lines = [...new Set(rooms.flatMap(r => [r.rect[axis], r.rect[axis + 2]]))];
    for (const c of lines) {
      const on = rooms.filter(r => Math.abs(r.rect[axis] - c) < EPS || Math.abs(r.rect[axis + 2] - c) < EPS);
      const cuts = [...new Set(on.flatMap(r => [r.rect[o], r.rect[o + 2]]))].sort((a, b) => a - b);
      for (let i = 0; i < cuts.length - 1; i++) {
        const s = cuts[i], e = cuts[i + 1], mid = (s + e) / 2, inside = r => r.rect[o] <= mid && r.rect[o + 2] >= mid;
        const A = on.find(r => Math.abs(r.rect[axis + 2] - c) < EPS && inside(r)), B = on.find(r => Math.abs(r.rect[axis] - c) < EPS && inside(r));
        if (!A && !B) continue;
        const ext = !A || !B, max = axis === 0 ? 10 : 15;
        const t0 = ext ? (c < EPS ? 0 : max - 0.2) : c - 0.06, t1 = ext ? (c < EPS ? 0.2 : max) : c + 0.06;
        const seg = (u0, u1, h0, h1, mat = plaster, solid = true, a0 = t0, a1 = t1) => axis === 0 ? box(layer, mat, a0, u0 + HY, a1, u1 + HY, h0, h1, { solid }) : box(layer, mat, u0, a0 + HY, u1, a1 + HY, h0, h1, { solid });
        if (!ext) {
          if (open.has(A.id + '|' + B.id)) continue;
          const types = [A.tipo, B.tipo];
          if (types.includes('vacio') && types.includes('hall')) { rail(layer, axis, c, s, e, y0); continue; }
        }
        let parts = [[s, e]];
        for (const h of holes.filter(h => h.axis === axis && Math.abs(h.c - c) < EPS)) {
          const a = Math.max(h.a, s), b = Math.min(h.b, e); if (b - a <= EPS) continue;
          parts = parts.flatMap(([u, v]) => [[u, Math.min(v, a)], [Math.max(u, b), v]].filter(([p, q]) => q - p > EPS));
          if (h.sill > 0) seg(a, b, y0, y0 + h.sill);
          seg(a, b, y0 + h.head, top);
          if (ext) clad(layer, c, a, b, y0 + h.head, top); if (ext && h.sill > 0) clad(layer, c, a, b, y0, y0 + h.sill);
        }
        for (const [u, v] of parts) { seg(u, v, y0, top); if (ext && axis === 1) clad(layer, c, u, v, y0, top); }
      }
    }
  }
  for (const h of holes) opening(layer, h, y0);
}
function clad(layer, c, a, b, y0, y1) { // revestimiento exterior de fachada
  if (c > EPS && c < 15 - EPS) return;
  const z0 = c < EPS ? HY - 0.04 : HY + 15, mat = c > 1 ? white : (b <= 3.45 || a >= 6.35) ? stone : marble;
  box(layer, mat, a, z0, b, z0 + 0.04, y0, y1);
}
function rail(layer, axis, c, s, e, y0, collideIt = true) { // baranda de vidrio
  const b = (m, t, h0, h1) => axis === 0 ? box(layer, m, c - t, s + HY, c + t, e + HY, h0, h1) : box(layer, m, s, c + HY - t, e, c + HY + t, h0, h1);
  b(glass, 0.01, y0 + 0.05, y0 + 1.0); b(black, 0.03, y0 + 1.0, y0 + 1.06);
  if (collideIt) axis === 0 ? collide(c - 0.05, s + HY, c + 0.05, e + HY, y0, y0 + 1.1) : collide(s, c + HY - 0.05, e, c + HY + 0.05, y0, y0 + 1.1);
}
/* hoja móvil: puerta batiente o corrediza */
function leaf(layer, { x0, x1, z, along, y0, h, mat, slide, label, handle = true, t = 0.05 }) {
  const w = x1 - x0, grp = new THREE.Group(), mesh = new THREE.Group();
  const piece = (m, bw, bh, bd, px, py) => { const g = new THREE.BoxGeometry(bw, bh, bd); uvBox(g, m.userData.scale || 1); const me = new THREE.Mesh(g, m); me.position.set(px, py, 0); me.castShadow = m !== glass; mesh.add(me); };
  if (mat === glass) { piece(glass, w, h, 0.012, 0, h / 2); for (const px of [-w / 2 + 0.025, w / 2 - 0.025]) piece(black, 0.05, h, t, px, h / 2); for (const py of [0.03, h - 0.03]) piece(black, w, 0.06, t, 0, py); }
  else piece(mat, w, h, t, 0, h / 2);
  if (handle && mat !== glass) { piece(steel, 0.03, label === 'puerta principal' ? 1.3 : 0.14, t + 0.09, w / 2 - 0.1, label === 'puerta principal' ? 1.2 : 1.0); }
  // posición en mundo: along = 'x' (muro paralelo a la calle) o 'z' (muro lateral)
  const cx = along === 'x' ? X((x0 + x1) / 2) : X(z), cz = along === 'x' ? z : (x0 + x1) / 2;
  grp.position.set(cx, y0, cz); grp.rotation.y = along === 'x' ? 0 : Math.PI / 2;
  mesh.position.x = slide ? 0 : w / 2; if (!slide) grp.translateX(-w / 2); grp.add(mesh); layers[layer].add(grp);
  const col = along === 'x' ? collide(x0, z - 0.06, x1, z + 0.06, y0, y0 + h) : collide(z - 0.06, x0, z + 0.06, x1, y0, y0 + h);
  const d = { grp, mesh, slide, w, base: grp.rotation.y, baseX: mesh.position.x, open: 0, target: 0, col, label, center: new THREE.Vector3(cx, y0 + 1.2, cz) };
  doors.push(d); return d;
}
function opening(layer, h, y0) {
  const z = h.axis === 1 ? (h.c < EPS ? HY + 0.1 : h.c > 14 ? HY + 14.9 : HY + h.c) : h.c;
  const along = h.axis === 1 ? 'x' : 'z', off = h.axis === 1 ? 0 : HY;
  if (h.kind === 'door') { leaf(layer, { x0: h.a + off, x1: h.b + off, z, along, y0, h: 2.18, mat: walnut, label: 'puerta' }); return; }
  if (h.kind === 'main') { leaf(layer, { x0: h.a, x1: h.b, z, along, y0, h: 2.68, mat: walnut, label: 'puerta principal', t: 0.08 }); return; }
  const n = Math.max(1, Math.round((h.b - h.a) / 1.5)), w = (h.b - h.a) / n, hh = h.head - h.sill;
  if (h.kind === 'window') {
    box(layer, glass, h.a, z - 0.008, h.b, z + 0.008, y0 + h.sill, y0 + h.head);
    for (let i = 0; i <= n; i++) box(layer, black, h.a + i * w - 0.025, z - 0.05, h.a + i * w + 0.025, z + 0.05, y0 + h.sill, y0 + h.head);
    for (const y of [h.sill, h.head - 0.05]) box(layer, black, h.a, z - 0.05, h.b, z + 0.05, y0 + y, y0 + y + 0.05);
    collide(h.a, z - 0.08, h.b, z + 0.08, y0, y0 + h.head);
  } else for (let i = 0; i < n; i++) {
    const d = leaf(layer, { x0: h.a + i * w, x1: h.a + (i + 1) * w, z: z + (i % 2 ? 0.04 : -0.04), along, y0, h: hh, mat: glass, slide: true, label: 'ventanal' });
    d.dir = i < n / 2 ? -1 : 1; d.dist = d.w * 0.92; d.fixed = n > 2 && (i === 0 || i === n - 1);
    if (d.fixed) d.label = null;
  }
}
walls('PB'); walls('PA');

/* ---------- losas, escalera, techo ---------- */
box('gf', tile, 0, HY, 10, HY + 15, -0.2, 0.001);
for (const r of OPT.plantas.PA.ambientes) {
  if (r.tipo === 'vacio' || r.tipo === 'escalera') continue;
  const [a, b, c, d] = r.rect;
  box('uf', white, a, b + HY, c, d + HY, 2.72, 2.96);
  box('uf', ['bano', 'toilette'].includes(r.tipo) ? tile : wood, a, b + HY, c, d + HY, 2.96, FH);
}
box('roof', white, 0, HY, 10, HY + 15, 5.95, 6.12); box('roof', concrete, 0.2, HY + 0.2, 9.8, HY + 14.8, 6.12, 6.13);
for (const [a, b, c, d] of [[0, 0, 10, 0.2], [0, 14.8, 10, 15], [0, 0.2, 0.2, 14.8], [9.8, 0.2, 10, 14.8]]) box('roof', white, a, b + HY, c, d + HY, 6.12, 6.55);
const RISE = FH / 17, FL = [4.15, 5.55], AR = [6.0, 7.4]; // tramos de la escalera (fondo local)
for (let k = 1; k <= 8; k++) {
  const x1 = 3.29 - (k - 1) * 0.28; box('gf', walnut, x1 - 0.28, HY + FL[0], x1, HY + FL[1], k * RISE - 0.06, k * RISE);
  const u0 = 1.05 + (k - 1) * 0.28; box('gf', walnut, u0, HY + AR[0], u0 + 0.28, HY + AR[1], (9 + k) * RISE - 0.06, Math.min(FH, (9 + k) * RISE));
  box('gf', glow, x1 - 0.28, HY + FL[0], x1 - 0.26, HY + FL[1], k * RISE - 0.075, k * RISE - 0.062);
}
box('gf', walnut, 0, HY + 4.06, 1.05, HY + 7.44, 9 * RISE - 0.1, 9 * RISE);
box('gf', black, 1.05, HY + 5.74, 3.29, HY + 5.82, 0, 1.0, {}); collide(1.05, HY + 5.6, 3.29, HY + 5.95, 0, FH + 1);
collide(1.05, HY + 6.0, 2.4, HY + 7.44, 0, 0.6);
rail('uf', 0, 2.4, 4.0, 5.95, FH);
/* balcón de la suite */
const bc = OPT.balcon; box('uf', walnut, bc[0], HY + bc[1], bc[2], HY + bc[3], 2.88, FH + 0.005);
rail('uf', 1, bc[3] - 0.03, bc[0], bc[2], FH); rail('uf', 0, bc[0] + 0.03, bc[1], bc[3], FH); rail('uf', 0, bc[2] - 0.03, bc[1], bc[3], FH);

/* ---------- fachada ---------- */
for (let x = 3.5; x < 6.3; x += 0.16) box('uf', walnut, x, HY - 0.14, x + 0.07, HY - 0.04, 3.0, 5.95);
box('gf', black, 3.3, HY - 1.0, 6.5, HY, 2.85, 3.0); box('gf', glow, 3.4, HY - 0.95, 6.4, HY - 0.92, 2.835, 2.85);
box('roof', black, -0.0, HY - 0.3, 10, HY, 6.25, 6.55);
lamps.push([X(4.9), 2.6, HY - 0.6]);

/* ---------- terreno y barrio (aproximado) ---------- */
const P = M.patio.piscina;
for (const [a, b, c, d] of [[0, 26, P[0], 40], [P[2], 26, 10, 40], [P[0], 26, P[2], P[1]], [P[0], P[3], P[2], 40]]) box('site', grass, a, b, c, d, -0.3, -0.02);
box('site', concrete, 0, 0, 10, HY, -0.3, -0.01); box('site', tile, 0, 21, 10, 26, -0.2, 0.001);
for (let y = 0.5; y < 5.5; y += 0.02 + 5) for (const x of [2.55, 5.05, 7.55]) box('site', white, x - 0.03, 0.5, x + 0.03, 5.5, -0.01, -0.006);
const s = M.patio.solarium; box('site', deck, s[0], s[1], s[2], s[3], -0.02, 0.03);
/* piscina */
const poolM = std(0x4aa9bd, 0.3); box('site', poolM, P[0], P[1], P[2], P[3], -1.6, -1.45);
for (const [a, b, c, d] of [[P[0] - 0.02, P[1], P[0] + 0.02, P[3]], [P[2] - 0.02, P[1], P[2] + 0.02, P[3]], [P[0], P[1] - 0.02, P[2], P[1] + 0.02], [P[0], P[3] - 0.02, P[2], P[3] + 0.02]]) box('site', poolM, a, b, c, d, -1.5, -0.03);
for (const [a, b, c, d] of [[P[0] - 0.3, P[1] - 0.3, P[0], P[3] + 0.3], [P[2], P[1] - 0.3, P[2] + 0.3, P[3] + 0.3], [P[0], P[1] - 0.3, P[2], P[1]], [P[0], P[3], P[2], P[3] + 0.3]]) box('site', marble, a, b, c, d, -0.03, 0.05, { round: 0.02 });
collide(P[0], P[1], P[2], P[3], -1, 1);
const waveTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const i = (y * 128 + x) * 4, a = Math.PI * 2 / 128; im.data[i] = 128 + 40 * Math.sin(a * (3 * x + 2 * y)) + 20 * Math.sin(a * (7 * x - 5 * y)); im.data[i + 1] = 128 + 40 * Math.cos(a * (2 * x - 3 * y)) + 20 * Math.sin(a * (5 * x + 6 * y)); im.data[i + 2] = 255; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 4); return t; })();
const water = new THREE.Mesh(new THREE.PlaneGeometry(P[2] - P[0], P[3] - P[1]), new THREE.MeshPhysicalMaterial({ color: 0x2fb4cf, roughness: 0.04, transparent: true, opacity: 0.62, normalMap: waveTex, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.6, emissive: 0x0a6a80, emissiveIntensity: 0.05 }));
water.rotation.x = -Math.PI / 2; water.position.set(X((P[0] + P[2]) / 2), -0.1, (P[1] + P[3]) / 2); layers.site.add(water);
/* medianeras y portón */
for (const x of [-0.15, 10]) { box('site', white, x, 21, x + 0.15, 40, 0, 2.4, { solid: true }); box('site', white, x, 0, x + 0.15, HY, 0, 2.0, { solid: true }); }
box('site', white, 0, 39.85, 10, 40, 0, 2.4, { solid: true });
for (let x = 0.3; x < 10; x += 0.9) box('site', glow, x, 39.82, x + 0.05, 39.85, 0.25, 0.4);
box('site', marble, 0, -0.1, 1.2, 0.15, 0, 2.2, { solid: true }); box('site', stone, 8.8, -0.1, 10, 0.15, 0, 2.2, { solid: true });
for (const [a, b] of [[1.2, 7.5], [7.5, 8.8]]) {
  const d = leaf('site', { x0: a, x1: b, z: 0, along: 'x', y0: 0, h: 0.02, mat: black, slide: true, label: b - a > 2 ? 'portón' : 'puerta de calle', handle: false });
  for (let y = 0.15; y < 1.9; y += 0.19) { const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.045, 0.035), black); m.position.y = y; d.mesh.add(m); }
  d.col.y1 = 2; d.dir = b - a > 2 ? 1 : -1; d.dist = b - a - 0.1;
}
box('site', concrete, -20, -3, 30, 0, -0.3, -0.015); box('site', asphalt, -20, -11, 30, -3, -0.4, -0.08); box('site', concrete, -20, -13, 30, -11, -0.3, -0.015);
box('site', grass, -20, 0, -0.15, 45, -0.35, -0.04); box('site', grass, 10.15, 0, 30, 45, -0.35, -0.04); box('site', grass, -0.15, 40, 10.15, 45, -0.35, -0.04);
const nb = [std(0xb9a98f, 0.9), std(0x9aa4b0, 0.9), std(0xc9c0b0, 0.9)];
[[-9, 6, -0.3, 20, 3.4, 0], [10.3, 5, 18, 19, 3.2, 1], [-10, 23, -1, 33, 3, 2], [11, 24, 19, 36, 5.6, 0], [-8, -22, 1, -14, 4, 2], [3, -23, 12, -14, 6, 1], [14, -21, 22, -14, 3.5, 0]].forEach(([a, b, c, d, h, m]) => {
  box('site', nb[m], a, b, c, d, 0, h, { solid: true }); box('site', dark, a - 0.1, b - 0.1, c + 0.1, d + 0.1, h, h + 0.12);
  for (let x = a + 1; x < c - 1.5; x += 2.4) { const zf = b > 0 ? b - 0.03 : d; box('site', screen, x, zf, x + 1.2, zf + 0.03, 1.0, 2.2); }
});
for (const x of [-6, 16]) { cyl('site', concrete, x, -2.6, 0, 7, 0.14, 0.1); ball('site', glow, x, -2.6, 7.05, 0.16, 0.6); lamps.push([X(x), 5, -2.6]); }
/* vegetación */
const leafTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.lineCap = 'round';
  for (let i = 0; i < 44; i++) { const x = 6 + i * 5.6, L = 30 * Math.sin(Math.PI * (i + 3) / 50); g.strokeStyle = `hsl(${95 + (i % 5) * 5} 45% ${24 + (i % 3) * 5}%)`; g.lineWidth = 4;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 18, 32 + s * L); g.stroke(); } }
  g.strokeStyle = '#6f7d3a'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 32); g.lineTo(250, 32); g.stroke(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const frondM = std(0xffffff, 0.8, 0, { map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide }), trunk = std(0x7a6248, 1);
function palm(x, z, h) {
  for (let i = 0; i < h / 0.22; i++) cyl('site', trunk, x, z, i * 0.22, i * 0.22 + 0.24, 0.13 - i * 0.002, 0.11 - i * 0.002, 10);
  for (let k = 0; k < 11; k++) { const g = new THREE.PlaneGeometry(2.1, 0.75, 10, 1); g.translate(1.05, 0, 0); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 2.1, y = p.getY(i); p.setXYZ(i, p.getX(i), 0.9 * u - 1.35 * u * u - Math.abs(y) * 0.25, y); }
    g.computeVertexNormals(); g.rotateY(k * 2.4); g.translate(X(x), h + (k % 3) * 0.08, z); push('site', frondM, g); }
  collide(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 0, h);
}
[[0.8, 27.3, 3.6], [9.3, 27.5, 4.2], [0.7, 36.5, 4.4], [9.3, 38.6, 3.4], [5, 38.9, 3.8], [0.6, 3.5, 3.2]].forEach(a => palm(...a));
const sprig = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 70; i++) { const r = Math.sqrt(Math.random()) * 52, q = Math.random() * 7; g.save(); g.translate(64 + r * Math.cos(q), 64 + r * Math.sin(q)); g.rotate(Math.random() * 7);
    g.fillStyle = `hsl(${88 + Math.random() * 35} 45% ${20 + Math.random() * 22}%)`; g.beginPath(); g.ellipse(0, 0, 12, 5, 0, 0, 7); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const sprigM = std(0xffffff, 0.85, 0, { map: sprig, alphaTest: 0.45, side: THREE.DoubleSide });
function foliage(x, z, y, rx, ry, n, s) {
  for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(s, s), u = Math.random() * 2 - 1, q = Math.random() * 6.283, r = Math.cbrt(Math.random()), k = Math.sqrt(1 - u * u);
    g.rotateX(Math.random() * 3); g.rotateY(Math.random() * 6); g.translate(X(x) + r * k * Math.cos(q) * rx, y + r * u * ry, z + r * k * Math.sin(q) * rx); push('site', sprigM, g); }
}
for (let z = 26.5; z < 39.5; z += 0.7) for (const x of [0.3, 9.7]) foliage(x, z, 0.3, 0.28, 0.32, 40, 0.28);
cyl('site', trunk, 9.2, -1.6, 0, 3, 0.18, 0.11); foliage(9.2, -1.6, 3.7, 1.7, 1.2, 550, 0.45);

/* ---------- quincho ---------- */
box('gf', white, 0, 21, 10, 26, 2.82, 3.0); box('gf', walnut, 0.05, 21.0, 9.95, 25.95, 2.78, 2.82);
for (const x of [0.02, 9.86]) box('gf', black, x, 25.84, x + 0.12, 25.96, 0, 2.8, { solid: true });
for (const z of [21.4, 25.5]) box('gf', glow, 0.6, z, 9.4, z + 0.04, 2.765, 2.78);
for (const x of [2, 5, 8]) for (const z of [22.3, 24.6]) cyl('gf', glow, x, z, 2.765, 2.78, 0.07);
lamps.push([X(2), 2.4, 23.5], [X(5), 2.4, 23.5], [X(8.2), 2.4, 23.5]);
box('gf', stone, 0, 21.25, 0.8, 22.75, 0, 0.85, { solid: true }); box('gf', stone, 0, 21.25, 0.25, 22.75, 0.85, 1.9);
box('gf', brick, 0.25, 21.35, 0.27, 22.65, 0.87, 1.55); box('gf', black, 0, 21.2, 0.85, 22.8, 1.75, 2.1); box('gf', black, 0.05, 21.75, 0.45, 22.25, 2.1, 2.8);
for (let z = 21.4; z < 22.65; z += 0.07) box('gf', steel, 0.28, z, 0.75, z + 0.015, 1.02, 1.035);
box('gf', std(0xff6a1a, 1, 0, { emissive: 0xff4a00, emissiveIntensity: 1.6 }), 0.32, 21.5, 0.7, 22.5, 0.86, 0.9);
box('gf', dark, 0, 22.75, 0.75, 24.8, 0, 0.86, { solid: true }); box('gf', marble, 0, 22.75, 0.8, 24.8, 0.86, 0.9);
box('gf', steel, 0, 24.82, 0.75, 25.6, 0, 1.85, { solid: true, round: 0.04 }); box('gf', black, 0.76, 24.9, 0.78, 24.93, 0.7, 1.6);
cyl('gf', steel, 0.2, 23.5, 0.9, 1.22, 0.02); box('gf', steel, 0.2, 23.49, 0.38, 23.51, 1.2, 1.22);
box('gf', walnut, 1.85, 22.45, 2.35, 24.75, 0, 1.02, { solid: true }); box('gf', marble, 1.75, 22.4, 2.45, 24.8, 1.02, 1.07, { round: 0.015 });
{ const [a, b, c, d] = [3.96, 23.0, 5.94, 23.99]; // pool 7 pies
  box('gf', walnut, a - 0.14, b - 0.14, c + 0.14, d + 0.14, 0.62, 0.8, { round: 0.04 }); box('gf', felt, a, b, c, d, 0.8, 0.806);
  for (const [e, f, g, h] of [[a - 0.14, b - 0.14, c + 0.14, b], [a - 0.14, d, c + 0.14, d + 0.14], [a - 0.14, b, a, d], [c, b, c + 0.14, d]]) box('gf', walnut, e, f, g, h, 0.8, 0.85, { round: 0.02 });
  for (const x of [a + 0.02, c - 0.02]) for (const z of [b + 0.02, d - 0.02]) { cyl('gf', walnut, x, z, 0, 0.25, 0.05, 0.1); cyl('gf', walnut, x, z, 0.25, 0.62, 0.1, 0.07); }
  [0xf2f2ee, 0xc8a022, 0x1c4fa0, 0xb02020, 0x5a2a80, 0xd06a18, 0x14663a, 0x111111].forEach((col, i) => ball('gf', std(col, 0.15), i ? 5.2 + (i % 3) * 0.06 : 4.4, i ? 23.4 + (i % 4) * 0.06 : 23.5, 0.835, 0.0286));
  collide(a - 0.15, b - 0.15, c + 0.15, d + 0.15, 0, 1); }
box('gf', walnut, 9.82, 22.2, 9.98, 24.8, 0.5, 2.3); box('gf', screen, 9.79, 22.65, 9.82, 24.35, 0.95, 1.9);

/* ---------- interiores ---------- */
const H = HY;
function bed(layer, x, z, y, w, dir) { // cabecera en el extremo 'dir' del eje x
  const L = 2.05, x0 = dir > 0 ? x - L : x, x1 = x0 + L, hx = dir > 0 ? x1 : x0 - 0.1;
  box(layer, walnut, x0 - 0.05, z - w / 2 - 0.08, x1 + 0.05, z + w / 2 + 0.08, y + 0.08, y + 0.3, { round: 0.05 });
  box(layer, linen, x0, z - w / 2, x1, z + w / 2, y + 0.3, y + 0.54, { round: 0.1 });
  const d0 = dir > 0 ? x0 - 0.04 : x0 + 0.55; box(layer, fabric, d0, z - w / 2 - 0.04, d0 + 1.54, z + w / 2 + 0.04, y + 0.46, y + 0.6, { round: 0.07 });
  box(layer, throwM, dir > 0 ? x0 - 0.06 : x1 - 0.5, z - w / 2 - 0.06, dir > 0 ? x0 + 0.5 : x1 + 0.06, z + w / 2 + 0.06, y + 0.5, y + 0.63, { round: 0.06 });
  const px = dir > 0 ? x1 - 0.5 : x0 + 0.08; for (const s of [-1, 1]) box(layer, linen, px, z + s * w * 0.24 - w * 0.2, px + 0.42, z + s * w * 0.24 + w * 0.2, y + 0.52, y + 0.72, { round: 0.1 });
  box(layer, fabric, hx, z - w / 2 - 0.35, hx + 0.1, z + w / 2 + 0.35, y + 0.1, y + 1.25, { round: 0.05 });
  for (const s of [-1, 1]) { const nz = z + s * (w / 2 + 0.35), nx = dir > 0 ? x1 - 0.45 : x0 + 0.05; box(layer, walnut, nx, nz - 0.2, nx + 0.4, nz + 0.2, y + 0.15, y + 0.5, { round: 0.02 }); cyl(layer, black, nx + 0.2, nz, y + 0.5, y + 0.72, 0.015); cyl(layer, glow, nx + 0.2, nz, y + 0.68, y + 0.88, 0.12, 0.08); }
  collide(x0 - 0.1, z - w / 2 - 0.1, x1 + 0.1, z + w / 2 + 0.1, y, y + 0.8);
  box(layer, throwM.rug ||= std(0xbcae96, 1), x0 - 0.5, z - w / 2 - 0.5, x1 - 0.5, z + w / 2 + 0.5, y + 0.002, y + 0.012);
  lamps.push([X((x0 + x1) / 2), y + 2.3, z]);
}
bed('gf', 9.75, H + 2.0, 0, 1.4, 1); bed('uf', 0.25, H + 2.0, FH, 1.4, -1); bed('uf', 9.75, H + 2.0, FH, 1.6, 1); bed('uf', 9.75, H + 12.75, FH, 2.0, 1);
function shelves(layer, x0, z0, x1, z1, y) { // vestidor
  box(layer, walnut, x0, z0, x1, z1, y + 1.95, y + 2.0); box(layer, walnut, x0, z0, x1, z1, y + 0.35, y + 0.4);
  const alongZ = z1 - z0 > x1 - x0, n = Math.floor((alongZ ? z1 - z0 : x1 - x0) / 0.11);
  box(layer, steel, alongZ ? (x0 + x1) / 2 - 0.01 : x0, alongZ ? z0 : (z0 + z1) / 2 - 0.01, alongZ ? (x0 + x1) / 2 + 0.01 : x1, alongZ ? z1 : (z0 + z1) / 2 + 0.01, y + 1.8, y + 1.82);
  const cols = [0x2b2f36, 0x8c7358, 0xd9d2c4, 0x4a5568, 0x6b2f2a, 0xefece6].map(c => shelves.m?.[c] || ((shelves.m ||= {})[c] = std(c, 0.95)));
  for (let i = 1; i < n; i++) { const u = (alongZ ? z0 : x0) + i * 0.11, len = 0.7 + (i * 37 % 5) * 0.08; alongZ ? box(layer, cols[i % 6], x0 + 0.04, u, x1 - 0.04, u + 0.06, y + 1.78 - len, y + 1.76, { round: 0.03 }) : box(layer, cols[i % 6], u, z0 + 0.04, u + 0.06, z1 - 0.04, y + 1.78 - len, y + 1.76, { round: 0.03 }); }
  collide(x0, z0, x1, z1, y, y + 2);
}
shelves('gf', 6.46, H + 4.6, 6.82, H + 5.8, 0); shelves('uf', 4.75, H + 0.25, 5.12, H + 1.7, FH); shelves('uf', 6.86, H + 4.4, 7.18, H + 6.1, FH); shelves('uf', 7.45, H + 7.7, 7.83, H + 10.3, FH);
function vanity(layer, x0, z0, x1, z1, y, mirror) {
  box(layer, walnut, x0, z0, x1, z1, y + 0.45, y + 0.82, { solid: true, round: 0.02 }); box(layer, marble, x0, z0, x1, z1, y + 0.82, y + 0.86);
  cyl(layer, ceramic, (x0 + x1) / 2, (z0 + z1) / 2, y + 0.86, y + 0.99, 0.15, 0.21); cyl(layer, black, (x0 + x1) / 2, (z0 + z1) / 2, y + 0.86, y + 1.18, 0.015);
  if (mirror) { box(layer, std.mirror ||= std(0xdfe8ea, 0.02, 1), ...mirror, y + 1.1, y + 2.0); }
}
function toilet(layer, x, z, y) { cyl(layer, ceramic, x, z, y, y + 0.36, 0.14, 0.2); cyl(layer, ceramic, x, z, y + 0.36, y + 0.42, 0.21, 0.21); box(layer, ceramic, x - 0.2, z + 0.14, x + 0.2, z + 0.32, y + 0.3, y + 0.8, { round: 0.05 }); collide(x - 0.22, z - 0.22, x + 0.22, z + 0.32, y, y + 0.8); }
function shower(layer, x0, z0, x1, z1, y) { box(layer, concrete, x0, z0, x1, z1, y + 0.001, y + 0.02); box(layer, glass, x0, z0, x1, z0 + 0.012, y + 0.02, y + 2.1); cyl(layer, steel, (x0 + x1) / 2, z1 - 0.15, y + 2.1, y + 2.13, 0.13); box(layer, black, x0, z0 - 0.01, x1, z0 + 0.02, y + 2.1, y + 2.13); }
// baño 4 (PB)
vanity('gf', 9.25, H + 4.7, 9.75, H + 5.4, 0, [9.77, H + 4.7, 9.79, H + 5.4]); toilet('gf', 8.55, H + 5.45, 0); 
// baños 2, 3 y suite (PA)
shower('uf', 3.5, H + 3.1, 5.1, H + 3.9, FH); vanity('uf', 4.55, H + 2.0, 5.1, H + 2.6, FH, [5.1, H + 2.0, 5.12, H + 2.6]); toilet('uf', 3.75, H + 2.45, FH);
shower('uf', 8.5, H + 5.3, 9.75, H + 6.1, FH); vanity('uf', 9.25, H + 4.6, 9.75, H + 5.15, FH, [9.77, H + 4.6, 9.79, H + 5.15]); toilet('uf', 8.75, H + 4.85, FH);
shower('uf', 8.0, H + 7.6, 9.75, H + 8.6, FH); vanity('uf', 9.2, H + 8.9, 9.75, H + 10.3, FH, [9.77, H + 8.9, 9.79, H + 10.3]); toilet('uf', 8.3, H + 9.0, FH);
// toilette y lavadero
toilet('gf', 7.15, H + 6.9, 0); vanity('gf', 6.5, H + 6.0, 6.95, H + 6.4, 0);
for (const x of [8.3, 9.05]) { box('gf', white, x, H + 6.0, x + 0.65, H + 6.6, 0, 0.85, { solid: true, round: 0.04 }); const g = new THREE.TorusGeometry(0.19, 0.035, 10, 28); g.translate(X(x + 0.33), 0.45, H + 6.62); push('gf', steel, g); }
// cocina: mesada, alacenas, isla
box('gf', dark, 9.15, H + 7.6, 9.8, H + 11.0, 0, 0.88, { solid: true }); box('gf', marble, 9.12, H + 7.6, 9.8, H + 11.0, 0.88, 0.92);
box('gf', marble, 9.78, H + 7.6, 9.8, H + 11.0, 0.92, 1.5); box('gf', dark, 9.42, H + 7.6, 9.8, H + 11.0, 1.5, 2.4, { round: 0.01 }); box('gf', glow, 9.5, H + 7.7, 9.55, H + 10.9, 1.48, 1.495);
for (let z = 8.15; z < 11; z += 0.55) box('gf', black, 9.13, H + z, 9.15, H + z + 0.015, 0.05, 0.86);
box('gf', screen, 9.2, H + 8.6, 9.7, H + 9.3, 0.92, 0.93); box('gf', steel, 9.18, H + 10.3, 9.8, H + 11.0, 0, 2.3, { solid: true, round: 0.03 });
box('gf', dark, 7.55, H + 8.3, 8.25, H + 10.3, 0, 0.88, { solid: true }); box('gf', marble, 7.3, H + 8.2, 8.35, H + 10.4, 0.88, 0.95, { round: 0.015 }); box('gf', marble, 7.3, H + 8.2, 8.35, H + 8.26, 0, 0.88);
for (const z of [8.8, 9.8]) { cyl('gf', black, 7.8, H + z, 2.0, 2.72, 0.005); cyl('gf', glow, 7.8, H + z, 1.85, 2.0, 0.14, 0.05); } lamps.push([X(7.8), 2.2, H + 9.3]);
// living: muro de mármol a doble altura, TV, hogar lineal y lámpara de aros
box('gf', marble, 0.2, H + 8.6, 0.26, H + 13.8, 0, 5.9); box('gf', screen, 0.26, H + 10.1, 0.3, H + 12.3, 1.15, 2.4);
box('gf', black, 0.24, H + 9.6, 0.34, H + 12.8, 0.45, 0.75); box('gf', std(0xff8a30, 1, 0, { emissive: 0xff5a10, emissiveIntensity: 1.2 }), 0.34, H + 10.0, 0.35, H + 12.4, 0.52, 0.64);
for (let z = 7.9; z < 8.55; z += 0.12) box('gf', walnut, 0.2, H + z, 0.28, H + z + 0.06, 0, 2.7);
box('gf', std(0xcfc3ad, 1), 1.0, H + 9.3, 4.6, H + 13.2, 0.002, 0.014);
for (const [r, y] of [[0.75, 4.5], [0.55, 4.05], [0.35, 3.65]]) { const g = new THREE.TorusGeometry(r, 0.022, 8, 60); g.rotateX(Math.PI / 2 + r * 0.25); g.translate(X(3), y, H + 11.3); push('gf', glow, g); }
cyl('gf', black, 3, H + 11.3, 4.5, 5.9, 0.006); lamps.push([X(3), 3.6, H + 11.3], [X(2), 2.4, H + 14]);
// cortinas
function curtain(layer, x0, x1, z, y0, h) { const g = new THREE.PlaneGeometry(x1 - x0, h, 40, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 42) * 0.045); g.computeVertexNormals(); g.translate(X((x0 + x1) / 2), y0 + h / 2, z); push(layer, curtain.m ||= std(0xe7ddc9, 1, 0, { side: THREE.DoubleSide }), g); }
curtain('gf', 0.3, 0.8, H + 14.65, 0, 5.8); curtain('gf', 5.6, 6.2, H + 14.65, 0, 2.7); curtain('uf', 6.0, 6.5, H + 14.65, FH, 2.65); curtain('uf', 9.3, 9.8, H + 14.65, FH, 2.65); curtain('uf', 0.3, 0.8, H + 0.35, FH, 2.65);
// gimnasio
box('uf', black, 0.45, H + 11.8, 1.25, H + 13.6, FH + 0.02, FH + 0.22, { round: 0.06 }); for (const x of [0.5, 1.2]) box('uf', steel, x - 0.02, H + 13.45, x + 0.02, H + 13.5, FH + 0.2, FH + 1.3); box('uf', screen, 0.55, H + 13.45, 1.15, H + 13.52, FH + 1.15, FH + 1.45, { round: 0.02 });
box('uf', leather, 1.8, H + 10.6, 2.2, H + 11.9, FH + 0.4, FH + 0.52, { round: 0.05 }); for (const z of [10.75, 11.75]) box('uf', black, 1.9, H + z - 0.04, 2.1, H + z + 0.04, FH, FH + 0.4);
for (let i = 0; i < 6; i++) for (const s of [-0.12, 0.12]) { const g = new THREE.CylinderGeometry(0.06 + i * 0.01, 0.06 + i * 0.01, 0.07, 18); g.rotateZ(Math.PI / 2); g.translate(X(0.35 + s), FH + 0.55, H + 9.8 + i * 0.26); push('uf', black, g); }
box('uf', steel, 0.2, H + 9.65, 0.55, H + 11.3, FH + 0.42, FH + 0.46); box('uf', std.mirror, 0.21, H + 11.6, 0.23, H + 14.4, FH + 0.2, FH + 2.3);
collide(0.4, H + 11.7, 1.3, H + 13.6, FH, FH + 1.5); collide(0.2, H + 9.6, 0.6, H + 11.3, FH, FH + 1);
// luces empotradas y de fachada
for (const floor of ['PB', 'PA']) for (const r of OPT.plantas[floor].ambientes) {
  if (['vacio', 'escalera', 'living'].includes(r.tipo)) continue;
  const y = floor === 'PB' ? 2.71 : 5.94, [a, b, c, d] = r.rect, layer = floor === 'PB' ? 'gf' : 'uf';
  for (let x = a + (c - a) / 4; x < c; x += (c - a) / 2) for (let z = b + (d - b) / 4; z < d; z += (d - b) / 2) cyl(layer, glow, x, z + HY, y - 0.005, y + 0.01, 0.055);
  lamps.push([X((a + c) / 2), y - 0.35, (b + d) / 2 + HY]);
}
for (const x of [0.6, 2.9, 6.9, 9.4]) { box('gf', glow, x - 0.05, HY - 0.06, x + 0.05, HY - 0.04, 0.08, 0.16); box('gf', glow, x - 0.04, HY - 0.08, x + 0.04, HY - 0.04, 2.25, 2.4); }

/* ---------- fusionar mallas ---------- */
for (const { layer, mat, list } of Object.values(batch)) {
  list.forEach(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); });
  const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = !mat.transparent && mat !== glow; mesh.receiveShadow = true; layers[layer].add(mesh);
}

/* ---------- muebles GLB (Poly Haven, CC0) ---------- */
self.createImageBitmap = undefined; // texturas de los GLB vía <img> (blob:), compatible con la página publicada
const gltf = new GLTFLoader(), cache = {};
const load = n => cache[n] ||= gltf.loadAsync(`assets/${n}.glb`).then(g => g.scene).catch(() => null);
const jobs = [];
/* size = medida horizontal mayor en metros; rot en radianes (0 = mira hacia el fondo) */
function place(layer, name, x, z, y, rot, size, solid = true) {
  jobs.push(load(name).then(src => {
    if (!src) return;
    const o = src.clone(true), b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3()), k = size / Math.max(sz.x, sz.z), c = b.getCenter(new THREE.Vector3());
    const g = new THREE.Group(); o.scale.multiplyScalar(k); o.position.set(-c.x * k, -b.min.y * k, -c.z * k); g.add(o); g.position.set(X(x), y, z); g.rotation.y = rot;
    o.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true;
      if (name === 'sofa_02' || name === 'sofa_03') { const n = m.material.normalMap; m.material = new THREE.MeshStandardMaterial({ color: 0xd9cdb6, roughness: 0.92, normalMap: n }); } } }); layers[layer].add(g);
    if (solid) { const w = new THREE.Box3().setFromObject(g); colliders.push({ x0: w.min.x, x1: w.max.x, z0: w.min.z, z1: w.max.z, y0: y, y1: w.max.y }); }
  }));
}
const PI = Math.PI, E = -PI / 2, W_ = PI / 2; // E: mira hacia +x del plano
place('gf', 'sofa_03', 3.9, H + 11.2, 0, -E, 2.6); place('gf', 'modern_coffee_table_01', 2.3, H + 11.2, 0, W_, 1.2);
place('gf', 'modern_arm_chair_01', 2.4, H + 9.4, 0, 0, 0.85); place('gf', 'modern_arm_chair_01', 2.4, H + 13.2, 0, PI, 0.85);
place('gf', 'dining_table', 8.2, H + 13.1, 0, W_, 2.0);
for (const z of [12.6, 13.6]) { place('gf', 'dining_chair_02', 7.45, H + z, 0, -E, 0.5, false); place('gf', 'dining_chair_02', 8.95, H + z, 0, E, 0.5, false); }
for (const z of [8.7, 9.35, 10.0]) place('gf', 'bar_chair_round_01', 7.05, H + z, 0, 0, 0.42, false);
for (const z of [22.9, 23.6, 24.3]) place('gf', 'bar_chair_round_01', 2.75, z, 0, 0, 0.42);
place('gf', 'sofa_02', 8.2, 23.5, 0, -E * -1, 2.4); place('gf', 'modern_coffee_table_01', 9.1, 23.5, 0, W_, 0.9);
place('gf', 'modern_arm_chair_01', 8.9, 21.8, 0, 0, 0.85); place('gf', 'modern_arm_chair_01', 8.9, 25.2, 0, PI, 0.85);
for (const z of [29.8, 31.8]) place('site', 'mid_century_lounge_chair', 2.6, z, 0.03, E, 1.0);
place('gf', 'metal_office_desk', 1.6, H + 1.5, 0, 0, 1.5); place('gf', 'dining_chair_02', 1.6, H + 0.8, 0, 0, 0.55);
place('gf', 'modern_wooden_cabinet', 1.6, H + 3.65, 0, PI, 1.6); place('gf', 'potted_plant_01', 0.55, H + 0.6, 0, 0, 0.6);
place('gf', 'potted_plant_02', 3.75, H + 0.6, 0, 0, 0.55); place('gf', 'potted_plant_04', 0.7, H + 14.3, 0, 0, 0.7); place('gf', 'potted_plant_01', 6.0, H + 14.3, 0, 0, 0.7);
place('gf', 'potted_plant_02', 2.0, HY - 0.6, 0, 0, 0.6); place('gf', 'potted_plant_02', 7.6, HY - 0.6, 0, 0, 0.6);
place('uf', 'modern_arm_chair_01', 6.5, H + 13.8, FH, PI * 0.75, 0.85); place('uf', 'potted_plant_04', 4.9, H + 7.95, FH, 0, 0.45);

/* ---------- luz ---------- */
const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.set(14, 24, -12); sun.target.position.set(0, 0, 18);
sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 28, bottom: -28, near: 1, far: 80 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
const hemi = new THREE.HemisphereLight(0xdfeaff, 0x8a7a66, 0.5); scene.add(sun, sun.target, hemi);
const pts = Array.from({ length: 6 }, () => { const l = new THREE.PointLight(0xffc98a, 0, 9, 1.6); scene.add(l); return l; });
const fallbackEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture, sky = {};
async function loadSky(k) { try { const t = await new RGBELoader().loadAsync(`assets/${k}.hdr`); t.mapping = THREE.EquirectangularReflectionMapping; sky[k] = { bg: t, env: pmrem.fromEquirectangular(t).texture }; } catch { sky[k] = null; } }
let night = false;
function setNight(v) {
  night = v; const s = sky[v ? 'night' : 'day'];
  scene.environment = s?.env || fallbackEnv; scene.background = s?.bg || new THREE.Color(v ? 0x0b1020 : 0x9fc3e8);
  scene.environmentIntensity = v ? 0.25 : 0.75; scene.backgroundIntensity = v ? 0.6 : 0.9;
  sun.intensity = v ? 0.15 : 2.4; sun.color.set(v ? 0x8fa8ff : 0xfff0dc); hemi.intensity = v ? 0.12 : 0.35;
  glow.emissiveIntensity = v ? 3 : 0.25; renderer.toneMappingExposure = v ? 1.05 : 0.95; water.material.emissiveIntensity = v ? 0.9 : 0.05;
  $('bNight').textContent = v ? 'Día' : 'Noche';
}

/* ---------- calidad ---------- */
const Q = [['baja', 1, 0], ['media', 1.5, 1024], ['alta', 2, 2048]]; let q = 1;
function setQuality(i) {
  q = i; const [n, pr, sh] = Q[i]; renderer.setPixelRatio(Math.min(devicePixelRatio, pr));
  sun.castShadow = sh > 0; if (sh) { sun.shadow.mapSize.set(sh, sh); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  $('bQual').textContent = 'Calidad: ' + n; resize();
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 76 : 62; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

/* ---------- jugador ---------- */
const EYE = 1.78, R = 0.22;
const me = { x: 0, z: -7, y: 0, yaw: PI, pitch: 0.08 };
let drone = false, view = 'all'; const orbit = { a: 0.6, e: 0.75, d: 34 };
function surfaces(x, z) { // alturas pisables en (x,z)
  const mx = 5 - x, ly = z - HY, out = [0];
  const inHouse = mx > 0 && mx < 10 && ly > 0 && ly < 15;
  const inHole = mx < 2.4 && ly > 4 && ly < 7.5;
  const vac = OPT.plantas.PA.ambientes.find(r => r.tipo === 'vacio').rect;
  const inVoid = mx > vac[0] && mx < vac[2] && ly > vac[1] && ly < vac[3];
  if (inHouse && !inHole && !inVoid) out.push(FH);
  if (mx > bc[0] && mx < bc[2] && ly > bc[1] && ly < bc[3]) out.push(FH);
  if (ly > 4.0 && ly < 5.85 && mx >= 1.05 && mx <= 3.29) out.push((3.29 - mx) / 2.24 * 9 * RISE);
  if (ly > 4.0 && ly < 7.5 && mx >= 0 && mx < 1.05) out.push(9 * RISE);
  if (ly >= 5.85 && ly < 7.5 && mx >= 1.05 && mx <= 3.29) out.push(9 * RISE + (mx - 1.05) / 2.24 * 8 * RISE);
  return out;
}
const groundAt = (x, z, y) => Math.max(...surfaces(x, z).filter(h => h <= y + 0.42), 0);
function blocked(x, z, y) { return colliders.some(c => !c.off && c.y1 > y + 0.35 && c.y0 < y + 1.8 && x > c.x0 - R && x < c.x1 + R && z > c.z0 - R && z < c.z1 + R); }
function step(dx, dz) {
  const n = Math.ceil(Math.hypot(dx, dz) / 0.08) || 1;
  for (let i = 0; i < n; i++) for (const [a, b] of [[dx / n, 0], [0, dz / n]]) {
    const x = THREE.MathUtils.clamp(me.x + a, -16, 16), z = THREE.MathUtils.clamp(me.z + b, -12.5, 39.7), g = groundAt(x, z, me.y);
    if (!blocked(x, z, Math.max(g, me.y - 0.1))) { me.x = x; me.z = z; }
  }
}
function go(mx, z, y, yaw) { drone = false; view = 'all'; Object.assign(me, { x: X(mx), z, y, yaw, pitch: 0 }); sync(); }
function sync() {
  $('bDrone').classList.toggle('on', drone); $('bDrone').textContent = drone ? 'Caminar' : 'Dron';
  $('bPB').classList.toggle('on', drone && view === 'gf'); $('bPA').classList.toggle('on', drone && view === 'uf');
  layers.uf.visible = !drone || view !== 'gf'; layers.roof.visible = !drone || view === 'all';
}
$('bDrone').onclick = () => { drone = !drone; view = 'all'; sync(); };
$('bPB').onclick = () => { if (drone) { view = view === 'gf' ? 'all' : 'gf'; sync(); } else go(4.9, HY + 5.5, 0, PI); };
$('bPA').onclick = () => { if (drone) { view = view === 'uf' ? 'all' : 'uf'; sync(); } else go(4.4, HY + 6.6, FH, PI); };
$('bQ').onclick = () => go(3.0, 25.4, 0, PI * 0.2);
$('bCalle').onclick = () => { go(5, -7, 0, PI); me.pitch = 0.08; };
$('bNight').onclick = () => setNight(!night);
$('bQual').onclick = () => setQuality((q + 1) % 3);
$('hide').onclick = () => { document.body.classList.toggle('clean'); document.documentElement.requestFullscreen?.().catch(() => {}); };

/* ---------- controles ---------- */
const joy = { id: null, x: 0, y: 0 }, look = { id: null }, keys = {};
const cv = renderer.domElement;
function joyMove(e) { const r = $('joy').getBoundingClientRect(); let x = (e.clientX - r.left - 58) / 45, y = (e.clientY - r.top - 58) / 45; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy.x = x; joy.y = y; $('knob').style.transform = `translate(${x * 34}px,${y * 34}px)`; }
cv.addEventListener('pointerdown', e => {
  const r = $('joy').getBoundingClientRect(); try { cv.setPointerCapture(e.pointerId); } catch {}
  if (joy.id === null && e.clientX < r.right + 40 && e.clientY > r.top - 40) { joy.id = e.pointerId; joyMove(e); }
  else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY });
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId === joy.id) joyMove(e);
  else if (e.pointerId === look.id) {
    const dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY;
    if (drone) { orbit.a -= dx * 0.006; orbit.e = THREE.MathUtils.clamp(orbit.e + dy * 0.005, 0.15, 1.5); }
    else { me.yaw += dx * 0.0055; me.pitch = THREE.MathUtils.clamp(me.pitch + dy * 0.004, -1.3, 1.3); }
  }
});
for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, e => { if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; $('knob').style.transform = ''; } if (e.pointerId === look.id) look.id = null; });
document.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => { keys[e.code] = 1; if (e.code === 'KeyE') interact(); }); addEventListener('keyup', e => keys[e.code] = 0);
let near = null;
function interact() { if (!near) return; near.target = near.target ? 0 : 1; if (near.target) near.col.off = true; }
$('act').onclick = interact;
function nearest() {
  let best = null, bd = 1.7;
  const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  for (const d of doors) {
    if (!d.label || Math.abs(d.center.y - 1.2 - me.y) > 1) continue;
    const dx = d.center.x - me.x, dz = d.center.z - me.z, l = Math.hypot(dx, dz), facing = (dx * fx + dz * fz) / (l || 1);
    const score = l - facing * 0.5; if (l < 2.2 && score < bd) { bd = score; best = d; }
  }
  return best;
}
function roomName() {
  const mx = 5 - me.x, ly = me.z - HY;
  if (mx < 0 || mx > 10) return 'Vereda';
  if (me.z < 0) return 'Calle'; if (ly < 0) return 'Acceso'; if (ly > 15) return me.y > 2 ? 'Balcón' : me.z < 26 ? 'Quincho' : 'Jardín y piscina';
  const r = OPT.plantas[me.y > 2 ? 'PA' : 'PB'].ambientes.find(r => mx >= r.rect[0] && mx <= r.rect[2] && ly >= r.rect[1] && ly <= r.rect[3]);
  return r ? r.nombre : '';
}

/* ---------- bucle ---------- */
const clock = new THREE.Clock(); let t = 0, slow = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05); t += dt;
  const fwd = -joy.y + (keys.KeyW || keys.ArrowUp || 0) - (keys.KeyS || keys.ArrowDown || 0), side = joy.x + (keys.KeyD || keys.ArrowRight || 0) - (keys.KeyA || keys.ArrowLeft || 0);
  if (drone) {
    orbit.d = THREE.MathUtils.clamp(orbit.d - fwd * dt * 18, 10, 60); orbit.a += side * dt;
    camera.position.set(Math.sin(orbit.a) * Math.cos(orbit.e) * orbit.d, Math.sin(orbit.e) * orbit.d, 17 - Math.cos(orbit.a) * Math.cos(orbit.e) * orbit.d); camera.lookAt(0, 1, 17);
  } else {
    const sp = 2.6 * dt, s = Math.sin(me.yaw), c = Math.cos(me.yaw);
    step((-s * fwd + c * side) * sp, (-c * fwd - s * side) * sp);
    const g = groundAt(me.x, me.z, me.y); me.y += g > me.y ? Math.min(g - me.y, dt * 4) : -Math.min(me.y - g, dt * 5);
    camera.position.set(me.x, me.y + EYE, me.z); camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  }
  for (const d of doors) {
    if (d.open === d.target) { if (!d.target) d.col.off = false; continue; }
    d.open = d.target > d.open ? Math.min(1, d.open + dt * 2) : Math.max(0, d.open - dt * 2);
    if (d.slide) d.mesh.position.x = d.baseX + (d.dir || 1) * d.dist * d.open; else d.grp.rotation.y = d.base + d.open * 1.65;
    if (!d.target && blocked(me.x, me.z, me.y)) d.col.off = true;
  }
  near = drone ? null : nearest();
  $('act').style.display = near ? 'block' : 'none'; if (near) $('act').textContent = (near.target ? 'Cerrar ' : 'Abrir ') + near.label;
  $('where').textContent = drone ? 'Arrastrá para girar · joystick: acercar' : roomName();
  waveTex.offset.set(t * 0.03, t * 0.021);
  if ((slow += dt) > 0.3) { slow = 0; // luces puntuales: las 6 más cercanas
    const p = camera.position, order = lamps.map(l => [Math.hypot(l[0] - p.x, (l[1] - p.y) * 2, l[2] - p.z), l]).sort((a, b) => a[0] - b[0]);
    pts.forEach((l, i) => { l.position.set(...order[i][1]); l.intensity = night ? 5 : 0.8; });
  }
  renderer.render(scene, camera);
}
await Promise.all([loadSky('day'), loadSky('night'), ...jobs]);
setNight(false); setQuality(1); sync(); renderer.setAnimationLoop(frame); $('load').remove();
window.sim = { me, go, doors, step, frame, setNight, groundAt, blocked, OPT, drone: v => { drone = v; sync(); }, orbit, view: v => { view = v; sync(); } };
