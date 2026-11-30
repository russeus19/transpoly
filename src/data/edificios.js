// ¿Cuántos edificios atraviesa un tramo de vía nueva? Consulta a OpenStreetMap
// (Overpass) sobre una franja estrecha a lo largo del tramo.

const SERVIDORES = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];
export const MEDIO_ANCHO_M = 8; // plataforma de vía doble ≈ 16 m
const cache = new Map();

// Rectángulo (lat lon ...) alrededor del segmento a–b, para el filtro poly de Overpass.
export function franja(a, b, medioAnchoM = MEDIO_ANCHO_M) {
  const lat0 = ((a[1] + b[1]) / 2) * Math.PI / 180;
  const mLat = 110574, mLon = 111320 * Math.cos(lat0);
  const dx = (b[0] - a[0]) * mLon, dy = (b[1] - a[1]) * mLat;
  const L = Math.hypot(dx, dy) || 1;
  const nx = (-dy / L) * medioAnchoM, ny = (dx / L) * medioAnchoM;
  const p = (c, sx, sy) => [c[1] + (sy * ny) / mLat, c[0] + (sx * nx) / mLon];
  return [p(a, 1, 1), p(b, 1, 1), p(b, -1, -1), p(a, -1, -1)];
}

export function contarRespuesta(json) {
  const el = (json.elements || []).find((e) => e.type === 'count');
  return el ? Number(el.tags.total ?? el.tags.ways ?? 0) : 0;
}

export const RADIO_ESTACION_M = 20; // huella mínima de una estación en superficie

export function contarEdificios(a, b) {
  const clave = `${a[0].toFixed(5)},${a[1].toFixed(5)}|${b[0].toFixed(5)},${b[1].toFixed(5)}`;
  const poly = franja(a, b).map(([la, lo]) => `${la.toFixed(6)} ${lo.toFixed(6)}`).join(' ');
  return contar(clave, `(way["building"](poly:"${poly}");relation["building"](poly:"${poly}"););`);
}

// Edificios en el sitio de una estación nueva.
export function contarEdificiosPunto(p) {
  const clave = `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
  const alrededor = `around:${RADIO_ESTACION_M},${p[1].toFixed(6)},${p[0].toFixed(6)}`;
  return contar(clave, `(way["building"](${alrededor});relation["building"](${alrededor}););`);
}

async function contar(clave, filtro) {
  if (cache.has(clave)) return cache.get(clave);
  const consulta = `[out:json][timeout:25];${filtro}out count;`;
  let error = null;
  for (const url of SERVIDORES) {
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(consulta),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const n = contarRespuesta(await r.json());
      cache.set(clave, n);
      return n;
    } catch (e) {
      error = e;
    }
  }
  throw error || new Error('Overpass no disponible');
}
