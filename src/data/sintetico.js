// Modelo estimado para ciudades sin datos reales: modelo gravitatorio
// + perfil horario laborable. Lo sustituyen los datos MITMA cuando existen.
import { distKm } from '../sim/geo.js';

// Reparto horario típico de un día laborable (suma 1). Doble punta.
export const PERFIL_HORARIO = (() => {
  const p = [0.4, 0.2, 0.1, 0.1, 0.3, 1.2, 3.5, 7.5, 8.5, 6, 5, 5, 5.5, 6, 6.5, 5.5, 5.5, 6.5, 7.5, 6.5, 4.5, 3, 2, 1.2];
  const s = p.reduce((a, b) => a + b, 0);
  return p.map((x) => x / s);
})();

// zonas: [{pob, emp, c}] → od [[o, d, [24 h]]]
// T_ij = G_i · E_j·e^(-γd) / Σ_k E_k·e^(-γd_ik); la zona propia atrae viajes internos (se descartan).
export function gravedad(zonas, { viajesPorHab = 2.5, gamma = 0.1, autoAtraccion = 1.5, minViajes = 5 } = {}) {
  const od = [];
  for (let o = 0; o < zonas.length; o++) {
    const pesos = [];
    let s = zonas[o].emp * autoAtraccion;
    for (let d = 0; d < zonas.length; d++) {
      if (d === o) { pesos.push(0); continue; }
      const w = zonas[d].emp * Math.exp(-gamma * distKm(zonas[o].c, zonas[d].c));
      pesos.push(w);
      s += w;
    }
    const gen = zonas[o].pob * viajesPorHab;
    for (let d = 0; d < zonas.length; d++) {
      const t = gen * pesos[d] / s;
      if (t < minViajes) continue;
      od.push([o, d, PERFIL_HORARIO.map((f) => +(t * f).toFixed(1))]);
    }
  }
  return od;
}

// Ciudad genérica monocéntrica en cuadrícula, para ciudades sin datos.
export function ciudadSintetica(ciudad, opts = {}) {
  const radioKm = opts.radioKm ?? 18;
  const lado = opts.ladoKm ?? 1.6;
  const [lon0, lat0] = ciudad.centro;
  const kmLat = 110.574;
  const kmLon = 111.32 * Math.cos(lat0 * Math.PI / 180);
  const zonas = [];
  const nLado = Math.ceil(radioKm / lado);
  for (let i = -nLado; i <= nLado; i++) {
    for (let j = -nLado; j <= nLado; j++) {
      const x = i * lado, y = j * lado;
      const r = Math.hypot(x, y);
      if (r > radioKm) continue;
      const area = lado * lado;
      const idx = zonas.length;
      zonas.push({
        id: `S${idx}`, nombre: `Zona ${idx + 1}`,
        c: [lon0 + x / kmLon, lat0 + y / kmLat], area,
        pob: Math.round((16000 * Math.exp(-r / 4.5) + 600) * area),
        emp: (22000 * Math.exp(-r / 2.2) + 300) * area,
      });
    }
  }
  const od = gravedad(zonas, { gamma: 0.12, viajesPorHab: 2.4 });
  return {
    version: 1, real: false,
    fuente: 'Modelo estimado (ciudad genérica)',
    zonas: zonas.map(({ emp, ...z }) => z),
    od,
  };
}
