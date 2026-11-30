// Madrid con datos reales:
// - Zonas: 131 barrios de Madrid (Ayuntamiento) + 178 municipios de la Comunidad (IGN).
// - Población: Padrón municipal de Madrid 1/1/2026 (barrios) e INE 1/1/2025 (municipios).
// - Movilidad: Encuesta Domiciliaria de Movilidad 2018 (CRTM), viajes elevados de día laborable:
//   reparto modal por zona de origen y matriz origen-destino de viajes mecanizados.
// El fichero public/data/madrid/zonas-edm.json es compacto; aquí se descodifica.

export const MODOS = ['coche', 'bus', 'metro', 'tren', 'pie'];

function decodificarAnillo(enc) {
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < enc.length; i += 2) {
    x += enc[i]; y += enc[i + 1];
    out.push([x / 1e4, y / 1e4]);
  }
  if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0]);
  return out;
}

// «Acebeda, La» → «La Acebeda» (formato INE)
const nombreNatural = (n) => n.replace(/^(.*), (La|El|Los|Las)$/, '$2 $1');

export function decodificarEDM(d) {
  const zonas = d.zonas.map(([id, nombre, distrito, pob, area, c, reparto, perfil]) => ({
    id, nombre: nombreNatural(nombre), distrito: distrito || null, tipo: id[0] === 'B' ? 'barrio' : 'municipio',
    pob, area, c,
    reparto: Object.fromEntries(MODOS.map((m, i) => [m, reparto[i] / 1000])),
    perfil,
  }));
  const features = d.geo.map((pols, i) => ({
    type: 'Feature',
    properties: { i },
    geometry: { type: 'MultiPolygon', coordinates: pols.map((pol) => pol.map(decodificarAnillo)) },
  }));
  // Perfil horario normalizado por zona de origen
  const perfiles = zonas.map((z) => {
    const s = z.perfil.reduce((a, b) => a + b, 0);
    return s > 0 ? z.perfil.map((v) => v / s) : null;
  });
  const perfilMedio = (() => {
    const t = new Array(24).fill(0);
    for (const z of zonas) z.perfil.forEach((v, h) => { t[h] += v; });
    const s = t.reduce((a, b) => a + b, 0);
    return t.map((v) => v / s);
  })();
  const od = [];
  for (let k = 0; k < d.od.length; k += 3) {
    const o = d.od[k], dd = d.od[k + 1], v = d.od[k + 2];
    const p = perfiles[o] || perfilMedio;
    od.push([o, dd, p.map((f) => f * v)]);
  }
  return {
    version: 2,
    real: true,
    fuente: 'Población: padrón 2026 (barrios) e INE 2025 (municipios). Movilidad: EDM2018 del Consorcio de Transportes',
    repartoRegional: Object.fromEntries(MODOS.map((m, i) => [m, d.reparto_regional[i] / 1000])),
    zonas: zonas.map(({ perfil, ...z }) => z),
    geo: { type: 'FeatureCollection', features },
    od,
  };
}

export async function cargarMadridEDM() {
  const r = await fetch(`${import.meta.env.BASE_URL}data/madrid/zonas-edm.json`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return decodificarEDM(await r.json());
}
