import { Reflector } from 'three/addons/objects/Reflector.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const M = await (await fetch('house-model.json')).json();
const OPT = M.opciones.B, HY = 6, FH = M.alturas.piso_a_piso, $ = id => document.getElementById(id);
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

/* ---------- sombras de contacto (oclusión aproximada) ---------- */
const aoTex = draw => { const c = document.createElement('canvas'); c.width = c.height = 128; draw(c.getContext('2d')); return new THREE.CanvasTexture(c); };
const aoMat = t => new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, depthWrite: false, alphaMap: t, polygonOffset: true, polygonOffsetFactor: -2 });
const blobM = aoMat(aoTex(g => { g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.filter = 'blur(14px)'; g.fillStyle = '#6a6a6a'; g.fillRect(28, 28, 72, 72); }));
const edgeM = aoMat(aoTex(g => { const r = g.createLinearGradient(0, 0, 0, 128); r.addColorStop(0, '#000'); r.addColorStop(1, '#555'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }));
function blob(layer, x0, z0, x1, z1, y) { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate(X((x0 + x1) / 2), y, (z0 + z1) / 2); push(layer, blobM, g); }
function edgeShade(layer, axis, c, u0, u1, y, side) { // franja oscura al pie del muro
  const w = 0.32, len = u1 - u0; if (len < 0.15) return; const g = new THREE.PlaneGeometry(len, w); g.rotateX(-Math.PI / 2);
  // el borde oscuro (parte baja de la textura) queda del lado del muro
  if (axis === 1) { if (side > 0) g.rotateY(Math.PI); g.translate(X((u0 + u1) / 2), y, c + side * w / 2); }
  else { g.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2); g.translate(X(c + side * w / 2), y, (u0 + u1) / 2); }
  push(layer, edgeM, g); }

/* ---------- muros a partir del modelo ---------- */
const EPS = 1e-6;
function walls(floor) {
  const fl = OPT[floor], rooms = fl.ambientes, layer = floor === 'PB' ? 'gf' : 'uf', y0 = floor === 'PB' ? 0 : FH, top = y0 + (floor === 'PB' ? FH : 2.95);
  const by = id => rooms.find(r => r.id === id);
  const open = new Set(fl.abiertos.flatMap(([a, b]) => [a + '|' + b, b + '|' + a]));
  const holes = []; // {axis,c,a,b,sill,head,kind}
  for (const [a, b] of fl.puertas) {
    const [p, q] = [by(a).rect, by(b).rect];
    const wide = a === 'living' && b === 'cocina';
    for (const axis of [0, 1]) for (const c of [p[axis], p[axis + 2]]) {
      if (Math.abs(c - (c === p[axis] ? q[axis + 2] : q[axis])) > EPS) continue;
      const o = 1 - axis, lo = Math.max(p[o], q[o]), hi = Math.min(p[o + 2], q[o + 2]);
      if (hi - lo < 0.5) continue;
      const w = Math.min(wide ? 2.4 : 0.8, hi - lo - 0.1), s = lo + (hi - lo - w) / 2;
      holes.push({ axis, c, a: s, b: s + w, sill: 0, head: wide ? 2.6 : 2.2, kind: wide ? 'slide' : 'door' });
    }
  }
  const facadeTypes = ['dormitorio', 'master', 'oficina', 'gimnasio', 'living', 'cocina', 'vacio'];
  for (const r of rooms) for (const [y, on] of [[0, r.rect[1] < EPS], [15, r.rect[3] > 15 - EPS]]) {
    if (!on || !facadeTypes.includes(r.tipo)) continue;
    const slide = (floor === 'PB' && y === 15) || (r.tipo === 'master');
    holes.push({ axis: 1, c: y, a: r.rect[0] + 0.3, b: r.rect[2] - 0.3, sill: slide ? 0 : r.tipo === 'cocina' ? 1.1 : r.tipo === 'vacio' ? 0.1 : 0.45, head: 2.55, kind: slide ? 'slide' : 'window' });
  }
  if (floor === 'PB') holes.push({ axis: 1, c: 0, a: 3.6, b: 4.8, sill: 0, head: 2.7, kind: 'main' });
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
          if (A.tipo === 'vacio' && B.tipo === 'vacio') continue;
          if (types.includes('vacio') && (types.includes('circulacion') || types.includes('escalera'))) { rail(layer, axis, c, s, e, y0); continue; }
        }
        let parts = [[s, e]];
        for (const h of holes.filter(h => h.axis === axis && Math.abs(h.c - c) < EPS)) {
          const a = Math.max(h.a, s), b = Math.min(h.b, e); if (b - a <= EPS) continue;
          parts = parts.flatMap(([u, v]) => [[u, Math.min(v, a)], [Math.max(u, b), v]].filter(([p, q]) => q - p > EPS));
          if (h.sill > 0) seg(a, b, y0, y0 + h.sill);
          seg(a, b, y0 + h.head, top);
          if (ext) clad(layer, c, a, b, y0 + h.head, top); if (ext && h.sill > 0) clad(layer, c, a, b, y0, y0 + h.sill);
        }
        for (const [u, v] of parts) { if (!ext || c < EPS) edgeShade(layer, axis, axis === 0 ? c + 0.062 * (ext ? 3 : 1) : c + HY + (ext ? 0.202 : 0.062), axis === 0 ? u + HY : u, axis === 0 ? v + HY : v, y0 + 0.004, 1); if (!ext || c > EPS) edgeShade(layer, axis, axis === 0 ? c - 0.062 * (ext ? 3 : 1) : c + HY - (ext ? 0.202 : 0.062), axis === 0 ? u + HY : u, axis === 0 ? v + HY : v, y0 + 0.004, -1); seg(u, v, y0, top); if (ext && axis === 1) clad(layer, c, u, v, y0, top); }
      }
    }
  }
  for (const h of holes) opening(layer, h, y0);
}
function clad(layer, c, a, b, y0, y1) { // revestimiento exterior de fachada
  if (c > EPS && c < 15 - EPS) return;
  const z0 = c < EPS ? HY - 0.04 : HY + 15, mat = c > 1 ? white : (b <= 3.45 || a >= 5) ? stone : marble;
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
    const d = leaf(layer, { x0: h.a + i * w + off, x1: h.a + (i + 1) * w + off, z: z + (i % 2 ? 0.04 : -0.04), along, y0, h: hh, mat: glass, slide: true, label: 'ventanal' });
    d.dir = i < n / 2 ? -1 : 1; d.dist = d.w * 0.92; d.fixed = n > 2 && (i === 0 || i === n - 1);
    if (d.fixed) d.label = null;
  }
}
walls('PB'); walls('PA');

/* ---------- losas, escalera, techo ---------- */
box('gf', tile, 0, HY, 10, HY + 15, -0.2, 0.001);
for (const r of OPT.PA.ambientes) {
  if (r.tipo === 'vacio' || r.tipo === 'escalera') continue;
  const [a, b, c, d] = r.rect;
  box('uf', white, a, b + HY, c, d + HY, 2.72, 2.96);
  box('uf', ['bano', 'bano_visitas', 'vestidor_no'].includes(r.tipo) ? tile : wood, a, b + HY, c, d + HY, 2.96, FH);
}
box('roof', white, 0, HY, 10, HY + 15, 5.95, 6.12); box('roof', concrete, 0.2, HY + 0.2, 9.8, HY + 14.8, 6.12, 6.13);
for (const [a, b, c, d] of [[0, 0, 10, 0.2], [0, 14.8, 10, 15], [0, 0.2, 0.2, 14.8], [9.8, 0.2, 10, 14.8]]) box('roof', white, a, b + HY, c, d + HY, 6.12, 6.55);
const RISE = FH / 17; // escalera en U: sube hacia el fondo por x 1,27-2,34 y vuelve por x 0,2-1,27
for (let k = 1; k <= 8; k++) {
  const z = HY + 9.66 + (k - 1) * 0.28; box('gf', walnut, 1.29, z, 2.34, z + 0.28, k * RISE - 0.06, k * RISE); box('gf', glow, 1.29, z, 2.34, z + 0.02, k * RISE - 0.075, k * RISE - 0.062);
  const u = HY + 11.9 - k * 0.28; box('gf', walnut, 0.2, u, 1.25, u + 0.28, (9 + k) * RISE - 0.06, Math.min(FH, (9 + k) * RISE));
}
box('gf', walnut, 0.2, HY + 11.9, 2.34, HY + 12.94, 9 * RISE - 0.1, 9 * RISE);
box('gf', black, 1.24, HY + 9.66, 1.3, HY + 11.9, 0, 1.0); collide(1.2, HY + 9.66, 1.34, HY + 11.9, 0, FH + 1);
collide(0.2, HY + 9.66, 1.2, HY + 11.0, 0, 0.6);
rail('uf', 1, 9.6, 1.25, 2.4, FH);
/* balcón de la suite */
const bc = OPT.balcon; box('uf', walnut, bc[0], HY + bc[1], bc[2], HY + bc[3], 2.88, FH + 0.005);
rail('uf', 1, bc[3] - 0.03, bc[0], bc[2], FH); rail('uf', 0, bc[0] + 0.03, bc[1], bc[3], FH); rail('uf', 0, bc[2] - 0.03, bc[1], bc[3], FH);

/* ---------- fachada ---------- */
for (let x = 3.45; x < 4.95; x += 0.16) box('uf', walnut, x, HY - 0.14, x + 0.07, HY - 0.04, 3.0, 5.95);
box('gf', black, 3.2, HY - 1.0, 5.2, HY, 2.85, 3.0); box('gf', glow, 3.3, HY - 0.95, 5.1, HY - 0.92, 2.835, 2.85);
box('roof', black, -0.0, HY - 0.3, 10, HY, 6.25, 6.55);
lamps.push([X(4.2), 2.6, HY - 0.6]);

/* ---------- terreno y barrio (aproximado) ---------- */
const P = [5.3, 27.2, 8.8, 35.2];
for (const [a, b, c, d] of [[0, 26, P[0], 40], [P[2], 26, 10, 40], [P[0], 26, P[2], P[1]], [P[0], P[3], P[2], 40]]) box('site', grass, a, b, c, d, -0.3, -0.02);
box('site', concrete, 0, 0, 10, HY, -0.3, -0.01); box('site', tile, 0, 21, 10, 26, -0.2, 0.001);
for (let y = 0.5; y < 5.5; y += 0.02 + 5) for (const x of [2.5, 4.95, 7.5]) box('site', white, x - 0.03, 0.5, x + 0.03, 5.5, -0.01, -0.006);
const s = [1.2, 27.7, 4.2, 33.2]; box('site', deck, s[0], s[1], s[2], s[3], -0.02, 0.03);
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
box('site', stone, 0, -0.1, 0.2, 0.15, 0, 2.2, { solid: true }); box('site', stone, 9.8, -0.1, 10, 0.15, 0, 2.2, { solid: true });
box('site', marble, 2.45, -0.1, 3.15, 0.15, 0, 2.2, { solid: true }); box('site', stone, 4.45, -0.1, 5.0, 0.15, 0, 2.2, { solid: true });
for (const [a, b, label, dir] of [[0.2, 2.45, 'portón', -1], [3.15, 4.45, 'puerta de calle', 1], [5.0, 9.8, 'portón', 1]]) {
  const d = leaf('site', { x0: a, x1: b, z: 0, along: 'x', y0: 0, h: 0.02, mat: black, slide: true, label, handle: false });
  for (let y = 0.15; y < 1.9; y += 0.19) { const m = new THREE.Mesh(new THREE.BoxGeometry(b - a, 0.045, 0.035), black); m.position.y = y; d.mesh.add(m); }
  d.col.y1 = 2; d.dir = dir; d.dist = b - a - 0.1;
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

/* ---------- interiores: piloto (living-comedor, cocina, master suite) ---------- */
const H = HY, PI = Math.PI;
const gltf = () => null;
function soft(layer, mat, x0, z0, x1, z1, y0, y1, r = 0.09) { box(layer, mat, x0, z0, x1, z1, y0, y1, { round: r }); }
function ring(layer, mat, x, z, y, r, tube, rx = PI / 2) { const g = new THREE.TorusGeometry(r, tube, 8, 48); g.rotateX(rx); g.translate(X(x), y, z); push(layer, mat, g); }
function lathe(layer, mat, x, z, y, pts, sx = 1, sz = 1) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 28); g.scale(sx, 1, sz); g.translate(X(x), y, z); push(layer, mat, g); }
const stoneTop = await pbr('marble', { scale: 2.2, color: 0xfaf6ee, rough: 0.2, flat: 0xe9e4da });
plaster.color.set(0xfff0da);
const plasterDark = std(0x3a342e, 0.85), brass = std(0xc2a268, 0.3, 0.95), rugM = std(0xcbbda4, 1, 0, { normalMap: fabric.normalMap }),
  cushion = std(0xd8ccb5, 0.95, 0, { normalMap: fabric.normalMap, normalScale: new THREE.Vector2(1.4, 1.4) }), cushion2 = std(0x8d7a60, 0.95, 0, { normalMap: fabric.normalMap });
function vase(layer, x, z, y, s = 1, mat = ceramic) { lathe(layer, mat, x, z, y, [[0.001, 0], [0.07 * s, 0], [0.11 * s, 0.09 * s], [0.09 * s, 0.2 * s], [0.035 * s, 0.27 * s], [0.045 * s, 0.31 * s]]); }
function books(layer, x, z0, z1, y, depth = 0.2) { const c = [0x2b2f36, 0x8c7358, 0xd9d2c4, 0x5b3a2a, 0x243d35].map(k => books.m?.[k] || ((books.m ||= {})[k] = std(k, 0.8)));
  let z = z0, i = 0; while (z < z1) { const w = 0.025 + (i * 7 % 5) * 0.007, h = 0.19 + (i * 13 % 7) * 0.012; box(layer, c[i % 5], x, z, x + depth, z + w * 0.9, y, y + h); z += w; i++; } }
function art(layer, x0, z0, x1, z1, y0, y1) { box(layer, black, x0, z0, x1, z1, y0, y1);
  if (!art.m) { const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#e7ddca'; g.fillRect(0, 0, 512, 320);
    for (const [col, x, y, r] of [['#b08a5a', 170, 190, 120], ['#3b3a36', 330, 120, 80], ['#cdb58c', 360, 230, 90]]) { g.fillStyle = col; g.globalAlpha = 0.85; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.globalAlpha = 1; g.strokeStyle = '#2b2a27'; g.lineWidth = 3; g.beginPath(); g.moveTo(40, 260); g.bezierCurveTo(160, 80, 300, 330, 480, 60); g.stroke();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; art.m = std(0xffffff, 0.9, 0, { map: t }); }
  const alongX = x1 - x0 > z1 - z0, w = alongX ? x1 - x0 - 0.1 : z1 - z0 - 0.1, h = y1 - y0 - 0.1;
  for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(w, h); g.rotateY(alongX ? (s > 0 ? 0 : PI) : s * PI / 2);
    g.translate(X((x0 + x1) / 2) + (alongX ? 0 : s * ((x1 - x0) / 2 + 0.002)), (y0 + y1) / 2, (z0 + z1) / 2 + (alongX ? s * ((z1 - z0) / 2 + 0.002) : 0)); push(layer, art.m, g); } }
function curtain(layer, x0, x1, z, y0, h) { const g = new THREE.PlaneGeometry(x1 - x0, h, 48, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 40) * 0.05); g.computeVertexNormals(); g.translate(X((x0 + x1) / 2), y0 + h / 2, z); push(layer, curtain.m ||= std(0xe9dfcb, 1, 0, { side: THREE.DoubleSide, normalMap: fabric.normalMap }), g); }
function downlight(layer, x, z, y) { cyl(layer, glow, x, z, y - 0.006, y + 0.008, 0.045); ring(layer, black, x, z, y - 0.004, 0.055, 0.008); }
function toilet(layer, x, z, y, bidet) { // contra el muro x = 10; z = eje del artefacto
  lathe(layer, ceramic, x, z, y, [[0.001, 0], [0.13, 0], [0.12, 0.12], [0.19, 0.3], [0.2, 0.4], [0.16, 0.41], [0.12, 0.35], [0.001, 0.33]], 1.3, 0.92);
  if (bidet) { cyl(layer, steel, x + 0.2, z, y + 0.4, y + 0.52, 0.018); box(layer, steel, x + 0.1, z - 0.012, x + 0.2, z + 0.012, y + 0.5, y + 0.525); ball(layer, steel, x + 0.2, z - 0.09, y + 0.43, 0.022); ball(layer, steel, x + 0.2, z + 0.09, y + 0.43, 0.022); }
  else { soft(layer, ceramic, x + 0.22, z - 0.2, x + 0.4, z + 0.2, y + 0.3, y + 0.82, 0.05); box(layer, steel, x + 0.27, z - 0.04, x + 0.34, z + 0.04, y + 0.82, y + 0.832); }
  collide(x - 0.25, z - 0.2, x + 0.42, z + 0.2, y, y + 0.8); }
function shower(layer, x0, z0, x1, z1, y, glassZ) { box(layer, concrete, x0, z0, x1, z1, y + 0.001, y + 0.015); box(layer, glass, x0, glassZ - 0.006, x0 + (x1 - x0) * 0.55, glassZ + 0.006, y + 0.015, y + 2.15);
  box(layer, black, x0, glassZ - 0.012, x0 + (x1 - x0) * 0.55, glassZ + 0.012, y + 2.15, y + 2.17); collide(x0, glassZ - 0.03, x0 + (x1 - x0) * 0.55, glassZ + 0.03, y, y + 2.1);
  cyl(layer, brass, (x0 + x1) / 2, (z0 + z1) / 2, y + 2.2, y + 2.23, 0.16); box(layer, brass, (x0 + x1) / 2 - 0.012, z0 + 0.05, (x0 + x1) / 2 + 0.012, (z0 + z1) / 2, y + 2.23, y + 2.25);
  box(layer, plasterDark, x0 + 0.3, z0, x1 - 0.3, z0 + 0.03, y + 1.05, y + 1.4); vase(layer, (x0 + x1) / 2, z0 + 0.09, y + 1.05, 0.6); }
function vanity(layer, x0, z0, x1, z1, y, bowls) { // contra x = 10
  soft(layer, walnut, x0, z0, x1, z1, y + 0.4, y + 0.82, 0.015); box(layer, stoneTop, x0 - 0.02, z0, x1, z1, y + 0.82, y + 0.87); box(layer, glow, x0 + 0.03, z0 + 0.05, x0 + 0.05, z1 - 0.05, y + 0.385, y + 0.398);
  for (let i = 0; i < bowls; i++) { const z = z0 + (z1 - z0) * (i + 0.5) / bowls; lathe(layer, ceramic, (x0 + x1) / 2 - 0.02, z, y + 0.87, [[0.001, 0], [0.12, 0], [0.2, 0.13], [0.18, 0.13], [0.11, 0.025], [0.001, 0.02]]);
    cyl(layer, brass, x1 - 0.07, z, y + 0.87, y + 1.17, 0.016); box(layer, brass, x1 - 0.2, z - 0.012, x1 - 0.07, z + 0.012, y + 1.15, y + 1.175); }
  mirrorPlane(layer, z1 - z0 - 0.1, 1.03, x1 - 0.016, y + 1.635, (z0 + z1) / 2, Math.PI / 2); box(layer, glow, x1 - 0.022, z0 + 0.03, x1 - 0.012, z0 + 0.05, y + 1.12, y + 2.15); box(layer, glow, x1 - 0.022, z1 - 0.05, x1 - 0.012, z1 - 0.03, y + 1.12, y + 2.15);
  collide(x0 - 0.02, z0, x1, z1, y, y + 1); }
function mirrorPlane(layer, w, h, x, y, z, ry) { const m = new Reflector(new THREE.PlaneGeometry(w, h), { textureWidth: 384, textureHeight: 768, color: 0xbfc0c2 }); m.position.set(X(x), y, z); m.rotation.y = ry; layers[layer].add(m); }
function closet(layer, x0, z0, x1, z1, y) { // frente abierto hacia -x, iluminado
  box(layer, walnut, x1 - 0.03, z0, x1, z1, y, y + 2.55); const n = Math.round((z1 - z0) / 0.85), w = (z1 - z0) / n;
  const cols = [0x2b2f36, 0x8c7358, 0xd9d2c4, 0x45505f, 0x5f2f2a, 0xefece6].map(c => closet.m?.[c] || ((closet.m ||= {})[c] = std(c, 0.95)));
  for (let i = 0; i <= n; i++) box(layer, walnut, x0, z0 + i * w - 0.012, x1, z0 + i * w + 0.012, y, y + 2.55);
  for (let i = 0; i < n; i++) { const a = z0 + i * w + 0.02, b = a + w - 0.04; for (const h of [0.32, 2.1]) { box(layer, walnut, x0, a, x1, b, y + h, y + h + 0.025); box(layer, glow, x0 + 0.02, a, x0 + 0.035, b, y + h - 0.008, y + h); }
    if (i % 3 === 2) { for (const h of [0.75, 1.15, 1.55]) { box(layer, walnut, x0, a, x1, b, y + h, y + h + 0.025); for (let k = 0; k < 3; k++) soft(layer, cols[(i + k + Math.round(h * 4)) % 6], x0 + 0.08, a + 0.05 + k * (w - 0.14) / 3, x1 - 0.08, a + 0.03 + (k + 1) * (w - 0.14) / 3, y + h + 0.025, y + h + 0.18, 0.03); } }
    else { box(layer, brass, (x0 + x1) / 2 - 0.008, a, (x0 + x1) / 2 + 0.008, b, y + 1.95, y + 1.965); for (let u = a + 0.05, k = 0; u < b - 0.05; u += 0.09, k++) { const len = 0.75 + (k * 37 % 5) * 0.11; soft(layer, cols[(i + k) % 6], x0 + 0.07, u, x1 - 0.06, u + 0.045, y + 1.93 - len, y + 1.92, 0.02); } }
    for (let k = 0; k < 2; k++) soft(layer, leather, x0 + 0.1, a + 0.1 + k * 0.34, x1 - 0.12, a + 0.36 + k * 0.34, y + 0.02, y + 0.14, 0.04); }
  box(layer, walnut, x0, z0, x1, z1, y + 2.55, y + 2.7); collide(x0, z0, x1, z1, y, y + 2.6); }
function bed(layer, x1, z, y, w) { // cabecera contra x1 (muro hacia +x)
  const x0 = x1 - 2.1; box(layer, walnut, x0 + 0.06, z - w / 2, x1 - 0.1, z + w / 2, y + 0.02, y + 0.14); soft(layer, cushion2, x0 - 0.04, z - w / 2 - 0.07, x1, z + w / 2 + 0.07, y + 0.12, y + 0.34, 0.06);
  soft(layer, linen, x0 + 0.02, z - w / 2, x1 - 0.06, z + w / 2, y + 0.3, y + 0.56, 0.11); soft(layer, cushion, x0, z - w / 2 - 0.03, x1 - 0.62, z + w / 2 + 0.03, y + 0.47, y + 0.62, 0.075);
  soft(layer, linen, x1 - 0.72, z - w / 2 - 0.02, x1 - 0.55, z + w / 2 + 0.02, y + 0.55, y + 0.65, 0.045); soft(layer, throwM, x0 - 0.05, z - w / 2 - 0.05, x0 + 0.55, z + w / 2 + 0.05, y + 0.53, y + 0.65, 0.05);
  for (const s of [-1, 1]) { soft(layer, linen, x1 - 0.48, z + s * w * 0.25 - w * 0.22, x1 - 0.12, z + s * w * 0.25 + w * 0.22, y + 0.54, y + 0.82, 0.13); soft(layer, cushion2, x1 - 0.66, z + s * w * 0.2 - 0.24, x1 - 0.5, z + s * w * 0.2 + 0.24, y + 0.55, y + 0.87, 0.07); }
  collide(x0 - 0.05, z - w / 2 - 0.07, x1, z + w / 2 + 0.07, y, y + 0.9); blob(layer, x0 - 0.3, z - w / 2 - 0.35, x1 + 0.1, z + w / 2 + 0.35, y + 0.016); }
function night_table(layer, x1, z, y) { soft(layer, walnut, x1 - 0.5, z - 0.3, x1 - 0.02, z + 0.3, y + 0.18, y + 0.5, 0.015); box(layer, brass, x1 - 0.51, z - 0.12, x1 - 0.5, z + 0.12, y + 0.37, y + 0.385);
  cyl(layer, brass, x1 - 0.25, z, y + 0.5, y + 0.78, 0.012); cyl(layer, brass, x1 - 0.25, z, y + 0.5, y + 0.52, 0.09); cyl(layer, glow, x1 - 0.25, z, y + 0.76, y + 0.98, 0.14, 0.095); books(layer, x1 - 0.45, z + 0.12, z + 0.22, y + 0.5, 0.14); collide(x1 - 0.5, z - 0.3, x1, z + 0.3, y, y + 0.6); }

/* ===== LIVING-COMEDOR ===== */
// muro de TV en mármol, mueble bajo flotante y hogar lineal
box('gf', stoneTop, 0.2, H + 6.55, 0.27, H + 9.45, 0, 2.72); soft('gf', walnut, 0.27, H + 6.8, 0.68, H + 9.2, 0.22, 0.5, 0.015); box('gf', glow, 0.3, H + 6.85, 0.32, H + 9.15, 0.205, 0.218);
box('gf', black, 0.27, H + 7.05, 0.31, H + 8.95, 0.85, 1.93); box('gf', screen, 0.31, H + 7.07, 0.315, H + 8.93, 0.87, 1.91); vase('gf', 0.47, H + 6.98, 0.5, 1.2, leather); books('gf', 0.34, H + 8.7, H + 9.05, 0.5);
collide(0.2, H + 6.8, 0.68, H + 9.2, 0, 0.6);
// sofá de 3 cuerpos; deja paso libre por detrás (lado ingreso) hacia la escalera
soft('gf', cushion, 2.95, H + 7.3, 4.0, H + 9.3, 0.12, 0.42, 0.07); for (let i = 0; i < 3; i++) { const z = H + 7.47 + i * 0.56; soft('gf', cushion, 2.97, z, 3.78, z + 0.54, 0.38, 0.54, 0.075); soft('gf', cushion, 3.68, z, 3.98, z + 0.54, 0.5, 0.92, 0.13); }
soft('gf', cushion, 2.95, H + 9.13, 4.0, H + 9.32, 0.3, 0.68, 0.09); soft('gf', cushion, 2.95, H + 7.28, 4.0, H + 7.47, 0.3, 0.68, 0.09);
for (const [z, m] of [[7.67, cushion2], [8.92, throwM]]) soft('gf', m, 3.55, H + z - 0.18, 3.71, H + z + 0.18, 0.54, 0.9, 0.08);
for (const x of [3.05, 3.9]) for (const z of [7.4, 9.2]) cyl('gf', brass, x, H + z, 0, 0.13, 0.022);
collide(2.95, H + 7.28, 4.0, H + 9.32, 0, 0.9); blob('gf', 2.75, H + 7.1, 4.25, H + 9.5, 0.018);
box('gf', rugM, 0.95, H + 6.75, 3.6, H + 9.4, 0.002, 0.014);
// mesa ratona en mármol y bronce (deja 1,2 m de paso frente al mueble de TV)
cyl('gf', stoneTop, 2.3, H + 8.2, 0.33, 0.37, 0.38); cyl('gf', brass, 2.3, H + 8.2, 0.02, 0.33, 0.1, 0.17);
books('gf', 2.15, H + 8.12, H + 8.32, 0.37, 0.22); vase('gf', 2.42, H + 8.05, 0.37, 0.8); collide(1.93, H + 7.83, 2.67, H + 8.57, 0, 0.45); blob('gf', 1.8, H + 7.7, 2.8, H + 8.7, 0.017);
// comedor para 10
{ const cx = 4.0, z0 = H + 11.25, z1 = H + 13.95;
  soft('gf', walnut, cx - 0.55, z0, cx + 0.55, z1, 0.72, 0.77, 0.022); for (const z of [z0 + 0.55, z1 - 0.55]) soft('gf', stoneTop, cx - 0.22, z - 0.16, cx + 0.22, z + 0.16, 0, 0.72, 0.05);
  collide(cx - 0.55, z0, cx + 0.55, z1, 0, 0.8); blob('gf', cx - 1.2, z0 - 0.6, cx + 1.2, z1 + 0.6, 0.006);
  const chair = (x, z, dx, dz) => { soft('gf', cushion, x - 0.23, z - 0.23, x + 0.23, z + 0.23, 0.42, 0.5, 0.035); soft('gf', cushion, x + dx * 0.23 - (dx ? 0.04 : 0.22), z + dz * 0.23 - (dz ? 0.04 : 0.22), x + dx * 0.23 + (dx ? 0.04 : 0.22), z + dz * 0.23 + (dz ? 0.04 : 0.22), 0.52, 0.9, 0.035);
    for (const a of [-0.19, 0.19]) for (const b of [-0.19, 0.19]) cyl('gf', black, x + a, z + b, 0, 0.43, 0.012, 0.018); };
  for (let i = 0; i < 4; i++) { const z = z0 + 0.38 + i * 0.65; chair(cx - 0.72, z, -1, 0); chair(cx + 0.72, z, 1, 0); }
  chair(cx, z0 - 0.2, 0, -1); chair(cx, z1 + 0.2, 0, 1);
  for (const z of [z0 + 0.8, z1 - 0.8]) { vase('gf', cx, z, 0.77, 1.1, brass); } cyl('gf', black, cx, (z0 + z1) / 2, 0.77, 0.8, 0.22);
  for (const [r, y, dz] of [[0.62, 4.3, -0.2], [0.45, 3.75, 0.45], [0.32, 3.3, -0.5]]) { ring('gf', brass, 3.55, (z0 + z1) / 2 + dz, y + 0.02, r, 0.028); ring('gf', glow, 3.55, (z0 + z1) / 2 + dz, y - 0.008, r, 0.016); cyl('gf', black, 3.55, (z0 + z1) / 2 + dz, y, 5.9, 0.004); }
  lamps.push([X(3.6), 3.0, (z0 + z1) / 2]); }
// muro de piedra a doble altura sobre la caja de la escalera
box('gf', stone, 2.46, H + 9.6, 2.52, H + 13.0, 0, 2.99); box('gf', glow, 2.525, H + 9.7, 2.535, H + 12.9, 0.04, 0.055); art('gf', 2.52, H + 10.5, 2.56, H + 12.1, 1.15, 2.2);
// cortinas de piso a techo y rincón verde
curtain('gf', 0.25, 0.85, H + 14.66, 0, 2.7); curtain('gf', 5.6, 6.2, H + 14.66, 0, 2.7); curtain('gf', 2.5, 2.95, H + 14.66, 0, 5.75);
soft('gf', walnut, 0.2, H + 13.2, 0.6, H + 14.4, 0, 0.8, 0.02); vase('gf', 0.4, H + 13.45, 0.8, 1.3, brass); books('gf', 0.25, H + 13.8, H + 14.1, 0.8); art('gf', 0.2, H + 13.2, 0.23, H + 14.4, 1.2, 2.1); collide(0.2, H + 13.2, 0.6, H + 14.4, 0, 0.9);
for (const [x, z] of [[0.9, 7.0], [0.9, 9.0], [3.3, 7.0], [3.3, 9.0], [5.2, 7.6], [1.2, 14]]) downlight('gf', x, H + z, 2.71);
for (const x of [3.0, 4.2]) for (const z of [9.9, 14.5]) downlight('gf', x, H + z, 5.93);
box('gf', glow, 0.3, H + 6.5, 4.9, H + 6.53, 2.66, 2.69); lamps.push([X(1.7), 2.4, H + 8], [X(4.8), 2.3, H + 9.5]);

/* ===== COCINA INDEPENDIENTE ===== */
const lacq = std(0x2a2825, 0.35, 0.1);
// columna de torres: despensa, horno, microondas y heladera
for (const [a, b] of [[6.4, 7.05], [7.05, 7.75], [7.75, 8.75], [8.75, 9.8]]) soft('gf', a === 7.75 ? steel : lacq, a + 0.006, H + 8.47, b - 0.006, H + 9.1, 0.08, 2.68, 0.008);
box('gf', black, 6.4, H + 8.47, 9.8, H + 9.05, 0, 0.08); box('gf', black, 7.09, H + 9.1, 7.71, H + 9.115, 0.85, 1.43); box('gf', screen, 7.13, H + 9.115, 7.67, H + 9.12, 0.9, 1.3); box('gf', steel, 7.15, H + 9.12, 7.65, H + 9.145, 1.34, 1.36);
box('gf', black, 7.09, H + 9.1, 7.71, H + 9.115, 1.5, 1.9); box('gf', screen, 7.13, H + 9.115, 7.55, H + 9.12, 1.54, 1.86);
box('gf', black, 8.245, H + 9.1, 8.255, H + 9.105, 0.08, 2.68); for (const x of [8.18, 8.32]) box('gf', black, x - 0.012, H + 9.1, x + 0.012, H + 9.14, 0.9, 1.6);
for (const x of [6.98, 8.82, 9.72]) box('gf', brass, x - 0.008, H + 9.1, x + 0.008, H + 9.125, 0.9, 1.5);
collide(6.4, H + 8.45, 9.8, H + 9.12, 0, 2.7);
// mesada con bacha, anafe, lavavajillas, alacenas y campana
box('gf', black, 9.25, H + 9.12, 9.8, H + 14.3, 0, 0.1); for (let z = 9.12; z < 14.29; z += 0.648) soft('gf', lacq, 9.2, H + z + 0.004, 9.8, H + z + 0.644, 0.1, 0.87, 0.006);
for (let z = 9.2; z < 14.2; z += 0.648) box('gf', brass, 9.185, H + z + 0.12, 9.2, H + z + 0.5, 0.79, 0.805);
box('gf', stoneTop, 9.16, H + 9.12, 9.8, H + 14.32, 0.87, 0.91); box('gf', stoneTop, 9.78, H + 9.12, 9.8, H + 14.32, 0.91, 1.5); collide(9.16, H + 9.12, 9.8, H + 14.32, 0, 1);
box('gf', screen, 9.25, H + 10.2, 9.72, H + 11.0, 0.91, 0.916); for (const [a, b] of [[10.4, 9.37], [10.8, 9.37], [10.4, 9.58], [10.8, 9.58]]) ring('gf', steel, b, H + a, 0.917, 0.075, 0.004);
box('gf', steel, 9.3, H + 12.4, 9.68, H + 13.1, 0.91, 0.918); box('gf', dark, 9.33, H + 12.43, 9.65, H + 13.07, 0.918, 0.92); cyl('gf', brass, 9.72, H + 12.75, 0.91, 1.3, 0.017); ring('gf', brass, 9.64, H + 12.75, 1.3, 0.08, 0.014, 0);
for (const [a, b] of [[9.12, 10.15], [11.05, 12.7], [12.7, 14.3]]) soft('gf', walnut, 9.45, H + a + 0.004, 9.8, H + b - 0.004, 1.5, 2.68, 0.008);
soft('gf', black, 9.4, H + 10.15, 9.8, H + 11.05, 1.6, 1.72, 0.015); box('gf', black, 9.55, H + 10.4, 9.8, H + 10.8, 1.72, 2.68); box('gf', glow, 9.52, H + 9.2, 9.56, H + 14.2, 1.485, 1.498);
vase('gf', 9.55, H + 11.6, 0.91, 1.2, leather); soft('gf', walnut, 9.6, H + 11.85, 9.72, H + 12.2, 0.91, 1.3, 0.02); for (let i = 0; i < 3; i++) cyl('gf', ceramic, 9.55, H + 13.45 + i * 0.16, 0.91, 1.08 + i * 0.03, 0.055);
// isla con cascada de mármol, 4 banquetas y colgantes
box('gf', lacq, 7.55, H + 10.15, 8.2, H + 12.75, 0, 0.88); soft('gf', stoneTop, 7.22, H + 10.05, 8.3, H + 12.85, 0.88, 0.94, 0.008);
for (const [a, b] of [[10.05, 10.11], [12.79, 12.85]]) box('gf', stoneTop, 7.22, H + a, 8.3, H + b, 0, 0.88); box('gf', glow, 7.53, H + 10.2, 7.545, H + 12.7, 0.05, 0.065);
collide(7.22, H + 10.05, 8.3, H + 12.85, 0, 1); blob('gf', 6.95, H + 9.8, 8.55, H + 13.1, 0.006);
for (let i = 0; i < 4; i++) { const z = H + 10.45 + i * 0.63, x = 7.0; soft('gf', leather, x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.62, 0.71, 0.04); soft('gf', leather, x - 0.21, z - 0.19, x - 0.15, z + 0.19, 0.72, 0.98, 0.028); cyl('gf', black, x, z, 0.02, 0.62, 0.028); cyl('gf', black, x, z, 0, 0.03, 0.19); ring('gf', brass, x, z, 0.24, 0.14, 0.012); }
for (const z of [10.75, 11.45, 12.15]) { cyl('gf', black, 7.77, H + z, 2.05, 2.72, 0.004); lathe('gf', brass, 7.77, H + z, 1.82, [[0.14, 0], [0.12, 0.1], [0.06, 0.2], [0.02, 0.23]]); ball('gf', glow, 7.77, H + z, 1.86, 0.055); }
vase('gf', 7.8, H + 10.45, 0.94, 1); cyl('gf', walnut, 7.75, H + 11.9, 0.94, 0.97, 0.2); for (let i = 0; i < 5; i++) ball('gf', std.fruit ||= std(0xc8802a, 0.5), 7.75 + Math.cos(i * 1.3) * 0.09, H + 11.9 + Math.sin(i * 1.3) * 0.09, 1.01, 0.045);
for (const z of [9.6, 11.5, 13.6]) for (const x of [6.9, 8.9]) downlight('gf', x, H + z, 2.71);
lamps.push([X(7.8), 1.9, H + 11.45], [X(8), 2.4, H + 13.6]);

/* ===== MASTER SUITE ===== */
box('uf', walnut, 9.73, H + 10.6, 9.8, H + 14.2, FH, FH + 2.68); for (let z = 10.62; z < 14.18; z += 0.11) box('uf', walnut, 9.7, H + z, 9.73, H + z + 0.055, FH, FH + 2.68);
soft('uf', cushion, 9.58, H + 11.05, 9.72, H + 13.75, FH + 0.55, FH + 1.35, 0.06); box('uf', glow, 9.66, H + 10.65, 9.68, H + 14.15, FH + 2.6, FH + 2.63);
bed('uf', 9.6, H + 12.4, FH, 2.0); night_table('uf', 9.7, H + 10.9, FH); night_table('uf', 9.7, H + 13.9, FH);
box('uf', rugM, 6.55, H + 10.75, 9.2, H + 14.05, FH + 0.002, FH + 0.015);
soft('uf', cushion2, 6.85, H + 11.75, 7.3, H + 13.05, FH + 0.18, FH + 0.46, 0.08); for (const z of [11.85, 12.95]) cyl('uf', brass, 7.07, H + z, FH, FH + 0.18, 0.02); collide(6.85, H + 11.75, 7.3, H + 13.05, FH, FH + 0.5);
// TV y mueble bajo
box('uf', stoneTop, 4.66, H + 11.0, 4.7, H + 13.8, FH, FH + 2.68); soft('uf', walnut, 4.7, H + 11.1, 5.1, H + 13.7, FH + 0.25, FH + 0.55, 0.015); box('uf', black, 4.7, H + 11.45, 4.74, H + 13.35, FH + 0.85, FH + 1.93); box('uf', screen, 4.74, H + 11.47, 4.745, H + 13.33, FH + 0.87, FH + 1.91);
vase('uf', 4.9, H + 11.3, FH + 0.55, 1.1, brass); books('uf', 4.75, H + 13.3, H + 13.6, FH + 0.55); collide(4.66, H + 11.0, 5.1, H + 13.8, FH, FH + 1);
// sillón de lectura, lámpara de pie y cortinas
soft('uf', cushion, 5.2, H + 13.85, 6.0, H + 14.45, FH + 0.18, FH + 0.44, 0.12); soft('uf', cushion, 5.1, H + 13.8, 5.3, H + 14.5, FH + 0.35, FH + 0.95, 0.09); soft('uf', cushion, 5.2, H + 13.75, 6.0, H + 13.92, FH + 0.35, FH + 0.66, 0.08); soft('uf', cushion, 5.2, H + 14.38, 6.0, H + 14.55, FH + 0.35, FH + 0.66, 0.08);
collide(5.1, H + 13.75, 6.0, H + 14.55, FH, FH + 0.9); cyl('uf', black, 6.25, H + 14.45, FH, FH + 1.5, 0.012); cyl('uf', black, 6.25, H + 14.45, FH, FH + 0.02, 0.14); cyl('uf', glow, 6.25, H + 14.45, FH + 1.45, FH + 1.7, 0.18, 0.12);
curtain('uf', 4.68, 5.35, H + 14.68, FH, 2.68); curtain('uf', 9.05, 9.75, H + 14.68, FH, 2.68); art('uf', 5.0, H + 9.87, 6.0, H + 9.9, FH + 1.0, FH + 2.0);
box('uf', glow, 4.75, H + 14.62, 9.7, H + 14.65, FH + 2.66, FH + 2.69); box('uf', glow, 4.75, H + 9.9, 9.7, H + 9.93, FH + 2.66, FH + 2.69);
for (const x of [5.6, 8.2]) for (const z of [10.6, 14.2]) downlight('uf', x, H + z, 5.94);
lamps.push([X(8.6), 4.6, H + 12.4], [X(5.6), 5.2, H + 12.4]);
// vestidor: placares abiertos iluminados, banco y espejo de cuerpo entero
closet('uf', 7.3, H + 3.3, 7.79, H + 8.9, FH); soft('uf', leather, 6.15, H + 4.9, 6.55, H + 6.1, FH + 0.3, FH + 0.46, 0.06); for (const z of [5.0, 6.0]) cyl('uf', brass, 6.35, H + z, FH, FH + 0.3, 0.018); collide(6.15, H + 4.9, 6.55, H + 6.1, FH, FH + 0.5);
box('uf', black, 6.2, H + 3.27, 7.1, H + 3.29, FH + 0.15, FH + 2.35); mirrorPlane('uf', 0.84, 2.14, 6.65, FH + 1.25, H + 3.302, 0);
for (const z of [3.9, 5.4, 6.9, 8.4]) downlight('uf', 6.6, H + z, 5.94); lamps.push([X(6.6), 5.3, H + 6]);
// baño: ducha 1,9 x 1,6, bidet tradicional, inodoro y doble bacha
box('uf', stoneTop, 9.77, H + 3.26, 9.8, H + 9.74, FH, FH + 2.68);
shower('uf', 7.92, H + 3.27, 9.78, H + 4.87, FH, H + 4.9); toilet('uf', 9.37, H + 5.6, FH, true); toilet('uf', 9.37, H + 6.5, FH, false); vanity('uf', 9.23, H + 7.15, 9.76, H + 9.25, FH, 2);
for (const y of [1.15, 1.32]) box('uf', brass, 7.93, H + 7.4, 7.96, H + 8.2, FH + y, FH + y + 0.015); soft('uf', linen, 7.94, H + 7.5, 7.99, H + 8.1, FH + 0.7, FH + 1.31, 0.02);
box('uf', rugM, 8.45, H + 7.4, 9.05, H + 9.0, FH + 0.002, FH + 0.018); for (const z of [4.1, 6, 8.2]) downlight('uf', 8.8, H + z, 5.94); lamps.push([X(8.8), 5.1, H + 6.8]);

/* ===== resto (se detalla en la siguiente etapa) ===== */
bed('uf', 4.5, H + 2.2, FH, 1.6); night_table('uf', 4.52, H + 0.95, FH); bed('gf', 9.75, H + 2.2, 0, 1.6); night_table('gf', 9.77, H + 0.95, 0);
box('gf', walnut, 0.9, H + 2.0, 2.6, H + 2.75, 0.72, 0.76, { solid: true }); for (const x of [0.95, 2.55]) box('gf', black, x - 0.03, H + 2.05, x + 0.03, H + 2.7, 0, 0.72); box('gf', screen, 1.35, H + 2.55, 2.15, H + 2.58, 0.86, 1.32);
// suites 2 y 3: inodoro, bidet, ducha y bacha
toilet('gf', 6.72, H + 5.6, 0, true);
function compactBath(layer, x0, x1, z0, z1, y, glassZ) { // artefactos contra el muro x0
  for (const [z, bidet] of [[z0 + 0.45, true], [z0 + 1.15, false]]) { lathe(layer, ceramic, x0 + 0.35, z, y, [[0.001, 0], [0.13, 0], [0.12, 0.12], [0.19, 0.3], [0.2, 0.4], [0.12, 0.35], [0.001, 0.33]], 1.25, 0.9); if (!bidet) soft(layer, ceramic, x0, z - 0.2, x0 + 0.14, z + 0.2, y + 0.3, y + 0.82, 0.05); else cyl(layer, steel, x0 + 0.14, z, y + 0.4, y + 0.52, 0.018); collide(x0, z - 0.2, x0 + 0.6, z + 0.2, y, y + 0.8); }
  shower(layer, x0, glassZ, x1, z1, y, glassZ); }
compactBath('gf', 5.06, 6.94, H + 4.5, H + 8.34, 0, H + 6.9); compactBath('uf', 2.26, 4.54, H + 4.5, H + 7.79, FH, H + 6.4);
for (const floor of ['PB', 'PA']) for (const r of OPT[floor].ambientes) {
  if (['vacio', 'escalera', 'living', 'cocina', 'master'].includes(r.tipo) || r.suite === 's1') continue;
  const y = floor === 'PB' ? 2.71 : 5.94, [a, b, c, d] = r.rect, layer = floor === 'PB' ? 'gf' : 'uf';
  downlight(layer, (a + c) / 2, HY + (b + d) / 2, y); lamps.push([X((a + c) / 2), y - 0.35, (b + d) / 2 + HY]);
}
for (const x of [0.6, 2.9, 6.9, 9.4]) { box('gf', glow, x - 0.05, HY - 0.06, x + 0.05, HY - 0.04, 0.08, 0.16); box('gf', glow, x - 0.04, HY - 0.08, x + 0.04, HY - 0.04, 2.25, 2.4); }

/* ---------- fusionar mallas ---------- */
for (const { layer, mat, list } of Object.values(batch)) {
  list.forEach(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); });
  const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.castShadow = !mat.transparent && mat !== glow; mesh.receiveShadow = true; layers[layer].add(mesh);
}

/* ---------- plantas y reposeras (Poly Haven, CC0) ---------- */
self.createImageBitmap = undefined;
const loader = new GLTFLoader(), cache = {}, jobs = [];
const load = n => cache[n] ||= loader.loadAsync(`assets/${n}.glb`).then(g => g.scene).catch(() => null);
function place(layer, name, x, z, y, rot, size) {
  jobs.push(load(name).then(src => { if (!src) return;
    const o = src.clone(true), b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3()), k = size / Math.max(sz.x, sz.z), c = b.getCenter(new THREE.Vector3());
    const g = new THREE.Group(); o.scale.multiplyScalar(k); o.position.set(-c.x * k, -b.min.y * k, -c.z * k); g.add(o); g.position.set(X(x), y, z); g.rotation.y = rot;
    o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); layers[layer].add(g);
    const w = new THREE.Box3().setFromObject(g); colliders.push({ x0: w.min.x, x1: w.max.x, z0: w.min.z, z1: w.max.z, y0: y, y1: w.max.y }); }));
}
place('gf', 'potted_plant_01', 5.85, HY + 14.0, 0, 0, 0.6); place('gf', 'potted_plant_04', 0.6, HY + 14.45, 0, 0, 0.6); place('gf', 'potted_plant_02', 2.7, HY - 0.6, 0, 0, 0.55);
place('gf', 'potted_plant_02', 5.4, HY - 0.6, 0, 0, 0.55); place('uf', 'potted_plant_04', 9.4, HY + 14.35, FH, 0, 0.55);
for (const z of [29, 31]) place('site', 'mid_century_lounge_chair', 2.6, z, 0.03, -Math.PI / 2, 1.0);
place('gf', 'sofa_02', 8.3, 23.5, 0, Math.PI / 2, 2.4); place('gf', 'modern_arm_chair_01', 8.9, 21.8, 0, 0, 0.85); place('gf', 'modern_arm_chair_01', 8.9, 25.2, 0, Math.PI, 0.85);
for (const z of [22.9, 23.6, 24.3]) place('gf', 'bar_chair_round_01', 2.75, z, 0, 0, 0.42);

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
const me = { x: 0.8, z: -7, y: 0, yaw: PI, pitch: 0.08 };
let drone = false, view = 'all'; const orbit = { a: 0.6, e: 0.75, d: 34 };
function surfaces(x, z) { // alturas pisables en (x,z)
  const mx = 5 - x, ly = z - HY, out = [0];
  const inHouse = mx > 0 && mx < 10 && ly > 0 && ly < 15;
  const inHole = mx < 2.4 && ly > 9.6 && ly < 13;
  const inVoid = OPT.PA.ambientes.some(r => r.tipo === 'vacio' && mx > r.rect[0] && mx < r.rect[2] && ly > r.rect[1] && ly < r.rect[3]);
  if (inHouse && !inHole && !inVoid) out.push(FH);
  if (mx > bc[0] && mx < bc[2] && ly > bc[1] - 0.05 && ly < bc[3]) out.push(FH);
  if (mx >= 1.27 && mx <= 2.4 && ly >= 9.6 && ly < 11.9) out.push(Math.max(0, ly - 9.66) / 2.24 * 9 * RISE);
  if (mx >= 0 && mx <= 2.4 && ly >= 11.9 && ly < 13) out.push(9 * RISE);
  if (mx >= 0 && mx < 1.27 && ly >= 9.6 && ly < 11.9) out.push(9 * RISE + (11.9 - Math.max(ly, 9.66)) / 2.24 * 8 * RISE);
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
$('bPB').onclick = () => { if (drone) { view = view === 'gf' ? 'all' : 'gf'; sync(); } else go(4.4, HY + 5.4, 0, PI); };
$('bPA').onclick = () => { if (drone) { view = view === 'uf' ? 'all' : 'uf'; sync(); } else go(5.2, HY + 5.5, FH, PI); };
$('bLiving').onclick = () => { go(5.8, HY + 10.0, 0, PI * 1.6); me.pitch = -0.14; };
$('bCocina').onclick = () => { go(6.75, HY + 14.2, 0, PI * 0.14); me.pitch = -0.1; };
$('bMaster').onclick = () => { go(5.3, HY + 10.4, FH, PI * 0.73); me.pitch = -0.2; };
$('bQ').onclick = () => go(3.0, 25.4, 0, PI * 0.2);
$('bCalle').onclick = () => { go(4.2, -7, 0, PI); me.pitch = 0.08; };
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
  const r = OPT[me.y > 2 ? 'PA' : 'PB'].ambientes.find(r => mx >= r.rect[0] && mx <= r.rect[2] && ly >= r.rect[1] && ly <= r.rect[3]);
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
window.sim = { colliders, surfaces, btn: id => $(id).onclick(), me, go, doors, step, frame, setNight, groundAt, blocked, OPT, drone: v => { drone = v; sync(); }, orbit, view: v => { view = v; sync(); } };
