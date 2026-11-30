// Descarga de la red ferroviaria real de la Comunidad de Madrid desde OpenStreetMap
// (Overpass API) y caché en el navegador (IndexedDB) durante 30 días.
import { consultarOverpass } from './overpass.js';

const BBOX = '39.85,-4.65,41.20,-3.00'; // sur, oeste, norte, este
// Vías con geometría; estaciones (nodos o áreas) con su centro.
const CONSULTA = `[out:json][timeout:120];
way["railway"~"^(rail|narrow_gauge)$"]["service"!~"."](${BBOX});
out geom;
nwr["railway"~"^(station|halt)$"]["station"!~"^(subway|light_rail|monorail)$"]["subway"!="yes"](${BBOX});
out center;`;
const CLAVE = 'ferro-madrid-v4';
const CADUCIDAD = 30 * 86400000;

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('transpoly', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('cache');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function leerCache() {
  try {
    const db = await idb();
    return await new Promise((res) => {
      const q = db.transaction('cache').objectStore('cache').get(CLAVE);
      q.onsuccess = () => res(q.result || null);
      q.onerror = () => res(null);
    });
  } catch { return null; }
}
async function guardarCache(v) {
  try {
    const db = await idb();
    db.transaction('cache', 'readwrite').objectStore('cache').put(v, CLAVE);
  } catch { /* sin caché */ }
}

// Velocidad máxima (km/h) de una vía según sus etiquetas OSM (la que muestra
// OpenRailwayMap). Si hay varias (sentidos, «80;60»), la mayor.
export function velocidadMaxima(tags) {
  if (!tags) return null;
  let v = null;
  for (const k of ['maxspeed', 'maxspeed:forward', 'maxspeed:backward']) {
    if (!tags[k]) continue;
    for (const p of String(tags[k]).split(/[;,]/)) {
      const n = parseFloat(p);
      if (!Number.isFinite(n) || n <= 0) continue;
      const kmh = /mph/i.test(p) ? n * 1.609 : n;
      v = Math.max(v ?? 0, kmh);
    }
  }
  return v;
}

// Nivel de una vía OSM: 1 túnel, 2 viaducto/puente, 0 superficie.
const si = (v) => v != null && v !== 'no';
export function nivelVia(tags) {
  if (!tags) return 0;
  if (si(tags.tunnel)) return 1;
  if (si(tags.bridge)) return 2;
  return 0;
}
// Estación subterránea según sus etiquetas (si no las tiene, se deduce de la vía).
function estacionSubterranea(tags) {
  if (tags.location === 'underground' || si(tags.tunnel)) return true;
  const lv = parseFloat(String(tags.level || '').split(';')[0]);
  return Number.isFinite(lv) && lv < 0;
}

// Respuesta de Overpass → formato compacto del juego.
export function convertirOverpass(json) {
  const ways = [];
  const estaciones = [];
  for (const el of json.elements || []) {
    if (el.type === 'way' && el.geometry && el.geometry.length > 1) {
      const coords = el.geometry.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]);
      // Sin ids de nodo, se enlaza por coordenadas (los extremos compartidos coinciden).
      const nodes = el.nodes && el.nodes.length === coords.length ? el.nodes : coords.map((c) => `${c[0]},${c[1]}`);
      const nivel = nivelVia(el.tags);
      ways.push({ nodes, coords, vmax: velocidadMaxima(el.tags), ...(nivel ? { nivel } : {}) });
    } else if (el.tags && el.tags.railway && el.tags.name) {
      const c = el.type === 'node' ? el : el.center;
      if (!c) continue;
      if (estaciones.some((e) => e.nombre === el.tags.name && Math.abs(e.pos[0] - c.lon) < 0.003 && Math.abs(e.pos[1] - c.lat) < 0.003)) continue;
      estaciones.push({ id: `${el.type[0]}${el.id}`, nombre: el.tags.name, pos: [+c.lon.toFixed(6), +c.lat.toFixed(6)], ...(estacionSubterranea(el.tags) ? { sub: true } : {}) });
    }
  }
  return { ways, estaciones };
}

export async function cargarFerrocarril() {
  const c = await leerCache();
  if (c && Date.now() - c.t < CADUCIDAD && c.datos?.ways?.length) return c.datos;
  try {
    const datos = convertirOverpass(await consultarOverpass(CONSULTA, { timeoutMs: 100000 }));
    if (!datos.ways.length) throw new Error('sin vías');
    guardarCache({ t: Date.now(), datos });
    return datos;
  } catch (e) {
    if (c?.datos?.ways?.length) return c.datos; // caducada, pero mejor que nada
    throw e;
  }
}
