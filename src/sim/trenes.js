// Posición de los trenes de cada línea en un instante (minuto del día).
import { puntoEnLinea } from './geo.js';
import { OPERACION } from '../config/economia.js';

// Construye la tabla de tiempos de ida: [{t0, t1, a, b}] marcha y paradas.
function horarioIda(info) {
  const tabla = [];
  let t = 0;
  for (let i = 0; i < info.tramos.length; i++) {
    const geom = info.geoms ? info.geoms[i] : [info.coords[i], info.coords[i + 1]];
    const b = geom[geom.length - 1];
    tabla.push({ t0: t, t1: t + info.tramos[i].min, geom });
    t += info.tramos[i].min;
    tabla.push({ t0: t, t1: t + OPERACION.paradaMin, geom: [b] });
    t += OPERACION.paradaMin;
  }
  return { tabla, dur: t };
}

function posEnIda(h, t) {
  for (const s of h.tabla) {
    if (t <= s.t1) {
      if (s.geom.length === 1) return s.geom[0];
      const f = s.t1 > s.t0 ? (t - s.t0) / (s.t1 - s.t0) : 0;
      return puntoEnLinea(s.geom, f);
    }
  }
  const last = h.tabla[h.tabla.length - 1];
  return last ? last.geom[last.geom.length - 1] : null;
}

export function posicionesTrenes(red, infos, minDia) {
  const out = [];
  const h = Math.floor(minDia / 60);
  if (h < OPERACION.horaInicio || h >= OPERACION.horaFin) return out;
  red.lineas.forEach((l, L) => {
    const info = infos[L];
    if (l.trenes <= 0 || info.coords.length < 2) return;
    const hi = horarioIda(info);
    const ret = OPERACION.retornoMin;
    const ciclo = 2 * hi.dur + 2 * ret;
    for (let k = 0; k < l.trenes; k++) {
      const fase = ((minDia + k * (ciclo / l.trenes)) % ciclo + ciclo) % ciclo;
      let pos;
      let sentido = 0;
      if (fase < hi.dur) pos = posEnIda(hi, fase);
      else if (fase < hi.dur + ret) pos = info.coords[info.coords.length - 1];
      else if (fase < 2 * hi.dur + ret) { pos = posEnIda(hi, 2 * hi.dur + ret - fase); sentido = 1; }
      else pos = info.coords[0];
      if (pos) out.push({ lineaId: l.id, color: l.color, pos, sentido });
    }
  });
  return out;
}
