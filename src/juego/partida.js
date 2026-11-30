// Estado de la partida, paso del tiempo y formato. Sin React.
import { redVacia } from '../sim/red.js';
import { ECONOMIA, OPERACION, DEMANDA } from '../config/economia.js';

export const VELOCIDADES = [0, 1, 5, 30, 120]; // minutos de juego por segundo real
export const ETIQUETAS_VEL = ['', '1×', '5×', '30×', '120×'];

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const FECHA0 = Date.UTC(2026, 8, 1);
export const fechaDia = (dia) => new Date(FECHA0 + dia * 86400000);
export function fechaTxt(dia, conAnio = true) {
  const d = fechaDia(dia);
  const t = `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
  return conAnio ? `${t} ${d.getUTCFullYear()}` : t;
}
export function horaTxt(tMin) {
  const m = Math.floor(tMin % 1440);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export const num = (n) => Math.round(n).toLocaleString('es-ES');
export function eur(v) {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e6) return s + (a / 1e6).toLocaleString('es-ES', { maximumFractionDigits: a >= 1e8 ? 0 : 1 }) + ' M€';
  if (a >= 1e3) return s + Math.round(a / 1e3).toLocaleString('es-ES') + ' k€';
  return s + Math.round(a) + ' €';
}
export const signo = (v, f = eur) => (v > 0 ? '+' : '') + f(v);

export function partidaNueva(ciudadId) {
  return {
    ciudad: ciudadId, red: redVacia(), dinero: ECONOMIA.dineroInicial, tMin: 5 * 60,
    hoy: { ingresos: 0, costes: 0, viajeros: 0 }, historial: [],
  };
}

const clave = (id) => `transpoly-v1-${id}`;
export function guardar(S) {
  try { localStorage.setItem(clave(S.ciudad), JSON.stringify(S)); } catch { /* sin almacenamiento */ }
}
export function leerGuardado(id) {
  try { const t = localStorage.getItem(clave(id)); return t ? JSON.parse(t) : null; } catch { return null; }
}

// Avanza el reloj y contabiliza cada hora cerrada. Devuelve { S, avisos, finDia }.
export function avanzar(S, minutos, asig, costes) {
  const t1 = S.tMin + minutos;
  let dinero = S.dinero;
  let hoy = { ...S.hoy };
  let historial = S.historial;
  const avisos = [];
  let finDia = false;
  for (let hAbs = Math.floor(S.tMin / 60); hAbs < Math.floor(t1 / 60); hAbs++) {
    const dia = Math.floor(hAbs / 24), h = hAbs % 24;
    const f = DEMANDA.factorDia[fechaDia(dia).getUTCDay()];
    const H = asig.horas[h];
    const servicio = h >= OPERACION.horaInicio && h < OPERACION.horaFin;
    const coste = (servicio ? (costes.operacion + costes.canon) / (OPERACION.horaFin - OPERACION.horaInicio) : 0) +
      (costes.mantenimiento + costes.estaciones) / 24;
    const ing = H.ingresos * f;
    dinero += ing - coste;
    hoy.ingresos += ing; hoy.costes += coste; hoy.viajeros += H.viajeros * f;
    if (h === 23) {
      historial = [...historial, { dia, ...hoy }].slice(-60);
      if (S.red.lineas.length) avisos.push(`${fechaTxt(dia)}: ${signo(hoy.ingresos - hoy.costes)} · ${num(hoy.viajeros)} viajeros`);
      hoy = { ingresos: 0, costes: 0, viajeros: 0 };
      finDia = true;
    }
  }
  return { S: { ...S, tMin: t1, dinero, hoy, historial }, avisos, finDia };
}
