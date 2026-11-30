// Datos de movilidad de cada ciudad: Madrid con datos reales (padrón + EDM2018);
// el resto, ciudad genérica estimada hasta que tengan datos propios.
import { ciudadSintetica } from './sintetico.js';
import { ciudadMadridAprox } from './madridAprox.js';
import { cargarMadridEDM } from './madridEDM.js';

const cache = new Map();

export async function cargarCiudad(ciudad) {
  if (cache.has(ciudad.id)) return cache.get(ciudad.id);
  let datos;
  if (ciudad.id === 'madrid') {
    try {
      datos = await cargarMadridEDM();
    } catch {
      datos = ciudadMadridAprox(); // sin el fichero de datos, aproximación
    }
  } else {
    datos = ciudadSintetica(ciudad);
  }
  cache.set(ciudad.id, datos);
  return datos;
}
