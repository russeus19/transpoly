// Consultas a la API Overpass de OpenStreetMap. Los servidores públicos van a
// rachas (alguno se queda colgado o responde sin CORS), así que se lanzan todos
// a la vez y se usa la primera respuesta válida; el resto se cancela.

const SERVIDORES = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export async function consultarOverpass(consulta, { timeoutMs = 60000 } = {}) {
  const controles = SERVIDORES.map(() => new AbortController());
  const reloj = setTimeout(() => controles.forEach((c) => c.abort()), timeoutMs);
  try {
    return await Promise.any(SERVIDORES.map(async (url, i) => {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(consulta),
        signal: controles[i].signal,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const json = await r.json();
      controles.forEach((c, j) => { if (j !== i) c.abort(); });
      return json;
    }));
  } catch {
    throw new Error('Ningún servidor de OpenStreetMap ha respondido');
  } finally {
    clearTimeout(reloj);
  }
}
