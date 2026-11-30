// Red ferroviaria real (OpenStreetMap): grafo de vías, estaciones y rutas por la vía.
import { distKm } from './geo.js';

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
      a.adj.push({ to: b.id, km });
      b.adj.push({ to: a.id, km });
    }
    tramos.push(w.coords);
  }
  const grid = new Map();
  for (const n of nodos.values()) {
    const k = `${Math.floor(n.c[0] / CELDA)},${Math.floor(n.c[1] / CELDA)}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(n);
  }
  let km = 0;
  for (const t of tramos) for (let i = 1; i < t.length; i++) km += distKm(t[i - 1], t[i]);
  return { nodos, grid, tramos, estaciones: datos.estaciones, km };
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
const SNAP_TRAMO_KM = 0.35;

// Tramo entre dos puntos del borrador: por vía existente si ambos están junto a la vía
// y el rodeo es razonable; si no, vía nueva en recta.
export function calcularTramo(g, a, b) {
  const recta = distKm(a, b);
  if (g) {
    const na = nodoCercano(g, a, SNAP_TRAMO_KM);
    const nb = nodoCercano(g, b, SNAP_TRAMO_KM);
    if (na && nb) {
      const r = rutaFerro(g, na.nodo.id, nb.nodo.id, recta * 1.8 + 1);
      if (r && r.km <= recta * 1.8 + 1) {
        const geom = [a, ...r.geom, b];
        let km = 0;
        for (let i = 1; i < geom.length; i++) km += distKm(geom[i - 1], geom[i]);
        return { geom, km, existente: true };
      }
    }
  }
  return { geom: [a, b], km: recta, existente: false };
}
