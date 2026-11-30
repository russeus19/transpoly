// Red ferroviaria del jugador: estaciones, vías y líneas. Funciones puras (no mutan).
import { distKm, longitudKm } from './geo.js';
import { ECONOMIA, OPERACION } from '../config/economia.js';

export const COLORES_LINEA = [
  '#4fb0e5', '#e2001a', '#f2b800', '#0a7c3e', '#a05a2c',
  '#00a29a', '#7b3f98', '#f39200', '#e5007e', '#8dc63f',
];

export function redVacia() {
  return { estaciones: [], vias: [], lineas: [], sig: 1 };
}

export const viaKey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);

export function costeVia(km, tipo) {
  return km * ECONOMIA.via[tipo].eurKm;
}

export function mapaEstaciones(red) {
  const m = new Map();
  for (const e of red.estaciones) m.set(e.id, e);
  return m;
}

export function mapaVias(red) {
  const m = new Map();
  for (const v of red.vias) m.set(viaKey(v.a, v.b), v);
  return m;
}

// Geometría de una vía en el sentido a → b. Las vías existentes de partidas
// antiguas guardaban los puntos de las estaciones en los extremos (fuera de la
// vía): se quitan para que el tren no se salga.
export function geomVia(via, a, estMap) {
  let g = via.geom || [estMap.get(via.a).pos, estMap.get(via.b).pos];
  if (via.tipo === 'existente' && !via.sobreVia && g.length > 3) g = g.slice(1, -1);
  return via.a === a ? g : [...g].reverse();
}

// Nivel de cada segmento de una vía en el sentido a → b (0 superficie, 1 túnel,
// 2 viaducto), o null si va toda en superficie.
export function nivelesVia(via, a) {
  let n = via.niveles || null;
  if (!n && (via.tipo === 'tunel' || via.tipo === 'viaducto')) {
    const largo = (via.geom ? via.geom.length : 2) - 1;
    n = new Array(largo).fill(via.tipo === 'tunel' ? 1 : 2);
  }
  if (!n) return null;
  return via.a === a ? n : [...n].reverse();
}

// km de una geometría por nivel: [superficie, túnel, viaducto].
export function kmPorNivel(geom, niveles) {
  const km = [0, 0, 0];
  for (let i = 1; i < geom.length; i++) km[(niveles && niveles[i - 1]) || 0] += distKm(geom[i - 1], geom[i]);
  return km;
}

// Encadena geometrías de tramos sin repetir el punto de unión. Devuelve el
// recorrido y el índice del último punto de cada tramo.
export function encadenar(geoms) {
  const path = [];
  const fin = [];
  for (const g of geoms) {
    const ult = path[path.length - 1];
    const ini = ult && g[0] && Math.abs(ult[0] - g[0][0]) < 1e-9 && Math.abs(ult[1] - g[0][1]) < 1e-9 ? 1 : 0;
    for (let k = ini; k < g.length; k++) path.push(g[k]);
    fin.push(path.length - 1);
  }
  return { path, fin };
}

function posPunto(p, estMap) {
  return p.id != null ? estMap.get(p.id).pos : p.pos;
}

// Tramo i del borrador (entre los puntos i e i+1). Si el borrador no trae
// tramos calculados (por la red real), se toma la recta.
function tramoBorrador(borrador, i, estMap) {
  const t = borrador.tramos && borrador.tramos[i];
  if (t) return t;
  const a = posPunto(borrador.puntos[i], estMap), b = posPunto(borrador.puntos[i + 1], estMap);
  return { geom: [a, b], km: distKm(a, b), existente: false };
}

// ---------- Desvíos: nodos de la red sin parada, donde una vía se separa de otra ----------
export const esDesvio = (pt, estMap) => !!(pt && (pt.desvio || (pt.id != null && estMap.get(pt.id)?.desvio)));

// Proyección de un punto sobre una polilínea: segmento, punto y distancia (m).
export function proyectar(geom, pos) {
  const mx = 111320 * Math.cos((pos[1] * Math.PI) / 180), my = 110574;
  let mejor = null;
  for (let j = 0; j + 1 < geom.length; j++) {
    const a = geom[j], b = geom[j + 1];
    const ax = (a[0] - pos[0]) * mx, ay = (a[1] - pos[1]) * my, bx = (b[0] - pos[0]) * mx, by = (b[1] - pos[1]) * my;
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (!mejor || d < mejor.d) mejor = { j, t, d, P: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] };
  }
  return mejor;
}

// Parte una geometría por un punto proyectado: [hasta el punto, desde el punto].
export function partirGeom(g, pr) {
  return [[...g.slice(0, pr.j + 1), pr.P], [pr.P, ...g.slice(pr.j + 1)]];
}

// Vía construida más cercana a un punto (a menos de maxM metros), para poner un desvío.
export function viaCercana(red, pos, maxM) {
  const estMap = mapaEstaciones(red);
  let mejor = null;
  for (const v of red.vias) {
    const g = geomVia(v, v.a, estMap);
    const pr = proyectar(g, pos);
    if (pr && pr.d <= maxM && (!mejor || pr.d < mejor.pr.d)) mejor = { via: v, g, pr };
  }
  if (!mejor) return null;
  return datosEnVia(mejor.via, mejor.g, mejor.pr);
}
function datosEnVia(via, g, pr) {
  const [gA, gB] = partirGeom(g, pr);
  const lA = longitudKm(gA), lB = longitudKm(gB);
  return { via, P: pr.P, gA, gB, frac: lA + lB > 0 ? lA / (lA + lB) : 0.5, mA: lA * 1000, mB: lB * 1000 };
}
// Igual que viaCercana, pero sobre una vía concreta.
export function viaEnPunto(red, via, pos) {
  const g = geomVia(via, via.a, mapaEstaciones(red));
  return datosEnVia(via, g, proyectar(g, pos));
}

// Tramo del borrador que reutiliza parte de una vía construida, desde su extremo
// «desde» hasta el desvío.
export function tramoHastaDesvio(vc, desde) {
  const v = vc.via;
  const haciaA = desde === v.a;
  const f = haciaA ? vc.frac : 1 - vc.frac;
  const geom = haciaA ? vc.gA : [...vc.gB].reverse();
  const n = v.niveles ? (haciaA ? v.niveles.slice(0, geom.length - 1) : [...v.niveles].reverse().slice(0, geom.length - 1)) : null;
  return {
    geom, km: v.km * f, reutiliza: v.id, tipo: v.tipo, existente: v.tipo === 'existente',
    ...(v.minMarcha != null ? { minMarcha: v.minMarcha * f } : {}), ...(n ? { niveles: n } : {}), ...(v.vVia ? { vVia: v.vVia } : {}),
  };
}

// Parte una vía construida en un desvío: nuevo nodo y dos vías; las líneas que la
// usaban pasan por el desvío (sin parar).
function partirVia(r, via, pos) {
  const estMap = new Map(r.estaciones.map((e) => [e.id, e]));
  const g = geomVia(via, via.a, estMap);
  const pr = proyectar(g, pos);
  const [gA, gB] = partirGeom(g, pr);
  const lA = longitudKm(gA), lB = longitudKm(gB);
  const f = lA + lB > 0 ? lA / (lA + lB) : 0.5;
  let sig = r.sig;
  const d = { id: sig++, nombre: 'Desvío', pos: pr.P, desvio: true };
  const parte = (a, b, geom, ff, niv) => {
    const { niveles: _n, minMarcha: _m, ...resto } = via;
    return { ...resto, id: sig++, a, b, geom, km: via.km * ff, sobreVia: true,
      ...(via.minMarcha != null ? { minMarcha: via.minMarcha * ff } : {}), ...(niv ? { niveles: niv } : {}) };
  };
  const nA = via.niveles ? via.niveles.slice(0, pr.j + 1) : null;
  const nB = via.niveles ? via.niveles.slice(pr.j) : null;
  const vias = [...r.vias.filter((v) => v !== via), parte(via.a, d.id, gA, f, nA), parte(d.id, via.b, gB, 1 - f, nB)];
  const lineas = r.lineas.map((l) => {
    const e = [];
    l.estaciones.forEach((id, k) => {
      const ant = l.estaciones[k - 1];
      if (k && ((ant === via.a && id === via.b) || (ant === via.b && id === via.a))) e.push(d.id);
      e.push(id);
    });
    return e.length === l.estaciones.length ? l : { ...l, estaciones: e };
  });
  return { r: { ...r, estaciones: [...r.estaciones, d], vias, lineas, sig }, id: d.id };
}

// Tipo de vía con que se construye un tramo: existente, túnel forzado o el elegido.
export function tipoTramo(t, borrador) {
  if (t.reutiliza) return t.tipo;
  if (t.existente) return 'existente';
  if (t.tunel) return 'tunel';
  return borrador.tipoVia;
}

// Tramos que impiden construir: atraviesan edificios sin ir en túnel, o aún se comprueban.
export function estadoTramos(red, borrador) {
  const vias = mapaVias(red);
  const choques = [], comprobando = [], sinComprobar = [];
  const puntosChoque = [], puntosComprobando = [], puntosSinComprobar = [];
  borrador.puntos.forEach((p, i) => {
    if (p.id != null || p.real || p.desvio) return;
    if (p.comprobando) puntosComprobando.push(i);
    else if (p.errorEdificios) puntosSinComprobar.push(i);
    else if (p.edificios > 0 && !p.subterranea) puntosChoque.push(i);
  });
  (borrador.tramos || []).forEach((t, i) => {
    if (!t) return;
    const a = borrador.puntos[i], b = borrador.puntos[i + 1];
    if (!a || !b) return;
    if (a.id != null && b.id != null && vias.get(viaKey(a.id, b.id))) return; // ya construida
    if (t.existente || t.reutiliza) return;
    if (t.comprobando) comprobando.push(i);
    else if (t.errorEdificios) sinComprobar.push(i);
    else if (t.edificios > 0 && tipoTramo(t, borrador) !== 'tunel') choques.push(i);
  });
  return { choques, comprobando, sinComprobar, puntosChoque, puntosComprobando, puntosSinComprobar };
}

// Presupuesto de un borrador de línea: estaciones, vías y trenes.
export function presupuestoBorrador(red, borrador) {
  const estMap = mapaEstaciones(red);
  const vias = mapaVias(red);
  const puntos = borrador.puntos;
  let km = 0, kmNuevos = 0, kmExistentes = 0, kmCompartidos = 0, costeVias = 0, kmTunel = 0, kmViaducto = 0;
  const sumarNivel = (geom, niveles, total) => {
    if (!niveles) return;
    const k = kmPorNivel(geom, niveles);
    const s = k[0] + k[1] + k[2] || 1;
    kmTunel += (total * k[1]) / s; kmViaducto += (total * k[2]) / s;
  };
  for (let i = 0; i + 1 < puntos.length; i++) {
    const a = puntos[i], b = puntos[i + 1];
    const yaConstruida = a.id != null && b.id != null && vias.get(viaKey(a.id, b.id));
    if (yaConstruida) {
      km += yaConstruida.km;
      kmCompartidos += yaConstruida.km;
      sumarNivel(geomVia(yaConstruida, a.id, estMap), nivelesVia(yaConstruida, a.id), yaConstruida.km);
      continue;
    }
    const t = tramoBorrador(borrador, i, estMap);
    km += t.km;
    if (t.reutiliza) { kmCompartidos += t.km; sumarNivel(t.geom, t.niveles, t.km); continue; } // vía ya pagada
    const tipo = tipoTramo(t, borrador);
    if (tipo === 'tunel') kmTunel += t.km;
    else if (tipo === 'viaducto') kmViaducto += t.km;
    else if (tipo === 'existente') sumarNivel(t.geom, t.niveles, t.km);
    if (tipo === 'existente') kmExistentes += t.km;
    else kmNuevos += t.km;
    costeVias += costeVia(t.km, tipo);
  }
  const nuevas = puntos.filter((p) => p.id == null && !p.real && !p.desvio).length;
  const reales = puntos.filter((p) => p.id == null && p.real).length;
  const subterraneas = puntos.filter((p) => p.id == null && !p.real && p.subterranea).length;
  const costeEst = (nuevas - subterraneas) * ECONOMIA.estacion + subterraneas * ECONOMIA.estacionSubterranea +
    reales * ECONOMIA.estacionExistente;
  const costeTrenes = borrador.editando != null ? 0 : OPERACION.trenesIniciales * ECONOMIA.tren;
  return {
    km, kmNuevos, kmExistentes, kmCompartidos, kmTunel, kmViaducto, nuevas, reales, subterraneas,
    costeEst, costeVias, costeTrenes,
    total: costeEst + costeVias + costeTrenes,
  };
}

// Construye la línea del borrador. Devuelve { red, linea }.
export function construirLinea(red, borrador) {
  const estMap0 = mapaEstaciones(red);
  // Desvíos sobre vías ya construidas: se parte la vía antes de nada.
  const enVia = new Map();
  borrador.puntos.forEach((p, i) => {
    if (!p.desvio || p.id != null) return;
    const vc = viaCercana(red, p.pos, 3);
    if (!vc) return;
    const res = partirVia(red, vc.via, p.pos);
    red = res.r;
    enVia.set(i, res.id);
  });
  let sig = red.sig;
  const estaciones = [...red.estaciones];
  const vias = [...red.vias];
  const viasExist = new Set(vias.map((v) => viaKey(v.a, v.b)));
  const ids = borrador.puntos.map((p, i) => {
    if (p.id != null) return p.id;
    if (enVia.has(i)) return enVia.get(i);
    const id = sig++;
    const e = { id, nombre: p.nombre, pos: p.pos };
    if (p.desvio) e.desvio = true;
    if (p.real) e.real = p.real;
    if (p.subterranea) e.subterranea = true;
    estaciones.push(e);
    return id;
  });
  for (let i = 0; i + 1 < ids.length; i++) {
    const k = viaKey(ids[i], ids[i + 1]);
    if (viasExist.has(k)) continue;
    viasExist.add(k);
    const t = tramoBorrador(borrador, i, estMap0);
    vias.push({
      id: sig++, a: ids[i], b: ids[i + 1],
      tipo: tipoTramo(t, borrador),
      km: t.km, geom: t.geom,
      ...(t.existente && t.minMarcha != null ? { minMarcha: t.minMarcha } : {}),
      ...(t.sobreVia ? { sobreVia: true } : {}),
      ...(t.existente && t.niveles ? { niveles: t.niveles } : {}),
      ...(t.existente && t.vVia ? { vVia: t.vVia } : {}),
    });
  }
  // Edición: la línea conserva id, nombre, color y trenes; cambia su recorrido.
  if (borrador.editando != null) {
    const previa = red.lineas.find((l) => l.id === borrador.editando);
    const linea = { ...previa, estaciones: ids };
    const r2 = limpiarHuerfanos({ ...red, estaciones, vias, lineas: red.lineas.map((l) => (l.id === linea.id ? linea : l)), sig });
    return { red: r2, linea };
  }
  const nombres = new Set(red.lineas.map((l) => l.nombre));
  let k = 1;
  while (nombres.has(`C-${k}`)) k++;
  const usados = new Set(red.lineas.map((l) => l.color));
  const color = COLORES_LINEA.find((c) => !usados.has(c)) || COLORES_LINEA[red.lineas.length % COLORES_LINEA.length];
  const linea = {
    id: sig++,
    nombre: `C-${k}`,
    color,
    estaciones: ids,
    trenes: OPERACION.trenesIniciales,
  };
  return { red: { ...red, estaciones, vias, lineas: [...red.lineas, linea], sig }, linea };
}

// Quita las estaciones y vías que ya no usa ninguna línea (se desmantelan sin
// reembolso y dejan de costar mantenimiento).
export function limpiarHuerfanos(red) {
  const est = new Set();
  const vias = new Set();
  for (const l of red.lineas) {
    l.estaciones.forEach((id, i) => {
      est.add(id);
      if (i) vias.add(viaKey(l.estaciones[i - 1], id));
    });
  }
  return {
    ...red,
    estaciones: red.estaciones.filter((e) => est.has(e.id)),
    vias: red.vias.filter((v) => vias.has(viaKey(v.a, v.b))),
  };
}

// Borrador para modificar el recorrido de una línea construida.
export function borradorDeLinea(red, linea, tipoVia = 'superficie') {
  const estMap = mapaEstaciones(red);
  const vias = mapaVias(red);
  const tramos = [];
  for (let i = 1; i < linea.estaciones.length; i++) {
    const a = linea.estaciones[i - 1], b = linea.estaciones[i];
    const v = vias.get(viaKey(a, b));
    tramos.push(v
      ? { geom: geomVia(v, a, estMap), km: v.km, existente: v.tipo === 'existente', minMarcha: v.minMarcha, niveles: nivelesVia(v, a), vVia: v.vVia }
      : { geom: [estMap.get(a).pos, estMap.get(b).pos], km: distKm(estMap.get(a).pos, estMap.get(b).pos), existente: false });
  }
  return { tipoVia, modo: 'estacion', puntos: linea.estaciones.map((id) => ({ id })), tramos, pendientes: [], editando: linea.id };
}

// Invierte el sentido del borrador (para alargar la línea por el otro extremo).
export function invertirBorrador(b) {
  const n = b.puntos.length;
  const puntos = [], tramos = [];
  for (let j = 0; j < n; j++) {
    const { pasos, ...p } = b.puntos[n - 1 - j];
    const origen = j ? b.puntos[n - j].pasos : null;
    puntos.push(origen && origen.length ? { ...p, pasos: [...origen].reverse() } : p);
  }
  for (let j = 1; j < n; j++) {
    const t = (b.tramos || [])[n - 1 - j];
    tramos.push(t ? { ...t, geom: [...t.geom].reverse() } : t);
  }
  return { ...b, puntos, tramos, pendientes: [] };
}

// Cierra una línea: vende sus trenes y desmantela lo que solo usaba ella.
export function cerrarLinea(red, lineaId) {
  const l = red.lineas.find((x) => x.id === lineaId);
  const venta = l ? l.trenes * ECONOMIA.tren * ECONOMIA.ventaTrenFactor : 0;
  return { red: limpiarHuerfanos({ ...red, lineas: red.lineas.filter((x) => x.id !== lineaId) }), venta };
}

export function editarLinea(red, lineaId, cambios) {
  return { ...red, lineas: red.lineas.map((l) => (l.id === lineaId ? { ...l, ...cambios } : l)) };
}

export function cambiarTrenes(red, lineaId, delta) {
  return {
    ...red,
    lineas: red.lineas.map((l) =>
      l.id === lineaId ? { ...l, trenes: Math.max(0, l.trenes + delta) } : l),
  };
}

// Detalle por tramos de un borrador: km, velocidad máxima de la vía y minutos.
export function tramosBorrador(red, borrador) {
  const estMap = mapaEstaciones(red);
  const vias = mapaVias(red);
  const out = [];
  for (let i = 0; i + 1 < borrador.puntos.length; i++) {
    const a = borrador.puntos[i], b = borrador.puntos[i + 1];
    const via = a.id != null && b.id != null && vias.get(viaKey(a.id, b.id));
    const t = via ? { km: via.km, minMarcha: via.minMarcha, existente: via.tipo === 'existente', vVia: via.vVia } : tramoBorrador(borrador, i, estMap);
    const parada = !esDesvio(b, estMap);
    out.push({ i, km: t.km, min: minutosTramo(t.km, t.minMarcha, parada), parada, existente: !!t.existente, vVia: t.vVia || null });
  }
  return out;
}

// Tiempo de un tramo entre dos paradas (min), sin la parada. Si acaba en un
// desvío, el tren no frena: sin la pérdida por frenar y arrancar.
export function minutosTramo(km, minMarcha = null, parada = true) {
  const marcha = minMarcha != null ? minMarcha : (km / Math.min(OPERACION.velMaxKmh, OPERACION.velTrenKmh)) * 60;
  return marcha + (parada ? OPERACION.penalAcelMin : 0);
}

// Tiempo de ida de un borrador (marcha + paradas), en minutos.
export function minutosBorrador(red, borrador) {
  const estMap = mapaEstaciones(red);
  const vias = mapaVias(red);
  let min = 0;
  for (let i = 0; i + 1 < borrador.puntos.length; i++) {
    const a = borrador.puntos[i], b = borrador.puntos[i + 1];
    const via = a.id != null && b.id != null && vias.get(viaKey(a.id, b.id));
    const parada = !esDesvio(b, estMap);
    if (via) min += minutosTramo(via.km, via.minMarcha, parada);
    else { const t = tramoBorrador(borrador, i, estMap); min += minutosTramo(t.km, t.minMarcha, parada); }
    if (parada) min += OPERACION.paradaMin;
  }
  return min;
}

// Datos operativos de una línea.
export function infoLinea(red, linea) {
  const estMap = mapaEstaciones(red);
  const vias = mapaVias(red);
  const tramos = [];
  const geoms = [];
  let kmTotal = 0, kmExistente = 0, minIda = 0;
  for (let i = 1; i < linea.estaciones.length; i++) {
    const a = linea.estaciones[i - 1], b = linea.estaciones[i];
    const via = vias.get(viaKey(a, b));
    const geom = via ? geomVia(via, a, estMap) : [estMap.get(a).pos, estMap.get(b).pos];
    const km = via ? via.km : longitudKm(geom);
    const parada = !estMap.get(b).desvio;
    const min = minutosTramo(km, via ? via.minMarcha : null, parada);
    tramos.push({ a, b, km, min, parada, existente: !!via && via.tipo === 'existente', vVia: via ? via.vVia : null });
    geoms.push(geom);
    kmTotal += km;
    if (via && via.tipo === 'existente') kmExistente += km;
    minIda += min + (parada ? OPERACION.paradaMin : 0);
  }
  const ciclo = 2 * minIda + 2 * OPERACION.retornoMin;
  const intervalo = linea.trenes > 0 ? ciclo / linea.trenes : Infinity;
  return {
    tramos, geoms, kmTotal, kmExistente, minIda, ciclo, intervalo,
    trenesHora: linea.trenes > 0 ? 60 / intervalo : 0,
    coords: linea.estaciones.map((id) => estMap.get(id).pos),
  };
}

// Coste diario de explotación de toda la red.
export function costesRed(red) {
  const horas = OPERACION.horaFin - OPERACION.horaInicio;
  let trenKmDia = 0, canon = 0;
  const porLinea = {};
  for (const l of red.lineas) {
    const info = infoLinea(red, l);
    const vueltasHora = l.trenes > 0 ? l.trenes * (60 / info.ciclo) : 0; // cada tren recorre 2·L por ciclo
    const tkm = vueltasHora * 2 * info.kmTotal * horas;
    const c = vueltasHora * 2 * info.kmExistente * horas * ECONOMIA.canonTrenKm;
    trenKmDia += tkm;
    canon += c;
    porLinea[l.id] = tkm * ECONOMIA.costeTrenKm + c;
  }
  const kmVia = red.vias.reduce((s, v) => s + v.km, 0);
  const operacion = trenKmDia * ECONOMIA.costeTrenKm;
  const mantenimiento = kmVia * ECONOMIA.mantenimientoViaKmDia;
  const estaciones = red.estaciones.reduce((s, e) => s + (e.desvio ? 0 : e.subterranea ? ECONOMIA.costeEstacionSubDia : ECONOMIA.costeEstacionDia), 0);
  return {
    porLinea, trenKmDia, operacion, canon, mantenimiento, estaciones,
    totalDia: operacion + canon + mantenimiento + estaciones,
  };
}
