// Modelo de demanda: matriz origen-destino por horas (MITMA o estimada)
// → captación por estaciones → tiempo en tren vs coche → reparto modal
// → carga por tramo y límite de capacidad → viajeros e ingresos.
import { distKm, solapeCirculos } from './geo.js';
import { infoLinea } from './red.js';
import { DEMANDA, ECONOMIA, OPERACION } from '../config/economia.js';

const HORAS = 24;

function velCoche(dKm, punta) {
  const u = punta ? DEMANDA.velUrbanaKmh.punta : DEMANDA.velUrbanaKmh.valle;
  const i = punta ? DEMANDA.velInterurbanaKmh.punta : DEMANDA.velInterurbanaKmh.valle;
  return u + (i - u) * (1 - Math.exp(-dKm / 15));
}

export function tiempoCoche(dKm, punta) {
  const ruta = dKm * DEMANDA.factorRutaCoche;
  return (ruta / velCoche(ruta, punta)) * 60 + DEMANDA.aparcarMin;
}

export function cuotaTransporte(tTren, tCoche) {
  return DEMANDA.cuotaMax / (1 + Math.exp(DEMANDA.beta * (tTren - tCoche) + DEMANDA.penalTransporte));
}

export function tarifa(km) {
  return Math.min(ECONOMIA.tarifaMax, ECONOMIA.tarifaBase + ECONOMIA.tarifaKm * km) * ECONOMIA.factorIngreso;
}

const esPunta = new Array(HORAS).fill(false);
for (const h of DEMANDA.horasPunta) esPunta[h] = true;

// Propensión al transporte público de una zona: parte de sus viajes mecanizados
// que hoy se hacen en bus, metro o tren (EDM2018).
export function cuotaTPZona(reparto) {
  if (!reparto) return null;
  const mec = 1 - reparto.pie;
  return mec > 0 ? (reparto.bus + reparto.metro + reparto.tren) / mec : null;
}

// Precalcula lo que no depende de la red.
export function prepararCiudad(ciudad) {
  const zonas = ciudad.zonas.map((z) => ({
    ...z,
    r: Math.sqrt(Math.max(z.area, 0.05) / Math.PI),
    generados: 0,
    atraidos: 0,
    cuotaTP: cuotaTPZona(z.reparto),
  }));
  const tpRegional = cuotaTPZona(ciudad.repartoRegional);
  const pares = [];
  let total = 0;
  for (const [o, d, h] of ciudad.od) {
    const dKm = distKm(zonas[o].c, zonas[d].c);
    let dia = 0;
    for (let i = 0; i < HORAS; i++) dia += h[i];
    zonas[o].generados += dia;
    zonas[d].atraidos += dia;
    total += dia;
    if (dKm < DEMANDA.distMinViajeKm) continue;
    // Calibración con el reparto modal real: donde hoy se usa más el transporte
    // público es más fácil captar viajeros; donde domina el coche, más difícil.
    let factorTP = 1;
    if (tpRegional && zonas[o].cuotaTP != null && zonas[d].cuotaTP != null) {
      factorTP = Math.max(0.3, Math.min(2, (zonas[o].cuotaTP + zonas[d].cuotaTP) / 2 / tpRegional));
    }
    pares.push({
      o, d, h, dia, dKm, factorTP,
      cocheValle: tiempoCoche(dKm, false),
      cochePunta: tiempoCoche(dKm, true),
    });
  }
  // Destinos principales de cada zona (para la ficha de demanda)
  const porOrigen = zonas.map(() => []);
  for (const p of pares) porOrigen[p.o].push(p);
  for (const l of porOrigen) l.sort((a, b) => b.dia - a.dia);
  return { ...ciudad, zonas, pares, porOrigen, viajesDia: total, tpRegional };
}

// Fracción de cada zona servida por cada estación, andando o con alimentación.
export function calcularCaptacion(zonas, estaciones) {
  const RW = DEMANDA.radioAndandoKm;
  const RF = DEMANDA.radioAlimentacionKm;
  return zonas.map((z) => {
    const area = Math.PI * z.r * z.r;
    const cand = [];
    estaciones.forEach((e, s) => {
      if (e.desvio) return; // un desvío no es una parada
      const d = distKm(z.c, e.pos);
      if (d > RF + z.r) return;
      const fw = Math.min(1, solapeCirculos(z.r, RW, d) / area);
      const ff = Math.max(0, Math.min(1, solapeCirculos(z.r, RF, d) / area) - fw);
      if (fw > 0.001) cand.push({ s, frac: fw, acc: DEMANDA.accesoAndandoMin + d * 2, d });
      if (ff > 0.001) cand.push({ s, frac: ff, acc: DEMANDA.accesoAlimentacionMin + d * 1.5, d });
    });
    cand.sort((a, b) => a.acc - b.acc);
    // Unión aproximada: cada estación capta una parte de lo que queda sin cubrir.
    let resto = 1;
    const out = [];
    for (const c of cand) {
      const alloc = c.frac * resto;
      if (alloc < 0.002) continue;
      resto -= alloc;
      out.push({ s: c.s, w: alloc, acc: c.acc });
      if (out.length >= 5 || resto < 0.01) break;
    }
    return out;
  });
}

// --- Grafo de transporte -------------------------------------------------

class Heap {
  constructor() { this.k = []; this.v = []; }
  push(key, val) {
    const k = this.k, v = this.v;
    let i = k.length;
    k.push(key); v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]]; [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop() {
    const k = this.k, v = this.v;
    const top = v[0];
    const lk = k.pop(), lv = v.pop();
    if (k.length) {
      k[0] = lk; v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]]; [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
  get size() { return this.k.length; }
}

function construirGrafo(red, infos, idx) {
  const n = red.estaciones.length;
  const adj = [];
  for (let i = 0; i < n; i++) adj.push([]);
  const base = [];
  let nodos = n;
  red.lineas.forEach((l, L) => {
    base.push(nodos);
    const info = infos[L];
    for (let k = 0; k < l.estaciones.length; k++) adj.push([]);
    if (l.trenes <= 0) { nodos += l.estaciones.length; return; }
    const espera = Math.min(info.intervalo / 2, OPERACION.esperaMaxMin);
    for (let k = 0; k < l.estaciones.length; k++) {
      const s = idx.get(l.estaciones[k]);
      const nodo = nodos + k;
      if (!red.estaciones[s].desvio) { // en un desvío no se sube, ni se baja, ni se transborda
        adj[s].push({ to: nodo, c: espera, km: 0 });
        adj[nodo].push({ to: s, c: OPERACION.transbordoMin, km: 0 });
      }
      if (k + 1 < l.estaciones.length) {
        const t = info.tramos[k];
        const c = t.min + (t.parada === false ? 0 : OPERACION.paradaMin);
        adj[nodo].push({ to: nodo + 1, c, km: t.km, L, k0: k, k1: k + 1 });
        adj[nodo + 1].push({ to: nodo, c, km: t.km, L, k0: k + 1, k1: k });
      }
    }
    nodos += l.estaciones.length;
  });
  return { adj, nodos, n };
}

function dijkstra(grafo, origen) {
  const { adj, nodos } = grafo;
  const dist = new Float64Array(nodos).fill(Infinity);
  const km = new Float64Array(nodos);
  const prev = new Array(nodos).fill(null);
  dist[origen] = 0;
  const h = new Heap();
  h.push(0, origen);
  while (h.size) {
    const u = h.pop();
    const du = dist[u];
    for (const e of adj[u]) {
      const nd = du + e.c;
      if (nd < dist[e.to] - 1e-9) {
        dist[e.to] = nd;
        km[e.to] = km[u] + e.km;
        prev[e.to] = { from: u, e };
        h.push(nd, e.to);
      }
    }
  }
  return { dist, km, prev };
}

function tramosRuta(prev, destino) {
  const rides = [];
  let p = prev[destino];
  while (p) {
    if (p.e.L != null) rides.push(p.e);
    p = prev[p.from];
  }
  rides.reverse();
  const legs = [];
  for (const r of rides) {
    const last = legs[legs.length - 1];
    if (last && last.L === r.L && last.k1 === r.k0) last.k1 = r.k1;
    else legs.push({ L: r.L, k0: r.k0, k1: r.k1, km: 0 });
    legs[legs.length - 1].km += r.km;
  }
  return legs;
}

// --- Asignación ----------------------------------------------------------

export function asignar(prep, red) {
  const n = red.estaciones.length;
  const horas = Array.from({ length: HORAS }, () => ({ viajeros: 0, ingresos: 0, perdidos: 0 }));
  const resLineas = {};
  for (const l of red.lineas) resLineas[l.id] = { viajeros: 0, ingresos: 0, perdidos: 0, ocupacionMax: 0, cargaMax: 0 };
  const resEst = {};
  for (const e of red.estaciones) resEst[e.id] = { subidas: 0 };
  const vacio = {
    horas, lineas: resLineas, estaciones: resEst, captacion: prep.zonas.map(() => 0),
    viajerosDia: 0, ingresosDia: 0, perdidosDia: 0, potencialDia: 0,
  };
  if (n < 2 || red.lineas.length === 0) return vacio;

  const idx = new Map(red.estaciones.map((e, i) => [e.id, i]));
  const infos = red.lineas.map((l) => infoLinea(red, l));
  const cap = calcularCaptacion(prep.zonas, red.estaciones);
  const captacion = cap.map((c) => c.reduce((s, x) => s + x.w, 0));

  const grafo = construirGrafo(red, infos, idx);
  const rutas = [];
  for (let a = 0; a < n; a++) rutas.push(dijkstra(grafo, a));
  const tTren = (a, b) => rutas[a].dist[b] - OPERACION.transbordoMin;

  const hIni = OPERACION.horaInicio;
  const hFin = Math.min(HORAS, OPERACION.horaFin);

  // 1) Viajeros potenciales por par de estaciones y hora
  const parV = new Float64Array(n * n * HORAS);
  let potencial = 0;
  for (const p of prep.pares) {
    const co = cap[p.o];
    const cd = cap[p.d];
    if (!co.length || !cd.length) continue;
    for (const ea of co) {
      for (const eb of cd) {
        if (ea.s === eb.s) continue;
        const tt = tTren(ea.s, eb.s);
        if (!Number.isFinite(tt)) continue;
        const w = ea.w * eb.w;
        const total = ea.acc + tt + eb.acc;
        const f = p.factorTP || 1;
        const sv = Math.min(DEMANDA.cuotaMax, cuotaTransporte(total, p.cocheValle) * f) * w;
        const sp = Math.min(DEMANDA.cuotaMax, cuotaTransporte(total, p.cochePunta) * f) * w;
        const off = (ea.s * n + eb.s) * HORAS;
        for (let h = hIni; h < hFin; h++) {
          const v = p.h[h];
          if (!v) continue;
          parV[off + h] += v * (esPunta[h] ? sp : sv);
          potencial += v * w;
        }
      }
    }
  }

  // 2) Cargas por tramo y sentido
  const cargas = red.lineas.map((l) => {
    const seg = Math.max(1, l.estaciones.length - 1);
    return [new Float64Array(seg * HORAS), new Float64Array(seg * HORAS)];
  });
  const legsPar = new Map();
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      if (a === b) continue;
      const off = (a * n + b) * HORAS;
      let any = false;
      for (let h = hIni; h < hFin; h++) if (parV[off + h] > 0) { any = true; break; }
      if (!any) continue;
      const legs = tramosRuta(rutas[a].prev, b);
      legsPar.set(a * n + b, legs);
      for (const lg of legs) {
        const dir = lg.k1 > lg.k0 ? 0 : 1;
        const arr = cargas[lg.L][dir];
        const s0 = Math.min(lg.k0, lg.k1);
        const s1 = Math.max(lg.k0, lg.k1);
        for (let s = s0; s < s1; s++) {
          for (let h = hIni; h < hFin; h++) arr[s * HORAS + h] += parV[off + h];
        }
      }
    }
  }

  // 3) Factor de capacidad por línea, sentido y hora
  const factor = red.lineas.map((l, L) => {
    const capH = infos[L].trenesHora * OPERACION.capacidadTren;
    const seg = Math.max(1, l.estaciones.length - 1);
    const f = [new Float64Array(HORAS).fill(1), new Float64Array(HORAS).fill(1)];
    for (let dir = 0; dir < 2; dir++) {
      for (let h = hIni; h < hFin; h++) {
        let max = 0;
        for (let s = 0; s < seg; s++) max = Math.max(max, cargas[L][dir][s * HORAS + h]);
        const r = resLineas[l.id];
        r.cargaMax = Math.max(r.cargaMax, max);
        if (capH > 0) r.ocupacionMax = Math.max(r.ocupacionMax, max / capH);
        if (max > capH) f[dir][h] = capH > 0 ? capH / max : 0;
      }
    }
    return f;
  });

  // 4) Viajeros servidos, perdidos e ingresos
  let vDia = 0, iDia = 0, pDia = 0;
  for (const [key, legs] of legsPar) {
    const a = Math.floor(key / n);
    const b = key % n;
    const off = key * HORAS;
    const km = rutas[a].km[b];
    const precio = tarifa(km);
    for (let h = hIni; h < hFin; h++) {
      const v = parV[off + h];
      if (!v) continue;
      let f = 1;
      for (const lg of legs) f = Math.min(f, factor[lg.L][lg.k1 > lg.k0 ? 0 : 1][h]);
      const serv = v * f;
      const ing = serv * precio;
      horas[h].viajeros += serv;
      horas[h].ingresos += ing;
      horas[h].perdidos += v - serv;
      vDia += serv; iDia += ing; pDia += v - serv;
      resEst[red.estaciones[a].id].subidas += serv;
      for (const lg of legs) {
        const r = resLineas[red.lineas[lg.L].id];
        r.viajeros += serv;
        r.ingresos += km > 0 ? ing * (lg.km / km) : 0;
        r.perdidos += v - serv;
      }
    }
  }

  return {
    horas, lineas: resLineas, estaciones: resEst, captacion,
    viajerosDia: vDia, ingresosDia: iDia, perdidosDia: pDia, potencialDia: potencial,
  };
}
