// Carga los datos de movilidad de una ciudad: reales si existen en
// public/data/<id>/ciudad.json (generados con npm run datos), si no, estimados.
import { ciudadSintetica } from './sintetico.js';
import { ciudadMadridAprox } from './madridAprox.js';

const cache = new Map();

export async function comprobarDatosReales(id) {
  try {
    const r = await fetch(`${import.meta.env.BASE_URL}data/${id}/meta.json`, { cache: 'no-store' });
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('json')) return null; // el servidor de Vite devuelve index.html si no existe
    return await r.json();
  } catch {
    return null;
  }
}

export async function cargarCiudad(ciudad) {
  if (cache.has(ciudad.id)) return cache.get(ciudad.id);
  let datos = null;
  if (await comprobarDatosReales(ciudad.id)) {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}data/${ciudad.id}/ciudad.json`);
      if (r.ok) datos = { ...(await r.json()), real: true };
    } catch {
      datos = null;
    }
  }
  if (!datos) datos = ciudad.id === 'madrid' ? ciudadMadridAprox() : ciudadSintetica(ciudad);
  cache.set(ciudad.id, datos);
  return datos;
}
