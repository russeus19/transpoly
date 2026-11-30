// ¿Cuántos edificios atraviesa un tramo de vía nueva? Se calcula en local con los
// edificios de las teselas del mapa; si no se pueden descargar, se pregunta a
// OpenStreetMap (Overpass) sobre una franja estrecha a lo largo del tramo.

import { consultarOverpass } from './overpass.js';
import { edificiosTramo, edificiosTramoSiCache, edificiosPunto } from './edificiosTeselas.js';

export const MEDIO_ANCHO_M = 8; // plataforma de vía doble ≈ 16 m
const cache = new Map();

// Polígono (pares lat lon) de una franja alrededor de una polilínea, para el filtro
// poly de Overpass. Se simplifica a como mucho ~40 vértices por lado.
export function franja(coords, medioAnchoM = MEDIO_ANCHO_M) {
  let pts = coords;
  if (pts.length > 40) {
    const paso = (pts.length - 1) / 39;
    pts = Array.from({ length: 40 }, (_, i) => coords[Math.round(i * paso)]);
  }
  const lat0 = pts[0][1] * Math.PI / 180;
  const mLat = 110574, mLon = 111320 * Math.cos(lat0);
  const normal = (i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = (b[0] - a[0]) * mLon, dy = (b[1] - a[1]) * mLat;
    const L = Math.hypot(dx, dy) || 1;
    return [-dy / L, dx / L];
  };
  const izq = [], der = [];
  pts.forEach((p, i) => {
    const [nx, ny] = normal(i);
    izq.push([p[1] + (ny * medioAnchoM) / mLat, p[0] + (nx * medioAnchoM) / mLon]);
    der.push([p[1] - (ny * medioAnchoM) / mLat, p[0] - (nx * medioAnchoM) / mLon]);
  });
  return [...izq, ...der.reverse()];
}

export function contarRespuesta(json) {
  const el = (json.elements || []).find((e) => e.type === 'count');
  return el ? Number(el.tags.total ?? el.tags.ways ?? 0) : 0;
}

export const RADIO_ESTACION_M = 20; // huella mínima de una estación en superficie

// Edificios que atraviesa un trazado: { n, trozos } (trozos del trazado que chocan).
export async function edificiosEnTramo(geom) {
  try {
    return await edificiosTramo(geom, MEDIO_ANCHO_M);
  } catch {
    return { n: await contarEdificios(geom), trozos: null };
  }
}
// Igual, pero solo si las teselas ya están descargadas (instantáneo); si no, null.
export const edificiosEnTramoYa = (geom) => edificiosTramoSiCache(geom, MEDIO_ANCHO_M);

export async function edificiosEnEstacion(p) {
  try {
    return await edificiosPunto(p, RADIO_ESTACION_M);
  } catch {
    return contarEdificiosPunto(p);
  }
}

// Overpass (respaldo): edificios que atraviesa un trazado (lista de [lon, lat]).
export function contarEdificios(geom) {
  const clave = geom.map((c) => `${c[0].toFixed(5)},${c[1].toFixed(5)}`).join('|');
  const poly = franja(geom).map(([la, lo]) => `${la.toFixed(6)} ${lo.toFixed(6)}`).join(' ');
  return contar(clave, `(way["building"](poly:"${poly}");relation["building"](poly:"${poly}"););`);
}

// Edificios en el sitio de una estación nueva.
export function contarEdificiosPunto(p) {
  const clave = `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  const alrededor = `around:${RADIO_ESTACION_M},${p[1].toFixed(6)},${p[0].toFixed(6)}`;
  return contar(clave, `(way["building"](${alrededor});relation["building"](${alrededor}););`);
}

// Los servidores públicos limitan las consultas simultáneas por usuario: se hacen
// de una en una (cola) y se reintenta una vez si falla.
let cola = Promise.resolve();
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

function contar(clave, filtro) {
  if (cache.has(clave)) return Promise.resolve(cache.get(clave));
  const tarea = cola.then(async () => {
    if (cache.has(clave)) return cache.get(clave);
    const consulta = `[out:json][timeout:25];${filtro}out count;`;
    let json;
    try {
      json = await consultarOverpass(consulta, { timeoutMs: 25000 });
    } catch {
      await espera(2000);
      json = await consultarOverpass(consulta, { timeoutMs: 25000 });
    }
    const n = contarRespuesta(json);
    cache.set(clave, n);
    return n;
  });
  cola = tarea.catch(() => {});
  return tarea;
}
