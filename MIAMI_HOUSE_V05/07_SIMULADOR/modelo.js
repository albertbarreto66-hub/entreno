// Modelo paramétrico. Coordenadas en metros: x = ancho del lote (0 = medianera izquierda vista desde la calle), z = fondo (0 = línea municipal).
export const CAMPOS = [
  ['W', 'Frente del terreno', 12, 'informado'], ['L', 'Largo del terreno', 40, 'informado'],
  ['casaAncho', 'Ancho de la casa existente', 7, 'estimado'], ['casaLargo', 'Largo de la casa existente', 11, 'estimado'],
  ['pasillo', 'Ancho del pasillo lateral (derecho)', 3.4, 'estimado'], ['retiro', 'Retiro delantero', 8.8, 'estimado'],
  ['muro', 'Espesor de paredes', 0.2, 'pendiente'], ['altura', 'Altura libre de techos', 2.7, 'pendiente'],
  ['ampliacion', 'Ampliación propuesta hacia el fondo', 7, 'propuesta'], ['columna', 'Sección de columna (sin cálculo)', 0.25, 'propuesta'],
  ['fachada', 'Altura del muro de fachada', 4.6, 'propuesta']];
export const DEF = { ...Object.fromEntries(CAMPOS.map(c => [c[0], c[2]])), numero: '' };
const R = (id, nombre, x0, z0, x1, z1, tipo, suite) => ({ id, nombre, rect: [x0, z0, x1, z1].map(v => Math.round(v * 100) / 100), tipo, suite });

export function modelo(p) {
  const { W, L, casaAncho: CA, casaLargo: CL, pasillo, retiro } = p;
  const ex0 = W - pasillo - CA, hx0 = 0, hx1 = W - pasillo, hz0 = retiro, hz1 = retiro + CL, amp = Math.max(p.ampliacion, 17.8 - CL, 6.2), ez = hz1 + amp; // mínimo para que cierren las suites del fondo
  const ofi = Math.min(3.6, Math.max(2.6, hx1 - 3.6)), hx = hx1 - ofi, zs0 = hz0 + 4, zs1 = zs0 + 4.2, zm = ez - 5;
  const a = d => hx0 + d, kx = W - 4.4, s = Math.max(0, ex0) / 2, d2e = Math.max(a(4.6), hx + 1), v2e = d2e + 2.4, dm = a(6 + s);
  const PB = { ambientes: [
    R('hall', 'Hall doble altura', hx0, hz0, hx, zs0, 'hall'), R('oficina', 'Oficina', hx, hz0, hx1, zs0, 'oficina'),
    R('esc', 'Escalera', hx0, zs0, a(2.4), zs1, 'escalera'), R('circ', 'Paso', a(2.4), zs0, hx1 - 2.2, zs1, 'circulacion'),
    R('toilette', 'Toilette', hx1 - 2.2, zs0, hx1, zs0 + 1.8, 'toilette'), R('lav', 'Lavadero', hx1 - 2.2, zs0 + 1.8, hx1, zs1, 'lavadero'),
    R('living', 'Living-comedor', hx0, zs1, hx1, hz1, 'living'), R('living_b', 'Living-comedor', hx0, hz1, kx, ez, 'living'),
    R('cocina', 'Cocina', kx, hz1, W, ez, 'cocina')],
    abiertos: [['hall', 'esc'], ['hall', 'circ'], ['circ', 'esc'], ['circ', 'living'], ['living', 'living_b']],
    puertas: [['hall', 'oficina'], ['circ', 'toilette'], ['circ', 'lav'], ['living_b', 'cocina']] };
  const PA = { ambientes: [
    R('vacio', 'Doble altura', hx0, hz0, hx, zs0, 'vacio'), R('s2', 'Suite 2', hx, hz0, W, zs0, 'dormitorio', 's2'),
    R('esc', 'Escalera', hx0, zs0, a(2.4), zs1, 'escalera'), R('gal', 'Galería', a(2.4), zs0, a(3.6), zm, 'circulacion'),
    R('d2', 'Paso suite 2', a(3.6), zs0, d2e, zs1, 'circulacion', 's2'), R('v2', 'Vestidor 2', d2e, zs0, v2e, zs1, 'vestidor', 's2'),
    R('b2', 'Baño 2', v2e, zs0, W, zs1, 'bano', 's2'),
    R('galb', 'Galería', a(3.6), zs1, a(7.4 + s), zs1 + 1.1, 'circulacion'), R('v1', 'Vestidor master', hx0, zs1, a(2.4), zm, 'vestidor', 's1'),
    R('b1', 'Baño master', a(3.6), zs1 + 1.1, a(6.4 + s), zm, 'bano', 's1'), R('d3', 'Paso suite 3', a(6.4 + s), zs1 + 1.1, a(7.4 + s), zm, 'circulacion', 's3'),
    R('v3', 'Vestidor 3', a(7.4 + s), zs1, W, zs1 + (zm - zs1) / 2, 'vestidor', 's3'), R('b3', 'Baño 3', a(7.4 + s), zs1 + (zm - zs1) / 2, W, zm, 'bano', 's3'),
    R('s1', 'Master suite', hx0, zm, dm, ez, 'master', 's1'), R('s3', 'Suite 3', dm, zm, W, ez, 'dormitorio', 's3')],
    abiertos: [['gal', 'galb'], ['gal', 'esc']],
    puertas: [['gal', 'd2'], ['d2', 's2'], ['d2', 'v2'], ['s2', 'b2'], ['galb', 'd3'], ['d3', 's3'], ['d3', 'v3'], ['s3', 'b3'], ['gal', 's1'], ['s1', 'v1'], ['s1', 'b1']] };
  const cz = [hz0, hz0 + CL / 2, hz1 - p.columna];
  const q1 = ez + 5, pz0 = q1 + 0.8, pz1 = Math.min(pz0 + 6, L - 0.8);
  return { p, amp, ex0, s, d2e, v2e, hx0, hx1, hz0, hz1, ez, hx, zs0, zs1, zm, kx, dm, PB, PA,
    balcon: [hx0, ez, dm, ez + 1.2], cochera: [hx1, hz0, W, hz1],
    columnas: cz.flatMap(z => [[hx1 + 0.02, z], [W - p.columna - 0.02, z]]).map(([x, z]) => [x, z, x + p.columna, z + p.columna]),
    gym: [0, L - 5, Math.min(4, W - 7.8), L], quincho: [0, ez, W, q1], piscina: [W - 4.6, pz0, W - 1.1, pz1], solarium: [W - 7.6, pz0, W - 5, pz1],
    // Construcciones secundarias actuales (ubicación aproximada según la imagen satelital). Se demuelen.
    secundarias: [[.50, .84, .94, 1, 2.6, 'galpón del fondo'], [.31, .82, .77, .94, 2.4, 'depósito'], [.53, .64, .93, .79, 2.3, 'cobertizo'], [.06, .675, .25, .775, 0.9, 'estructura azul'], [.66, .59, .83, .65, 1.4, 'instalación']]
      .map(([x0, z0, x1, z1, h, n]) => ({ rect: [x0 * W, z0 * L, x1 * W, z1 * L], h, nombre: n })) };
}

export function compartido(a, b) {
  for (const ax of [0, 1]) { const o = 1 - ax;
    for (const [c, d] of [[a[ax], b[ax + 2]], [a[ax + 2], b[ax]]]) if (Math.abs(c - d) < 1e-6) { const lo = Math.max(a[o], b[o]), hi = Math.min(a[o + 2], b[o + 2]); if (hi - lo > 1e-6) return { ax, c, lo, hi }; } }
  return null;
}
export const area = (r, t) => Math.max(0, r.rect[2] - r.rect[0] - t) * Math.max(0, r.rect[3] - r.rect[1] - t);

export function validar(m) {
  const err = [], avisos = [], p = m.p;
  if (m.ex0 < -1e-6) err.push('La casa más el pasillo superan el frente del terreno.');
  if (m.hx1 < 7.6) err.push('Con menos de 7,60 m de casa (ancho del lote menos pasillo derecho) no entran oficina, hall y escalera como están planteados.');
  if (p.casaLargo < 9.2) err.push('Con menos de 9,20 m de largo no entran el hall y la escalera.');
  if (m.ez > p.L - 11) err.push('No queda lugar para jardín, piscina y quincho.');
  if (p.W - 4.4 - m.hx0 < 4) err.push('El living del fondo queda de menos de 4 m de ancho.');
  if (p.W < 10.5) err.push('El diseño necesita al menos 10,50 m de frente.');
  if (!err.length) for (const f of ['PB', 'PA']) {
    const by = Object.fromEntries(m[f].ambientes.map(r => [r.id, r]));
    const rs = m[f].ambientes;
    rs.forEach((a, i) => { const [x0, z0, x1, z1] = a.rect; if (x1 - x0 < 0.9 || z1 - z0 < 0.9) err.push(`${a.nombre}: medida menor a 0,90 m`);
      for (const b of rs.slice(i + 1)) if (Math.min(x1, b.rect[2]) - Math.max(x0, b.rect[0]) > 1e-4 && Math.min(z1, b.rect[3]) - Math.max(z0, b.rect[1]) > 1e-4) err.push(`${a.nombre} se superpone con ${b.nombre}`); });
    for (const [a, b] of [...m[f].puertas, ...m[f].abiertos]) { const s = compartido(by[a].rect, by[b].rect); if (!s || s.hi - s.lo < 0.95) err.push(`No hay paso entre ${by[a].nombre} y ${by[b].nombre}`); }
  }
  if (m.amp > p.ampliacion + 0.01) avisos.push(`La ampliación al fondo se llevó a ${m.amp.toFixed(1)} m: con menos no cierran las suites del fondo.`);
  const libre = p.pasillo - 2 * p.columna;
  if (libre < 2.6) avisos.push(`Cochera: ${libre.toFixed(2)} m libres entre columnas. Insuficiente para abrir puertas.`);
  const autos = (p.retiro >= 5.3 ? 1 : 0) + Math.floor(p.casaLargo / 5.3);
  if (autos < 3) avisos.push(`Entran ${autos} autos en fila, no 3.`);
  const jardin = p.L - m.quincho[3]; if (jardin < 8) avisos.push(`Detrás del quincho quedan ${jardin.toFixed(1)} m.`);
  if (m.ex0 > 0.05) avisos.push(`La casa se ensancha ${m.ex0.toFixed(1)} m hasta la medianera izquierda: sin ventanas de ese lado, y hay que confirmar que se pueda construir sobre el límite.`);
  return { err, avisos, autos, libre, jardin };
}
