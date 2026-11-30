// Obras de vía: el jugador tiende vía nueva punto a punto, con libertad total.
// Una obra es una lista de puntos de control; la vía pasa por ellos con curvas de
// radio realista. El primer y el último punto pueden engancharse a la red (una
// estación o nodo, o en plena vía): ahí se crea el desvío al construir.
import { distKm, longitudKm, suavizarTrazado } from './geo.js';
import { ECONOMIA } from '../config/economia.js';
import { mapaEstaciones, geomVia, nivelesVia, viaCercana, proyectar, partirViaEn, viaKey, redReal } from './red.js';
import { puntoEnVia } from './ferro.js';

export const RADIO_OBRA_M = 500;
const LARGO_AGUJA_M = 120; // la vía nueva sale tangente a la existente durante este tramo

export function obraVacia(tipo = 'superficie') {
  return { puntos: [], tipo };
}

// ¿A qué se engancha un punto? Estación/nodo de la red, o una vía en un punto intermedio.
export function engancheEn(red, pos, tolM) {
  let mejor = null;
  for (const e of red.estaciones) {
    const d = distKm(e.pos, pos) * 1000;
    if (d <= tolM && (!mejor || d < mejor.d)) mejor = { d, nodo: e.id, pos: e.pos };
  }
  if (mejor) return { nodo: mejor.nodo, pos: mejor.pos };
  const vc = viaCercana(red, pos, tolM);
  if (vc && vc.mA > 5 && vc.mB > 5) return { via: vc.via.id, pos: vc.P };
  // Vía real (también es tuya): el enganche queda sobre su segmento.
  const g = redReal();
  const pr = g && g.wayNodes ? puntoEnVia(g, pos, tolM) : null;
  if (pr) {
    const ns = g.wayNodes[pr.w];
    return { osm: [ns[pr.j], ns[pr.j + 1]], pos: pr.P };
  }
  return null;
}

// Dirección de la vía existente en un enganche (vector unitario en metros), si la hay.
function direccionEn(red, eng, mx, my) {
  const estMap = mapaEstaciones(red);
  let g = null;
  if (eng.osm) {
    const R = redReal();
    const a = R && R.nodos.get(eng.osm[0]), b = R && R.nodos.get(eng.osm[1]);
    if (a && b) g = [a.c, b.c];
  } else if (eng.via != null) {
    const v = red.vias.find((x) => x.id === eng.via);
    if (v) g = geomVia(v, v.a, estMap);
  } else if (eng.nodo != null) {
    const vs = red.vias.filter((v) => v.a === eng.nodo || v.b === eng.nodo);
    if (vs.length === 1) g = geomVia(vs[0], eng.nodo, estMap); // final de vía: se prolonga
    else if (vs.length === 2) g = [...geomVia(vs[0], vs[0].a, estMap)]; // vía que pasa
  }
  if (!g || g.length < 2) return null;
  const pr = proyectar(g, eng.pos);
  const a = g[pr.j], b = g[pr.j + 1];
  const dx = (b[0] - a[0]) * mx, dy = (b[1] - a[1]) * my, L = Math.hypot(dx, dy);
  return L ? [dx / L, dy / L] : null;
}

// Geometría de la obra: curvas por los puntos de control y salida tangente a la
// vía existente en los enganches (como una aguja).
export function geomObra(red, obra) {
  const pts = obra.puntos.map((p) => p.pos);
  if (pts.length < 2) return { coords: pts, radioMinM: Infinity, km: 0 };
  const lat0 = (pts[0][1] * Math.PI) / 180;
  const mx = 111320 * Math.cos(lat0), my = 110574;
  const aguja = (eng, desde, hacia) => {
    const d = direccionEn(red, eng, mx, my);
    if (!d) return null;
    const vx = (hacia[0] - desde[0]) * mx, vy = (hacia[1] - desde[1]) * my;
    const s = d[0] * vx + d[1] * vy >= 0 ? 1 : -1; // hacia el lado al que va la obra
    const L = Math.min(LARGO_AGUJA_M, Math.hypot(vx, vy) / 3);
    return [desde[0] + (s * d[0] * L) / mx, desde[1] + (s * d[1] * L) / my];
  };
  const ctrl = [...pts];
  const ini = obra.puntos[0].eng, fin = obra.puntos[obra.puntos.length - 1].eng;
  if (ini) { const a = aguja(ini, pts[0], pts[1]); if (a) ctrl.splice(1, 0, a); }
  if (fin) { const a = aguja(fin, pts[pts.length - 1], pts[pts.length - 2]); if (a) ctrl.splice(ctrl.length - 1, 0, a); }
  const { coords, radioMinM } = suavizarTrazado(ctrl, RADIO_OBRA_M);
  return { coords, radioMinM, km: longitudKm(coords) };
}

// Cruces a nivel con vías existentes (sin enganche): impiden construir en superficie.
function corte(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-18) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t > 0 && t < 1 && u >= 0 && u < 1 ? [a[0] + t * r[0], a[1] + t * r[1]] : null; // u: incluye el vértice de la vía, una sola vez
}
export function crucesObra(red, obra, coords) {
  if (coords.length < 2) return [];
  const estMap = mapaEstaciones(red);
  const extremos = [coords[0], coords[coords.length - 1]];
  const out = [];
  // Vía real
  const R = redReal();
  if (R && !R.cajas) puntoEnVia(R, coords[0], 1); // prepara las cajas de la vía real
  if (R) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of coords) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    R.tramos.forEach((cs, w) => {
      const c = R.cajas ? R.cajas[w] : null;
      if (c && (c[2] < x0 || c[0] > x1 || c[3] < y0 || c[1] > y1)) return;
      for (let j = 1; j < cs.length; j++) {
        for (let i = 1; i < coords.length; i++) {
          const p = corte(coords[i - 1], coords[i], cs[j - 1], cs[j]);
          if (!p || extremos.some((e) => distKm(e, p) * 1000 < 30)) continue;
          out.push({ pos: p, real: true, aNivel: !(R.niveles && R.niveles[w]) });
        }
      }
    });
  }
  for (const v of red.vias) {
    const g = geomVia(v, v.a, estMap);
    const niv = nivelesVia(v, v.a);
    for (let j = 1; j < g.length; j++) {
      for (let i = 1; i < coords.length; i++) {
        const p = corte(coords[i - 1], coords[i], g[j - 1], g[j]);
        if (!p) continue;
        if (extremos.some((e) => distKm(e, p) * 1000 < 30)) continue; // es el propio enganche
        const nivel = niv ? niv[j - 1] : 0;
        out.push({ pos: p, via: v.id, aNivel: nivel === 0 });
      }
    }
  }
  return out;
}

export function costeObra(obra, km) {
  return km * ECONOMIA.via[obra.tipo].eurKm;
}

// Construye la obra: resuelve los extremos (nodo existente, desvío en plena vía o
// final de vía nuevo) y añade la vía. Devuelve la red nueva y los ids de los extremos.
export function construirObra(red, obra, g) {
  let r = red;
  const extremo = (p) => {
    if (p.eng && p.eng.nodo != null && r.estaciones.some((e) => e.id === p.eng.nodo)) return p.eng.nodo;
    if (p.eng && p.eng.via != null) {
      const via = r.vias.find((v) => v.id === p.eng.via) || viaCercana(r, p.eng.pos, 3)?.via;
      if (via) { const res = partirViaEn(r, via, p.eng.pos); r = res.r; return res.id; }
    }
    const id = r.sig;
    const nodo = p.eng && p.eng.osm
      ? { id, nombre: 'Desvío', pos: p.eng.pos, desvio: true, osm: p.eng.osm } // sobre la vía real
      : { id, nombre: 'Final de vía', pos: p.pos, desvio: true };
    r = { ...r, sig: r.sig + 1, estaciones: [...r.estaciones, nodo] };
    return id;
  };
  const a = extremo(obra.puntos[0]);
  const b = extremo(obra.puntos[obra.puntos.length - 1]);
  if (a === b) return { red, a, b, error: 'La vía empieza y acaba en el mismo punto' };
  if (r.vias.some((v) => viaKey(v.a, v.b) === viaKey(a, b))) return { red, a, b, error: 'Ya hay una vía entre esos dos puntos' };
  const estMap = mapaEstaciones(r);
  const coords = [...g.coords];
  coords[0] = estMap.get(a).pos;
  coords[coords.length - 1] = estMap.get(b).pos;
  const via = { id: r.sig, a, b, tipo: obra.tipo, km: longitudKm(coords), geom: coords, sobreVia: true };
  return { red: { ...r, sig: r.sig + 1, vias: [...r.vias, via] }, a, b, via };
}

// Demoler una vía: solo si ninguna línea la recorre. Los nodos sin parada que quedan
// sueltos desaparecen; las estaciones se quedan.
export function viaEnUso(red, viaId, rutas) {
  const v = red.vias.find((x) => x.id === viaId);
  if (!v) return [];
  const k = viaKey(v.a, v.b);
  return red.lineas.filter((l, i) => {
    const ru = rutas[i];
    return ru && ru.some((id, j) => j && viaKey(ru[j - 1], id) === k);
  });
}
export function demolerVia(red, viaId) {
  const vias = red.vias.filter((v) => v.id !== viaId);
  const usados = new Set(vias.flatMap((v) => [v.a, v.b]));
  for (const l of red.lineas) for (const id of l.paradas) usados.add(id);
  return { ...red, vias, estaciones: red.estaciones.filter((e) => !e.desvio || usados.has(e.id)) };
}

// ---------- Estaciones ----------
// Sitio para una estación nueva: sobre un nodo sin parada, una vía tuya o la vía real.
// Si la vía va en túnel en ese punto, la estación será subterránea por fuerza.
export function sitioEstacion(red, pos, tolM) {
  let mejor = null;
  for (const e of red.estaciones) {
    const d = distKm(e.pos, pos) * 1000;
    if (d <= tolM && (!mejor || d < mejor.d)) mejor = { d, e };
  }
  if (mejor && !mejor.e.desvio) return { error: 'Ahí ya hay una estación' };
  if (mejor) {
    const vs = red.vias.filter((v) => v.a === mejor.e.id || v.b === mejor.e.id);
    return { nodo: mejor.e.id, pos: mejor.e.pos, tunel: vs.length > 0 && vs.every((v) => v.tipo === 'tunel') };
  }
  const vc = viaCercana(red, pos, tolM);
  if (vc) {
    const v = vc.via;
    const estMap = mapaEstaciones(red);
    const pr = proyectar(geomVia(v, v.a, estMap), vc.P);
    const niv = nivelesVia(v, v.a);
    return { via: v.id, pos: vc.P, tunel: v.tipo === 'tunel' || (niv ? niv[pr.j] === 1 : false) };
  }
  const g = redReal();
  const pr = g && g.wayNodes ? puntoEnVia(g, pos, tolM) : null;
  if (pr) {
    const ns = g.wayNodes[pr.w];
    return { osm: [ns[pr.j], ns[pr.j + 1]], pos: pr.P, tunel: g.niveles ? g.niveles[pr.w] === 1 : false };
  }
  return null;
}

export function costeEstacion(sitio) {
  return sitio.subterranea || sitio.tunel ? ECONOMIA.estacionSubterranea : ECONOMIA.estacion;
}

// Construye la estación en el sitio. Devuelve { red, id }.
export function construirEstacion(red, sitio, nombre) {
  const sub = !!(sitio.subterranea || sitio.tunel);
  const datos = { nombre, ...(sub ? { subterranea: true } : {}) };
  const convertir = (r, id) => ({ ...r, estaciones: r.estaciones.map((e) => {
    if (e.id !== id) return e;
    const { desvio: _d, ...resto } = e;
    return { ...resto, ...datos };
  }) });
  if (sitio.nodo != null) return { red: convertir(red, sitio.nodo), id: sitio.nodo };
  if (sitio.via != null) {
    const via = red.vias.find((v) => v.id === sitio.via);
    const res = partirViaEn(red, via, sitio.pos);
    return { red: convertir(res.r, res.id), id: res.id };
  }
  const id = red.sig;
  const e = { id, pos: sitio.pos, ...datos, ...(sitio.osm ? { osm: sitio.osm } : {}) };
  return { red: { ...red, sig: id + 1, estaciones: [...red.estaciones, e] }, id };
}

// Estación real (OSM): ya es tuya; al usarla por primera vez se añade a tu red,
// enganchada a la vía real más próxima.
export function adoptarEstacionReal(red, est) {
  const ya = red.estaciones.find((e) => e.real === est.id);
  if (ya) return { red, id: ya.id };
  const g = redReal();
  const pr = g && g.wayNodes ? puntoEnVia(g, est.pos, 300) : null;
  const id = red.sig;
  const e = { id, nombre: est.nombre, pos: pr ? pr.P : est.pos, real: est.id,
    ...(pr ? { osm: [g.wayNodes[pr.w][pr.j], g.wayNodes[pr.w][pr.j + 1]] } : {}),
    ...(est.sub ? { subterranea: true } : {}) };
  return { red: { ...red, sig: id + 1, estaciones: [...red.estaciones, e] }, id };
}
