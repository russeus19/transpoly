// Utilidades geográficas. Coordenadas siempre [lon, lat].

const R = 6371.0088; // km

export function distKm(a, b) {
  const toRad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * toRad;
  const dLon = (b[0] - a[0]) * toRad;
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function lerp(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function longitudKm(coords) {
  let km = 0;
  for (let i = 1; i < coords.length; i++) km += distKm(coords[i - 1], coords[i]);
  return km;
}

// Punto a una fracción f (0..1) de la longitud de una polilínea.
export function puntoEnLinea(coords, f) {
  if (coords.length < 2) return coords[0];
  const total = longitudKm(coords);
  let obj = Math.max(0, Math.min(1, f)) * total;
  for (let i = 1; i < coords.length; i++) {
    const d = distKm(coords[i - 1], coords[i]);
    if (obj <= d || i === coords.length - 1) return lerp(coords[i - 1], coords[i], d > 0 ? Math.min(1, obj / d) : 0);
    obj -= d;
  }
  return coords[coords.length - 1];
}

// Área de intersección de dos círculos de radios r1, r2 separados d.
export function solapeCirculos(r1, r2, d) {
  if (d >= r1 + r2) return 0;
  const rMin = Math.min(r1, r2);
  if (d <= Math.abs(r1 - r2)) return Math.PI * rMin * rMin;
  const a = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1));
  const b = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2));
  const c = 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
  return a + b - c;
}

// Círculo aproximado como polígono (para dibujar áreas de captación).
export function circuloPoligono(centro, radioKm, n = 48) {
  const lat = centro[1] * Math.PI / 180;
  const dLat = radioKm / 110.574;
  const dLon = radioKm / (111.32 * Math.cos(lat));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    pts.push([centro[0] + dLon * Math.cos(t), centro[1] + dLat * Math.sin(t)]);
  }
  return pts;
}

// ---- Curvas ----
// Trazado que pasa por puntos de control con curvas circulares (acuerdos) en cada
// vértice intermedio. Se intenta el radio pedido; si los tramos son cortos, el radio
// se reduce para que quepa. Devuelve { coords, radioMinM }.
export function suavizarTrazado(puntos, radioM = 500) {
  if (puntos.length < 3) return { coords: puntos.slice(), radioMinM: Infinity };
  const lat0 = puntos[0][1] * Math.PI / 180;
  const mx = 111320 * Math.cos(lat0), my = 110574;
  const o = puntos[0];
  const aXY = (p) => [(p[0] - o[0]) * mx, (p[1] - o[1]) * my];
  const aLL = (q) => [o[0] + q[0] / mx, o[1] + q[1] / my];
  const P = puntos.map(aXY);
  const out = [P[0]];
  let radioMinM = Infinity;
  for (let i = 1; i < P.length - 1; i++) {
    const [ax, ay] = P[i - 1], [px, py] = P[i], [bx, by] = P[i + 1];
    const la = Math.hypot(ax - px, ay - py), lb = Math.hypot(bx - px, by - py);
    if (la < 1 || lb < 1) continue;
    const u1 = [(ax - px) / la, (ay - py) / la], u2 = [(bx - px) / lb, (by - py) / lb];
    const cosPhi = Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]));
    const phi = Math.acos(cosPhi); // ángulo interior
    const theta = Math.PI - phi; // giro
    if (theta < 0.01) { out.push(P[i]); continue; }
    let R = radioM;
    let t = R * Math.tan(theta / 2);
    const tMax = Math.min(la, lb) / 2;
    if (t > tMax) { t = tMax; R = t / Math.tan(theta / 2); }
    radioMinM = Math.min(radioMinM, R);
    const t1 = [px + u1[0] * t, py + u1[1] * t], t2 = [px + u2[0] * t, py + u2[1] * t];
    const w = [u1[0] + u2[0], u1[1] + u2[1]];
    const lw = Math.hypot(w[0], w[1]);
    const d = Math.hypot(R, t);
    const c = [px + (w[0] / lw) * d, py + (w[1] / lw) * d];
    let a1 = Math.atan2(t1[1] - c[1], t1[0] - c[0]);
    let a2 = Math.atan2(t2[1] - c[1], t2[0] - c[0]);
    let da = a2 - a1;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const n = Math.max(2, Math.ceil(Math.abs(da) / (Math.PI / 36))); // cada 5°
    for (let k = 0; k <= n; k++) {
      const a = a1 + (da * k) / n;
      out.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]);
    }
  }
  out.push(P[P.length - 1]);
  return { coords: out.map(aLL), radioMinM };
}

// Recorrido acumulado de una polilínea (km en cada vértice).
export function acumulado(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + distKm(coords[i - 1], coords[i]));
  return cum;
}

// Punto y rumbo (radianes, 0 = este, sentido antihorario en el plano local) a s km del inicio.
export function puntoYRumbo(coords, cum, s) {
  const total = cum[cum.length - 1];
  const x = Math.max(0, Math.min(total, s));
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= x) lo = m; else hi = m; }
  const a = coords[lo], b = coords[hi] || a;
  const seg = cum[hi] - cum[lo];
  const f = seg > 0 ? (x - cum[lo]) / seg : 0;
  const p = lerp(a, b, f);
  const kmLon = 111.32 * Math.cos(p[1] * Math.PI / 180);
  const ang = Math.atan2((b[1] - a[1]) * 110.574, (b[0] - a[0]) * kmLon);
  return { p, ang };
}

// Rectángulo de largo×ancho (m) centrado en p y orientado según ang.
export function rectangulo(p, ang, largoM, anchoM) {
  const kmLon = 111.32 * Math.cos(p[1] * Math.PI / 180);
  const ux = Math.cos(ang), uy = Math.sin(ang);
  const hl = largoM / 2000, ha = anchoM / 2000; // km
  const esq = [[hl, ha], [-hl, ha], [-hl, -ha], [hl, -ha], [hl, ha]];
  return esq.map(([l, w]) => [p[0] + (l * ux - w * uy) / kmLon, p[1] + (l * uy + w * ux) / 110.574]);
}
