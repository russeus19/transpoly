// Convierte el estado del juego en GeoJSON para las capas del mapa.
import { mapaEstaciones, mapaVias, geomVia, viaKey } from '../sim/red.js';
import { circuloPoligono, suavizarTrazado } from '../sim/geo.js';
import { RADIO_CURVA_M } from '../sim/ferro.js';
import { DEMANDA } from '../config/economia.js';

const FC = (features) => ({ type: 'FeatureCollection', features });
const punto = (c, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: c } });
const linea = (cs, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: cs } });
const poligono = (ring, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } });

export const vacio = FC([]);

export function zonasGeo(prep) {
  const max = Math.max(1, ...prep.zonas.map((z) => z.generados));
  // Con datos MITMA se usan los polígonos reales; si no, círculos de área equivalente.
  if (prep.geo) {
    return FC(prep.geo.features.map((f) => {
      const z = prep.zonas[f.properties.i];
      return { ...f, properties: { nombre: z.nombre, viajes: Math.round(z.generados), t: Math.sqrt(z.generados / max) } };
    }));
  }
  return FC(prep.zonas.map((z) => poligono(circuloPoligono(z.c, z.r), { nombre: z.nombre, viajes: Math.round(z.generados), t: Math.sqrt(z.generados / max) })));
}

export function flujosGeo(prep, n = 160) {
  const top = [...prep.pares].sort((a, b) => b.dia - a.dia).slice(0, n);
  return FC(top.map((p) => linea([prep.zonas[p.o].c, prep.zonas[p.d].c], {
    viajes: Math.round(p.dia), ancho: Math.max(1, Math.sqrt(p.dia) / 28),
  })));
}

function trazadoLinea(l, est, vias) {
  const cs = [];
  for (let i = 1; i < l.estaciones.length; i++) {
    const a = l.estaciones[i - 1], b = l.estaciones[i];
    const v = vias.get(viaKey(a, b));
    const g = v ? geomVia(v, a, est) : [est.get(a).pos, est.get(b).pos];
    cs.push(...(cs.length ? g.slice(1) : g));
  }
  return cs;
}

export function redGeo(red) {
  const est = mapaEstaciones(red);
  const vias = mapaVias(red);
  return {
    vias: FC(red.vias.map((v) => linea(v.geom || [est.get(v.a).pos, est.get(v.b).pos], { tipo: v.tipo }))),
    lineas: FC(red.lineas.map((l) => linea(trazadoLinea(l, est, vias), { id: l.id, color: l.color, nombre: l.nombre }))),
    estaciones: FC(red.estaciones.map((e) => punto(e.pos, { id: e.id, nombre: e.nombre, sub: !!e.subterranea }))),
  };
}

export function borradorGeo(red, borrador) {
  if (!borrador) return { traza: vacio, puntos: vacio, captacion: vacio, pasos: vacio };
  const est = mapaEstaciones(red);
  const pts = borrador.puntos.map((p) => (p.id != null ? est.get(p.id).pos : p.pos));
  const todas = [...red.estaciones.map((e) => e.pos), ...pts];
  const tramos = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const t = borrador.tramos && borrador.tramos[i];
    const estado = !t ? 'nueva' : t.existente ? 'existente' : t.tunel || borrador.tipoVia === 'tunel' ? 'tunel' : t.edificios > 0 ? 'choque' : 'nueva';
    tramos.push(linea(t ? t.geom : [pts[i], pts[i + 1]], { existente: estado === 'existente', estado }));
  }
  // Puntos de paso: los ya asignados a tramos y los pendientes hasta la próxima estación.
  const pend = borrador.pendientes || [];
  if (pend.length && pts.length) {
    tramos.push(linea(suavizarTrazado([pts[pts.length - 1], ...pend], RADIO_CURVA_M).coords, { existente: false, estado: 'nueva' }));
  }
  const pasos = [...borrador.puntos.flatMap((p) => p.pasos || []), ...pend];
  return {
    pasos: FC(pasos.map((c) => punto(c))),
    traza: FC(tramos),
    puntos: FC(borrador.puntos.map((p, i) => punto(pts[i], { nombre: p.id != null ? est.get(p.id).nombre : p.nombre, nueva: p.id == null, choque: !!(p.edificios > 0 && !p.subterranea) }))),
    captacion: FC(todas.map((c) => poligono(circuloPoligono(c, DEMANDA.radioAndandoKm)))),
  };
}

export function ferroGeo(g) {
  if (!g) return { ferro: vacio, ferroEst: vacio };
  return {
    ferro: FC(g.tramos.map((cs) => linea(cs))),
    ferroEst: FC(g.estaciones.map((e) => punto(e.pos, { osm: e.id, nombre: e.nombre }))),
  };
}

export function trenesGeo(trenes) {
  return FC(trenes.map((t) => punto(t.pos, { color: t.color })));
}
