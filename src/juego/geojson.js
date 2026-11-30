// Convierte el estado del juego en GeoJSON para las capas del mapa.
import { mapaEstaciones, mapaVias, geomVia, viaKey, nivelesVia, rutaLinea, infoLinea } from '../sim/red.js';
import { circuloPoligono, puntoYRumbo, rectangulo } from '../sim/geo.js';
import { DEMANDA } from '../config/economia.js';

const FC = (features) => ({ type: 'FeatureCollection', features });
const punto = (c, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: c } });
const lineaF = (cs, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: cs } });
const linea = lineaF;
const poligono = (ring, properties = {}) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } });

export const vacio = FC([]);

// ---- Capas de demanda ----
export const METRICAS = {
  poblacion: { nombre: 'Población', titulo: 'Densidad de población', unidad: 'hab/km²', colores: ['#f1eef6', '#bdc9e1', '#74a9cf', '#2b8cbe', '#045a8d'] },
  coche: { nombre: 'Coche', titulo: 'Viajes en coche', unidad: '%', colores: ['#fef0d9', '#fdcc8a', '#fc8d59', '#e34a33', '#b30000'] },
  tp: { nombre: 'T. público', titulo: 'Viajes en bus, metro o tren', unidad: '%', colores: ['#edf8e9', '#bae4b3', '#74c476', '#31a354', '#006d2c'] },
  viajes: { nombre: 'Viajes', titulo: 'Viajes mecanizados que salen al día', unidad: 'viajes', colores: ['#f2f0f7', '#cbc9e2', '#9e9ac8', '#756bb1', '#54278f'] },
  sinservir: { nombre: 'Sin servir', titulo: 'Viajes que salen de zonas sin estación cerca', unidad: 'viajes', colores: ['#ffffd4', '#fed98e', '#fe9929', '#d95f0e', '#993404'] },
};

export function valorMetrica(prep, asig, metrica, i) {
  const z = prep.zonas[i];
  switch (metrica) {
    case 'poblacion': return z.pob / Math.max(z.area, 0.01);
    case 'coche': return z.reparto ? z.reparto.coche * 100 : 0;
    case 'tp': return z.reparto ? (z.reparto.bus + z.reparto.metro + z.reparto.tren) * 100 : 0;
    case 'viajes': return z.generados;
    case 'sinservir': return z.generados * (1 - Math.min(1, (asig && asig.captacion[i]) || 0));
    default: return 0;
  }
}

// Zonas coloreadas por quintiles de la métrica elegida, con su leyenda.
export function zonasGeo(prep, asig, metrica) {
  const def = METRICAS[metrica];
  const vals = prep.zonas.map((_, i) => valorMetrica(prep, asig, metrica, i));
  const orden = [...vals].sort((a, b) => a - b);
  const cortes = [0.2, 0.4, 0.6, 0.8].map((q) => orden[Math.floor(q * (orden.length - 1))]);
  const clase = (v) => cortes.filter((c) => v > c).length;
  const feats = prep.geo
    ? prep.geo.features.map((f) => ({ ...f, properties: { i: f.properties.i, color: def.colores[clase(vals[f.properties.i])] } }))
    : prep.zonas.map((z, i) => poligono(circuloPoligono(z.c, z.r), { i, color: def.colores[clase(vals[i])] }));
  const limites = [orden[0], ...cortes, orden[orden.length - 1]];
  const leyenda = def.colores.map((color, k) => ({ color, desde: limites[k], hasta: limites[k + 1] }));
  return { geo: FC(feats), leyenda };
}

// Zona seleccionada: su contorno y sus principales destinos.
export function seleccionGeo(prep, i, n = 5) {
  if (i == null) return { zonaSel: vacio, destinos: vacio, destinosPts: vacio };
  const z = prep.zonas[i];
  const top = (prep.porOrigen[i] || []).slice(0, n);
  const max = Math.max(1, ...top.map((p) => p.dia));
  const contorno = prep.geo
    ? prep.geo.features.filter((f) => f.properties.i === i)
    : [poligono(circuloPoligono(z.c, z.r))];
  return {
    zonaSel: FC(contorno),
    destinos: FC(top.map((p) => linea([z.c, prep.zonas[p.d].c], { ancho: 2 + 6 * (p.dia / max) }))),
    destinosPts: FC(top.map((p) => punto(prep.zonas[p.d].c, { nombre: `${prep.zonas[p.d].nombre} · ${Math.round(p.dia).toLocaleString('es-ES')}` }))),
  };
}

// Parte un recorrido (tramos con su nivel por segmento) en trozos en túnel y fuera de él.
export function trozosPorTunel(tramos) {
  const trozos = [];
  let act = null;
  for (const { geom, niveles } of tramos) {
    for (let i = 1; i < geom.length; i++) {
      const tunel = !!niveles && niveles[i - 1] === 1;
      if (!act || act.tunel !== tunel) {
        act = { tunel, coords: [geom[i - 1]] };
        trozos.push(act);
      } else {
        const u = act.coords[act.coords.length - 1];
        if (u[0] !== geom[i - 1][0] || u[1] !== geom[i - 1][1]) act.coords.push(geom[i - 1]);
      }
      act.coords.push(geom[i]);
    }
  }
  return trozos;
}

function tramosLinea(red, l, est, vias) {
  const tramos = [];
  const ruta = rutaLinea(red, l);
  if (!ruta) return tramos;
  for (let i = 1; i < ruta.length; i++) {
    const a = ruta[i - 1], b = ruta[i];
    const v = vias.get(viaKey(a, b));
    tramos.push(v ? { geom: geomVia(v, a, est), niveles: nivelesVia(v, a) } : { geom: [est.get(a).pos, est.get(b).pos] });
  }
  return tramos;
}

export function redGeo(red) {
  const est = mapaEstaciones(red);
  const vias = mapaVias(red);
  return {
    vias: FC(red.vias.flatMap((v) => trozosPorTunel([{ geom: geomVia(v, v.a, est), niveles: nivelesVia(v, v.a) }])
      .map((t) => linea(t.coords, { tipo: v.tipo, tunel: t.tunel })))),
    lineas: FC(red.lineas.flatMap((l) => trozosPorTunel(infoLinea(red, l).piezas)
      .map((t) => linea(t.coords, { id: l.id, color: l.color, nombre: l.nombre, tunel: t.tunel })))),
    estaciones: FC(red.estaciones.map((e) => punto(e.pos, { id: e.id, nombre: e.desvio ? '' : e.nombre, sub: !!e.subterranea, desvio: !!e.desvio }))),
  };
}

// Tramos del borrador que se pueden curvar: vía nueva aún sin construir.
export function tramoCurvable(red, borrador, i) {
  const t = borrador.tramos && borrador.tramos[i];
  const a = borrador.puntos[i], b = borrador.puntos[i + 1];
  if (!t || !a || !b || t.existente || t.reutiliza || t.porRed) return false;
  return !(a.id != null && b.id != null && mapaVias(red).get(viaKey(a.id, b.id)));
}

// Tiradores de curva: uno por punto de paso y otro, más pequeño, en medio de cada
// lado del polígono de control para añadir un punto nuevo; y las guías.
function tiradoresBorrador(red, borrador, pts) {
  const out = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    if (!tramoCurvable(red, borrador, i)) continue;
    const pasos = borrador.puntos[i + 1].pasos || [];
    const ctrl = [pts[i], ...pasos, pts[i + 1]];
    if (pasos.length) out.push(linea(ctrl, {}));
    pasos.forEach((c, k) => out.push(punto(c, { tipo: 'paso', i, k })));
    for (let k = 0; k + 1 < ctrl.length; k++) {
      const m = [(ctrl[k][0] + ctrl[k + 1][0]) / 2, (ctrl[k][1] + ctrl[k + 1][1]) / 2];
      out.push(punto(m, { tipo: 'nuevo', i, k }));
    }
  }
  return out;
}

export function borradorGeo(red, borrador) {
  if (!borrador) return { traza: vacio, puntos: vacio, captacion: vacio, pasos: vacio };
  const est = mapaEstaciones(red);
  const pts = borrador.puntos.map((p) => (p.id != null ? est.get(p.id).pos : p.pos));
  const todas = [...red.estaciones.map((e) => e.pos), ...pts];
  const tramos = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const t = borrador.tramos && borrador.tramos[i];
    // Tramos por vía que ya existe (real o tuya): se pueden agarrar para salirse de ella.
    const a = borrador.puntos[i], b = borrador.puntos[i + 1];
    const yaTuya = a.id != null && b.id != null && !!mapaVias(red).get(viaKey(a.id, b.id));
    const salida = !!t && !t.reutiliza && !t.porRed && (t.existente || yaTuya);
    const linea = (cs, props) => lineaF(cs, { ...props, i, salida });
    const estado = !t ? 'nueva' : t.existente ? 'existente' : t.tunel || borrador.tipoVia === 'tunel' ? 'tunel' : t.edificios > 0 ? 'choque' : 'nueva';
    if (estado === 'choque' && t.choques && t.choques.length) {
      tramos.push(linea(t.geom, { existente: false, estado: 'nueva' }));
      for (const c of t.choques) tramos.push(linea(c, { existente: false, estado: 'choque' }));
    } else if (t && t.existente && t.niveles) {
      for (const tr of trozosPorTunel([t])) tramos.push(linea(tr.coords, { existente: true, estado, tunel: tr.tunel }));
    } else tramos.push(linea(t ? t.geom : [pts[i], pts[i + 1]], { existente: estado === 'existente', estado }));
  }
  return {
    pasos: FC(tiradoresBorrador(red, borrador, pts)),
    traza: FC(tramos),
    puntos: FC(borrador.puntos.map((p, i) => {
      const desvio = !!(p.desvio || (p.id != null && est.get(p.id).desvio));
      return punto(pts[i], { nombre: desvio ? '' : p.id != null ? est.get(p.id).nombre : p.nombre, nueva: p.id == null, desvio, choque: !!(p.edificios > 0 && !p.subterranea) });
    })),
    captacion: FC(todas.map((c) => poligono(circuloPoligono(c, DEMANDA.radioAndandoKm)))),
  };
}

export function ferroGeo(g) {
  if (!g) return { ferro: vacio, ferroEst: vacio };
  return {
    ferro: FC(g.tramos.map((cs, j) => linea(cs, { tunel: g.niveles && g.niveles[j] === 1 }))),
    ferroEst: FC(g.estaciones.map((e) => punto(e.pos, { osm: e.id, nombre: e.nombre, sub: !!e.sub }))),
  };
}

// Tren de 3 coches a escala: 25 m × 3 m, 4,2 m de alto; caja blanca y techo del color de la línea.
export const COCHE = { largoM: 25, anchoM: 3, altoM: 4.2, holguraM: 1, coches: 3 };

export function trenesGeo(trenes) {
  const puntos = [];
  const cuerpos = [];
  for (const t of trenes) {
    puntos.push(punto(t.pos, { color: t.color }));
    const paso = (COCHE.largoM + COCHE.holguraM) / 1000;
    const largoTren = COCHE.coches * paso;
    // En las cabeceras el tren entero queda dentro de la línea (en el andén)
    const cabeza = t.sentido === 0
      ? Math.min(t.total, Math.max(largoTren, t.s))
      : Math.max(0, Math.min(t.total - largoTren, t.s));
    for (let k = 0; k < COCHE.coches; k++) {
      // Los coches van detrás de la cabeza según el sentido de marcha
      const atras = k * paso + COCHE.largoM / 2000;
      const s = t.sentido === 0 ? cabeza - atras : cabeza + atras;
      const { p, ang } = puntoYRumbo(t.path, t.cum, s);
      // Caja blanca y techo del color de la línea (visible desde arriba)
      cuerpos.push(poligono(rectangulo(p, ang, COCHE.largoM, COCHE.anchoM), { color: '#f4f4f2', base: 0.4, alto: COCHE.altoM }));
      cuerpos.push(poligono(rectangulo(p, ang, COCHE.largoM - 2, COCHE.anchoM - 0.8), { color: t.color, base: COCHE.altoM, alto: COCHE.altoM + 0.35 }));
    }
  }
  return { trenes: FC(puntos), trenes3d: FC(cuerpos) };
}

// Obra de vía en curso: trazado (rojo discontinuo, con los trozos que chocan con
// edificios), puntos de control arrastrables, extremos enganchados y cruces a nivel.
export function obraGeo(red, obra, g, edif, cruces, viaSel, estPend) {
  const est = mapaEstaciones(red);
  const traza = [];
  if (viaSel != null) {
    const v = red.vias.find((x) => x.id === viaSel);
    if (v) traza.push(lineaF(geomVia(v, v.a, est), { estado: 'choque', existente: false }));
  }
  const pend = estPend ? [punto(estPend.pos, { nombre: estPend.nombre, nueva: true, choque: !!(estPend.edificios > 0 && !estPend.subterranea) })] : [];
  if (!obra) return { traza: FC(traza), pasos: vacio, puntos: FC(pend), captacion: estPend ? FC([poligono(circuloPoligono(estPend.pos, DEMANDA.radioAndandoKm))]) : vacio };
  const estado = obra.tipo === 'tunel' ? 'tunel' : 'nueva';
  if (g.coords.length > 1) traza.push(lineaF(g.coords, { estado, existente: false }));
  if (edif && edif.trozos && obra.tipo !== 'tunel') for (const c of edif.trozos) traza.push(lineaF(c, { estado: 'choque', existente: false }));
  const pasos = [];
  const pts = obra.puntos;
  pts.forEach((p, k) => pasos.push(punto(p.pos, { tipo: 'paso', obra: true, k })));
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = pts[k].pos, b = pts[k + 1].pos;
    pasos.push(punto([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], { tipo: 'nuevo', obra: true, k }));
  }
  const puntos = [];
  for (const k of [0, pts.length - 1]) {
    const p = pts[k];
    if (p && p.eng) puntos.push(punto(p.pos, { nombre: '', nueva: false, desvio: true }));
  }
  for (const c of cruces || []) if (c.aNivel && obra.tipo === 'superficie') puntos.push(punto(c.pos, { nombre: 'Cruce', choque: true, nueva: true }));
  return { traza: FC(traza), pasos: FC(pasos), puntos: FC(puntos), captacion: vacio };
}

// Borrador de línea: recorrido por la red (rojo continuo, túneles con opacidad),
// paradas y su captación.
export function lineaGeo(red, paradas, info) {
  const est = mapaEstaciones(red);
  const traza = info && info.piezas ? trozosPorTunel(info.piezas).map((t) => lineaF(t.coords, { existente: true, estado: 'existente', tunel: t.tunel })) : [];
  const pts = paradas.map((id) => est.get(id)).filter(Boolean);
  return {
    traza: FC(traza),
    pasos: vacio,
    puntos: FC(pts.map((e) => punto(e.pos, { nombre: e.nombre, nueva: false }))),
    captacion: FC(pts.map((e) => poligono(circuloPoligono(e.pos, DEMANDA.radioAndandoKm)))),
  };
}
