import { Reflector } from 'three/addons/objects/Reflector.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { modelo, validar, compartido, area, DEF, CAMPOS } from './modelo.js';
const $ = id => document.getElementById(id), EPS = 1e-6;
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
const layers = Object.fromEntries(['base', 'gf', 'uf', 'roof', 'site', 'now', 'cmp'].map(k => [k, new THREE.Group()]));
Object.values(layers).forEach(g => scene.add(g));
const batch = {}; const colliders = []; const doors = []; const lamps = [];
let CX = 6; const X = mx => CX - mx; // x del plano (izq. a der. desde la calle) -> mundo
function push(layer, mat, geo) { const k = layer + '|' + mat.uuid; (batch[k] ||= { layer, mat, list: [] }).list.push(geo.index ? geo.toNonIndexed() : geo); }
function uvBox(geo, s) { // UV en metros
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ay >= ax && ay >= az ? [p.getX(i), p.getZ(i)] : ax >= az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, u / s, v / s);
  }
}
function collide(x0, z0, x1, z1, y0, y1) { const c = { x0: X(Math.max(x0, x1)), x1: X(Math.min(x0, x1)), z0, z1, y0, y1, m: curMode }; colliders.push(c); return c; }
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
const sprig = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  for (let i = 0; i < 70; i++) { const r = Math.sqrt(Math.random()) * 52, q = Math.random() * 7; g.save(); g.translate(64 + r * Math.cos(q), 64 + r * Math.sin(q)); g.rotate(Math.random() * 7);
    g.fillStyle = `hsl(${88 + Math.random() * 35} 45% ${20 + Math.random() * 22}%)`; g.beginPath(); g.ellipse(0, 0, 12, 5, 0, 0, 7); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const sprigM = std(0xffffff, 0.85, 0, { map: sprig, alphaTest: 0.45, side: THREE.DoubleSide });
function foliage(x, z, y, rx, ry, n, s, layer = 'site') {
  for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(s, s), u = Math.random() * 2 - 1, q = Math.random() * 6.283, r = Math.cbrt(Math.random()), k = Math.sqrt(1 - u * u);
    g.rotateX(Math.random() * 3); g.rotateY(Math.random() * 6); g.translate(X(x) + r * k * Math.cos(q) * rx, y + r * u * ry, z + r * k * Math.sin(q) * rx); push(layer, sprigM, g); }
}
const waveTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), im = g.createImageData(128, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const i = (y * 128 + x) * 4, a = Math.PI * 2 / 128; im.data[i] = 128 + 40 * Math.sin(a * (3 * x + 2 * y)) + 20 * Math.sin(a * (7 * x - 5 * y)); im.data[i + 1] = 128 + 40 * Math.cos(a * (2 * x - 3 * y)) + 20 * Math.sin(a * (5 * x + 6 * y)); im.data[i + 2] = 255; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 4); return t; })();
const waterM = new THREE.MeshPhysicalMaterial({ color: 0x2fb4cf, roughness: 0.04, transparent: true, opacity: 0.62, normalMap: waveTex, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.6, emissive: 0x0a6a80, emissiveIntensity: 0.05 });
const poolM = std(0x4aa9bd, 0.3);
self.createImageBitmap = undefined;
const loader = new GLTFLoader(), cache = {}, jobs = [];
const load = n => cache[n] ||= loader.loadAsync(`assets/${n}.glb`).then(g => g.scene).catch(() => null);
function place(layer, name, x, z, y, rot, size) {
  const g0 = gen, cm = curMode, wx = X(x);
  jobs.push(load(name).then(src => { if (!src || g0 !== gen) return;
    const o = src.clone(true), b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3()), k = size / Math.max(sz.x, sz.z), c = b.getCenter(new THREE.Vector3());
    const g = new THREE.Group(); o.scale.multiplyScalar(k); o.position.set(-c.x * k, -b.min.y * k, -c.z * k); g.add(o); g.position.set(wx, y, z); g.rotation.y = rot;
    o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); layers[layer].add(g);
    const w = new THREE.Box3().setFromObject(g); colliders.push({ x0: w.min.x, x1: w.max.x, z0: w.min.z, z1: w.max.z, y0: y, y1: w.max.y, m: cm }); }));
}

/* ================= CONSTRUCCIÓN DESDE EL MODELO ================= */
const KEY = 'mh-medidas-v5';
let P = { ...DEF }, ORIGEN = {};
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) { P = { ...DEF, ...s.P }; ORIGEN = s.O || {}; } } catch {}
let m, FH, RISE, mode = 'proy', gen = 0, curMode;
const PI = Math.PI;
const sand = std(0xcdbb9c, 0.92), warmGray = std(0xb8b0a4, 0.92), oldPaint = std(0x8e9aa8, 0.9), corrug = std(0xd5d6d4, 0.55, 0.4), oldRoof = std(0x3d463f, 0.8), oldBlue = std(0x2f6f9a, 0.6);
const cmpOld = std(0x8d8f93, 0.8), cmpNew = std(0xe58a2b, 0.7), cmpDemo = std(0xd23b33, 0.7, 0, { transparent: true, opacity: 0.45, depthWrite: false }), cmpCol = std(0x2f6fd6, 0.4), cmpUp = std(0xf0b45e, 0.6, 0, { transparent: true, opacity: 0.22, depthWrite: false });
const brass = std(0xc2a268, 0.3, 0.95), rugM = std(0xcbbda4, 1, 0, { normalMap: fabric.normalMap }), cushion = std(0xd8ccb5, 0.95, 0, { normalMap: fabric.normalMap, normalScale: new THREE.Vector2(1.4, 1.4) }),
  cushion2 = std(0x8d7a60, 0.95, 0, { normalMap: fabric.normalMap }), lacq = std(0x2a2825, 0.35, 0.1), plasterDark = std(0x3a342e, 0.85), rubber = std(0x2b2d30, 0.95), mirrorDull = std(0x9aa0a4, 0.15, 1), fruit = std(0xc8802a, 0.5), ember = std(0xff6a1a, 1, 0, { emissive: 0xff4a00, emissiveIntensity: 1.6 });
const stoneTop = await pbr('marble', { scale: 2.2, color: 0xfaf6ee, rough: 0.2, flat: 0xe9e4da });
const washed = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#c9b795'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `hsl(${32 + Math.random() * 14} ${20 + Math.random() * 25}% ${48 + Math.random() * 34}%)`; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2.4, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const mt = std(0xffffff, 0.95, 0, { map: t }); mt.userData.scale = 0.9; return mt; })();

/* ---------- muros ---------- */
let segs = [];
function walls(floor) {
  const fl = m[floor], rooms = fl.ambientes, layer = floor === 'PB' ? 'gf' : 'uf', y0 = floor === 'PB' ? 0 : FH, top = y0 + (floor === 'PB' ? FH : FH - 0.05), T = P.muro;
  const by = id => rooms.find(r => r.id === id), open = new Set(fl.abiertos.flatMap(([a, b]) => [a + '|' + b, b + '|' + a])), holes = [];
  for (const [a, b] of fl.puertas) { const s = compartido(by(a).rect, by(b).rect); const wide = a === 'living_b' && b === 'cocina';
    const w = Math.min(wide ? 2.4 : b === 's1' ? 1.0 : 0.9, s.hi - s.lo - 0.08), u = s.lo + (s.hi - s.lo - w) / 2;
    holes.push({ axis: s.ax, c: s.c, a: u, b: u + w, sill: 0, head: wide ? 2.5 : 2.2, kind: wide ? 'slide' : 'door' }); }
  const vidriados = ['dormitorio', 'master', 'oficina', 'living', 'cocina', 'vacio'];
  for (const r of rooms) { const [x0, z0, x1, z1] = r.rect;
    if (Math.abs(z0 - m.hz0) < EPS && vidriados.includes(r.tipo)) holes.push({ axis: 1, c: m.hz0, a: x0 + (r.tipo === 'vacio' ? 0.5 : 0.35), b: x1 - (r.tipo === 'vacio' ? 0.5 : 0.35), sill: r.tipo === 'vacio' ? 0 : 0.5, head: P.altura - 0.15, kind: 'window' });
    if (Math.abs(z1 - m.ez) < EPS && vidriados.includes(r.tipo)) holes.push({ axis: 1, c: m.ez, a: x0 + 0.3, b: x1 - 0.3, sill: 0, head: P.altura - 0.15, kind: 'slide' }); }
  if (floor === 'PB') holes.push({ axis: 1, c: m.hz0, a: m.hx0 + 1.0, b: m.hx0 + 2.2, sill: 0, head: P.altura - 0.05, kind: 'main' },
    { axis: 1, c: m.hz0, a: m.hx0 + 2.45, b: m.hx - 0.15, sill: 0, head: P.altura - 0.05, kind: 'window' },
    { axis: 1, c: m.hz1, a: m.hx1 + 2.15, b: m.hx1 + 3.05, sill: 0, head: 2.2, kind: 'door' });
  for (const axis of [0, 1]) {
    const o = 1 - axis, lines = [...new Set(rooms.flatMap(r => [r.rect[axis], r.rect[axis + 2]]))];
    for (const c of lines) {
      const on = rooms.filter(r => Math.abs(r.rect[axis] - c) < EPS || Math.abs(r.rect[axis + 2] - c) < EPS);
      const cuts = [...new Set(on.flatMap(r => [r.rect[o], r.rect[o + 2]]))].sort((a, b) => a - b);
      for (let i = 0; i < cuts.length - 1; i++) {
        const s = cuts[i], e = cuts[i + 1], mid = (s + e) / 2, inside = r => r.rect[o] <= mid && r.rect[o + 2] >= mid;
        const A = on.find(r => Math.abs(r.rect[axis + 2] - c) < EPS && inside(r)), B = on.find(r => Math.abs(r.rect[axis] - c) < EPS && inside(r));
        if (!A && !B) continue;
        const ext = !A || !B, t0 = ext ? (A ? c - T : c) : c - 0.06, t1 = ext ? (A ? c : c + T) : c + 0.06, out = ext ? (A ? 1 : -1) : 0;
        const seg = (u0, u1, h0, h1) => axis === 0 ? box(layer, plaster, t0, u0, t1, u1, h0, h1, { solid: true }) : box(layer, plaster, u0, t0, u1, t1, h0, h1, { solid: true });
        const clad = (u0, u1, h0, h1) => { if (!ext) return; const mt = axis === 1 && out < 0 ? (u1 <= m.hx + EPS ? stone : sand) : axis === 1 ? white : warmGray, f0 = out > 0 ? c : c - 0.04;
          axis === 0 ? box(layer, mt, f0, u0, f0 + 0.04, u1, h0, h1) : box(layer, mt, u0, f0, u1, f0 + 0.04, h0, h1); };
        if (!ext) {
          if (open.has(A.id + '|' + B.id)) continue;
          if (A.tipo === 'vacio' && B.tipo === 'vacio') continue;
          if ([A.tipo, B.tipo].includes('vacio') && [A, B].some(r => (r.tipo === 'circulacion' || r.tipo === 'escalera') && !r.suite)) { rail(layer, axis, c, s, e, y0); continue; }
        }
        segs.push({ floor, axis, c, s, e, ext });
        let parts = [[s, e]];
        for (const h of holes.filter(h => h.axis === axis && Math.abs(h.c - c) < EPS)) {
          const a = Math.max(h.a, s), b = Math.min(h.b, e); if (b - a <= EPS) continue;
          parts = parts.flatMap(([u, v]) => [[u, Math.min(v, a)], [Math.max(u, b), v]].filter(([p, q]) => q - p > EPS));
          if (h.sill > 0) { seg(a, b, y0, y0 + h.sill); clad(a, b, y0, y0 + h.sill); }
          seg(a, b, y0 + h.head, top); clad(a, b, y0 + h.head, top);
        }
        for (const [u, v] of parts) {
          seg(u, v, y0, top); clad(u, v, y0, top);
          if (A) edgeShade(layer, axis, t0 - 0.002, u, v, y0 + 0.004, -1); if (B) edgeShade(layer, axis, t1 + 0.002, u, v, y0 + 0.004, 1);
        }
      }
    }
  }
  for (const h of holes) opening(layer, h, y0);
}
function rail(layer, axis, c, s, e, y0, collideIt = true) {
  const b = (mt, t, h0, h1) => axis === 0 ? box(layer, mt, c - t, s, c + t, e, h0, h1) : box(layer, mt, s, c - t, e, c + t, h0, h1);
  b(glass, 0.01, y0 + 0.05, y0 + 1.0); b(black, 0.025, y0 + 1.0, y0 + 1.05);
  if (collideIt) axis === 0 ? collide(c - 0.04, s, c + 0.04, e, y0, y0 + 1.1) : collide(s, c - 0.04, e, c + 0.04, y0, y0 + 1.1);
}
/* hoja móvil: batiente o corrediza */
function leaf(layer, { x0, x1, z, along, y0, h, mat, slide, label, handle = true, t = 0.05 }) {
  const w = x1 - x0, grp = new THREE.Group(), mesh = new THREE.Group();
  const piece = (mt, bw, bh, bd, px, py) => { const g = new THREE.BoxGeometry(bw, bh, bd); uvBox(g, mt.userData.scale || 1); const me_ = new THREE.Mesh(g, mt); me_.userData.own = true; me_.position.set(px, py, 0); me_.castShadow = mt !== glass; mesh.add(me_); };
  if (mat === glass) { piece(glass, w, h, 0.012, 0, h / 2); for (const px of [-w / 2 + 0.025, w / 2 - 0.025]) piece(black, 0.05, h, t, px, h / 2); for (const py of [0.03, h - 0.03]) piece(black, w, 0.06, t, 0, py); }
  else piece(mat, w, h, t, 0, h / 2);
  if (handle && mat !== glass) piece(brass, 0.03, label === 'puerta principal' ? 1.3 : 0.14, t + 0.09, w / 2 - 0.1, label === 'puerta principal' ? 1.2 : 1.0);
  const cx = along === 'x' ? X((x0 + x1) / 2) : X(z), cz = along === 'x' ? z : (x0 + x1) / 2;
  grp.position.set(cx, y0, cz); grp.rotation.y = along === 'x' ? 0 : Math.PI / 2;
  mesh.position.x = slide ? 0 : w / 2; if (!slide) grp.translateX(-w / 2); grp.add(mesh); layers[layer].add(grp);
  const col = along === 'x' ? collide(x0, z - 0.06, x1, z + 0.06, y0, y0 + h) : collide(z - 0.06, x0, z + 0.06, x1, y0, y0 + h);
  const d = { grp, mesh, slide, w, base: grp.rotation.y, baseX: mesh.position.x, open: 0, target: 0, col, label, m: curMode, center: new THREE.Vector3(cx, y0 + 1.2, cz) };
  doors.push(d); return d;
}
function opening(layer, h, y0) {
  const T = P.muro, z = h.axis === 1 ? (Math.abs(h.c - m.hz0) < EPS ? h.c + T / 2 : Math.abs(h.c - m.ez) < EPS ? h.c - T / 2 : h.c) : h.c, along = h.axis === 1 ? 'x' : 'z';
  const ext = layer === 'gf' ? afuera(h) : null;
  if (h.kind === 'door') { leaf(layer, { x0: h.a, x1: h.b, z, along, y0, h: 2.18, mat: ext ? black : walnut, label: ext ? 'puerta blindada' : 'puerta' }); return; }
  if (h.kind === 'main') { leaf(layer, { x0: h.a, x1: h.b, z, along, y0, h: h.head, mat: black, label: 'puerta principal', t: 0.08 }); return; }
  const n = Math.max(1, Math.round((h.b - h.a) / 1.4)), w = (h.b - h.a) / n, hh = h.head - h.sill;
  if (h.kind === 'window') {
    box(layer, glass, h.a, z - 0.008, h.b, z + 0.008, y0 + h.sill, y0 + h.head);
    for (let i = 0; i <= n; i++) box(layer, black, h.a + i * w - 0.025, z - 0.05, h.a + i * w + 0.025, z + 0.05, y0 + h.sill, y0 + h.head);
    for (const y of [h.sill, h.head - 0.05]) box(layer, black, h.a, z - 0.05, h.b, z + 0.05, y0 + y, y0 + y + 0.05);
    collide(h.a, z - 0.08, h.b, z + 0.08, y0, y0 + h.head);
    if (ext) rejaFija(h, y0, ext);
  } else for (let i = 0; i < n; i++) {
    const zz = z + (i % 2 ? 0.035 : -0.035);
    const d = leaf(layer, { x0: h.a + i * w, x1: h.a + (i + 1) * w, z: zz, along, y0: y0 + h.sill, h: hh, mat: glass, slide: true, label: 'ventanal' });
    d.dir = (i < n / 2 ? -1 : 1) * (along === 'x' ? 1 : -1); d.dist = d.w * 0.92; if (n > 2 && (i === 0 || i === n - 1)) d.label = null;
    if (ext) rejaCorrediza(h, y0, ext, h.a + i * w, h.a + (i + 1) * w, zz, along, hh, d);
  }
}

/* ---------- losas, escalera, techo, estructura ---------- */
function shell() {
  const { hx0, hz0, zs0, zs1, ez } = m, W = P.W;
  for (const r of m.PB.ambientes) { const [a, b, c, d] = r.rect; box('gf', ['oficina', 'escalera'].includes(r.tipo) ? wood : tile, a, b, c, d, -0.2, 0.001); }
  for (const r of m.PA.ambientes) {
    const [a, b, c, d] = r.rect;
    if (r.tipo !== 'vacio' && r.tipo !== 'escalera') { box('uf', white, a, b, c, d, P.altura + 0.02, FH - 0.04); box('uf', r.tipo === 'bano' ? tile : wood, a, b, c, d, FH - 0.04, FH); }
    const yt = 2 * FH - 0.05; box('roof', white, a, b, c, d, yt, yt + 0.17); box('roof', concrete, a, b, c, d, yt + 0.17, yt + 0.18);
  }
  const yr = 2 * FH + 0.12;
  for (const [a, b, c, d] of [[hx0, hz0, W, hz0 + 0.2], [hx0, ez - 0.2, W, ez], [hx0, hz0 + 0.2, hx0 + 0.2, ez - 0.2], [W - 0.2, hz0 + 0.2, W, ez - 0.2]]) box('roof', sand, a, b, c, d, yr, yr + 0.4);
  box('roof', black, hx0, hz0 - 0.3, W, hz0, yr + 0.1, yr + 0.4);
  // escalera en U: sube por el tramo izquierdo, descanso al fondo, vuelve por el derecho
  const a0 = hx0 + 0.1, am = hx0 + 1.2, a1 = hx0 + 2.35, z0 = zs0 + 0.96, z1 = zs1 - 1.0;
  for (let k = 1; k <= 8; k++) { const z = z0 + (k - 1) * 0.28; box('gf', stoneTop, a0, z, am - 0.03, z + 0.29, k * RISE - 0.07, k * RISE); box('gf', glow, a0, z, am - 0.03, z + 0.02, k * RISE - 0.085, k * RISE - 0.072);
    const u = z1 - k * 0.28; box('gf', stoneTop, am + 0.03, u, a1, u + 0.29, (9 + k) * RISE - 0.07, (9 + k) * RISE); box('gf', glow, am + 0.03, u + 0.27, a1, u + 0.29, (9 + k) * RISE - 0.085, (9 + k) * RISE - 0.072); }
  box('gf', stoneTop, a0, z1, a1, zs1 - 0.06, 9 * RISE - 0.12, 9 * RISE);
  box('gf', stoneTop, am + 0.03, zs0, a1 + 0.05, z0, FH - 0.12, FH);
  box('gf', glass, am - 0.008, z0, am + 0.008, z1, 0, FH + 1.0); box('gf', black, am - 0.025, z0, am + 0.025, z1, FH + 1.0, FH + 1.05); for (const z of [z0, z1 - 0.05]) box('gf', black, am - 0.025, z, am + 0.025, z + 0.05, 0, FH + 1.0); collide(am - 0.05, z0, am + 0.05, z1, 0, FH + 1.1);
  rail('uf', 0, hx0 + 2.38, z0, zs1, FH); rail('uf', 1, zs0, hx0, am, FH);
  collide(am + 0.05, zs0 + 1.7, a1, zs1 - 0.1, 0, 1.45); collide(a1, z0, a1 + 0.1, z1, 0, 1.0);
  rail('gf', 0, hx0 + 2.38, z0 + 0.4, zs1 - 0.2, 0, false);
  // balcón master
  const bc = m.balcon; box('uf', stoneTop, bc[0], bc[1], bc[2], bc[3], FH - 0.14, FH + 0.005);
  rail('uf', 1, bc[3] - 0.03, bc[0], bc[2], FH); rail('uf', 0, bc[0] + 0.03, bc[1], bc[3], FH); rail('uf', 0, bc[2] - 0.03, bc[1], bc[3], FH);
  // estructura propuesta: columnas y vigas de la ampliación sobre el pasillo
  for (const [a, b, c, d] of m.columnas) box('gf', dark, a, b, c, d, 0, P.altura, { solid: true });
  const hx1 = m.hx1, col = P.columna, hz1 = m.hz1;
  for (const x of [hx1 + 0.02, W - col - 0.02]) box('gf', dark, x, hz0, x + col, hz1, P.altura - 0.25, P.altura + 0.02);
  for (const [, z] of m.columnas.filter((_, i) => i % 2 === 0)) box('gf', dark, hx1, z, W, z + col, P.altura - 0.25, P.altura + 0.02);
  // cochera: piso y demarcación de 2,00 x 5,00
  box('gf', concrete, hx1, 0, W, hz1, -0.2, 0.002);
  const cx = (hx1 + W) / 2, plazas = [];
  if (P.retiro >= 5.3) plazas.push(Math.max(0.4, hz0 - 5.4));
  for (let i = 0; i < Math.floor(P.casaLargo / 5.3); i++) plazas.push(hz0 + 0.15 + i * 5.3);
  for (const z of plazas) { for (const x of [cx - 1.0, cx + 1.0]) box('gf', white, x - 0.025, z, x + 0.025, z + 5.0, 0.003, 0.008); for (const zz of [z, z + 4.97]) box('gf', white, cx - 1.0, zz, cx + 1.0, zz + 0.04, 0.003, 0.008); }
  for (let z = hz0 + 1; z < hz1; z += 2.6) { downlight('gf', cx, z, P.altura - 0.02); }
  lamps.push([X(cx), 2.3, hz0 + 3], [X(cx), 2.3, hz1 - 3]);
}

/* ---------- muebles ---------- */
function soft(layer, mat, x0, z0, x1, z1, y0, y1, r = 0.09) { box(layer, mat, x0, z0, x1, z1, y0, y1, { round: r }); }
function ring(layer, mat, x, z, y, r, tube, rx = PI / 2) { const g = new THREE.TorusGeometry(r, tube, 8, 48); g.rotateX(rx); g.translate(X(x), y, z); push(layer, mat, g); }
function lathe(layer, mat, x, z, y, pts, sx = 1, sz = 1) { const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), 28); g.scale(sx, 1, sz); g.translate(X(x), y, z); push(layer, mat, g); }
function vase(layer, x, z, y, s = 1, mat = ceramic) { lathe(layer, mat, x, z, y, [[0.001, 0], [0.07 * s, 0], [0.11 * s, 0.09 * s], [0.09 * s, 0.2 * s], [0.035 * s, 0.27 * s], [0.045 * s, 0.31 * s]]); }
const bookM = [0x2b2f36, 0x8c7358, 0xd9d2c4, 0x5b3a2a, 0x243d35].map(k => std(k, 0.8)), clothM = [0x2b2f36, 0x8c7358, 0xd9d2c4, 0x45505f, 0x5f2f2a, 0xefece6].map(c => std(c, 0.95));
function books(layer, x, z0, z1, y, depth = 0.2) { let z = z0, i = 0; while (z < z1) { const w = 0.025 + (i * 7 % 5) * 0.007, h = 0.19 + (i * 13 % 7) * 0.012; box(layer, bookM[i % 5], x, z, x + depth, z + w * 0.9, y, y + h); z += w; i++; } }
let artM;
function art(layer, x0, z0, x1, z1, y0, y1) { box(layer, black, x0, z0, x1, z1, y0, y1);
  if (!artM) { const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#e7ddca'; g.fillRect(0, 0, 512, 320);
    for (const [col, x, y, r] of [['#b08a5a', 170, 190, 120], ['#3b3a36', 330, 120, 80], ['#cdb58c', 360, 230, 90]]) { g.fillStyle = col; g.globalAlpha = 0.85; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; artM = std(0xffffff, 0.9, 0, { map: t }); }
  const alongX = x1 - x0 > z1 - z0, w = alongX ? x1 - x0 - 0.1 : z1 - z0 - 0.1, h = y1 - y0 - 0.1;
  for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(w, h); g.rotateY(alongX ? (s > 0 ? 0 : PI) : -s * PI / 2);
    g.translate(X((x0 + x1) / 2) - (alongX ? 0 : s * ((x1 - x0) / 2 + 0.002)), (y0 + y1) / 2, (z0 + z1) / 2 + (alongX ? s * ((z1 - z0) / 2 + 0.002) : 0)); push(layer, artM, g); } }
const curtainM = std(0xe9dfcb, 1, 0, { side: THREE.DoubleSide, normalMap: fabric.normalMap });
function curtain(layer, x0, x1, z, y0, h) { const g = new THREE.PlaneGeometry(x1 - x0, h, 48, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 40) * 0.05); g.computeVertexNormals(); g.translate(X((x0 + x1) / 2), y0 + h / 2, z); push(layer, curtainM, g); }
function downlight(layer, x, z, y) { cyl(layer, glow, x, z, y - 0.006, y + 0.008, 0.045); ring(layer, black, x, z, y - 0.004, 0.055, 0.008); }
/* artefactos contra un muro lateral: s = +1 si el muro está en x creciente, -1 si está del otro lado. xw = cara del muro */
function toilet(layer, xw, s, z, y, bidet) {
  const x = xw - s * 0.45;
  lathe(layer, ceramic, x, z, y, [[0.001, 0], [0.13, 0], [0.12, 0.12], [0.19, 0.3], [0.2, 0.4], [0.16, 0.41], [0.12, 0.35], [0.001, 0.33]], 1.3, 0.92);
  const bx = (a, b) => [Math.min(x + s * a, x + s * b), Math.max(x + s * a, x + s * b)];
  if (bidet) { cyl(layer, steel, x + s * 0.2, z, y + 0.4, y + 0.52, 0.018); const [a, b] = bx(0.1, 0.2); box(layer, steel, a, z - 0.012, b, z + 0.012, y + 0.5, y + 0.525); }
  else { const [a, b] = bx(0.22, 0.42); soft(layer, ceramic, a, z - 0.2, b, z + 0.2, y + 0.3, y + 0.82, 0.05); }
  const [c0, c1] = bx(-0.25, 0.45); collide(c0, z - 0.2, c1, z + 0.2, y, y + 0.8); }
function shower(layer, x0, x1, z0, z1, y, glassZ) { box(layer, concrete, x0, z0, x1, z1, y + 0.001, y + 0.015); const gw = (x1 - x0) * 0.55, back = Math.abs(glassZ - z0) < 0.01 ? z1 : z0;
  box(layer, glass, x0, glassZ - 0.006, x0 + gw, glassZ + 0.006, y + 0.015, y + 2.15); box(layer, black, x0, glassZ - 0.012, x0 + gw, glassZ + 0.012, y + 2.15, y + 2.17); collide(x0, glassZ - 0.03, x0 + gw, glassZ + 0.03, y, y + 2.1);
  cyl(layer, brass, (x0 + x1) / 2, (z0 + z1) / 2, y + 2.2, y + 2.23, 0.16); const n = back < (z0 + z1) / 2 ? 1 : -1;
  box(layer, plasterDark, x0 + 0.2, Math.min(back, back + n * 0.03), x1 - 0.2, Math.max(back, back + n * 0.03), y + 1.05, y + 1.4); vase(layer, (x0 + x1) / 2, back + n * 0.1, y + 1.05, 0.6); }
function vanity(layer, xw, s, z0, z1, y, bowls) {
  const x0 = Math.min(xw, xw - s * 0.52), x1 = Math.max(xw, xw - s * 0.52), at = d => xw - s * d;
  soft(layer, walnut, x0, z0, x1, z1, y + 0.4, y + 0.82, 0.015); box(layer, stoneTop, x0, z0, x1, z1, y + 0.82, y + 0.87);
  for (let i = 0; i < bowls; i++) { const z = z0 + (z1 - z0) * (i + 0.5) / bowls; lathe(layer, ceramic, at(0.28), z, y + 0.87, [[0.001, 0], [0.12, 0], [0.2, 0.13], [0.18, 0.13], [0.11, 0.025], [0.001, 0.02]]);
    cyl(layer, brass, at(0.07), z, y + 0.87, y + 1.17, 0.016); box(layer, brass, Math.min(at(0.2), at(0.07)), z - 0.012, Math.max(at(0.2), at(0.07)), z + 0.012, y + 1.15, y + 1.175); }
  mirrorPlane(layer, z1 - z0 - 0.1, 1.03, at(0.016), y + 1.635, (z0 + z1) / 2, s * PI / 2);
  for (const z of [z0 + 0.03, z1 - 0.05]) box(layer, glow, Math.min(at(0.02), at(0.012)), z, Math.max(at(0.02), at(0.012)), z + 0.02, y + 1.12, y + 2.15);
  collide(x0, z0, x1, z1, y, y + 1); }
function mirrorPlane(layer, w, h, x, y, z, ry) { const mr = new Reflector(new THREE.PlaneGeometry(w, h), { textureWidth: 256, textureHeight: 512, color: 0xbfc0c2 }); mr.userData.mirror = true; mr.position.set(X(x), y, z); mr.rotation.y = ry; layers[layer].add(mr); }
function closet(layer, x0, z0, x1, z1, y) { // frente abierto hacia -x
  box(layer, walnut, x1 - 0.03, z0, x1, z1, y, y + 2.45); const n = Math.max(1, Math.round((z1 - z0) / 0.85)), w = (z1 - z0) / n;
  for (let i = 0; i <= n; i++) box(layer, walnut, x0, z0 + i * w - 0.012, x1, z0 + i * w + 0.012, y, y + 2.45);
  for (let i = 0; i < n; i++) { const a = z0 + i * w + 0.02, b = a + w - 0.04; for (const h of [0.32, 2.05]) { box(layer, walnut, x0, a, x1, b, y + h, y + h + 0.025); box(layer, glow, x0 + 0.02, a, x0 + 0.035, b, y + h - 0.008, y + h); }
    if (i % 3 === 2) { for (const h of [0.75, 1.15, 1.55]) { box(layer, walnut, x0, a, x1, b, y + h, y + h + 0.025); for (let k = 0; k < 3; k++) soft(layer, clothM[(i + k + Math.round(h * 4)) % 6], x0 + 0.08, a + 0.05 + k * (w - 0.14) / 3, x1 - 0.08, a + 0.03 + (k + 1) * (w - 0.14) / 3, y + h + 0.025, y + h + 0.18, 0.03); } }
    else { box(layer, brass, (x0 + x1) / 2 - 0.008, a, (x0 + x1) / 2 + 0.008, b, y + 1.9, y + 1.915); for (let u = a + 0.05, k = 0; u < b - 0.05; u += 0.09, k++) { const len = 0.75 + (k * 37 % 5) * 0.11; soft(layer, clothM[(i + k) % 6], x0 + 0.07, u, x1 - 0.06, u + 0.045, y + 1.88 - len, y + 1.87, 0.02); } } }
  box(layer, walnut, x0, z0, x1, z1, y + 2.45, y + 2.6); collide(x0, z0, x1, z1, y, y + 2.5); }
function bed(layer, x1, z, y, w) { // cabecera contra x1 (muro hacia +x)
  const x0 = x1 - 2.1; box(layer, walnut, x0 + 0.06, z - w / 2, x1 - 0.1, z + w / 2, y + 0.02, y + 0.14); soft(layer, cushion2, x0 - 0.04, z - w / 2 - 0.07, x1, z + w / 2 + 0.07, y + 0.12, y + 0.34, 0.06);
  soft(layer, linen, x0 + 0.02, z - w / 2, x1 - 0.06, z + w / 2, y + 0.3, y + 0.56, 0.11); soft(layer, cushion, x0, z - w / 2 - 0.03, x1 - 0.62, z + w / 2 + 0.03, y + 0.47, y + 0.62, 0.075);
  soft(layer, linen, x1 - 0.72, z - w / 2 - 0.02, x1 - 0.55, z + w / 2 + 0.02, y + 0.55, y + 0.65, 0.045); soft(layer, throwM, x0 - 0.05, z - w / 2 - 0.05, x0 + 0.55, z + w / 2 + 0.05, y + 0.53, y + 0.65, 0.05);
  soft(layer, cushion, x1 - 0.12, z - w / 2 - 0.45, x1, z + w / 2 + 0.45, y + 0.3, y + 1.3, 0.05);
  for (const s of [-1, 1]) { soft(layer, linen, x1 - 0.48, z + s * w * 0.25 - w * 0.22, x1 - 0.14, z + s * w * 0.25 + w * 0.22, y + 0.54, y + 0.82, 0.13);
    const zn = z + s * (w / 2 + 0.34); soft(layer, walnut, x1 - 0.5, zn - 0.24, x1 - 0.02, zn + 0.24, y + 0.18, y + 0.5, 0.015); cyl(layer, brass, x1 - 0.25, zn, y + 0.5, y + 0.78, 0.012); cyl(layer, glow, x1 - 0.25, zn, y + 0.76, y + 0.96, 0.13, 0.09); }
  collide(x0 - 0.05, z - w / 2 - 0.07, x1, z + w / 2 + 0.07, y, y + 0.9); blob(layer, x0 - 0.3, z - w / 2 - 0.35, x1 + 0.1, z + w / 2 + 0.35, y + 0.016); }
function tvWall(layer, x, z, y, len) { // muro izquierdo en x, centrado en z
  box(layer, stoneTop, x, z - len / 2, x + 0.05, z + len / 2, y, y + P.altura); soft(layer, walnut, x + 0.05, z - len / 2 + 0.2, x + 0.45, z + len / 2 - 0.2, y + 0.22, y + 0.5, 0.015); box(layer, glow, x + 0.08, z - len / 2 + 0.25, x + 0.1, z + len / 2 - 0.25, y + 0.205, y + 0.218);
  box(layer, black, x + 0.05, z - 0.95, x + 0.09, z + 0.95, y + 0.85, y + 1.93); box(layer, screen, x + 0.09, z - 0.93, x + 0.095, z + 0.93, y + 0.87, y + 1.91); vase(layer, x + 0.25, z - len / 2 + 0.4, y + 0.5, 1.1, brass); books(layer, x + 0.12, z + len / 2 - 0.65, z + len / 2 - 0.35, y + 0.5);
  collide(x, z - len / 2 + 0.2, x + 0.45, z + len / 2 - 0.2, y, y + 0.6); }

function interiors() {
  const { hx0, hx1, hz0, hz1, ez, hx, zs0, zs1, zm, kx, dm } = m, W = P.W, A = P.altura, T = P.muro, U = FH;
  /* hall */
  art('gf', hx0 + T, hz0 + 1.3, hx0 + T + 0.03, hz0 + 3.0, 1.1, 2.3); soft('gf', stoneTop, hx0 + T, hz0 + 1.4, hx0 + T + 0.38, hz0 + 2.9, 0.55, 0.68, 0.01); vase('gf', hx0 + T + 0.18, hz0 + 1.7, 0.68, 1.3, brass); books('gf', hx0 + T + 0.08, hz0 + 2.4, hz0 + 2.7, 0.68); collide(hx0 + T, hz0 + 1.4, hx0 + T + 0.38, hz0 + 2.9, 0, 0.8);
  for (const [r, y, dz] of [[0.55, FH + 1.4, -0.2], [0.38, FH + 0.85, 0.4], [0.27, FH + 0.4, -0.45]]) { const cx = (hx0 + hx) / 2 + 0.2, cz = hz0 + 2 + dz * 0.8; ring('gf', brass, cx, cz, y + 0.02, r, 0.025); ring('gf', glow, cx, cz, y - 0.008, r, 0.015); cyl('gf', black, cx, cz, y, 2 * FH - 0.06, 0.004); }
  lamps.push([X((hx0 + hx) / 2), 3.4, hz0 + 2]);
  place('gf', 'potted_plant_01', hx0 + 0.55, hz0 + 0.6, 0, 0, 0.6);
  /* oficina */
  const ox = (hx + hx1) / 2;
  soft('gf', walnut, ox - 0.8, hz0 + 2.0, ox + 0.8, hz0 + 2.75, 0.72, 0.76, 0.01); for (const x of [ox - 0.75, ox + 0.75]) box('gf', black, x - 0.025, hz0 + 2.05, x + 0.025, hz0 + 2.7, 0, 0.72); collide(ox - 0.8, hz0 + 2.0, ox + 0.8, hz0 + 2.75, 0, 0.8);
  box('gf', black, ox - 0.38, hz0 + 2.12, ox + 0.38, hz0 + 2.15, 0.9, 1.35); box('gf', screen, ox - 0.36, hz0 + 2.151, ox + 0.36, hz0 + 2.155, 0.92, 1.33); box('gf', black, ox - 0.02, hz0 + 2.11, ox + 0.02, hz0 + 2.14, 0.76, 0.92);
  soft('gf', leather, ox - 0.27, hz0 + 2.95, ox + 0.27, hz0 + 3.45, 0.42, 0.52, 0.05); soft('gf', leather, ox - 0.26, hz0 + 3.38, ox + 0.26, hz0 + 3.5, 0.52, 1.05, 0.05); cyl('gf', black, ox, hz0 + 3.2, 0, 0.42, 0.03);
  for (const y of [0.35, 0.85, 1.35, 1.85]) { box('gf', walnut, hx1 - T - 0.32, hz0 + 0.5, hx1 - T, hz0 + 3.6, y, y + 0.03); books('gf', hx1 - T - 0.28, hz0 + 0.6 + y * 0.4, hz0 + 2.2 + y * 0.5, y + 0.03); } collide(hx1 - T - 0.32, hz0 + 0.5, hx1 - T, hz0 + 3.6, 0, 2);
  downlight('gf', ox, hz0 + 2, A); lamps.push([X(ox), 2.3, hz0 + 2]);
  /* toilette y lavadero */
  toilet('gf', hx1 - T, 1, zs0 + 0.45, 0, false); vanity('gf', hx1 - T, 1, zs0 + 0.85, zs0 + 1.7, 0, 1);
  for (const z of [zs0 + 2.2, zs0 + 2.9]) { soft('gf', white, hx1 - T - 0.65, z, hx1 - T, z + 0.65, 0, 0.86, 0.03); ring('gf', steel, hx1 - T - 0.655, z + 0.32, 0.45, 0.2, 0.025, 0); collide(hx1 - T - 0.65, z, hx1 - T, z + 0.65, 0, 0.9); }
  box('gf', stoneTop, hx1 - T - 0.66, zs0 + 2.2, hx1 - T, zs0 + 3.55, 0.87, 0.91);
  /* living */
  tvWall('gf', hx0 + T, hz1 + 1.0, 0, 3.2);
  const sx = hx0 + 2.9, s0 = hz1 - 0.4, s1 = hz1 + 2.4;
  soft('gf', cushion, sx, s0, sx + 1.05, s1, 0.12, 0.42, 0.07); for (let i = 0; i < 4; i++) { const w = (s1 - s0 - 0.36) / 4, z = s0 + 0.18 + i * w; soft('gf', cushion, sx + 0.02, z, sx + 0.83, z + w - 0.02, 0.38, 0.54, 0.075); soft('gf', cushion, sx + 0.73, z, sx + 1.03, z + w - 0.02, 0.5, 0.92, 0.13); }
  for (const z of [s0, s1 - 0.19]) soft('gf', cushion, sx, z, sx + 1.05, z + 0.19, 0.3, 0.68, 0.09); for (const [z, mt] of [[s0 + 0.45, cushion2], [s1 - 0.45, throwM]]) soft('gf', mt, sx + 0.6, z - 0.18, sx + 0.76, z + 0.18, 0.54, 0.9, 0.08);
  collide(sx, s0, sx + 1.05, s1, 0, 0.9); blob('gf', sx - 0.25, s0 - 0.2, sx + 1.3, s1 + 0.2, 0.018);
  box('gf', rugM, hx0 + 0.9, hz1 - 0.6, sx + 0.7, hz1 + 2.6, 0.002, 0.014);
  cyl('gf', stoneTop, hx0 + 2.0, hz1 + 1.0, 0.33, 0.37, 0.48); cyl('gf', brass, hx0 + 2.0, hz1 + 1.0, 0.02, 0.33, 0.14, 0.24); books('gf', hx0 + 1.8, hz1 + 0.9, hz1 + 1.1, 0.37, 0.22); vase('gf', hx0 + 2.2, hz1 + 0.8, 0.37, 0.8); collide(hx0 + 1.52, hz1 + 0.52, hx0 + 2.48, hz1 + 1.48, 0, 0.45);
  /* comedor para 10 */
  const cx = hx0 + 3.0, t0 = ez - 3.95, t1 = ez - 1.25;
  soft('gf', walnut, cx - 0.55, t0, cx + 0.55, t1, 0.72, 0.77, 0.022); for (const z of [t0 + 0.55, t1 - 0.55]) soft('gf', stoneTop, cx - 0.22, z - 0.16, cx + 0.22, z + 0.16, 0, 0.72, 0.05);
  collide(cx - 0.55, t0, cx + 0.55, t1, 0, 0.8); blob('gf', cx - 1.2, t0 - 0.6, cx + 1.2, t1 + 0.6, 0.006);
  const chair = (x, z, dx, dz) => { soft('gf', cushion, x - 0.23, z - 0.23, x + 0.23, z + 0.23, 0.42, 0.5, 0.035); soft('gf', cushion, x + dx * 0.23 - (dx ? 0.04 : 0.22), z + dz * 0.23 - (dz ? 0.04 : 0.22), x + dx * 0.23 + (dx ? 0.04 : 0.22), z + dz * 0.23 + (dz ? 0.04 : 0.22), 0.52, 0.9, 0.035);
    for (const a of [-0.19, 0.19]) for (const b of [-0.19, 0.19]) cyl('gf', black, x + a, z + b, 0, 0.43, 0.012, 0.018); };
  for (let i = 0; i < 4; i++) { const z = t0 + 0.38 + i * 0.65; chair(cx - 0.72, z, -1, 0); chair(cx + 0.72, z, 1, 0); } chair(cx, t0 - 0.2, 0, -1); chair(cx, t1 + 0.2, 0, 1);
  for (const z of [t0 + 0.8, t1 - 0.8]) vase('gf', cx, z, 0.77, 1.1, brass);
  for (const [r, y, dz] of [[0.5, 2.2, -0.6], [0.36, 2.05, 0.55]]) { ring('gf', brass, cx, (t0 + t1) / 2 + dz, y + 0.02, r, 0.022); ring('gf', glow, cx, (t0 + t1) / 2 + dz, y - 0.008, r, 0.014); cyl('gf', black, cx, (t0 + t1) / 2 + dz, y, A, 0.004); }
  curtain('gf', hx0 + T + 0.05, hx0 + T + 0.65, ez - T - 0.14, 0, A); curtain('gf', kx - 0.7, kx - 0.1, ez - T - 0.14, 0, A);
  for (const x of [hx0 + 1.2, hx0 + 4.6]) for (const z of [zs1 + 1.2, hz1 + 0.6, ez - 2.6]) downlight('gf', x, z, A);
  lamps.push([X(cx), 1.9, (t0 + t1) / 2], [X(hx0 + 2), 2.3, hz1 + 1], [X(hx0 + 4), 2.3, zs1 + 1]);
  place('gf', 'potted_plant_04', kx - 0.5, hz1 + 3.2, 0, 0, 0.6);
  /* cocina independiente */
  const fw = W - T, cz0 = hz1 + T;
  const tx0 = kx + 0.1, tw = Math.max(0.3, (hx1 + 2.05 - tx0) / 3);
  for (let i = 0; i < 3; i++) { const a = tx0 + i * tw; soft('gf', i === 2 ? steel : lacq, a + 0.006, cz0, a + tw - 0.006, cz0 + 0.63, 0.08, A - 0.04, 0.008); box('gf', brass, a + 0.08, cz0 + 0.63, a + 0.1, cz0 + 0.655, 0.9, 1.5); }
  for (const [y0, y1] of [[0.85, 1.43], [1.5, 1.9]]) { box('gf', black, tx0 + tw + 0.04, cz0 + 0.63, tx0 + 2 * tw - 0.04, cz0 + 0.645, y0, y1); box('gf', screen, tx0 + tw + 0.08, cz0 + 0.645, tx0 + 2 * tw - 0.08, cz0 + 0.65, y0 + 0.05, y1 - 0.1); }
  collide(tx0, cz0, tx0 + 3 * tw, cz0 + 0.65, 0, A);
  const m0 = hz1 + 1.1, m1 = ez - 0.9, mx = fw - 0.6;
  box('gf', black, mx + 0.05, m0, fw, m1, 0, 0.1); for (let z = m0; z < m1 - 0.3; z += 0.65) { soft('gf', lacq, mx, z + 0.004, fw, Math.min(m1, z + 0.646), 0.1, 0.87, 0.006); box('gf', brass, mx - 0.015, z + 0.12, mx, z + 0.5, 0.79, 0.805); }
  box('gf', stoneTop, mx - 0.04, m0, fw, m1, 0.87, 0.91); box('gf', stoneTop, fw - 0.02, m0, fw, m1, 0.91, 1.5); collide(mx - 0.04, m0, fw, m1, 0, 1);
  box('gf', screen, mx + 0.05, hz1 + 2.2, mx + 0.52, hz1 + 3.0, 0.91, 0.916); for (const [a, b] of [[2.4, 0.17], [2.8, 0.17], [2.4, 0.38], [2.8, 0.38]]) ring('gf', steel, mx + b, hz1 + a, 0.917, 0.075, 0.004);
  box('gf', dark, mx + 0.1, hz1 + 4.4, mx + 0.45, hz1 + 5.1, 0.911, 0.917); cyl('gf', brass, mx + 0.5, hz1 + 4.75, 0.91, 1.3, 0.017); ring('gf', brass, mx + 0.42, hz1 + 4.75, 1.3, 0.08, 0.014, 0);
  for (const [a, b] of [[m0 + 0.7, hz1 + 2.1], [hz1 + 3.1, m1]]) soft('gf', walnut, fw - 0.35, a, fw, b, 1.5, A - 0.04, 0.008);
  soft('gf', black, fw - 0.4, hz1 + 2.15, fw, hz1 + 3.05, 1.6, 1.72, 0.015); box('gf', black, fw - 0.25, hz1 + 2.4, fw, hz1 + 2.8, 1.72, A); box('gf', glow, fw - 0.3, hz1 + 0.9, fw - 0.26, m1 - 0.1, 1.485, 1.498);
  const i0 = kx + 1.35, iz0 = hz1 + 2.0, iz1 = hz1 + 4.8;
  box('gf', lacq, i0 + 0.33, iz0 + 0.1, i0 + 0.98, iz1 - 0.1, 0, 0.88); soft('gf', stoneTop, i0, iz0, i0 + 1.08, iz1, 0.88, 0.94, 0.008); for (const [a, b] of [[iz0, iz0 + 0.06], [iz1 - 0.06, iz1]]) box('gf', stoneTop, i0, a, i0 + 1.08, b, 0, 0.88);
  collide(i0, iz0, i0 + 1.08, iz1, 0, 1); blob('gf', i0 - 0.3, iz0 - 0.25, i0 + 1.35, iz1 + 0.25, 0.006);
  for (let i = 0; i < 4; i++) { const z = iz0 + 0.4 + i * 0.66, x = i0 - 0.2; soft('gf', leather, x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.62, 0.71, 0.04); soft('gf', leather, x - 0.21, z - 0.19, x - 0.15, z + 0.19, 0.72, 0.98, 0.028); cyl('gf', black, x, z, 0.02, 0.62, 0.028); cyl('gf', black, x, z, 0, 0.03, 0.19); }
  for (let i = 0; i < 3; i++) { const z = iz0 + 0.6 + i * 0.8; cyl('gf', black, i0 + 0.55, z, 2.05, A, 0.004); lathe('gf', brass, i0 + 0.55, z, 1.82, [[0.14, 0], [0.12, 0.1], [0.06, 0.2], [0.02, 0.23]]); ball('gf', glow, i0 + 0.55, z, 1.86, 0.055); }
  cyl('gf', walnut, i0 + 0.55, iz1 - 0.7, 0.94, 0.97, 0.2); for (let i = 0; i < 5; i++) ball('gf', fruit, i0 + 0.55 + Math.cos(i * 1.3) * 0.09, iz1 - 0.7 + Math.sin(i * 1.3) * 0.09, 1.01, 0.045);
  for (const x of [kx + 0.8, W - 1.1]) for (const z of [hz1 + 1.4, hz1 + 4.2, ez - 1.2]) downlight('gf', x, z, A);
  lamps.push([X(i0 + 0.5), 1.9, iz0 + 1.4], [X(W - 2), 2.3, ez - 2]);
  /* master */
  const mz = zm + 2.75;
  box('uf', walnut, dm - 0.11, zm + 0.5, dm - 0.06, ez - T - 0.3, U, U + A); for (let z = zm + 0.52; z < ez - T - 0.35; z += 0.11) box('uf', walnut, dm - 0.14, z, dm - 0.11, z + 0.055, U, U + A);
  bed('uf', dm - 0.16, mz, U, 2.0); tvWall('uf', hx0 + T, mz, U, 3.0);
  box('uf', rugM, dm - 3.1, mz - 1.7, dm - 0.7, mz + 1.7, U + 0.002, U + 0.015);
  soft('uf', cushion2, dm - 2.75, mz - 0.65, dm - 2.35, mz + 0.65, U + 0.18, U + 0.46, 0.08); collide(dm - 2.75, mz - 0.65, dm - 2.35, mz + 0.65, U, U + 0.5);
  curtain('uf', hx0 + T + 0.05, hx0 + T + 0.65, ez - T - 0.14, U, A); curtain('uf', dm - 0.75, dm - 0.15, ez - T - 0.14, U, A);
  for (const x of [hx0 + 1.4, dm - 1.4]) for (const z of [zm + 0.8, ez - 0.9]) downlight('uf', x, z, U + A);
  lamps.push([X(dm - 1.2), U + 1.8, mz], [X(hx0 + 1.6), U + 2.2, mz]);
  closet('uf', hx0 + 1.84, zs1 + 0.12, hx0 + 2.34, zm - 0.1, U);
  soft('uf', leather, hx0 + 0.3, zs1 + 1.6, hx0 + 0.65, zs1 + 2.8, U + 0.3, U + 0.46, 0.06); collide(hx0 + 0.3, zs1 + 1.6, hx0 + 0.65, zs1 + 2.8, U, U + 0.5);
  mirrorPlane('uf', 0.8, 2.0, hx0 + 0.9, U + 1.15, zs1 + 0.066, 0); downlight('uf', hx0 + 1.2, zs1 + 1.2, U + A); downlight('uf', hx0 + 1.2, zm - 1.2, U + A); lamps.push([X(hx0 + 1.3), U + 2.3, zs1 + 2]);
  const bx0 = hx0 + 3.6, bx1 = hx0 + 6.4 + m.s, b0 = zs1 + 1.1;
  shower('uf', bx0 + 0.07, bx1 - 0.07, b0 + 0.07, b0 + 1.45, U, b0 + 1.45); toilet('uf', bx1 - 0.06, 1, b0 + 1.95, U, true); toilet('uf', bx1 - 0.06, 1, b0 + 2.75, U, false);
  vanity('uf', bx0 + 0.06, -1, b0 + 1.65, zm - 0.5, U, 2); downlight('uf', (bx0 + bx1) / 2, b0 + 0.8, U + A); downlight('uf', (bx0 + bx1) / 2, zm - 1, U + A); lamps.push([X((bx0 + bx1) / 2), U + 2.3, b0 + 2]);
  /* suite 2 */
  const z2 = hz0 + 2.0;
  bed('uf', W - T - 0.02, z2, U, 1.8); tvWall('uf', hx, z2, U, 2.6); box('uf', rugM, W - 3.4, z2 - 1.4, W - 0.9, z2 + 1.4, U + 0.002, U + 0.014);
  downlight('uf', hx + 1.6, z2, U + A); downlight('uf', W - 1.6, z2, U + A); lamps.push([X(W - 2.5), U + 2.3, z2]);
  closet('uf', m.v2e - 0.56, zs0 + 0.12, m.v2e - 0.06, zs1 - 0.1, U); downlight('uf', hx0 + 5.6, zs0 + 2, U + A);
  { const a = m.v2e, z1 = zs1;
    shower('uf', a + 0.07, W - T, z1 - 1.5, z1 - 0.07, U, z1 - 1.5); toilet('uf', W - T, 1, zs0 + 0.55, U, true); toilet('uf', W - T, 1, zs0 + 1.3, U, false); vanity('uf', W - T, 1, zs0 + 1.65, z1 - 1.65, U, 1);
    downlight('uf', a + 1.2, zs0 + 2, U + A); lamps.push([X(a + 1.3), U + 2.3, zs0 + 2]); }
  /* suite 3 */
  const z3 = ez - 2.3;
  bed('uf', W - T - 0.02, z3, U, 1.6); box('uf', black, dm + 0.06, z3 - 0.7, dm + 0.1, z3 + 0.7, U + 0.9, U + 1.7); box('uf', rugM, W - 3.2, z3 - 1.3, W - 0.9, z3 + 1.3, U + 0.002, U + 0.014);
  downlight('uf', dm + 1.2, z3, U + A); downlight('uf', W - 1.4, z3, U + A); lamps.push([X(W - 2), U + 2.3, z3]);
  { const a = hx0 + 7.4 + m.s, zh = zs1 + (zm - zs1) / 2;
    closet('uf', W - T - 0.5, zs1 + 0.1, W - T, zh - 0.1, U);
    shower('uf', a + 0.07, W - T, zh + 0.07, zh + 1.0, U, zh + 1.0); toilet('uf', W - T, 1, zh + 1.35, U, true); toilet('uf', W - T, 1, zh + 2.0, U, false); vanity('uf', a + 0.06, -1, zh + 1.15, zh + 1.95, U, 1);
    downlight('uf', (a + W) / 2, zs1 + 1, U + A); downlight('uf', (a + W) / 2, zh + 1.4, U + A); lamps.push([X((a + W) / 2), U + 2.3, zh + 1]); }
  for (let z = zs0 + 0.8; z < zm; z += 2.2) downlight('uf', hx0 + 3.0, z, U + A);
  lamps.push([X(hx0 + 3), U + 2.3, zs1]);
  place('uf', 'potted_plant_04', dm - 0.5, ez - 0.6, U, 0, 0.5);
}

/* ---------- jardín, piscina, quincho, gimnasio y frente ---------- */
function outdoor() {
  const { hx0, hx1, ez, hz0 } = m, W = P.W, L = P.L, Pz = m.piscina, q = m.quincho, gy = m.gym;
  for (const [a, b, c, d] of [[0, q[3], Pz[0], L], [Pz[2], q[3], W, L], [Pz[0], q[3], Pz[2], Pz[1]], [Pz[0], Pz[3], Pz[2], L]]) box('site', grass, a, b, c, d, -0.3, -0.02);
  box('site', grass, 0, 0, hx1, hz0, -0.3, -0.02); { const pc = W - 6.15 * (W / 12), hc = hx0 + 1.6, mid = hz0 * 0.5; box('site', washed, pc - 0.7, 0, pc + 0.7, mid, -0.02, 0.012); box('site', washed, Math.min(pc, hc) - 0.7, mid, Math.max(pc, hc) + 0.7, mid + 1.2, -0.02, 0.012); box('site', washed, hc - 0.7, mid + 1.2, hc + 0.7, hz0, -0.02, 0.012); }
  const so = m.solarium; box('site', stoneTop, so[0], so[1], so[2], so[3], -0.02, 0.03);
  for (const z of [so[1] + 1.2, so[1] + 3.2]) place('site', 'mid_century_lounge_chair', (so[0] + so[2]) / 2, z, 0.03, -Math.PI / 2, 1.0);
  // piscina
  box('site', poolM, Pz[0], Pz[1], Pz[2], Pz[3], -1.6, -1.45);
  for (const [a, b, c, d] of [[Pz[0] - 0.02, Pz[1], Pz[0] + 0.02, Pz[3]], [Pz[2] - 0.02, Pz[1], Pz[2] + 0.02, Pz[3]], [Pz[0], Pz[1] - 0.02, Pz[2], Pz[1] + 0.02], [Pz[0], Pz[3] - 0.02, Pz[2], Pz[3] + 0.02]]) box('site', poolM, a, b, c, d, -1.5, -0.03);
  for (const [a, b, c, d] of [[Pz[0] - 0.3, Pz[1] - 0.3, Pz[0], Pz[3] + 0.3], [Pz[2], Pz[1] - 0.3, Pz[2] + 0.3, Pz[3] + 0.3], [Pz[0], Pz[1] - 0.3, Pz[2], Pz[1]], [Pz[0], Pz[3], Pz[2], Pz[3] + 0.3]]) box('site', stoneTop, a, b, c, d, -0.03, 0.05, { round: 0.02 });
  collide(Pz[0], Pz[1], Pz[2], Pz[3], -1, 1);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(Pz[2] - Pz[0], Pz[3] - Pz[1]), waterM); water.userData.own = true; water.rotation.x = -Math.PI / 2; water.position.set(X((Pz[0] + Pz[2]) / 2), -0.1, (Pz[1] + Pz[3]) / 2); layers.site.add(water);
  // quincho nuevo (galería abierta)
  const [a0, b0, a1, b1] = q;
  box('site', concrete, a0, b0, a1, b1, -0.2, 0.002); box('site', tile, a0, b0, a1, b1, 0.002, 0.008);
  box('site', warmGray, a0, b0, a1, b1, 2.72, FH - 0.14); box('site', black, a0, b1, a1, b1 + 0.04, 2.72, FH - 0.14);
  for (const x of [a0 + 0.05, (a0 + a1) / 2, a1 - 0.17]) box('site', black, x, b1 - 0.16, x + 0.12, b1 - 0.04, 0, 2.72, { solid: true });
  for (const z of [b0 + 0.5, b1 - 0.5]) box('site', glow, a0 + 0.5, z, a1 - 0.5, z + 0.04, 2.705, 2.718);
  lamps.push([X(a0 + 2), 2.4, b0 + 2.5], [X(a1 - 2), 2.4, b0 + 2.5]);
  box('site', stone, a0, b0 + 0.3, a0 + 0.8, b0 + 1.8, 0, 0.85, { solid: true }); box('site', stone, a0, b0 + 0.3, a0 + 0.25, b0 + 1.8, 0.85, 1.9); box('site', black, a0, b0 + 0.25, a0 + 0.85, b0 + 1.85, 1.75, 2.1); box('site', black, a0 + 0.05, b0 + 0.8, a0 + 0.45, b0 + 1.3, 2.1, 2.72);
  for (let z = b0 + 0.45; z < b0 + 1.7; z += 0.07) box('site', steel, a0 + 0.28, z, a0 + 0.75, z + 0.015, 1.02, 1.035); box('site', ember, a0 + 0.32, b0 + 0.55, a0 + 0.7, b0 + 1.55, 0.86, 0.9);
  box('site', lacq, a0, b0 + 1.8, a0 + 0.7, b0 + 3.8, 0, 0.86, { solid: true }); box('site', stoneTop, a0, b0 + 1.8, a0 + 0.75, b0 + 3.8, 0.86, 0.9); box('site', steel, a0, b0 + 3.85, a0 + 0.75, b0 + 4.6, 0, 1.85, { solid: true, round: 0.04 });
  box('site', lacq, a0 + 1.7, b0 + 1.4, a0 + 2.15, b0 + 3.6, 0, 1.02, { solid: true }); box('site', stoneTop, a0 + 1.6, b0 + 1.35, a0 + 2.25, b0 + 3.65, 1.02, 1.07, { round: 0.015 });
  for (const z of [1.9, 2.5, 3.1]) place('site', 'bar_chair_round_01', a0 + 2.55, b0 + z, 0, 0, 0.42);
  { const cx = (a0 + a1) / 2 + 0.6, cz = (b0 + b1) / 2, a = cx - 0.99, b = cz - 0.5, c = cx + 0.99, d = cz + 0.5; // mesa de pool 7 pies
    box('site', walnut, a - 0.14, b - 0.14, c + 0.14, d + 0.14, 0.62, 0.8, { round: 0.04 }); box('site', felt, a, b, c, d, 0.8, 0.806);
    for (const [e, f, g, h] of [[a - 0.14, b - 0.14, c + 0.14, b], [a - 0.14, d, c + 0.14, d + 0.14], [a - 0.14, b, a, d], [c, b, c + 0.14, d]]) box('site', walnut, e, f, g, h, 0.8, 0.85, { round: 0.02 });
    for (const x of [a + 0.02, c - 0.02]) for (const z of [b + 0.02, d - 0.02]) cyl('site', walnut, x, z, 0, 0.62, 0.07, 0.1);
    collide(a - 0.15, b - 0.15, c + 0.15, d + 0.15, 0, 1); }
  place('site', 'sofa_02', a1 - 0.6, b0 + 2.6, 0, Math.PI / 2, 2.2);
  // gimnasio en el fondo
  const [g0, h0, g1, h1] = gy;
  box('site', rubber, g0, h0, g1, h1, -0.2, 0.006); box('site', warmGray, g0, h0, g1, h1, 2.85, 3.05);
  for (const [a, b, c, d] of [[g0, h0, g0 + 0.15, h1], [g1 - 0.15, h0, g1, h1], [g0, h1 - 0.15, g1, h1], [g0, h0, g0 + 0.4, h0 + 0.15], [g0 + 1.5, h0, g1, h0 + 0.15]]) box('site', sand, a, b, c, d, 0, 2.85, { solid: true });
  box('site', sand, g0 + 0.4, h0, g0 + 1.5, h0 + 0.15, 2.3, 2.85); box('site', glass, g0 + 1.6, h0 - 0.01, g1 - 0.2, h0, 0.1, 2.3);
  mirrorPlane('site', g1 - g0 - 0.6, 1.9, (g0 + g1) / 2, 1.15, h1 - 0.16, Math.PI);
  soft('site', black, g1 - 1.2, h0 + 1.0, g1 - 0.5, h0 + 2.9, 0.08, 0.25, 0.03); for (const x of [g1 - 1.18, g1 - 0.56]) box('site', black, x, h0 + 2.7, x + 0.04, h0 + 2.75, 0.2, 1.2); box('site', screen, g1 - 1.1, h0 + 2.7, g1 - 0.6, h0 + 2.75, 1.05, 1.3); collide(g1 - 1.2, h0 + 1.0, g1 - 0.5, h0 + 2.9, 0, 1.3);
  soft('site', leather, g0 + 1.2, h0 + 2.2, g0 + 1.55, h0 + 3.5, 0.4, 0.5, 0.04); for (const z of [2.3, 3.35]) cyl('site', black, g0 + 1.37, h0 + z, 0, 0.4, 0.03); collide(g0 + 1.2, h0 + 2.2, g0 + 1.55, h0 + 3.5, 0, 0.55);
  for (let i = 0; i < 5; i++) for (const y of [0.45, 0.85]) { const x = g0 + 0.4, z = h0 + 2.0 + i * 0.4; box('site', black, x - 0.15, z - 0.015, x + 0.15, z + 0.015, y, y + 0.03); for (const e of [-0.15, 0.15]) ball('site', black, x + e, z, y + 0.015, 0.06 + i * 0.008); }
  box('site', black, g0 + 0.2, h0 + 1.8, g0 + 0.6, h0 + 3.8, 0.38, 0.44); collide(g0 + 0.2, h0 + 1.8, g0 + 0.6, h0 + 3.8, 0, 1);
  downlight('site', (g0 + g1) / 2, h0 + 1.4, 2.85); downlight('site', (g0 + g1) / 2, h0 + 3.6, 2.85); lamps.push([X((g0 + g1) / 2), 2.4, h0 + 2.5]);
  // vegetación
  for (const [x, z, h] of [[0.7, q[3] + 0.9, 3.6], [W - 0.7, q[3] + 0.9, 4.2], [W - 0.7, L - 1.1, 4.4], [gy[2] + 0.7, L - 1.0, 3.6], [0.7, 4.5, 3.2]]) palm(x, z, h);
  for (let z = q[3] + 0.4; z < L - 0.4; z += 0.7) { foliage(W - 0.3, z, 0.3, 0.28, 0.32, 40, 0.28); if (z < gy[1] - 0.3) foliage(0.3, z, 0.3, 0.28, 0.32, 40, 0.28); }
  for (let z = 0.8; z < hz0 - 0.5; z += 0.7) foliage(0.3, z, 0.3, 0.28, 0.32, 40, 0.28);
  for (let x = hx0 + 2.8; x < hx1 - 0.3; x += 0.6) foliage(x, hz0 - 0.45, 0.2, 0.28, 0.22, 34, 0.24);
  for (let x = 0.5; x < hx1 - 0.3; x += 0.6) if (x < hx0 + 0.7 || x > hx0 + 2.6) foliage(x, 0.55, 0.22, 0.28, 0.25, 34, 0.24);
  fachada();
}

/* ---------- fachada según la referencia del propietario ---------- */
const lienzo = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
const piedraGris = (() => { const t = lienzo(512, 512, (g, w, h) => { g.fillStyle = '#56524d'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h;) { const a = 18 + Math.random() * 16; for (let x = -Math.random() * 60; x < w;) { const l = 40 + Math.random() * 90, v = 120 + Math.random() * 75; g.fillStyle = `rgb(${v},${v - 4},${v - 11})`; g.fillRect(x + 1, y + 1, l - 3, a - 3);
        for (let i = 0; i < l * a / 14; i++) { const d = v + Math.random() * 46 - 23; g.fillStyle = `rgba(${d},${d - 3},${d - 9},.7)`; g.fillRect(x + 1 + Math.random() * (l - 6), y + 1 + Math.random() * (a - 6), 3, 2); } x += l; } y += a; } });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; const mt = std(0xffffff, 0.95, 0, { map: t, bumpMap: t, bumpScale: 2 }); mt.userData.scale = 1.1; return mt; })();
const revoque = std(0xc3b7a4, 0.95, 0, { normalMap: plaster.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) }); revoque.userData.scale = 1.6;
const negro = std(0x1c1d20, 0.5, 0.35), ranura = std(0x4a4c52, 0.45, 0.6), poste = std(0x1f3a2c, 0.5, 0.4), hojaM = (() => { const t = lienzo(128, 256, (g) => { g.fillStyle = '#2f6b2c'; g.beginPath(); g.moveTo(64, 250); g.bezierCurveTo(-8, 180, 6, 60, 64, 4); g.bezierCurveTo(122, 60, 136, 180, 64, 250); g.fill();
  g.strokeStyle = '#8fb35a'; g.lineWidth = 4; g.beginPath(); g.moveTo(64, 250); g.lineTo(64, 14); g.stroke(); g.lineWidth = 1.5; g.strokeStyle = '#4c8a3c'; for (let y = 40; y < 225; y += 14) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(64, y + 16); g.lineTo(64 + s * 46, y - 6); g.stroke(); } });
  return std(0xffffff, 0.7, 0, { map: t, alphaTest: 0.5, side: THREE.DoubleSide }); })();
const halo = new THREE.MeshBasicMaterial({ color: 0xffb45a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, map: lienzo(128, 128, g => { const r = g.createRadialGradient(64, 64, 2, 64, 64, 62); r.addColorStop(0, '#fff'); r.addColorStop(0.35, '#777'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); }) });
/* mancha de luz sobre un muro que mira a la calle */
function luz(x, y, z, w, h) { const g = new THREE.PlaneGeometry(w, h); g.rotateY(PI); g.translate(X(x), y, z); push('site', halo, g); }
function planton(x, z, y0) {
  for (let k = 0; k < 13; k++) { const a = k * 2.4, len = 0.68 + (k % 3) * 0.17, alto = 0.3 + (k % 5) * 0.17, dx = Math.cos(a) * (0.1 + (k % 4) * 0.16), dz = Math.sin(a) * 0.09;
    const g = new THREE.PlaneGeometry(len * 0.6, len, 1, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = p.getY(i) / len + 0.5; p.setZ(i, -v * v * 0.18); } g.computeVertexNormals();
    g.translate(0, len / 2, 0); g.rotateZ(-dx * 1.9); g.rotateX(dz * 1.6); g.translate(X(x) - dx * 0.55, y0 + alto, z + dz); push('site', hojaM, g);
    cyl('site', poste, x + dx * 0.3, z + dz * 0.5, y0, y0 + alto + 0.08, 0.012); }
}
function fachada() {
  const W = P.W, H = P.fachada, u = W / 12;
  const g0 = W - 4.6 * u, g1 = W - 0.4 * u, p1 = g0 - 0.9 * u, p0 = p1 - 1.3, a = p0 - 0.85 * u; // portón, puerta y pilares
  const muro = (x0, x1, y0, y1) => box('site', revoque, x0, 0, x1, 0.25, y0, y1, { solid: y0 < 1 });
  muro(0, a, 0, H); muro(a, p0, 2.9, H); muro(p0, p1, 2.65, H); muro(p1, g0, 2.9, H); muro(g0, g1, 2.4, H); muro(g1, W, 0, H);
  box('site', stoneTop, 0, -0.05, W, 0.3, H, H + 0.07);
  // pilares de piedra gris y alero negro
  for (const [x0, x1] of [[a, p0], [p1, g0]]) { box('site', piedraGris, x0, -0.12, x1, 0.25, 0, 2.9, { solid: true }); const c = (x0 + x1) / 2;
    cyl('site', glow, c, -0.24, 0.005, 0.03, 0.055); luz(c, 0.45, -0.126, 0.75, 1.15); luz(c, 2.62, -0.126, 0.8, 0.75); lamps.push([X(c), 0.45, -0.5]); }
  box('site', negro, a, -0.6, g0, 0.25, 2.9, 3.42);
  for (const x of [a + 0.55, (p0 + p1) / 2, g0 - 0.55]) cyl('site', glow, x, -0.4, 2.882, 2.9, 0.055);
  lamps.push([X((p0 + p1) / 2), 2.55, -0.55]);
  // banda izquierda con spots y banda sobre el portón con tira de luz
  box('site', negro, 0.02, -0.2, a, 0.02, 2.62, 3.0);
  for (const x of [a * 0.2, a * 0.8]) { cyl('site', glow, x, -0.1, 2.6, 2.62, 0.05); luz(x, 2.1, -0.012, 1.2, 1.3); }
  box('site', negro, g0, -0.14, g1 + 0.15, 0.02, 2.42, 2.85); box('site', glow, g0 + 0.05, -0.05, g1 - 0.05, -0.02, 2.385, 2.41); luz((g0 + g1) / 2, 2.28, -0.02, g1 - g0 + 0.4, 0.4);
  // apliques altos
  for (const x of [1.0 * u, W - 1.15 * u]) { box('site', negro, x - 0.07, -0.11, x + 0.07, 0, 3.45, 3.7); luz(x, 4.05, -0.015, 0.75, 1.1); luz(x, 3.2, -0.015, 0.45, 0.55); }
  // cantero de piedra con plantas iluminadas
  box('site', piedraGris, 0.22 * u, -0.5, a, -0.02, 0, 0.5, { solid: true }); box('site', dark, 0.28 * u, -0.44, a - 0.06, -0.06, 0.5, 0.505);
  for (const f of [0.25, 0.75]) { const x = 0.22 * u + (a - 0.22 * u) * f; planton(x, -0.25, 0.5); ball('site', glow, x, -0.4, 0.53, 0.04); luz(x, 1.15, -0.012, 1.5, 1.7); lamps.push([X(x), 0.8, -0.6]); }
  for (let x = 0.4 * u; x < a - 0.15; x += 0.3) foliage(x, -0.27, 0.62, 0.2, 0.13, 40, 0.17);
  // puerta peatonal: negra, ranuras horizontales y barral de acero
  const d = leaf('site', { x0: p0, x1: p1, z: 0.04, along: 'x', y0: 0, h: 2.65, mat: negro, label: 'puerta de calle', handle: false, t: 0.07 });
  const pieza = (grp, mt, bw, bh, bd, px, py, pz) => { const me_ = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mt); me_.userData.own = true; me_.position.set(px, py, pz); grp.add(me_); };
  for (const y of [0.53, 1.06, 1.59, 2.12]) for (const z of [-0.037, 0.037]) pieza(d.mesh, ranura, p1 - p0 - 0.02, 0.012, 0.004, 0, y, z);
  const hx_ = 0.42; pieza(d.mesh, steel, 0.035, 1.35, 0.03, hx_, 1.25, -0.09); for (const y of [0.65, 1.85]) pieza(d.mesh, steel, 0.025, 0.025, 0.07, hx_, y, -0.055);
  box('site', stoneTop, p0, -0.18, p1, 0.02, 0.0, 0.025);
  // portón seccional: sube por delante de la cochera
  const gd = leaf('site', { x0: g0, x1: g1, z: 0.06, along: 'x', y0: 0, h: 2.4, mat: negro, label: 'portón', handle: false, t: 0.06 });
  gd.lift = 2.4; for (let y = 0.4; y < 2.3; y += 0.4) pieza(gd.mesh, ranura, g1 - g0 - 0.02, 0.014, 0.004, 0, y, -0.033);
  // número retroiluminado y portero
  const cx = (p1 + g0) / 2, num = lienzo(256, 128, g => { g.fillStyle = '#ffdfa6'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#141416'; g.font = 'bold 86px Helvetica,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(P.numero || '').slice(0, 5), 128, 68); });
  if (P.numero) { const n = new THREE.PlaneGeometry(0.56, 0.28); n.rotateY(PI); n.translate(X(cx), 1.88, -0.135); push('site', new THREE.MeshBasicMaterial({ map: num }), n); luz(cx, 1.88, -0.128, 1.0, 0.65); }
  box('site', negro, cx - 0.09, -0.16, cx + 0.09, -0.12, 1.2, 1.52); box('site', screen, cx - 0.05, -0.165, cx + 0.05, -0.16, 1.4, 1.47); box('site', steel, cx - 0.02, -0.17, cx + 0.02, -0.16, 1.27, 1.31);
}

/* ---------- entorno: calle, vereda, medianeras y vecinos (aproximados) ---------- */
function base() {
  const W = P.W, L = P.L;
  box('base', washed, 0, -2.2, W, -0.02, -0.3, 0.004);
  for (const [a, b, c, d] of [[0, -2.2, W, -2.05], [0, -0.17, W, -0.02], [0, -2.05, 0.15, -0.17], [W - 0.15, -2.05, W, -0.17], [0.15, -2.2, 0.16, -2.19]]) box('base', black, a, b, c, d, 0.004, 0.008);
  box('base', grass, -20, -3, 32, -2.2, -0.3, -0.015); box('base', concrete, -20, -2.2, 0, 0, -0.3, -0.015); box('base', concrete, W, -2.2, 32, 0, -0.3, -0.015);
  box('base', asphalt, -20, -11, 32, -3, -0.4, -0.08); box('base', concrete, -20, -13, 32, -11, -0.3, -0.015);
  box('base', grass, -20, 0, -0.15, L + 5, -0.35, -0.04); box('base', grass, W + 0.15, 0, 32, L + 5, -0.35, -0.04); box('base', grass, -0.15, L, W + 0.15, L + 5, -0.35, -0.04);
  for (const x of [-0.15, W]) box('base', white, x, 0.22, x + 0.15, L, 0, 2.4, { solid: true });
  box('base', white, 0, L - 0.15, W, L, 0, 2.4, { solid: true });
  const nb = [std(0xb9a98f, 0.9), std(0x9aa4b0, 0.9), std(0xc9c0b0, 0.9), std(0x9a5a3c, 0.9), std(0x55665a, 0.9)];
  [[-10, 5, -0.3, 22, 3.6, 0, 4], [-9, 26, -1, 40, 3, 2, 3], [-6, L + 0.3, 6, L + 9, 3, 1, 2], [6.5, L + 0.3, W + 4, L + 8, 3.2, 0, 3], [W + 9, 12, W + 16, 24, 3, 2, 1],
    [-8, -22, 1, -14, 4, 2, 4], [3, -23, 12, -14, 6, 1, 3], [14, -21, 22, -14, 3.5, 0, 4]].forEach(([a, b, c, d, h, wm, rm]) => {
    box('base', nb[wm], a, b, c, d, 0, h, { solid: true }); box('base', nb[rm], a - 0.1, b - 0.1, c + 0.1, d + 0.1, h, h + 0.12);
    if (b < 0) for (let x = a + 1; x < c - 1.5; x += 2.4) box('base', screen, x, d, x + 1.2, d + 0.03, 1.0, 2.2);
  });
  for (const x of [-6, W + 7]) { cyl('base', concrete, x, -2.6, 0, 7, 0.14, 0.1); ball('base', glow, x, -2.6, 7.05, 0.16, 0.6); lamps.push([X(x), 5, -2.6]); }
  // árbol grande sobre la vereda, a la derecha (se ve en la foto y en el satélite): hay que confirmar dónde está el tronco
  { const curva = new THREE.CatmullRomCurve3([[W + 0.02, 0, -1.7], [W - 0.08, 1.7, -1.7], [W - 0.45, 3.5, -1.72], [W - 0.9, 5.4, -1.75]].map(v => new THREE.Vector3(X(v[0]), v[1], v[2]))); const g = new THREE.TubeGeometry(curva, 20, 0.2, 12); push('base', std(0x5a4636, 1, 0, { normalMap: stone.normalMap }), g); }
  collide(W - 0.26, -1.98, W + 0.3, -1.42, 0, 3); foliage(W - 1.0, -1.8, 5.7, 2.9, 1.3, 1100, 0.42, 'base');
  cyl('base', std(0x1f3a2c, 0.5, 0.4), W * 0.115, -1.9, 0, 7.2, 0.085, 0.07); collide(W * 0.115 - 0.09, -1.99, W * 0.115 + 0.09, -1.81, 0, 7);
}

/* ---------- estado actual (volúmenes aproximados) ---------- */
function actual() {
  const { ex0: hx0, hx1, hz0, hz1 } = m, W = P.W;
  box('now', grass, 0, 0, W, P.L - 0.15, -0.3, -0.02); box('now', concrete, hx1, 0, W, hz1 + 4, -0.02, 0.004); box('now', concrete, hx0, hz1, hx1, hz1 + 4, -0.02, 0.004);
  box('now', oldPaint, hx0, hz0, hx1, hz1, 0, 3.0, { solid: true }); box('now', corrug, hx0 + 0.15, hz0 + 0.15, hx1 - 0.15, hz1 - 0.15, 3.0, 3.06);
  for (const [a, b, c, d] of [[hx0, hz0, hx1, hz0 + 0.15], [hx0, hz1 - 0.15, hx1, hz1], [hx0, hz0, hx0 + 0.15, hz1], [hx1 - 0.15, hz0, hx1, hz1]]) box('now', oldPaint, a, b, c, d, 3.0, 3.3);
  cyl('now', corrug, hx1 - 1.2, hz0 + 6, 3.06, 4.3, 0.55);
  box('now', black, hx0 + 4.2, hz0 - 0.03, hx0 + 5.1, hz0, 0, 2.1); for (const x of [0.6, 2.2]) box('now', screen, hx0 + x, hz0 - 0.03, hx0 + x + 1.0, hz0, 1.0, 2.1);
  // muro bajo y reja actuales
  box('now', white, 0, 0, W - 4, 0.2, 0, 0.9, { solid: true }); for (let x = 0.1; x < W - 4; x += 0.14) box('now', black, x, 0.08, x + 0.025, 0.11, 0.9, 1.5);
  for (const s of m.secundarias) { const [a, b, c, d] = s.rect; box('now', s.h < 1 ? oldBlue : oldPaint, a, b, c, d, 0, s.h - 0.1, { solid: true }); box('now', s.h < 1 ? oldBlue : s.h > 2.35 ? corrug : oldRoof, a - 0.1, b - 0.1, c + 0.1, d + 0.1, s.h - 0.1, s.h); }
  for (const [x, z] of [[2, 25], [3.8, 27.5]]) { cyl('now', trunk, x, z, 0, 1.8, 0.14); foliage(x, z, 2.6, 1.5, 1.1, 300, 0.4, 'now'); }
}

/* ---------- comparación ---------- */
function compare() {
  const { ex0: hx0, hx1, hz0, hz1 } = m, W = P.W, T = 0.2;
  box('cmp', concrete, 0, 0, W, P.L - 0.15, -0.3, -0.01);
  box('cmp', stoneTop, hx0, hz0, hx1, hz1, -0.01, 0.01);
  const onOld = s => { const [c0, c1, u0, u1] = s.axis === 0 ? [hx0, hx1, hz0, hz1] : [hz0, hz1, hx0, hx1]; return (Math.abs(s.c - c0) < 0.01 || Math.abs(s.c - c1) < 0.01) && s.s >= u0 - 0.01 && s.e <= u1 + 0.01; };
  const wallAt = (mat, s, y0, y1, t = T) => s.axis === 0 ? box('cmp', mat, s.c - t / 2, s.s, s.c + t / 2, s.e, y0, y1) : box('cmp', mat, s.s, s.c - t / 2, s.e, s.c + t / 2, y0, y1);
  for (const s of segs) if (s.floor === 'PB' && !onOld(s)) wallAt(cmpNew, s, 0, 1.1, s.ext ? T : 0.12);
  // perímetro existente: gris se conserva, rojo se abre
  wallAt(cmpDemo, { axis: 0, c: hx0, s: hz0, e: hz1 }, 0, 2.0);
  for (const s of [{ axis: 0, c: hx1, s: hz0, e: hz1 }, { axis: 1, c: hz0, s: hx0, e: hx1 }]) wallAt(cmpOld, s, 0, 1.3);
  wallAt(cmpDemo, { axis: 1, c: hz1, s: hx0, e: hx1 }, 0, 2.0);
  for (const s of segs) if (s.floor === 'PA') wallAt(cmpUp, s, FH, FH + 2.2, 0.12);
  for (const [a, b, c, d] of m.columnas) box('cmp', cmpCol, a - 0.03, b - 0.03, c + 0.03, d + 0.03, 0, FH);
  for (const x of [hx1 + 0.02, W - P.columna - 0.02]) box('cmp', cmpCol, x, hz0, x + P.columna, hz1, FH - 0.25, FH);
  box('cmp', cmpDemo, hx0, hz0, hx1, hz1, 3.0, 3.15);
  for (const s of m.secundarias) { const [a, b, c, d] = s.rect; box('cmp', cmpDemo, a, b, c, d, 0, s.h); }
  for (const [a, b, c, d] of [m.quincho, m.gym, m.piscina]) box('cmp', cmpNew, a + 0.05, b + 0.05, c - 0.05, d - 0.05, -0.01, 0.06);
  for (const [x, z] of columnasExistentes()) box('cmp', cmpOld, x - 0.15, z - 0.15, x + 0.15, z + 0.15, 0, FH);
}
const columnasExistentes = () => String(P.colExist || '').split(';').map(s => s.trim().split(/[ ,/]+/).map(Number)).filter(a => a.length === 2 && a.every(isFinite));

/* ---------- armado ---------- */
function clearAll() {
  for (const g of Object.values(layers)) for (const o of [...g.children]) { g.remove(o); if (o.userData.mirror) { o.dispose(); o.geometry.dispose(); } else o.traverse(c => c.userData.own && c.geometry.dispose()); }
  colliders.length = 0; doors.length = 0; rejas = []; cams = []; lamps.length = 0; segs = []; for (const k of Object.keys(batch)) delete batch[k];
}
function flush() {
  for (const { layer, mat, list } of Object.values(batch)) {
    list.forEach(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); });
    const mesh = new THREE.Mesh(mergeGeometries(list), mat); mesh.userData.own = true; mesh.castShadow = !mat.transparent && mat !== glow; mesh.receiveShadow = true; layers[layer].add(mesh);
    list.forEach(g => g.dispose());
  }
}
function build() {
  const model = modelo(P), v = validar(model); if (v.err.length) return v;
  clearAll(); gen++; m = model; FH = P.altura + 0.3; RISE = FH / 17; CX = P.W / 2;
  curMode = undefined; base();
  curMode = 'proy'; walls('PB'); walls('PA'); shell(); interiors(); outdoor(); seguridad();
  curMode = 'act'; actual();
  curMode = undefined; compare();
  flush(); return v;
}

/* ---------- seguridad: rejas, cerco eléctrico, cámaras, alarma ---------- */
let rejas = [], cams = [], rejasCerradas = false, cctv = null;
const rojo = new THREE.MeshBasicMaterial({ color: 0xff2a20 }), amarillo = std(0xf2c318, 0.6), alambre = std(0xc9ccd2, 0.35, 0.85);
/* hacia dónde queda el exterior de una abertura: null si es interior */
function afuera(h) {
  if (h.axis === 1) return Math.abs(h.c - m.hz0) < EPS ? -1 : Math.abs(h.c - m.ez) < EPS ? 1 : null;
  return Math.abs(h.c - m.hx1) < EPS && h.a < m.hz1 ? 1 : null;
}
function rejaFija(h, y0, dir) {
  const d = (h.axis === 1 ? h.c + (dir < 0 ? 0 : 0) : h.c) + dir * 0.13, n = Math.ceil((h.b - h.a) / 0.12);
  const barra = (a, b, c0, c1) => h.axis === 1 ? box('gf', black, a, d - 0.012, b, d + 0.012, y0 + c0, y0 + c1) : box('gf', black, d - 0.012, a, d + 0.012, b, y0 + c0, y0 + c1);
  for (let i = 0; i <= n; i++) { const p = h.a + (h.b - h.a) * i / n; barra(p - 0.009, p + 0.009, h.sill, h.head); }
  for (const y of [h.sill, (h.sill + h.head) / 2, h.head - 0.04]) barra(h.a, h.b, y, y + 0.04);
}
function rejaCorrediza(h, y0, dir, x0, x1, z, along, hh, glassLeaf) {
  const d = leaf('gf', { x0, x1, z: z + dir * 0.13, along, y0: y0 + h.sill, h: hh, mat: black, slide: true, label: null, handle: false });
  const w = x1 - x0, gs = [], bar = (bw, bh, px, py) => { const g = new THREE.BoxGeometry(bw, bh, 0.025); g.translate(px, py, 0); gs.push(g); };
  for (let i = 0; i <= Math.ceil(w / 0.13); i++) bar(0.018, hh, -w / 2 + w * i / Math.ceil(w / 0.13), hh / 2);
  for (const y of [0.04, hh * 0.45, hh - 0.04]) bar(w, 0.045, 0, y);
  d.mesh.traverse(c => c.userData.own && c.geometry.dispose()); d.mesh.clear();
  const me_ = new THREE.Mesh(mergeGeometries(gs), black); me_.userData.own = true; d.mesh.add(me_); gs.forEach(g => g.dispose());
  d.dir = glassLeaf.dir; d.dist = glassLeaf.dist;
  d.open = d.target = rejasCerradas ? 0 : 1; d.col.off = !rejasCerradas; d.mesh.position.x = d.baseX + (d.dir || 1) * d.dist * d.open;
  rejas.push(d);
}
function camara(layer, nombre, pos, mira) {
  const p = new THREE.Vector3(X(pos[0]), pos[1], pos[2]), t = new THREE.Vector3(X(mira[0]), mira[1], mira[2]);
  const g = new THREE.Group(); g.position.copy(p); g.lookAt(t);
  const parte = (geo, mt, z) => { const o = new THREE.Mesh(geo, mt); o.userData.own = true; o.position.z = z; g.add(o); return o; };
  parte(new THREE.BoxGeometry(0.13, 0.12, 0.24), white, 0);
  parte(new THREE.CylinderGeometry(0.043, 0.043, 0.04, 14), black, 0.135).rotation.x = Math.PI / 2;
  parte(new THREE.SphereGeometry(0.014, 8, 8), rojo, 0.125).position.set(0.045, 0.04, 0.125);
  layers[layer].add(g); cams.push({ nombre, p, t });
}
function cerco(axis, c, s, e, y) { // postes y 5 hilos sobre el muro
  const at = (a, b, y0, y1, mt, g) => axis === 0 ? box('site', mt, c - g, a, c + g, b, y0, y1) : box('site', mt, a, c - g, b, c + g, y0, y1);
  for (let p = s; p <= e + 0.01; p += (e - s) / Math.max(1, Math.round((e - s) / 1.6))) at(p - 0.015, p + 0.015, y, y + 0.75, black, 0.015);
  for (let k = 1; k <= 5; k++) at(s, e, y + k * 0.14, y + k * 0.14 + 0.008, alambre, 0.004);
}
function foco(x, y, z) { box('site', black, x - 0.11, z - 0.05, x + 0.11, z + 0.05, y, y + 0.14); box('site', glow, x - 0.09, z - 0.056, x + 0.09, z + 0.056, y + 0.02, y + 0.05); lamps.push([X(x), y - 0.2, z]); }
function seguridad() {
  const { hx0, hz0, ez } = m, W = P.W, L = P.L, H = P.fachada;
  cerco(1, 0.12, 0.1, W - 0.1, H + 0.07);
  for (const x of [-0.07, W + 0.07]) { cerco(0, x, 0.3, hz0 - 0.1, 2.4); cerco(0, x, ez + 0.1, L - 0.1, 2.4); }
  cerco(1, L - 0.07, 0.1, W - 0.1, 2.4);
  const cartel = lienzo(256, 160, g => { g.fillStyle = '#f2c318'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#111'; g.textAlign = 'center'; g.font = 'bold 30px Helvetica,Arial'; g.fillText('⚡ PELIGRO', 128, 52); g.fillText('CERCO', 128, 98); g.fillText('ELÉCTRICO', 128, 134); });
  const cm = new THREE.MeshBasicMaterial({ map: cartel });
  for (const x of [0.55, W - 0.55]) { const g = new THREE.PlaneGeometry(0.34, 0.21); g.rotateY(Math.PI); g.translate(X(x), H - 0.3, -0.016); push('site', cm, g); }
  // sirena con baliza y focos con sensor
  box('site', white, W * 0.3 - 0.14, -0.08, W * 0.3 + 0.14, 0, H - 0.45, H - 0.25); box('site', rojo, W * 0.3 - 0.1, -0.09, W * 0.3 + 0.1, -0.08, H - 0.31, H - 0.27);
  foco(1.2, 2.7, hz0 - 0.08); foco(W - 0.5, 2.7, hz0 - 0.08); foco(1.0, 2.45, ez + 0.1); foco(W - 1.0, 2.45, ez + 0.1); foco(W - 0.4, 2.45, L - 0.25);
  camara('site', 'Vereda y puerta', [0.35, H - 0.55, -0.8], [W * 0.7, 0, -2.6]);
  camara('site', 'Portón y cochera', [W - 0.25, 2.55, hz0 - 0.2], [W - 3.2, 0.5, 0.4]);
  camara('site', 'Jardín delantero', [0.25, 3.1, 0.5], [W * 0.55, 0.6, hz0]);
  camara('site', 'Quincho', [0.3, 2.55, ez + 0.25], [W * 0.65, 0.4, ez + 4.2]);
  camara('site', 'Fondo y piscina', [W - 2.0, 3.1, L - 0.3], [3, 0.3, ez + 3]);
  const h = m.PB.ambientes[0].rect;
  camara('gf', 'Hall de entrada', [h[2] - 0.35, 2.6, h[3] - 0.3], [h[0] + 0.6, 0.6, h[1] + 0.4]);
  // teclado de alarma, sensores de movimiento, tablero eléctrico y respaldo
  const kz = (h[1] + h[3]) / 2; box('gf', black, hx0 + 0.1, kz - 0.09, hx0 + 0.13, kz + 0.09, 1.25, 1.5); box('gf', screen, hx0 + 0.13, kz - 0.065, hx0 + 0.134, kz + 0.065, 1.38, 1.47); box('gf', rojo, hx0 + 0.13, kz - 0.01, hx0 + 0.135, kz + 0.01, 1.29, 1.31);
  for (const r of m.PB.ambientes) if (/living|cocina|hall|oficina/i.test(r.nombre || r.tipo)) { const x = r.rect[0] + 0.3, z = r.rect[1] + 0.3; ball('gf', white, x, z, P.altura - 0.02, 0.07); ball('gf', rojo, x + 0.05, z + 0.05, P.altura - 0.06, 0.009); }
  const lv = m.PB.ambientes.find(r => /lavadero/i.test(r.nombre || r.tipo));
  if (lv) { const [, b, c] = lv.rect; box('gf', steel, c - 0.2, b + 0.35, c - 0.1, b + 0.85, 1.2, 1.9); box('gf', black, c - 0.21, b + 0.42, c - 0.2, b + 0.78, 1.45, 1.6); box('gf', dark, c - 0.45, b + 1.0, c - 0.1, b + 1.45, 0, 0.5, { solid: true }); }
}
function verCamara(i) {
  if (i === null) { cctv = null; camera.fov = fov0; }
  else { if (mode !== 'proy') setMode('proy'); drone = false; view = 'all'; sync(); cctv = (i + cams.length) % cams.length; camera.fov = 88; }
  camera.updateProjectionMatrix(); document.body.classList.toggle('cam', cctv !== null);
  if (cctv !== null) $('camname').textContent = `● CÁMARA ${cctv + 1}/${cams.length} · ${cams[cctv].nombre}`;
}
function cerrarRejas(v) { rejasCerradas = v; for (const d of rejas) { d.target = v ? 0 : 1; if (!v) d.col.off = true; } $('bRejas').textContent = v ? 'Rejas: cerradas' : 'Rejas: abiertas'; $('bRejas').classList.toggle('on', v); }
let fov0;
$('bRejas').onclick = () => { if (mode !== 'proy') setMode('proy'); cerrarRejas(!rejasCerradas); };
$('bCam').onclick = () => { fov0 ??= camera.fov; verCamara(cctv === null ? 0 : null); };
$('camnext').onclick = () => verCamara(cctv + 1);
$('camout').onclick = () => verCamara(null);

/* ---------- luz ---------- */
const sun = new THREE.DirectionalLight(0xfff0dc, 2.6); sun.position.set(14, 24, -12); sun.target.position.set(0, 0, 20);
sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 30, bottom: -30, near: 1, far: 85 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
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
  glow.emissiveIntensity = v ? 3 : 0.25; renderer.toneMappingExposure = v ? 1.05 : 0.95; waterM.emissiveIntensity = v ? 0.9 : 0.05;
  $('bNight').textContent = v ? 'Día' : 'Noche'; slow = 1;
}
/* ---------- calidad ---------- */
const Q = [['baja', 1, 0], ['media', 1.5, 1024], ['alta', 2, 2048]]; let q = 1;
function setQuality(i) {
  q = i; const [n, pr, sh] = Q[i]; renderer.setPixelRatio(Math.min(devicePixelRatio, pr));
  sun.castShadow = sh > 0; if (sh) { sun.shadow.mapSize.set(sh, sh); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  $('bQual').textContent = 'Calidad: ' + n; resize();
}
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 72 : 58; camera.updateProjectionMatrix(); }
addEventListener('resize', resize);

/* ---------- jugador ---------- */
const EYE = 1.78, R = 0.22;
const me = { x: 0, z: -7, y: 0, yaw: PI, pitch: 0.06 };
let drone = false, view = 'all'; const orbit = { a: 0.6, e: 0.8, d: 40 };
function surfaces(x, z) { // alturas pisables en (x,z)
  const mx = CX - x, out = [0]; if (mode !== 'proy') return out;
  const inR = r => mx > r[0] && mx < r[2] && z > r[1] && z < r[3];
  const { hx0, zs0, zs1 } = m;
  for (const r of m.PA.ambientes) if (r.tipo !== 'vacio' && r.tipo !== 'escalera' && mx >= r.rect[0] && mx <= r.rect[2] && z >= r.rect[1] && z <= r.rect[3]) { out.push(FH); break; }
  const b = m.balcon; if (inR([b[0], b[1] - 0.05, b[2], b[3]])) out.push(FH);
  if (mx >= hx0 && mx <= hx0 + 2.4 && z >= zs0 && z <= zs1) {
    const z0 = zs0 + 0.96, z1 = zs1 - 1.0, run = z1 - z0, left = mx < hx0 + 1.2, clamp = v => Math.min(Math.max(v, 0), 1);
    if (z >= z1) out.push(9 * RISE);
    else if (left && z >= z0) out.push(clamp((z - z0) / run) * 9 * RISE);
    else if (!left) out.push(z <= z0 ? FH : 9 * RISE + clamp((z1 - z) / run) * 8 * RISE);
  }
  return out;
}
const groundAt = (x, z, y) => Math.max(...surfaces(x, z).filter(h => h <= y + 0.42), 0);
function blocked(x, z, y) { return colliders.some(c => !c.off && (c.m === undefined || c.m === mode) && c.y1 > y + 0.35 && c.y0 < y + 1.8 && x > c.x0 - R && x < c.x1 + R && z > c.z0 - R && z < c.z1 + R); }
function step(dx, dz) {
  const n = Math.ceil(Math.hypot(dx, dz) / 0.08) || 1;
  for (let i = 0; i < n; i++) for (const [a, b] of [[dx / n, 0], [0, dz / n]]) {
    const x = THREE.MathUtils.clamp(me.x + a, -16, 16), z = THREE.MathUtils.clamp(me.z + b, -12.5, P.L - 0.3), g = groundAt(x, z, me.y);
    if (!blocked(x, z, Math.max(g, me.y - 0.1))) { me.x = x; me.z = z; }
  }
}
/* mirar desde (mx,z) hacia (tx,tz), en coordenadas de plano */
function look_(mx, z, y, tx, tz, pitch = -0.06) { if (cctv !== null) verCamara(null); drone = false; view = 'all'; Object.assign(me, { x: X(mx), z, y, yaw: Math.atan2(tx - mx, -(tz - z)), pitch }); sync(); }
function lugares() {
  const { hx0, hx1, hz0, hz1, ez, hx, zs0, zs1, zm, kx, dm } = m, W = P.W, L = P.L, U = FH, q_ = m.quincho, g = m.gym;
  return {
    calle: ['Fachada desde la calle', () => look_(W / 2 + 0.3, -10.2, 0, W / 2, 0, 0.05)],
    puerta: ['Puerta de calle', () => look_(W - 5.2 * (W / 12), -4.2, 0, W - 6.4 * (W / 12), 0, 0.02)],
    frente: ['Jardín delantero', () => look_(W - 2, 1.0, 0, hx0 + 2.5, hz0 + 2, 0.08)],
    cochera: ['Cochera lateral', () => look_((hx1 + W) / 2 + 0.3, 2.5, 0, (hx1 + W) / 2, hz1, -0.05)],
    hall: ['Hall de entrada', () => look_(hx0 + 1.6, hz0 + 0.7, 0, hx0 + 2.3, zs1, 0.14)],
    living: ['Living-comedor', () => look_(kx - 0.7, zs1 + 0.8, 0, hx0 + 1.8, hz1 + 3, -0.12)],
    cocina: ['Cocina', () => look_(kx + 0.55, ez - 0.7, 0, W - 1.6, hz1 + 2.2, -0.12)],
    oficina: ['Oficina', () => look_(hx + 0.5, hz0 + 3.7, 0, hx1 - 0.4, hz0 + 1.2, -0.2)],
    subir: ['Galería (planta alta)', () => look_(hx0 + 3.0, zm - 0.5, U, hx0 + 2.0, zs0 - 1, -0.12)],
    master: ['Master suite', () => look_(hx0 + 1.0, zm + 0.6, U, dm - 1.0, ez - 1.6, -0.2)],
    vmaster: ['Vestidor master', () => look_(hx0 + 0.9, zm - 0.5, U, hx0 + 1.9, zs1 + 0.3, -0.15)],
    bmaster: ['Baño master', () => look_(hx0 + 5.8, zs1 + 2.6, U, hx0 + 3.6, zm - 0.9, -0.3)],
    s2: ['Suite 2', () => look_(hx + 0.8, hz0 + 3.4, U, W - 1.5, hz0 + 1.0, -0.18)],
    s3: ['Suite 3', () => look_(dm + 0.7, zm + 0.7, U, W - 1.2, ez - 1.6, -0.2)],
    quincho: ['Quincho', () => look_(kx - 0.6, q_[1] + 0.5, 0, 1.5, q_[3] - 1.0, -0.14)],
    gym: ['Gimnasio', () => look_(g[0] + 0.9, g[1] + 0.6, 0, g[2] - 1.2, g[3], -0.15)],
    jardin: ['Jardín y piscina', () => look_(2.2, q_[3] + 0.3, 0, W - 3, L - 3, -0.14)],
  };
}
function sync() {
  $('bDrone').classList.toggle('on', drone); $('bDrone').textContent = drone ? 'Caminar' : 'Aérea';
  $('bPB').classList.toggle('on', drone && view === 'gf'); $('bPA').classList.toggle('on', drone && view === 'uf');
  const p = mode === 'proy';
  layers.gf.visible = layers.site.visible = p; layers.uf.visible = p && (!drone || view !== 'gf'); layers.roof.visible = p && (!drone || view === 'all');
  layers.now.visible = mode === 'act'; layers.cmp.visible = mode === 'cmp';
  for (const k of ['act', 'proy', 'cmp']) $('m_' + k).classList.toggle('on', mode === k);
  $('legend').style.display = mode === 'cmp' ? 'block' : 'none';
  $('note').textContent = mode === 'act' ? 'Estado actual: volúmenes aproximados desde satélite y foto. Interior no relevado.' : mode === 'proy' ? 'Propuesta · medidas estimadas · demolición y estructura a revisar por un profesional' : '';
}
function setMode(k) {
  if (cctv !== null) verCamara(null);
  mode = k; view = 'all'; if (k === 'cmp') { drone = true; orbit.e = 1.05; orbit.a = 0.35; orbit.d = 46; }
  else if (!drone) { const p = surfaces(me.x, me.z); if (k === 'act' || !p.length) me.y = 0; if (blocked(me.x, me.z, me.y)) { me.x = 0; me.z = -7; me.y = 0; me.yaw = PI; } }
  sync();
}
for (const k of ['act', 'proy', 'cmp']) $('m_' + k).onclick = () => setMode(k);
function goTo(k) { if (mode !== 'proy') setMode('proy'); lugares()[k][1](); }
$('goto').onchange = e => { const k = e.target.value; e.target.value = ''; if (k) goTo(k); };
$('bDrone').onclick = () => { if (cctv !== null) verCamara(null); drone = !drone || mode === 'cmp'; view = 'all'; sync(); };
for (const [id, v] of [['bPB', 'gf'], ['bPA', 'uf']]) $(id).onclick = () => { if (mode !== 'proy') setMode('proy'); if (!drone) { drone = true; view = v; orbit.e = 1.25; orbit.a = 0; orbit.d = 36; } else view = view === v ? 'all' : v; sync(); };
$('bNight').onclick = () => setNight(!night);
$('bQual').onclick = () => setQuality((q + 1) % 3);
$('hide').onclick = () => { document.body.classList.toggle('clean'); document.documentElement.requestFullscreen?.().catch(() => {}); };

/* ---------- planos con cotas y superficies ---------- */
const fm = (v, d = 2) => v.toFixed(d).replace('.', ',');
function planSVG(which) {
  const k = 32, W = P.W, L = P.L, t = P.muro * 0.8;
  const T = (x, y, s, size = 11, extra = '') => `<text x="${x * k}" y="${y * k}" font-size="${size}" text-anchor="middle" ${extra}>${s}</text>`;
  const Rc = (r, fill, extra = 'stroke="#222" stroke-width="2"') => `<rect x="${r[0] * k}" y="${r[1] * k}" width="${(r[2] - r[0]) * k}" height="${(r[3] - r[1]) * k}" fill="${fill}" ${extra}/>`;
  const cota = (a, b, pos, vert) => { const l = (x0, y0, x1, y1) => `<line x1="${x0 * k}" y1="${y0 * k}" x2="${x1 * k}" y2="${y1 * k}" stroke="#8a5a20"/>`;
    return vert ? l(pos, a, pos, b) + l(pos - .15, a, pos + .15, a) + l(pos - .15, b, pos + .15, b) + T(pos - .15, (a + b) / 2, fm(b - a), 11, `fill="#8a5a20" transform="rotate(-90 ${(pos - .15) * k} ${(a + b) / 2 * k})"`)
      : l(a, pos, b, pos) + l(a, pos - .15, a, pos + .15) + l(b, pos - .15, b, pos + .15) + T((a + b) / 2, pos - .12, fm(b - a), 11, 'fill="#8a5a20"'); };
  let s = '', vb;
  const names = { hall: '#efe6d3', oficina: '#d9cdb4', living: '#efe3cd', cocina: '#e8d9bd', dormitorio: '#ddc7a6', master: '#d2b48c', bano: '#cfdcdd', toilette: '#cfdcdd', lavadero: '#d5dada', vestidor: '#ded3c3', circulacion: '#f6f1e6', escalera: '#c8a97a', vacio: '#a8a8ad' };
  if (which === 'lote') {
    s += Rc([0, 0, W, L], '#a9bd8f') + Rc([m.hx1, 0, W, m.hz1], '#cfcabf') + Rc([m.hx0, m.hz0, W, m.ez], '#ddc7a6') + Rc([m.ex0, m.hz0, m.hx1, m.hz1], 'none', 'stroke="#222" stroke-width="3" stroke-dasharray="6 4"');
    s += Rc(m.quincho, '#c8a97a') + Rc(m.gym, '#c9c2b4') + Rc(m.piscina, '#6fc0d8') + Rc(m.solarium, '#eadfca');
    for (const c of m.columnas) s += Rc(c, '#2f6fd6', '');
    s += T((m.hx0 + W) / 2, m.hz1 - 4, 'VIVIENDA', 13) + T((m.ex0 + m.hx1) / 2, m.hz1 - 3, '(punteado: casa existente)', 9) + T((m.quincho[0] + m.quincho[2]) / 2, L - 2.4, 'Quincho', 12) + T(W - 2, L - 2.4, 'Gimnasio', 11) + T((m.piscina[0] + m.piscina[2]) / 2, m.piscina[1] + 3, 'Piscina', 11) + T((m.solarium[0] + m.solarium[2]) / 2, m.solarium[1] + 3, 'Solárium', 10) + T((m.hx1 + W) / 2, m.hz0 + 3, 'Cochera', 10);
    s += cota(0, W, -.6) + cota(0, L, -.6, true) + cota(0, m.hz0, W + 1, true) + cota(m.hz0, m.hz1, W + 1, true) + cota(m.hz1, m.ez, W + 1, true) + cota(m.ez, L, W + 1, true) + (m.ex0 > 0.05 ? cota(0, m.ex0, m.hz0 - .4) : '') + cota(m.ex0, m.hx1, m.hz0 - .4) + cota(m.hx1, W, m.hz0 - .4) + T(W / 2, L + .8, '▾ fondo · calle arriba ▴', 11);
    vb = `${-1.6 * k} ${-1.4 * k} ${(W + 3.4) * k} ${(L + 2.6) * k}`;
  } else {
    const fl = m[which], done = {};
    for (const r of fl.ambientes) s += Rc(r.rect, names[r.tipo], 'stroke="none"');
    for (const sg of segs) if (sg.floor === which) s += sg.axis === 0 ? `<line x1="${sg.c * k}" y1="${sg.s * k}" x2="${sg.c * k}" y2="${sg.e * k}" stroke="#222" stroke-width="${sg.ext ? 5 : 3}"/>` : `<line x1="${sg.s * k}" y1="${sg.c * k}" x2="${sg.e * k}" y2="${sg.c * k}" stroke="#222" stroke-width="${sg.ext ? 5 : 3}"/>`;
    const byId = Object.fromEntries(fl.ambientes.map(r => [r.id, r]));
    for (const [a, b] of fl.puertas) { const h = compartido(byId[a].rect, byId[b].rect), c = (h.lo + h.hi) / 2; s += h.ax === 0 ? `<line x1="${h.c * k}" y1="${(c - .45) * k}" x2="${h.c * k}" y2="${(c + .45) * k}" stroke="#fff" stroke-width="5"/>` : `<line x1="${(c - .45) * k}" y1="${h.c * k}" x2="${(c + .45) * k}" y2="${h.c * k}" stroke="#fff" stroke-width="5"/>`; }
    for (const r of fl.ambientes) {
      if (r.id === 'living') continue;
      const [a, b, c, d] = r.rect, a_ = r.id === 'living_b' ? area(r, t) + area(byId.living, t) : area(r, t), cx = (a + c) / 2, cy = (b + d) / 2, narrow = c - a < 1.5;
      const at = narrow ? `transform="rotate(-90 ${cx * k} ${cy * k})"` : '';
      s += T(cx, cy - (narrow ? .1 : .1), r.nombre, narrow ? 9 : 11, at + ' font-weight="700"') + T(cx, cy + .35, r.tipo === 'vacio' ? '' : `${r.id === 'living_b' || narrow ? '' : fm(c - a - t, 1) + '×' + fm(d - b - t, 1) + ' · '}${fm(a_, 1)} m²`, 10, at);
    }
    s += cota(m.hx0, W, m.hz0 - .5) + cota(m.hz0, m.ez, m.hx0 - .5, true) + cota(m.hx0, m.hx1, m.ez + 2) + cota(m.hx1, W, m.ez + 2) + cota(m.hz0, m.hz1, W + .7, true) + cota(m.hz1, m.ez, W + .7, true);
    s += T((m.hx0 + W) / 2, m.ez + 2.9, `calle arriba · techo ${fm(P.altura)} m · doble altura ${fm(FH + P.altura)} m`, 11);
    vb = `${(m.hx0 - 1.2) * k} ${(m.hz0 - 1.2) * k} ${(W - m.hx0 + 2.3) * k} ${(m.ez - m.hz0 + 4.4) * k}`;
  }
  return `<svg viewBox="${vb}" xmlns="http://www.w3.org/2000/svg" fill="#1b1c1e">${s}</svg>`;
}
function totales() {
  const t = P.muro * 0.8, bruto = (m.PB.ambientes.reduce((a, r) => a + area(r, 0), 0)), alta = m.PA.ambientes.filter(r => r.tipo !== 'vacio').reduce((a, r) => a + area(r, 0), 0);
  const qa = a => (a[2] - a[0]) * (a[3] - a[1]), ex = P.casaAncho * P.casaLargo, q_ = qa(m.quincho), gy = qa(m.gym), coch = P.pasillo * P.casaLargo;
  const ocup = bruto + coch + q_ + gy, total = bruto + alta + q_ + gy, lote = P.W * P.L;
  return `<table><tr><td>Terreno</td><td>${fm(lote, 0)} m²</td></tr><tr><td>Casa existente (estimada)</td><td>${fm(ex, 0)} m²</td></tr><tr><td>Planta baja propuesta</td><td>${fm(bruto, 0)} m²</td></tr><tr><td>Planta alta (sin el vacío)</td><td>${fm(alta, 0)} m²</td></tr><tr><td>Cochera cubierta</td><td>${fm(coch, 0)} m²</td></tr><tr><td>Quincho + gimnasio</td><td>${fm(q_ + gy, 0)} m²</td></tr><tr><td>Terreno cubierto (FOS aprox.)</td><td>${fm(ocup / lote * 100, 0)} %</td></tr><tr><td>Superficie total / terreno (FOT aprox.)</td><td>${fm(total / lote, 2)}</td></tr><tr><td>Superficie libre</td><td>${fm(lote - ocup, 0)} m²</td></tr></table>`;
}
let plano = 'PB';
function showPlan(w) { plano = w; open_('plans'); $('plansvg').innerHTML = planSVG(w) + (w === 'lote' ? totales() : ''); for (const b of document.querySelectorAll('[data-plan]')) b.classList.toggle('on', b.dataset.plan === w); }
function open_(id) { for (const p of ['plans', 'medidas']) $(p).style.display = p === id ? 'block' : 'none'; }
$('bPlan').onclick = () => showPlan(plano);
for (const b of document.querySelectorAll('[data-plan]')) b.onclick = () => showPlan(b.dataset.plan);
for (const b of document.querySelectorAll('.close')) b.onclick = () => open_(null);

/* ---------- panel de medidas reales ---------- */
const ETQ = { informado: 'informado por vos', medido: 'cargado por vos', estimado: 'estimado (satélite)', pendiente: 'falta medir', propuesta: 'propuesta' };
function panel(msg = '') {
  const v = validar(m);
  $('form').innerHTML = `<label><span>Número de la casa<small class="medido">en la fachada</small></span><input data-k="numero" value="${String(P.numero ?? '').replace(/[^0-9A-Za-z]/g, '')}"></label>` + CAMPOS.map(([k, n, , o]) => { const or = ORIGEN[k] || o; return `<label><span>${n}<small class="${or}">${ETQ[or]}</small></span><input inputmode="decimal" data-k="${k}" value="${String(P[k]).replace('.', ',')}"> m</label>`; }).join('') +
    `<label><span>Fondo libre detrás de la casa actual<small>calculado</small></span><b>${fm(P.L - m.hz1)} m</b></label><label class="col"><span>Columnas existentes (x,z en metros; separadas por ;)<small>se ven en “Comparar”</small></span><input data-k="colExist" value="${P.colExist || ''}" placeholder="2.0,12; 8.4,12"></label>`;
  $('avisos').innerHTML = msg + v.avisos.map(a => `<p class="w">${a}</p>`).join('') + `<p>Autos en fila: ${v.autos}. Ancho libre de cochera: ${fm(v.libre)} m. Jardín de fondo: ${fm(v.jardin, 1)} m.</p>`;
}
async function aplicar(next, origen) {
  const prevP = P, prevO = ORIGEN; P = next; ORIGEN = origen;
  const v = build();
  if (v.err.length) { P = prevP; ORIGEN = prevO; panel(`<p class="e">No se aplicó:<br>${v.err.join('<br>')}</p>`); return v; }
  try { localStorage.setItem(KEY, JSON.stringify({ P, O: ORIGEN })); } catch {}
  await Promise.all(jobs); me.y = 0; me.x = 0; me.z = -7; me.yaw = PI; setNight(night); sync(); panel('<p class="ok">Geometría recalculada.</p>'); return v;
}
$('bMed').onclick = () => { open_('medidas'); panel(); };
$('aplicar').onclick = () => {
  const next = { ...P }, o = { ...ORIGEN }, bad = [];
  for (const i of document.querySelectorAll('#form input')) { const k = i.dataset.k;
    if (k === 'colExist') { next[k] = i.value; continue; }
    if (k === 'numero') { next[k] = i.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 5); continue; }
    const v = parseFloat(i.value.replace(',', '.')); if (!(v > 0 && v < 100)) { bad.push(k); continue; }
    if (Math.abs(v - P[k]) > 1e-6) { next[k] = v; o[k] = 'medido'; } }
  if (bad.length) return panel('<p class="e">Revisá los valores: tienen que ser números positivos.</p>');
  aplicar(next, o);
};
$('restaurar').onclick = () => aplicar({ ...DEF }, {});

/* ---------- medir distancias ---------- */
const ray = new THREE.Raycaster(); let midiendo = false, puntos = [];
const marks = new THREE.Group(); scene.add(marks);
const markM = new THREE.MeshBasicMaterial({ color: 0xffd45a, depthTest: false });
function limpiar() { puntos = []; for (const o of [...marks.children]) { marks.remove(o); o.geometry.dispose(); } $('dist').textContent = midiendo ? 'Tocá el primer punto' : ''; }
$('bMedir').onclick = () => { midiendo = !midiendo; $('bMedir').classList.toggle('on', midiendo); limpiar(); };
function medirEn(cx_, cy_) {
  if (puntos.length === 2) limpiar();
  ray.setFromCamera(new THREE.Vector2(cx_ / innerWidth * 2 - 1, -(cy_ / innerHeight) * 2 + 1), camera);
  const objs = []; for (const g of Object.values(layers)) if (g.visible) g.traverse(o => { if (o.isMesh && !o.userData.mirror && o.material.opacity > 0.3) objs.push(o); });
  const hit = ray.intersectObjects(objs, false)[0]; if (!hit) return;
  puntos.push(hit.point.clone()); const s = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), markM); s.position.copy(hit.point); s.renderOrder = 9; marks.add(s);
  if (puntos.length === 1) $('dist').textContent = 'Tocá el segundo punto';
  else { const [a, b] = puntos, d = a.distanceTo(b), c = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, d, 6), markM);
    c.position.copy(a).add(b).multiplyScalar(0.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); c.renderOrder = 9; marks.add(c);
    $('dist').textContent = `${fm(d)} m · horizontal ${fm(Math.hypot(a.x - b.x, a.z - b.z))} m · vertical ${fm(Math.abs(a.y - b.y))} m`; }
}

/* ---------- controles ---------- */
const joy = { id: null, x: 0, y: 0 }, look = { id: null }, keys = {};
const cv = renderer.domElement;
function joyMove(e) { const r = $('joy').getBoundingClientRect(); let x = (e.clientX - r.left - 58) / 45, y = (e.clientY - r.top - 58) / 45; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy.x = x; joy.y = y; $('knob').style.transform = `translate(${x * 34}px,${y * 34}px)`; }
cv.addEventListener('pointerdown', e => {
  const r = $('joy').getBoundingClientRect(); try { cv.setPointerCapture(e.pointerId); } catch {}
  if (joy.id === null && e.clientX < r.right + 40 && e.clientY > r.top - 40) { joy.id = e.pointerId; joyMove(e); }
  else if (look.id === null) Object.assign(look, { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId === joy.id) joyMove(e);
  else if (e.pointerId === look.id) {
    const dx = e.clientX - look.x, dy = e.clientY - look.y; look.x = e.clientX; look.y = e.clientY;
    if (drone) { orbit.a -= dx * 0.006; orbit.e = THREE.MathUtils.clamp(orbit.e + dy * 0.005, 0.15, 1.5); }
    else { me.yaw += dx * 0.0055; me.pitch = THREE.MathUtils.clamp(me.pitch + dy * 0.004, -1.3, 1.3); }
  }
});
for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, e => {
  if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; $('knob').style.transform = ''; }
  if (e.pointerId === look.id) { look.id = null; if (midiendo && ev === 'pointerup' && Math.hypot(e.clientX - look.x0, e.clientY - look.y0) < 8) medirEn(e.clientX, e.clientY); }
});
document.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => { keys[e.code] = 1; if (e.code === 'KeyE') interact(); }); addEventListener('keyup', e => keys[e.code] = 0);
let near = null;
function interact() { if (!near) return; near.target = near.target ? 0 : 1; if (near.target) near.col.off = true; }
$('act').onclick = interact;
function nearest() {
  let best = null, bd = 1.7; const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
  for (const d of doors) {
    if (!d.label || (d.m && d.m !== mode) || Math.abs(d.center.y - 1.2 - me.y) > 1) continue;
    const dx = d.center.x - me.x, dz = d.center.z - me.z, l = Math.hypot(dx, dz), score = l - (dx * fx + dz * fz) / (l || 1) * 0.5;
    if (l < 2.2 && score < bd) { bd = score; best = d; }
  }
  return best;
}
function roomName() {
  const mx = CX - me.x, z = me.z, inR = r => mx >= r[0] && mx <= r[2] && z >= r[1] && z <= r[3];
  if (z < 0) return z < -3 ? 'Calle' : 'Vereda'; if (mode === 'act') return 'Estado actual (preliminar)';
  const r = m[me.y > 2 ? 'PA' : 'PB'].ambientes.find(r => inR(r.rect));
  if (r) { const a = r.tipo === 'living' ? m.PB.ambientes.filter(q_ => q_.tipo === 'living').reduce((s, q_) => s + area(q_, P.muro * 0.8), 0) : area(r, P.muro * 0.8);
    return `${r.nombre} · ${fm(a, 1)} m² · techo ${fm(r.tipo === 'hall' || r.tipo === 'vacio' ? FH + P.altura : P.altura)} m`; }
  if (inR(m.quincho)) return 'Quincho'; if (inR(m.gym)) return 'Gimnasio'; if (me.y > 2) return 'Balcón';
  if (z < m.hz1 && mx > m.hx1) return 'Cochera lateral'; if (z < m.hz0) return 'Jardín delantero'; return 'Jardín y piscina';
}

/* ---------- bucle ---------- */
const clock = new THREE.Clock(); let t = 0, slow = 1;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05); t += dt;
  const fwd = -joy.y + (keys.KeyW || keys.ArrowUp || 0) - (keys.KeyS || keys.ArrowDown || 0), side = joy.x + (keys.KeyD || keys.ArrowRight || 0) - (keys.KeyA || keys.ArrowLeft || 0);
  const zc = P.L / 2;
  if (cctv !== null && cams[cctv]) { const c = cams[cctv], d = c.t.clone().sub(c.p).normalize(); camera.position.copy(c.p).addScaledVector(d, 0.22); camera.lookAt(c.t); }
  else if (drone) {
    orbit.d = THREE.MathUtils.clamp(orbit.d - fwd * dt * 18, 10, 65); orbit.a += side * dt;
    camera.position.set(Math.sin(orbit.a) * Math.cos(orbit.e) * orbit.d, Math.sin(orbit.e) * orbit.d, zc - Math.cos(orbit.a) * Math.cos(orbit.e) * orbit.d); camera.lookAt(0, 1, zc);
  } else {
    const sp = 2.6 * dt, s = Math.sin(me.yaw), c = Math.cos(me.yaw);
    step((-s * fwd + c * side) * sp, (-c * fwd - s * side) * sp);
    const g = groundAt(me.x, me.z, me.y); me.y += g > me.y ? Math.min(g - me.y, dt * 4) : -Math.min(me.y - g, dt * 5);
    camera.position.set(me.x, me.y + EYE, me.z); camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  }
  for (const d of doors) {
    if (d.open === d.target) { if (!d.target) d.col.off = false; continue; }
    d.open = d.target > d.open ? Math.min(1, d.open + dt * 2) : Math.max(0, d.open - dt * 2);
    if (d.lift) { d.mesh.scale.y = Math.max(0.03, 1 - d.open); d.mesh.position.y = d.lift * d.open * 0.97; }
    else if (d.slide) d.mesh.position.x = d.baseX + (d.dir || 1) * d.dist * d.open; else d.grp.rotation.y = d.base + d.open * 1.65;
    if (!d.target && blocked(me.x, me.z, me.y)) d.col.off = true;
  }
  near = drone || cctv !== null ? null : nearest();
  $('act').style.display = near ? 'block' : 'none'; if (near) $('act').textContent = (near.target ? 'Cerrar ' : 'Abrir ') + near.label;
  $('where').textContent = drone ? 'Arrastrá para girar · círculo: acercar' : roomName();
  waveTex.offset.set(t * 0.03, t * 0.021);
  if ((slow += dt) > 0.3) { slow = 0;
    const p = camera.position, order = mode === 'proy' ? lamps.map(l => [Math.hypot(l[0] - p.x, (l[1] - p.y) * 2, l[2] - p.z), l]).sort((a, b) => a[0] - b[0]) : [];
    pts.forEach((l, i) => { if (order[i]) l.position.set(...order[i][1]); l.intensity = order[i] ? (night ? 5 : 0.8) : 0; });
  }
  renderer.render(scene, camera);
}
const first = build();
if (first.err.length) { P = { ...DEF }; ORIGEN = {}; build(); }
for (const [k, [n]] of Object.entries(lugares())) $('goto').add(new Option(n, k));
await Promise.all([loadSky('day'), loadSky('night'), ...jobs]);
setNight(false); setQuality(1); goTo('calle'); renderer.setAnimationLoop(frame); $('load').remove();
window.sim = { verCamara, cerrarRejas, get cams() { return cams; }, get rejas() { return rejas; }, colliders, surfaces, doors, me, blocked, goTo, setMode, setNight, aplicar, showPlan, medirEn, get m() { return m; }, get P() { return P; }, get FH() { return FH; }, orbit, drone: v => { drone = v; sync(); }, view: v => { view = v; sync(); } };
