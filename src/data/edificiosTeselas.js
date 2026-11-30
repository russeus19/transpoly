// Edificios desde las teselas vectoriales del propio mapa (OpenFreeMap, datos de
// OpenStreetMap, capa «building» a zoom 14). El cruce con el trazado se calcula
// en local: es instantáneo y no depende de servidores externos saturados.

export const Z = 14;
const ESTILO = 'https://tiles.openfreemap.org/styles/liberty';
const PASO_M = 40; // los tramos se trocean para marcar solo la parte que choca

// ---------- Lectura de teselas MVT (protobuf) ----------
function varint(b, p) {
  let v = 0, s = 1, x;
  do { x = b[p.i++]; v += (x & 0x7f) * s; s *= 128; } while (x & 0x80);
  return v;
}
function campos(b, ini, fin, f) {
  const p = { i: ini };
  while (p.i < fin) {
    const k = varint(b, p), n = Math.floor(k / 8), t = k & 7;
    if (t === 0) f(n, 0, varint(b, p));
    else if (t === 2) { const l = varint(b, p); f(n, 2, p.i, p.i + l); p.i += l; }
    else if (t === 5) p.i += 4;
    else if (t === 1) p.i += 8;
    else throw new Error('MVT: tipo ' + t);
  }
}
const zz = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);

// Anillos (en [lon, lat]) de los polígonos de la capa «building» de una tesela.
export function edificiosDeTesela(buf, z, tx, ty) {
  const b = new Uint8Array(buf);
  const out = [];
  campos(b, 0, b.length, (n, t, ini, fin) => {
    if (n !== 3 || t !== 2) return;
    let nombre = '', ext = 4096;
    const feats = [];
    campos(b, ini, fin, (m, tt, i2, f2) => {
      if (m === 1) nombre = new TextDecoder().decode(b.subarray(i2, f2));
      else if (m === 2) feats.push([i2, f2]);
      else if (m === 5) ext = i2;
    });
    if (nombre !== 'building') return;
    const N = 2 ** z;
    const lon = (x) => ((tx + x / ext) / N) * 360 - 180;
    const lat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + y / ext)) / N))) * 180) / Math.PI;
    for (const [i3, f3] of feats) {
      let tipo = 0, g = null;
      campos(b, i3, f3, (m, tt, a, c) => {
        if (m === 3) tipo = a;
        else if (m === 4) { g = []; const p = { i: a }; while (p.i < c) g.push(varint(b, p)); }
      });
      if (tipo !== 3 || !g) continue;
      const anillos = [];
      let x = 0, y = 0, anillo = null;
      for (let k = 0; k < g.length;) {
        const cmd = g[k] & 7, cnt = g[k] >> 3; k++;
        if (cmd === 7) { if (anillo && anillo.length) anillo.push(anillo[0]); continue; }
        for (let c = 0; c < cnt; c++) {
          x += zz(g[k++]); y += zz(g[k++]);
          if (cmd === 1) { anillo = []; anillos.push(anillo); }
          anillo.push([lon(x), lat(y)]);
        }
      }
      if (anillos.length) out.push(conCaja(anillos));
    }
  });
  return out;
}
function conCaja(anillos) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const a of anillos) for (const [x, y] of a) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { anillos, caja: [x0, y0, x1, y1] };
}

// ---------- Descarga y caché de teselas ----------
export const teselaDe = (lon, lat, z = Z) => {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)];
};
let plantilla = null;
const listas = new Map(); // clave → edificios (ya descargadas)
const enCurso = new Map(); // clave → promesa

export function fijarPlantilla(url) { plantilla = Promise.resolve(url); } // pruebas
async function urlTeselas() {
  if (!plantilla) {
    plantilla = (async () => {
      const estilo = await (await fetch(ESTILO)).json();
      const fuente = Object.values(estilo.sources).find((s) => s.type === 'vector');
      if (fuente.tiles) return fuente.tiles[0];
      return (await (await fetch(fuente.url)).json()).tiles[0];
    })();
    plantilla.catch(() => { plantilla = null; });
  }
  return plantilla;
}
function tesela(tx, ty) {
  const k = `${tx}/${ty}`;
  if (listas.has(k)) return Promise.resolve(listas.get(k));
  if (!enCurso.has(k)) {
    const p = (async () => {
      const url = (await urlTeselas()).replace('{z}', Z).replace('{x}', tx).replace('{y}', ty);
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 15000);
      const r = await fetch(url, { signal: ctl.signal }).finally(() => clearTimeout(t));
      if (!r.ok) throw new Error('tesela ' + r.status);
      const ed = edificiosDeTesela(await r.arrayBuffer(), Z, tx, ty);
      listas.set(k, ed);
      return ed;
    })();
    enCurso.set(k, p);
    p.catch(() => {}).finally(() => enCurso.delete(k));
  }
  return enCurso.get(k);
}

// ---------- Geometría local en metros ----------
function proyector(lon0, lat0) {
  const mx = 111320 * Math.cos((lat0 * Math.PI) / 180), my = 110574;
  return (c) => [(c[0] - lon0) * mx, (c[1] - lat0) * my];
}
function distPS(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function cruzan(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0));
}
const distSS = (a, b, c, d) => (cruzan(a, b, c, d) ? 0 : Math.min(distPS(a, c, d), distPS(b, c, d), distPS(c, a, b), distPS(d, a, b)));
function dentro(p, anillos) {
  let ok = false;
  for (const r of anillos) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) ok = !ok;
    }
  }
  return ok;
}

// Trocea una polilínea [lon, lat] en segmentos de como mucho PASO_M metros.
function trocear(geom, proj) {
  const out = [geom[0]];
  for (let i = 1; i < geom.length; i++) {
    const [a, b] = [proj(geom[i - 1]), proj(geom[i])];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / PASO_M));
    for (let k = 1; k <= n; k++) out.push([geom[i - 1][0] + ((geom[i][0] - geom[i - 1][0]) * k) / n, geom[i - 1][1] + ((geom[i][1] - geom[i - 1][1]) * k) / n]);
  }
  return out;
}

function teselasDe(pts, margenGrados) {
  const s = new Set();
  for (const [x, y] of pts) {
    for (const dx of [-margenGrados, 0, margenGrados]) for (const dy of [-margenGrados, 0, margenGrados]) {
      const [tx, ty] = teselaDe(x + dx, y + dy);
      s.add(`${tx}/${ty}`);
    }
  }
  return [...s];
}

// Edificios a menos de «radio» metros de una polilínea (o de un punto). Devuelve
// { n, trozos } con los trozos del trazado que chocan, ya unidos.
function choques(edificios, pts, radio) {
  const lat0 = pts[0][1], lon0 = pts[0][0];
  const proj = proyector(lon0, lat0);
  const P = pts.map(proj);
  const gx = radio / (111320 * Math.cos((lat0 * Math.PI) / 180)), gy = radio / 110574;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const vistos = new Set();
  const segChoque = new Array(Math.max(1, P.length - 1)).fill(false);
  let n = 0;
  for (const e of edificios) {
    const [a0, b0, a1, b1] = e.caja;
    if (a1 < x0 - gx || a0 > x1 + gx || b1 < y0 - gy || b0 > y1 + gy) continue;
    const clave = e.caja.map((v) => v.toFixed(5)).join(); // el mismo edificio en dos teselas
    const A = e.anillos.map((r) => r.map(proj));
    let toca = false;
    for (let j = 0; j < segChoque.length; j++) {
      const p = P[j], q = P[j + 1] || P[j];
      const sx0 = Math.min(pts[j][0], (pts[j + 1] || pts[j])[0]) - gx, sx1 = Math.max(pts[j][0], (pts[j + 1] || pts[j])[0]) + gx;
      const sy0 = Math.min(pts[j][1], (pts[j + 1] || pts[j])[1]) - gy, sy1 = Math.max(pts[j][1], (pts[j + 1] || pts[j])[1]) + gy;
      if (a1 < sx0 || a0 > sx1 || b1 < sy0 || b0 > sy1) continue;
      let hit = dentro(p, A) || dentro(q, A);
      for (const r of A) {
        for (let k = 1; !hit && k < r.length; k++) if (distSS(p, q, r[k - 1], r[k]) <= radio) hit = true;
        if (hit) break;
      }
      if (hit) { segChoque[j] = true; toca = true; }
    }
    if (toca && !vistos.has(clave)) { vistos.add(clave); n++; }
  }
  const trozos = [];
  let act = null;
  segChoque.forEach((c, j) => {
    if (!c || P.length < 2) { act = null; return; }
    if (!act) { act = [pts[j]]; trozos.push(act); }
    act.push(pts[j + 1]);
  });
  return { n, trozos };
}

function edificiosCargados(claves) {
  const out = [];
  for (const k of claves) { if (!listas.has(k)) return null; out.push(...listas.get(k)); }
  return out;
}

// Comprobación síncrona si las teselas ya están descargadas (para arrastrar curvas).
export function edificiosTramoSiCache(geom, medioAnchoM) {
  const pts = trocear(geom, proyector(geom[0][0], geom[0][1]));
  const ed = edificiosCargados(teselasDe(pts, 0.0003));
  return ed ? choques(ed, pts, medioAnchoM) : null;
}

export async function edificiosTramo(geom, medioAnchoM) {
  const pts = trocear(geom, proyector(geom[0][0], geom[0][1]));
  const claves = teselasDe(pts, 0.0003);
  await Promise.all(claves.map((k) => tesela(...k.split('/').map(Number))));
  return choques(edificiosCargados(claves), pts, medioAnchoM);
}

export async function edificiosPunto(p, radioM) {
  const claves = teselasDe([p], 0.0004);
  await Promise.all(claves.map((k) => tesela(...k.split('/').map(Number))));
  return choques(edificiosCargados(claves), [p], radioM).n;
}
