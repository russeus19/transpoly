// Posición de los trenes de cada línea en un instante (minuto del día).
import { acumulado, puntoYRumbo } from './geo.js';
import { OPERACION } from '../config/economia.js';
import { encadenar } from './red.js';

// Recorrido completo de una línea (todos sus tramos encadenados) y su horario de ida.
const cacheRecorrido = new WeakMap();
function recorrido(info) {
  let r = cacheRecorrido.get(info);
  if (r) return r;
  const geoms = info.tramos.map((t, i) => (info.geoms ? info.geoms[i] : [info.coords[i], info.coords[i + 1]]));
  const { path, fin } = encadenar(geoms);
  const cum = acumulado(path);
  // Cada parada, al final de su tramo; el empalme con el tramo siguiente se
  // recorre dentro de ese tramo, sin saltos.
  const sEst = [0, ...fin.map((i) => cum[i])];
  // Horario de ida: marcha y parada en cada tramo, en km recorridos
  const tabla = [];
  let t = 0;
  info.tramos.forEach((tr, i) => {
    tabla.push({ t0: t, t1: t + tr.min, s0: sEst[i], s1: sEst[i + 1] });
    t += tr.min;
    const p = tr.parada === false ? 0 : OPERACION.paradaMin; // en un desvío no para
    tabla.push({ t0: t, t1: t + p, s0: sEst[i + 1], s1: sEst[i + 1] });
    t += p;
  });
  r = { path, cum, tabla, dur: t, total: cum[cum.length - 1] };
  cacheRecorrido.set(info, r);
  return r;
}

function sEnIda(r, t) {
  for (const e of r.tabla) {
    if (t <= e.t1) {
      const f = e.t1 > e.t0 ? Math.max(0, Math.min(1, (t - e.t0) / (e.t1 - e.t0))) : 0;
      return e.s0 + (e.s1 - e.s0) * f;
    }
  }
  return r.total;
}

// Trenes en circulación: posición de cabeza (s, km desde el origen de la línea),
// sentido (0 = hacia el final, 1 = de vuelta) y el recorrido para dibujar los coches.
export function posicionesTrenes(red, infos, minDia) {
  const out = [];
  const h = Math.floor(minDia / 60);
  if (h < OPERACION.horaInicio || h >= OPERACION.horaFin) return out;
  red.lineas.forEach((l, L) => {
    const info = infos[L];
    if (l.trenes <= 0 || info.sinRuta || info.coords.length < 2) return;
    const r = recorrido(info);
    const ret = OPERACION.retornoMin;
    const ciclo = 2 * r.dur + 2 * ret;
    for (let k = 0; k < l.trenes; k++) {
      const fase = ((minDia + k * (ciclo / l.trenes)) % ciclo + ciclo) % ciclo;
      let s, sentido = 0;
      if (fase < r.dur) s = sEnIda(r, fase);
      else if (fase < r.dur + ret) { s = r.total; sentido = 1; }
      else if (fase < 2 * r.dur + ret) { s = sEnIda(r, 2 * r.dur + ret - fase); sentido = 1; }
      else s = 0;
      const { p } = puntoYRumbo(r.path, r.cum, s);
      out.push({ lineaId: l.id, color: l.color, pos: p, s, sentido, path: r.path, cum: r.cum, total: r.total });
    }
  });
  return out;
}
