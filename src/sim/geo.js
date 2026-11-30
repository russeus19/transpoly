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
