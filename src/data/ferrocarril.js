// Descarga de la red ferroviaria real de la Comunidad de Madrid desde OpenStreetMap
// (Overpass API) y caché en el navegador (IndexedDB) durante 30 días.

const BBOX = '39.85,-4.65,41.20,-3.00'; // sur, oeste, norte, este
const CONSULTA = `[out:json][timeout:120];
(
  way["railway"~"^(rail|narrow_gauge)$"]["service"!~"."](${BBOX});
  node["railway"~"^(station|halt)$"]["station"!~"^(subway|light_rail|monorail)$"]["subway"!="yes"](${BBOX});
);
out geom;`;
const SERVIDORES = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
const CLAVE = 'ferro-madrid-v1';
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

// Respuesta de Overpass → formato compacto del juego.
export function convertirOverpass(json) {
  const ways = [];
  const estaciones = [];
  for (const el of json.elements || []) {
    if (el.type === 'way' && el.geometry && el.geometry.length > 1) {
      const coords = el.geometry.map((p) => [+p.lon.toFixed(6), +p.lat.toFixed(6)]);
      // Sin ids de nodo, se enlaza por coordenadas (los extremos compartidos coinciden).
      const nodes = el.nodes && el.nodes.length === coords.length ? el.nodes : coords.map((c) => `${c[0]},${c[1]}`);
      ways.push({ nodes, coords });
    } else if (el.type === 'node' && el.tags && el.tags.name) {
      estaciones.push({ id: el.id, nombre: el.tags.name, pos: [+el.lon.toFixed(6), +el.lat.toFixed(6)] });
    }
  }
  return { ways, estaciones };
}

export async function cargarFerrocarril() {
  const c = await leerCache();
  if (c && Date.now() - c.t < CADUCIDAD && c.datos?.ways?.length) return c.datos;
  let ultimoError = null;
  for (const url of SERVIDORES) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(CONSULTA),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const datos = convertirOverpass(await r.json());
      if (!datos.ways.length) throw new Error('sin vías');
      guardarCache({ t: Date.now(), datos });
      return datos;
    } catch (e) {
      ultimoError = e;
    }
  }
  if (c?.datos?.ways?.length) return c.datos; // caducada, pero mejor que nada
  throw ultimoError || new Error('Overpass no disponible');
}
