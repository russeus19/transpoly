// Red ferroviaria real (OpenStreetMap): grafo de vías, estaciones y rutas por la vía.
import { distKm, longitudKm, suavizarTrazado } from './geo.js';
import { OPERACION } from '../config/economia.js';

const CELDA = 0.01; // índice espacial, ~1 km

// datos: { ways: [{ nodes: [ids], coords: [[lon,lat], ...] }], estaciones: [{ id, nombre, pos }] }
export function construirGrafoFerro(datos) {
  const nodos = new Map(); // id → { c, adj: [{ to, km }] }
  const tramos = [];
  for (const w of datos.ways) {
    for (let i = 0; i < w.nodes.length; i++) {
      if (!nodos.has(w.nodes[i])) nodos.set(w.nodes[i], { id: w.nodes[i], c: w.coords[i], adj: [] });
    }
    for (let i = 1; i < w.nodes.length; i++) {
      const a = nodos.get(w.nodes[i - 1]), b = nodos.get(w.nodes[i]);
      if (a === b) continue;
      const km = distKm(a.c, b.c);
      const v = w.vmax || null;
      const n = w.nivel || 0;
      a.adj.push({ to: b.id, km, v, n });
      b.adj.push({ to: a.id, km, v, n });
    }
    tramos.push(w.coords);
  }
  const grid = new Map();
  for (const n of nodos.values()) {
    const k = `${Math.floor(n.c[0] / CELDA)},${Math.floor(n.c[1] / CELDA)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(n);
  }
  let km = 0, kmConVel = 0;
  datos.ways.forEach((w, j) => {
    const l = longitudKm(tramos[j]);
    km += l;
    if (w.vmax) kmConVel += l;
  });
  const g = { nodos, grid, tramos, wayNodes: datos.ways.map((w) => w.nodes), niveles: datos.ways.map((w) => w.nivel || 0), vmax: datos.ways.map((w) => w.vmax || null), km, kmConVel };
  // Estaciones sin etiqueta de nivel: subterráneas si la vía más cercana va en túnel.
  g.estaciones = datos.estaciones.map((e) => {
    if (e.sub) return e;
    const c = nodoCercano(g, e.pos, 0.08);
    return c && c.nodo.adj.length && c.nodo.adj.every((x) => x.n === 1) ? { ...e, sub: true } : e;
  });
  return g;
}

// Nivel de cada segmento de una geometría que sigue la vía real (0/1/2).
// Sirve también para partidas antiguas, cuyas vías no guardaban el nivel.
export function nivelesGeom(g, geom) {
  if (!g || geom.length < 2) return null;
  if (!g.porC) {
    g.porC = new Map();
    for (const n of g.nodos.values()) g.porC.set(`${n.c[0]},${n.c[1]}`, n);
  }
  const porC = g.porC;
  const niveles = [];
  let alguno = false;
  for (let i = 1; i < geom.length; i++) {
    const a = porC.get(`${geom[i - 1][0]},${geom[i - 1][1]}`), b = porC.get(`${geom[i][0]},${geom[i][1]}`);
    const e = a && b && a.adj.find((x) => x.to === b.id);
    const n = e ? e.n || 0 : 0;
    if (n) alguno = true;
    niveles.push(n);
  }
  return alguno ? niveles : null;
}

// Velocidad máxima de la vía (OSM) a lo largo de una geometría: [mín, máx] o null.
export function velocidadesGeom(g, geom) {
  if (!g || geom.length < 2) return null;
  nivelesGeom(g, geom.slice(0, 2)); // crea el índice por coordenadas
  let vMin = Infinity, vMax = 0;
  for (let i = 1; i < geom.length; i++) {
    const a = g.porC.get(`${geom[i - 1][0]},${geom[i - 1][1]}`), b = g.porC.get(`${geom[i][0]},${geom[i][1]}`);
    const e = a && b && a.adj.find((x) => x.to === b.id);
    if (e && e.v) { vMin = Math.min(vMin, e.v); vMax = Math.max(vMax, e.v); }
  }
  return vMax ? [vMin, vMax] : null;
}

// Punto de la vía real más cercano (proyectado sobre el segmento, no solo los nodos,
// que en tramos rectos pueden estar a cientos de metros): { P, d (m) } o null.
export function puntoEnVia(g, pos, maxM) {
  if (!g) return null;
  if (!g.cajas) {
    g.cajas = g.tramos.map((cs) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of cs) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      return [x0, y0, x1, y1];
    });
  }
  const mx = 111320 * Math.cos((pos[1] * Math.PI) / 180), my = 110574;
  const gx = maxM / mx, gy = maxM / my;
  let mejor = null;
  g.tramos.forEach((cs, w) => {
    const c = g.cajas[w];
    if (pos[0] < c[0] - gx || pos[0] > c[2] + gx || pos[1] < c[1] - gy || pos[1] > c[3] + gy) return;
    for (let j = 0; j + 1 < cs.length; j++) {
      const a = cs[j], b = cs[j + 1];
      const ax = (a[0] - pos[0]) * mx, ay = (a[1] - pos[1]) * my, dx = (b[0] - a[0]) * mx, dy = (b[1] - a[1]) * my;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d <= maxM && (!mejor || d < mejor.d)) mejor = { d, w, j, t, P: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
    }
  });
  return mejor;
}

export function nodoCercano(g, pos, maxKm) {
  const cx = Math.floor(pos[0] / CELDA), cy = Math.floor(pos[1] / CELDA);
  const r = Math.ceil(maxKm / 0.8) + 1;
  let mejor = null, dMin = maxKm;
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      const lista = g.grid.get(`${cx + dx},${cy + dy}`);
      if (!lista) continue;
      for (const n of lista) {
        const d = distKm(pos, n.c);
        if (d < dMin) { dMin = d; mejor = n; }
      }
    }
  }
  return mejor ? { nodo: mejor, d: dMin } : null;
}

// A* entre dos nodos, con límite de longitud. Devuelve { geom, km } o null.
export function rutaFerro(g, idA, idB, maxKm = Infinity) {
  if (idA === idB) return { geom: [g.nodos.get(idA).c], km: 0 };
  const destino = g.nodos.get(idB).c;
  const dist = new Map([[idA, 0]]);
  const prev = new Map();
  const abiertos = [[distKm(g.nodos.get(idA).c, destino), idA]];
  const cerrados = new Set();
  while (abiertos.length) {
    // montículo simple: los conjuntos abiertos son pequeños en una red ferroviaria
    let im = 0;
    for (let i = 1; i < abiertos.length; i++) if (abiertos[i][0] < abiertos[im][0]) im = i;
    const [, u] = abiertos[im];
    abiertos[im] = abiertos[abiertos.length - 1];
    abiertos.pop();
    if (cerrados.has(u)) continue;
    cerrados.add(u);
    if (u === idB) break;
    const du = dist.get(u);
    if (du > maxKm) continue;
    for (const e of g.nodos.get(u).adj) {
      const nd = du + e.km;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, u);
        abiertos.push([nd + distKm(g.nodos.get(e.to).c, destino), e.to]);
      }
    }
  }
  if (!dist.has(idB) || dist.get(idB) > maxKm) return null;
  const geom = [];
  for (let u = idB; u != null; u = prev.get(u)) geom.push(g.nodos.get(u).c);
  geom.reverse();
  return { geom, km: dist.get(idB) };
}

export const SNAP_ESTACION_KM = 0.2; // una estación nueva junto a la vía se coloca sobre ella
export const RADIO_ENGANCHE_KM = 0.35; // vías que se consideran «de» una estación

export function nodosCercanos(g, pos, maxKm) {
  const cx = Math.floor(pos[0] / CELDA), cy = Math.floor(pos[1] / CELDA);
  const r = Math.ceil(maxKm / 0.8) + 1;
  const out = [];
  for (let dx = -r; dx <= r; dx++) {
    for (let dy = -r; dy <= r; dy++) {
      const lista = g.grid.get(`${cx + dx},${cy + dy}`);
      if (!lista) continue;
      for (const n of lista) {
        const d = distKm(pos, n.c);
        if (d < maxKm) out.push({ nodo: n, d });
      }
    }
  }
  return out;
}

export class Monticulo {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) {
    const K = this.k, V = this.v;
    let i = K.length; K.push(k); V.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= K[i]) break; [K[p], K[i]] = [K[i], K[p]]; [V[p], V[i]] = [V[i], V[p]]; i = p; }
  }
  pop() {
    const K = this.k, V = this.v, top = [K[0], V[0]];
    const lk = K.pop(), lv = V.pop();
    if (K.length) {
      K[0] = lk; V[0] = lv;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < K.length && K[l] < K[m]) m = l;
        if (r < K.length && K[r] < K[m]) m = r;
        if (m === i) break;
        [K[m], K[i]] = [K[i], K[m]]; [V[m], V[i]] = [V[i], V[m]]; i = m;
      }
    }
    return top;
  }
}

// Mejor camino por la vía entre dos puntos. Se parte de TODAS las vías a menos de
// RADIO_ENGANCHE_KM de cada punto: en vía doble cada vía es una pieza distinta en OSM
// y la más cercana puede ser la del otro sentido, o una vía de otro ancho sin conexión.
// El enganche (de la estación a la vía) se penaliza frente a ir por la vía, para
// que la ruta empiece y acabe en la vía más próxima y no unos metros más allá.
const PENAL_ENGANCHE = 3;
export function rutaEntrePuntos(g, a, b, maxKm = Infinity, radio = RADIO_ENGANCHE_KM) {
  const origenes = nodosCercanos(g, a, radio).map((x) => ({ ...x, d: x.d * PENAL_ENGANCHE }));
  const destinos = new Map(nodosCercanos(g, b, radio).map((x) => [x.nodo.id, x.d * PENAL_ENGANCHE]));
  if (!origenes.length || !destinos.size) return null;
  const dist = new Map();
  const prev = new Map();
  const h = new Monticulo();
  for (const { nodo, d } of origenes) {
    if (d < (dist.get(nodo.id) ?? Infinity)) { dist.set(nodo.id, d); h.push(d, nodo.id); }
  }
  const cerrados = new Set();
  let mejor = Infinity, fin = null;
  while (h.size) {
    const [du, u] = h.pop();
    if (cerrados.has(u) || du > (dist.get(u) ?? Infinity)) continue;
    cerrados.add(u);
    if (du >= mejor || du > maxKm) break;
    const salida = destinos.get(u);
    if (salida != null && du + salida < mejor) { mejor = du + salida; fin = u; }
    for (const e of g.nodos.get(u).adj) {
      const nd = du + e.km;
      if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, { u, e }); h.push(nd, e.to); }
    }
  }
  if (fin == null) return null;
  // Geometría y tiempo de marcha por la velocidad máxima de cada tramo (OSM),
  // limitada por la del tren.
  const geom = [];
  const niveles = [];
  let min = 0, kmSinVel = 0, kmVia = 0, vMin = Infinity, vMax = 0;
  for (let u = fin; u != null; u = prev.get(u)?.u) {
    geom.push(g.nodos.get(u).c);
    const p = prev.get(u);
    if (p) {
      niveles.push(p.e.n || 0);
      if (p.e.v) { vMin = Math.min(vMin, p.e.v); vMax = Math.max(vMax, p.e.v); }
      const v = Math.min(OPERACION.velTrenKmh, p.e.v || OPERACION.velViaSinDatoKmh);
      if (!p.e.v) kmSinVel += p.e.km;
      kmVia += p.e.km;
      min += (p.e.km / v) * 60;
    }
  }
  geom.reverse();
  niveles.reverse();
  return { geom, niveles, km: kmVia + distKm(a, geom[0]) + distKm(b, geom[geom.length - 1]), kmVia, minMarcha: min, kmSinVel, vVia: vMax ? [vMin, vMax] : null };
}

export const RADIO_CURVA_M = 500; // radio objetivo de las curvas de vía nueva

// Tramo de vía nueva que pasa por puntos de paso, con curvas de radio realista.
export function tramoConPasos(a, pasos, b) {
  const { coords, radioMinM } = suavizarTrazado([a, ...pasos, b], RADIO_CURVA_M);
  return { geom: coords, km: longitudKm(coords), existente: false, radioMinM };
}

// Tramo entre dos puntos del borrador: por vía existente si hay camino por la vía
// con un rodeo razonable; si no, vía nueva en recta.
export function calcularTramo(g, a, b) {
  const recta = distKm(a, b);
  const limite = recta * 1.8 + 1;
  if (g) {
    const r = rutaEntrePuntos(g, a, b, limite);
    if (r && r.km <= limite) {
      // El trazado va solo por la vía: el tren para en el punto de la vía más
      // cercano a la estación (el punto OSM de la estación suele quedar a un lado).
      const geom = r.geom.length > 1 ? r.geom : [r.geom[0], r.geom[0]];
      const niveles = r.geom.length > 1 && r.niveles.some((n) => n) ? r.niveles : null;
      const km = r.km;
      const extra = Math.max(0, km - r.kmVia); // accesos desde la estación hasta la vía
      const minMarcha = r.minMarcha + (extra / OPERACION.velViaSinDatoKmh) * 60;
      return { geom, km, existente: true, minMarcha, kmSinVel: r.kmSinVel, vVia: r.vVia, sobreVia: true, ...(niveles ? { niveles } : {}) };
    }
  }
  return { geom: [a, b], km: recta, existente: false };
}
