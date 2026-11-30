// Pruebas de la lógica del juego (sin navegador): node scripts/test-sim.mjs
import assert from 'node:assert/strict';
import { distKm, solapeCirculos } from '../src/sim/geo.js';
import { redVacia, presupuestoBorrador, construirLinea, infoLinea, costesRed, cambiarTrenes } from '../src/sim/red.js';
import { prepararCiudad, asignar, tiempoCoche, cuotaTransporte } from '../src/sim/demanda.js';
import { posicionesTrenes } from '../src/sim/trenes.js';
import { readFileSync } from 'node:fs';
import { decodificarEDM } from '../src/data/madridEDM.js';
import { ciudadSintetica } from '../src/data/sintetico.js';

// Geometría
const dSolCibeles = distKm([-3.7038, 40.4168], [-3.6921, 40.4193]);
assert.ok(Math.abs(dSolCibeles - 1.03) < 0.05, `Sol–Cibeles ${dSolCibeles}`);
assert.ok(Math.abs(solapeCirculos(1, 1, 0) - Math.PI) < 1e-9);
assert.equal(solapeCirculos(1, 1, 3), 0);
assert.ok(Math.abs(solapeCirculos(2, 1, 0.5) - Math.PI) < 1e-9);

// Reparto modal: más rápido el tren → más cuota
assert.ok(cuotaTransporte(20, 40) > cuotaTransporte(40, 40));
console.log('coche 10 km punta/valle:', tiempoCoche(10, true).toFixed(1), tiempoCoche(10, false).toFixed(1), 'min');

const t0 = Date.now();
const madridDatos = decodificarEDM(JSON.parse(readFileSync(new URL('../public/data/madrid/zonas-edm.json', import.meta.url))));
const madrid = prepararCiudad(madridDatos);
console.log(`Madrid (padrón + EDM2018): ${madrid.zonas.length} zonas, ${Math.round(madrid.zonas.reduce((s, z) => s + z.pob, 0)).toLocaleString('es-ES')} hab, ${madrid.pares.length} pares, ${(madrid.viajesDia / 1e6).toFixed(2)} M viajes/día entre zonas (${Date.now() - t0} ms)`);

const z = Object.fromEntries(madrid.zonas.map((x) => [x.nombre, x]));
const nombres = ['Móstoles', 'Alcorcón', 'Lucero', 'Sol', 'Recoletos', 'Ventas', 'Simancas', 'Coslada', 'Torrejón de Ardoz', 'Alcalá de Henares'];
const borrador = { tipoVia: 'superficie', puntos: nombres.map((n) => ({ pos: z[n].c, nombre: n })) };
let red = redVacia();
const pres = presupuestoBorrador(red, borrador);
console.log(`Línea de prueba: ${pres.km.toFixed(1)} km, coste ${(pres.total / 1e6).toFixed(0)} M€`);
({ red } = construirLinea(red, borrador));
assert.equal(red.estaciones.length, 10);
assert.equal(red.vias.length, 9);
const info = infoLinea(red, red.lineas[0]);
console.log(`ida ${info.minIda.toFixed(0)} min, ciclo ${info.ciclo.toFixed(0)} min, intervalo ${info.intervalo.toFixed(0)} min`);

for (const trenes of [2, 6, 12, 20]) {
  const r = cambiarTrenes(red, red.lineas[0].id, trenes - red.lineas[0].trenes);
  const t1 = Date.now();
  const a = asignar(madrid, r);
  const c = costesRed(r);
  const l = a.lineas[r.lineas[0].id];
  console.log(
    `${String(trenes).padStart(2)} trenes: ${Math.round(a.viajerosDia).toLocaleString('es-ES')} viajeros/día,`,
    `perdidos ${Math.round(a.perdidosDia).toLocaleString('es-ES')}, ingresos ${(a.ingresosDia / 1e3).toFixed(0)} k€,`,
    `costes ${(c.totalDia / 1e3).toFixed(0)} k€, ocupación punta ${(l.ocupacionMax * 100).toFixed(0)} % (${Date.now() - t1} ms)`,
  );
}

// Segunda línea que comparte estación (transbordo)
const est = new Map(red.estaciones.map((e) => [e.nombre, e.id]));
const b2 = {
  tipoVia: 'tunel',
  puntos: [
    { pos: z['Getafe'].c, nombre: 'Getafe' },
    { pos: z['Moscardó'].c, nombre: 'Moscardó' },
    { id: est.get('Sol') },
    { pos: z['Trafalgar'].c, nombre: 'Trafalgar' },
    { pos: z['Castillejos'].c, nombre: 'Castillejos' },
    { pos: z['Alcobendas'].c, nombre: 'Alcobendas' },
  ],
};
red = cambiarTrenes(red, red.lineas[0].id, 10);
({ red } = construirLinea(red, b2));
const a2 = asignar(madrid, cambiarTrenes(red, red.lineas[1].id, 8));
console.log(`Con 2 líneas: ${Math.round(a2.viajerosDia).toLocaleString('es-ES')} viajeros/día, ingresos ${(a2.ingresosDia / 1e3).toFixed(0)} k€`);
assert.ok(a2.viajerosDia > 0);

// Trenes en el mapa
const pos = posicionesTrenes(red, red.lineas.map((l) => infoLinea(red, l)), 8 * 60 + 13);
assert.equal(pos.length, red.lineas.reduce((s, l) => s + l.trenes, 0));
assert.equal(posicionesTrenes(red, red.lineas.map((l) => infoLinea(red, l)), 3 * 60).length, 0);

// Ciudad genérica
const gen = prepararCiudad(ciudadSintetica({ centro: [2.35, 48.85] }));
console.log(`Ciudad genérica: ${gen.zonas.length} zonas, ${gen.pares.length} pares`);
// Datos reales: población y reparto modal
assert.equal(madrid.zonas.length, 309);
const pobTotal = madrid.zonas.reduce((s, z) => s + z.pob, 0);
assert.ok(pobTotal > 7e6 && pobTotal < 7.3e6, `población ${pobTotal}`);
assert.ok(Math.abs(madrid.viajesDia - 7.83e6) < 0.1e6, `viajes mecanizados entre zonas ${madrid.viajesDia}`);
const sol = madrid.zonas.find((x) => x.nombre === 'Sol'), torre = madrid.zonas.find((x) => x.nombre === 'Torrelodones');
assert.ok(sol.cuotaTP > torre.cuotaTP, 'Sol usa más el transporte público que Torrelodones');
assert.ok(madrid.zonas.some((x) => x.nombre === 'La Acebeda'));
console.log(`Reparto TP mecanizado: Sol ${(sol.cuotaTP * 100).toFixed(0)} %, Torrelodones ${(torre.cuotaTP * 100).toFixed(0)} %, región ${(madrid.tpRegional * 100).toFixed(0)} %`);
console.log('OK');

// ---- Red ferroviaria real (datos sintéticos con el formato de Overpass) ----
const { convertirOverpass } = await import('../src/data/ferrocarril.js');
const { construirGrafoFerro, calcularTramo, nodoCercano } = await import('../src/sim/ferro.js');
// Vía en zigzag suave de Móstoles a Centro (nodos cada ~250 m) y un ramal.
const elementos = [];
const geom = [], nodes = [];
const A = [-3.864, 40.323], B = [-3.707, 40.4155];
for (let i = 0; i <= 80; i++) {
  const t = i / 80;
  geom.push({ lon: A[0] + (B[0] - A[0]) * t + Math.sin(t * 6) * 0.004, lat: A[1] + (B[1] - A[1]) * t });
  nodes.push(1000 + i);
}
elementos.push({ type: 'way', id: 1, nodes: nodes.slice(0, 41), geometry: geom.slice(0, 41) });
elementos.push({ type: 'way', id: 2, nodes: nodes.slice(40), geometry: geom.slice(40) });
elementos.push({ type: 'node', id: 77, lat: geom[0].lat, lon: geom[0].lon, tags: { name: 'Móstoles-El Soto', railway: 'station' } });
elementos.push({ type: 'way', id: 79, center: { lat: 40.4065, lon: -3.6895 }, tags: { name: 'Atocha', railway: 'station' } });
elementos.push({ type: 'node', id: 78, lat: 40.4, lon: -3.7, tags: {} }); // sin nombre: se descarta
const osm = convertirOverpass({ elements: elementos });
assert.equal(osm.ways.length, 2); // el área de Atocha no es vía
assert.equal(osm.estaciones.length, 2);
assert.equal(osm.estaciones[1].id, 'w79');
const g = construirGrafoFerro(osm);
assert.equal(g.nodos.size, 81);
console.log(`Ferro sintético: ${g.km.toFixed(1)} km`);
const pA = osm.estaciones[0].pos;
const pB = [geom[80].lon + 0.001, geom[80].lat];
assert.ok(nodoCercano(g, pB, 0.35));
const t1 = calcularTramo(g, pA, pB);
assert.equal(t1.existente, true);
assert.ok(t1.geom.length > 50 && t1.km > distKm(pA, pB));
const t2 = calcularTramo(g, pA, [-3.6, 40.5]); // fuera de la vía → recta
assert.equal(t2.existente, false);
assert.equal(t2.geom.length, 2);
const t3 = calcularTramo(null, pA, pB); // sin datos → recta
assert.equal(t3.existente, false);

// Línea por vía existente: más barata (la vía real es tuya, sin canon)
let rf = redVacia();
const bf = { tipoVia: 'superficie', puntos: [{ pos: pA, nombre: 'Móstoles-El Soto', real: 77 }, { pos: pB, nombre: 'Centro' }], tramos: [t1] };
const pf = presupuestoBorrador(rf, bf);
const bRecta = { tipoVia: 'superficie', puntos: bf.puntos, tramos: [t2.existente ? t2 : { geom: [pA, pB], km: distKm(pA, pB), existente: false }] };
const pRecta = presupuestoBorrador(rf, bRecta);
console.log(`Por vía existente: ${(pf.total / 1e6).toFixed(1)} M€ (${pf.kmExistentes.toFixed(1)} km) frente a ${(pRecta.total / 1e6).toFixed(1)} M€ en recta`);
assert.ok(pf.total < pRecta.total);
assert.equal(pf.reales, 1);
({ red: rf } = construirLinea(rf, bf));
assert.equal(rf.vias[0].tipo, 'existente');
assert.equal(rf.estaciones[0].real, 77);
const inf = infoLinea(rf, rf.lineas[0]);
assert.ok(Math.abs(inf.kmTotal - t1.km) < 1e-9 && inf.kmExistente === inf.kmTotal);
assert.equal(inf.geoms[0].length, t1.geom.length);
const cf = costesRed(rf);
assert.equal(cf.canon, 0, "sin canon: la vía real es tuya");
const posT = posicionesTrenes(rf, [inf], 8 * 60 + 5);
assert.equal(posT.length, 2);
// El tren debe ir sobre la vía (cerca de algún nodo), no en la recta
for (const t of posT) assert.ok(nodoCercano(g, t.pos, 0.3), 'tren fuera de la vía');
const af = asignar(madrid, rf);
console.log(`Línea por vía real: ${Math.round(af.viajerosDia).toLocaleString('es-ES')} viajeros/día, canon ${(cf.canon / 1e3).toFixed(1)} k€/día`);
console.log('OK ferro');

// ---- Edificios y túnel ----
const { franja, contarRespuesta } = await import('../src/data/edificios.js');
const { estadoTramos, tipoTramo } = await import('../src/sim/red.js');
const fr = franja([[-3.70, 40.41], [-3.69, 40.41]]);
assert.equal(fr.length, 4);
assert.ok(Math.abs(distKm([fr[0][1], fr[0][0]], [fr[3][1], fr[3][0]]) - 0.016) < 0.001, 'ancho de franja 16 m');
assert.equal(contarRespuesta({ elements: [{ type: 'count', tags: { ways: '12', relations: '1', total: '13' } }] }), 13);
const pa = [-3.70, 40.41], pb = [-3.68, 40.41];
const tChoque = { geom: [pa, pb], km: distKm(pa, pb), existente: false, edificios: 5 };
const bt = { tipoVia: 'superficie', puntos: [{ pos: pa, nombre: 'A' }, { pos: pb, nombre: 'B' }], tramos: [tChoque] };
assert.deepEqual(estadoTramos(redVacia(), bt).choques, [0]);
const sup = presupuestoBorrador(redVacia(), bt).total;
bt.tramos = [{ ...tChoque, tunel: true }];
assert.deepEqual(estadoTramos(redVacia(), bt).choques, []);
const tun = presupuestoBorrador(redVacia(), bt).total;
assert.ok(Math.abs(tun - sup - tChoque.km * 50e6) < 1, 'el túnel cuesta 50 M€/km más que superficie');
assert.equal(construirLinea(redVacia(), bt).red.vias[0].tipo, 'tunel');
assert.equal(tipoTramo({ existente: true, tunel: true }, bt), 'existente');
bt.tramos = [{ ...tChoque, comprobando: true }];
assert.deepEqual(estadoTramos(redVacia(), bt).comprobando, [0]);
console.log('OK edificios');

// ---- Estaciones sobre edificios ----
{
  const pa = [-3.70, 40.41], pb = [-3.68, 40.41];
  const b = { tipoVia: 'superficie', puntos: [{ pos: pa, nombre: 'A', edificios: 3 }, { pos: pb, nombre: 'B', edificios: 0 }], tramos: [{ geom: [pa, pb], km: distKm(pa, pb), existente: false, edificios: 0 }] };
  assert.deepEqual(estadoTramos(redVacia(), b).puntosChoque, [0]);
  const p0 = presupuestoBorrador(redVacia(), b).total;
  b.puntos[0] = { ...b.puntos[0], subterranea: true };
  assert.deepEqual(estadoTramos(redVacia(), b).puntosChoque, []);
  assert.equal(presupuestoBorrador(redVacia(), b).total - p0, 27e6);
  assert.equal(construirLinea(redVacia(), b).red.estaciones[0].subterranea, true);
  b.puntos[1] = { ...b.puntos[1], comprobando: true };
  assert.deepEqual(estadoTramos(redVacia(), b).puntosComprobando, [1]);
  console.log('OK estaciones subterráneas');
}

// ---- Vía doble sin conectar y vía de otro ancho junto a la estación ----
{
  const { construirGrafoFerro: cg, calcularTramo: ct } = await import('../src/sim/ferro.js');
  const vias = [];
  const recta = (id0, a, b, n) => { const nodes = [], coords = []; for (let i = 0; i <= n; i++) { nodes.push(id0 + i); coords.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); } return { nodes, coords }; };
  // Vía 1 (ida) y vía 2 (vuelta), 5 m de separación, unidas solo a 15 km
  const v1 = recta(1, [-3.80, 40.45], [-3.60, 40.45], 200);
  const v2 = recta(5000, [-3.80, 40.45005], [-3.60, 40.45005], 200);
  const union = { nodes: [v1.nodes[200], v2.nodes[200]], coords: [v1.coords[200], v2.coords[200]] };
  // Vía de otro ancho (AVE), sin conexión, justo encima de la estación A
  const ave = recta(9000, [-3.7801, 40.4501], [-3.7801, 40.47], 20);
  vias.push(v1, v2, union, ave);
  const gx = cg({ ways: vias, estaciones: [] });
  const A = [-3.7801, 40.45006]; // más cerca de la vía 2 y del AVE
  const B = [-3.7650, 40.44998]; // más cerca de la vía 1
  const t = ct(gx, A, B);
  assert.equal(t.existente, true, 'debe ir por la vía existente');
  assert.ok(t.km < distKm(A, B) * 1.05, `sin rodeo: ${t.km}`);
  console.log('OK vía doble y otro ancho');
}

// ---- Curvas ----
{
  const { suavizarTrazado, longitudKm } = await import('../src/sim/geo.js');
  const { tramoConPasos } = await import('../src/sim/ferro.js');
  const { franja } = await import('../src/data/edificios.js');
  // Giro de 90° con tramos largos: radio 500 m y recorrido algo más corto que la poligonal
  const A = [-3.72, 40.40], V = [-3.70, 40.40], B = [-3.70, 40.42];
  const s1 = suavizarTrazado([A, V, B], 500);
  assert.ok(Math.abs(s1.radioMinM - 500) < 1e-6);
  const poligonal = distKm(A, V) + distKm(V, B);
  const esperado = poligonal - 2 * 0.5 + Math.PI / 2 * 0.5; // dos tangentes de 500 m por un cuarto de círculo
  assert.ok(Math.abs(longitudKm(s1.coords) - esperado) < 0.01, `longitud curva ${longitudKm(s1.coords)} vs ${esperado}`);
  // Ningún punto del arco se aleja del vértice más de lo que permite el acuerdo
  // Tramos cortos: el radio se reduce para que quepa
  const s2 = suavizarTrazado([A, [-3.718, 40.40], [-3.718, 40.402]], 500);
  assert.ok(s2.radioMinM < 200, `radio reducido ${s2.radioMinM}`);
  const t = tramoConPasos(A, [V], B);
  assert.equal(t.existente, false);
  assert.ok(t.km > distKm(A, B));
  const pol = franja(t.geom);
  assert.ok(pol.length >= 6 && pol.length <= 80);
  // Borrador con tramo curvo: coste por la longitud real
  const bc = { tipoVia: 'superficie', puntos: [{ pos: A, nombre: 'A' }, { pos: B, nombre: 'B', pasos: [V] }], tramos: [t] };
  const pc = presupuestoBorrador(redVacia(), bc);
  assert.ok(Math.abs(pc.kmNuevos - t.km) < 1e-9);
  const rc = construirLinea(redVacia(), bc).red;
  assert.equal(rc.vias[0].geom.length, t.geom.length);
  const ic = infoLinea(rc, rc.lineas[0]);
  assert.ok(Math.abs(ic.kmTotal - t.km) < 1e-9);
  console.log(`OK curvas (giro 90°: ${t.km.toFixed(2)} km, radio ${Math.round(t.radioMinM)} m)`);
}

// ---- Velocidad máxima de la vía (OSM maxspeed) ----
{
  const { velocidadMaxima } = await import('../src/data/ferrocarril.js');
  const { construirGrafoFerro: cg, calcularTramo: ct } = await import('../src/sim/ferro.js');
  assert.equal(velocidadMaxima({ maxspeed: '80;60' }), 80);
  assert.equal(velocidadMaxima({ 'maxspeed:forward': '140' }), 140);
  assert.equal(velocidadMaxima({}), null);
  assert.ok(Math.abs(velocidadMaxima({ maxspeed: '50 mph' }) - 80.45) < 0.1);
  const recta = (id0, a, b, n, vmax) => { const nodes = [], coords = []; for (let i = 0; i <= n; i++) { nodes.push(id0 + i); coords.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); } return { nodes, coords, vmax }; };
  const lenta = cg({ ways: [recta(1, [-3.80, 40.45], [-3.70, 40.45], 100, 60)], estaciones: [] });
  const rapida = cg({ ways: [recta(1, [-3.80, 40.45], [-3.70, 40.45], 100, 200)], estaciones: [] });
  const A = [-3.79, 40.45], B = [-3.71, 40.45];
  const tl = ct(lenta, A, B), tr = ct(rapida, A, B);
  assert.ok(Math.abs(tl.minMarcha - tl.km / 60 * 60) < 0.2, `a 60 km/h: ${tl.minMarcha}`);
  assert.ok(Math.abs(tr.minMarcha - tr.km / 120 * 60) < 0.2, 'limitado a 120 km/h por el tren');
  // La línea usa ese tiempo
  const b = { tipoVia: 'superficie', puntos: [{ pos: A, nombre: 'A' }, { pos: B, nombre: 'B' }], tramos: [tl] };
  const rr = construirLinea(redVacia(), b).red;
  const inf = infoLinea(rr, rr.lineas[0]);
  assert.ok(Math.abs(inf.tramos[0].min - (tl.minMarcha + 1)) < 1e-9);
  console.log(`OK velocidades (6,8 km: ${tl.minMarcha.toFixed(1)} min a 60 km/h, ${tr.minMarcha.toFixed(1)} min a 120 km/h)`);
}

// ---- Modelo del tren: 3 coches a escala sobre la vía ----
{
  const { trenesGeo, COCHE } = await import('../src/juego/geojson.js');
  const { construirGrafoFerro: cg, calcularTramo: ct, nodoCercano: nc } = await import('../src/sim/ferro.js');
  // Vía en curva (cuarto de círculo de ~1 km de radio)
  const nodes = [], coords = [];
  for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI / 2; nodes.push(i + 1); coords.push([-3.70 + Math.cos(a) * 0.0118, 40.40 + Math.sin(a) * 0.009]); }
  const gc = cg({ ways: [{ nodes, coords, vmax: 80 }], estaciones: [] });
  const A = coords[0], B = coords[60];
  const t = ct(gc, A, B);
  assert.equal(t.existente, true);
  const r = construirLinea(redVacia(), { tipoVia: 'superficie', puntos: [{ pos: A, nombre: 'A' }, { pos: B, nombre: 'B' }], tramos: [t] }).red;
  const infos = r.lineas.map((l) => infoLinea(r, l));
  for (const minuto of [8 * 60 + 1.3, 8 * 60 + 2.7, 9 * 60 + 11.1]) {
    const tr = posicionesTrenes(r, infos, minuto);
    const g = trenesGeo(tr);
    assert.equal(g.trenes.features.length, 2);
    // Cada coche: cuerpo + techo; los coches que caben dentro de la línea
    assert.equal(g.trenes3d.features.length, 12); // 2 trenes × 3 coches × (cuerpo + techo)
    for (const f of g.trenes3d.features.filter((x) => x.properties.base < 1)) {
      const ring = f.geometry.coordinates[0];
      const largo = distKm(ring[0], ring[1]) * 1000, ancho = distKm(ring[1], ring[2]) * 1000;
      assert.ok(Math.abs(largo - COCHE.largoM) < 0.5 && Math.abs(ancho - COCHE.anchoM) < 0.2, `coche ${largo}×${ancho}`);
      const centro = [(ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2];
      assert.ok(nc(gc, centro, 0.06), 'el coche está sobre la vía');
    }
  }
  console.log('OK modelo del tren');
}

// ---- Trenes sobre la vía: sin salirse ni ir hacia atrás (estaciones OSM fuera de la vía) ----
{
  const { construirGrafoFerro: cg, calcularTramo: ct } = await import('../src/sim/ferro.js');
  const { trenesGeo } = await import('../src/juego/geojson.js');
  const recta = (id0, a, b, n) => { const nodes = [], coords = []; for (let i = 0; i <= n; i++) { nodes.push(id0 + i); coords.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); } return { nodes, coords, vmax: 100 }; };
  // Vía doble: ida y vuelta separadas 5 m, sin conexión entre ellas
  const v1 = recta(1, [-3.80, 40.45], [-3.62, 40.45], 1000);
  const v2 = recta(5000, [-3.80, 40.45005], [-3.62, 40.45005], 1000);
  const gx = cg({ ways: [v1, v2], estaciones: [] });
  // Estaciones OSM a 30-40 m de la vía, a un lado y a otro
  const E = [[-3.78, 40.4503], [-3.74, 40.44972], [-3.70, 40.45035], [-3.66, 40.44968]];
  const puntos = E.map((pos, i) => ({ pos, nombre: `E${i}`, real: `n${i}` }));
  const tramos = E.slice(1).map((b, i) => ct(gx, E[i], b));
  assert.ok(tramos.every((t) => t.existente));
  const rx = construirLinea(redVacia(), { tipoVia: 'superficie', puntos, tramos }).red;
  const infos = rx.lineas.map((l) => infoLinea(rx, l));
  const sobreVia = (p) => nodoCercano(gx, p, 0.012);
  let anterior = null, sentidoAnt = null, retrocesos = 0;
  for (let m = 6 * 60; m < 6 * 60 + 120; m += 0.05) {
    const [t] = posicionesTrenes(rx, infos, m).filter((x) => x.lineaId === rx.lineas[0].id);
    assert.ok(sobreVia(t.pos), `cabeza fuera de la vía en ${m}`);
    if (anterior != null && t.sentido === sentidoAnt) {
      const avance = t.sentido === 0 ? t.s - anterior : anterior - t.s;
      if (avance < -1e-6) retrocesos++;
    }
    anterior = t.s; sentidoAnt = t.sentido;
    for (const f of trenesGeo([t]).trenes3d.features) {
      const r = f.geometry.coordinates[0];
      assert.ok(sobreVia([(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2]), 'coche fuera de la vía');
    }
  }
  assert.equal(retrocesos, 0, 'el tren no debe retroceder');
  // Partidas antiguas: la vía guardaba los puntos de las estaciones en los extremos
  const vieja = { ...rx, vias: rx.vias.map((v) => { const { sobreVia: _s, ...resto } = v; return { ...resto, geom: [rx.estaciones.find((e) => e.id === v.a).pos, ...v.geom, rx.estaciones.find((e) => e.id === v.b).pos] }; }) };
  const iv = vieja.lineas.map((l) => infoLinea(vieja, l));
  for (let m = 6 * 60; m < 7 * 60; m += 0.5) for (const t of posicionesTrenes(vieja, iv, m)) assert.ok(sobreVia(t.pos), 'partida antigua: fuera de la vía');
  console.log('OK trenes sobre la vía');
}

// Editar y cerrar líneas
{
  const { borradorDeLinea, invertirBorrador, cerrarLinea, editarLinea } = await import('../src/sim/red.js');
  const { ECONOMIA } = await import('../src/config/economia.js');
  const P = (x) => [-3.7 + x * 0.02, 40.42];
  let r = redVacia();
  ({ red: r } = construirLinea(r, { tipoVia: 'superficie', puntos: [0, 1, 2, 3].map((x) => ({ pos: P(x), nombre: `E${x}` })) }));
  ({ red: r } = construirLinea(r, { tipoVia: 'superficie', puntos: [{ id: r.estaciones[1].id }, { pos: [-3.68, 40.45], nombre: 'N' }] }));
  const L1 = r.lineas[0];
  // Sin cambios: coste cero y la red queda igual
  const b0 = borradorDeLinea(r, L1);
  assert.equal(presupuestoBorrador(r, b0).total, 0, 'editar sin cambios no cuesta');
  const r0 = construirLinea(r, b0).red;
  assert.equal(r0.vias.length, r.vias.length);
  assert.equal(r0.lineas.length, 2);
  // Quitar la parada E2 (en medio): nueva vía E1–E3, se desmantela E2 y sus vías
  const ids = L1.ruta;
  const bq = { ...b0, puntos: b0.puntos.filter((p) => p.id !== ids[2]), tramos: [b0.tramos[0], { geom: [P(1), P(3)], km: distKm(P(1), P(3)), existente: false }] };
  const pq = presupuestoBorrador(r, bq);
  assert.ok(Math.abs(pq.costeVias - distKm(P(1), P(3)) * ECONOMIA.via.superficie.eurKm) < 1, 'solo se paga el tramo nuevo');
  const { red: rq, linea: lq } = construirLinea(r, bq);
  assert.equal(lq.id, L1.id); assert.equal(lq.nombre, L1.nombre); assert.equal(lq.trenes, L1.trenes);
  assert.deepEqual(lq.paradas, [ids[0], ids[1], ids[3]]);
  assert.ok(!rq.estaciones.some((e) => e.id === ids[2]), 'E2 desmantelada');
  assert.equal(rq.vias.length, 3, 'E0-E1, E1-E3 y E1-N');
  infoLinea(rq, lq);
  // Alargar por el principio (invertir y añadir)
  const bi = invertirBorrador(b0);
  assert.deepEqual(bi.puntos.map((p) => p.id), [...ids].reverse());
  assert.deepEqual(bi.tramos[0].geom[0], r.estaciones.find((e) => e.id === ids[3]).pos);
  const ba = { ...bi, puntos: [...bi.puntos, { pos: P(-1), nombre: 'E-1' }], tramos: [...bi.tramos, { geom: [P(0), P(-1)], km: distKm(P(0), P(-1)), existente: false }] };
  const { red: ra, linea: la } = construirLinea(r, ba);
  assert.equal(la.paradas.length, 5);
  assert.equal(presupuestoBorrador(r, ba).costeTrenes, 0);
  for (let m = 6 * 60; m < 7 * 60; m += 3) posicionesTrenes(ra, ra.lineas.map((l) => infoLinea(ra, l)), m);
  // Nombre y color
  const re = editarLinea(r, L1.id, { nombre: 'Norte', color: '#123456' });
  assert.equal(re.lineas[0].nombre, 'Norte');
  // Cerrar: venta de trenes; la infraestructura se queda, pero las estaciones sin servicio no cuestan
  const c = cerrarLinea(r, L1.id);
  assert.equal(c.venta, L1.trenes * ECONOMIA.tren * ECONOMIA.ventaTrenFactor);
  assert.equal(c.red.estaciones.length, r.estaciones.length);
  assert.equal(c.red.vias.length, r.vias.length);
  assert.equal(costesRed(c.red).estaciones, 2 * ECONOMIA.costeEstacionDia, 'solo E1 y N tienen servicio');
  // Nueva línea tras cerrar: no repite nombre ni color
  const { linea: ln } = construirLinea(c.red, { tipoVia: 'superficie', puntos: [{ pos: P(5), nombre: 'X' }, { pos: P(6), nombre: 'Y' }] });
  assert.ok(ln.nombre !== c.red.lineas[0].nombre && ln.color !== c.red.lineas[0].color);
  console.log('OK editar y cerrar líneas');
}

// Túneles y viaductos de la vía real
{
  const { convertirOverpass } = await import('../src/data/ferrocarril.js');
  const { construirGrafoFerro, calcularTramo, nivelesGeom } = await import('../src/sim/ferro.js');
  const { redGeo, ferroGeo } = await import('../src/juego/geojson.js');
  const { ECONOMIA } = await import('../src/config/economia.js');
  const pt = (i) => ({ lon: -3.70 + i * 0.002, lat: 40.40 });
  const way = (id, i0, i1, tags) => ({ type: 'way', id, nodes: Array.from({ length: i1 - i0 + 1 }, (_, k) => 5000 + i0 + k), geometry: Array.from({ length: i1 - i0 + 1 }, (_, k) => pt(i0 + k)), tags: { railway: 'rail', ...tags } });
  const osm = convertirOverpass({ elements: [
    way(1, 0, 10, {}), way(2, 10, 20, { tunnel: 'yes', layer: '-1' }), way(3, 20, 25, { bridge: 'yes' }), way(4, 25, 30, { tunnel: 'no' }),
    { type: 'node', id: 1, ...pt(0), tags: { railway: 'station', name: 'Superficie' } },
    { type: 'node', id: 2, ...pt(15), tags: { railway: 'station', name: 'Bajo tierra' } },
    { type: 'node', id: 3, ...pt(30), tags: { railway: 'station', name: 'Nivel', level: '-2' } },
  ] });
  assert.deepEqual(osm.ways.map((w) => w.nivel || 0), [0, 1, 2, 0]);
  const g = construirGrafoFerro(osm);
  assert.deepEqual(g.estaciones.map((e) => !!e.sub), [false, true, true], 'estaciones subterráneas por la vía o por level');
  const t = calcularTramo(g, [pt(0).lon, 40.40], [pt(30).lon, 40.40]);
  assert.ok(t.existente && t.niveles && t.niveles.length === t.geom.length - 1);
  let r = redVacia();
  const b = { tipoVia: 'superficie', puntos: [{ pos: g.estaciones[0].pos, nombre: 'A', real: 'n1' }, { pos: g.estaciones[2].pos, nombre: 'C', real: 'n3', subterranea: true }], tramos: [t] };
  const pr = presupuestoBorrador(r, b);
  const kmSeg = distKm([pt(0).lon, 40.4], [pt(1).lon, 40.4]);
  assert.ok(Math.abs(pr.kmTunel - 10 * kmSeg) < 0.01 && Math.abs(pr.kmViaducto - 5 * kmSeg) < 0.01, `túnel ${pr.kmTunel} viaducto ${pr.kmViaducto}`);
  assert.equal(pr.costeEst, 2 * ECONOMIA.estacionExistente, 'adaptar una estación real subterránea no cuesta como una nueva');
  ({ red: r } = construirLinea(r, b));
  assert.ok(r.estaciones[1].subterranea);
  const geo = redGeo(r).lineas.features;
  assert.deepEqual(geo.map((f) => f.properties.tunel), [false, true, false]);
  assert.equal(ferroGeo(g).ferro.features.filter((f) => f.properties.tunel).length, 1);
  // El orden inverso también marca el túnel en su sitio
  const t2 = calcularTramo(g, [pt(30).lon, 40.40], [pt(0).lon, 40.40]);
  assert.deepEqual(t2.niveles, [...t.niveles].reverse());
  // Partidas antiguas: el nivel se recupera de la red real
  assert.deepEqual(nivelesGeom(g, r.vias[0].geom), r.vias[0].niveles);
  const c = costesRed(r);
  assert.equal(c.estaciones, ECONOMIA.costeEstacionDia + ECONOMIA.costeEstacionSubDia);
  console.log('OK túneles y viaductos');
}

// Velocidades por tramo
{
  const { tramosBorrador } = await import('../src/sim/red.js');
  const { convertirOverpass } = await import('../src/data/ferrocarril.js');
  const { construirGrafoFerro, calcularTramo, velocidadesGeom } = await import('../src/sim/ferro.js');
  const pt = (i) => ({ lon: -3.70 + i * 0.002, lat: 40.40 });
  const way = (id, i0, i1, tags) => ({ type: 'way', id, nodes: Array.from({ length: i1 - i0 + 1 }, (_, k) => 7000 + i0 + k), geometry: Array.from({ length: i1 - i0 + 1 }, (_, k) => pt(i0 + k)), tags: { railway: 'rail', ...tags } });
  const g = construirGrafoFerro(convertirOverpass({ elements: [way(1, 0, 10, { maxspeed: '80' }), way(2, 10, 20, { maxspeed: '160' })] }));
  const A = [pt(0).lon, 40.4], B = [pt(20).lon, 40.4], C = [pt(20).lon, 40.43];
  const t = calcularTramo(g, A, B);
  assert.deepEqual(t.vVia, [80, 160]);
  const b = { tipoVia: 'superficie', puntos: [{ pos: A, nombre: 'A' }, { pos: B, nombre: 'B' }, { pos: C, nombre: 'C' }], tramos: [t, { geom: [B, C], km: distKm(B, C), existente: false }] };
  const d = tramosBorrador(redVacia(), b);
  assert.deepEqual(d.map((x) => [x.existente, x.vVia]), [[true, [80, 160]], [false, null]]);
  const { red: r } = construirLinea(redVacia(), b);
  const inf = infoLinea(r, r.lineas[0]);
  assert.deepEqual(inf.tramos[0].vVia, [80, 160]);
  assert.ok(Math.abs(inf.tramos[0].min - d[0].min) < 1e-9);
  assert.deepEqual(velocidadesGeom(g, r.vias[0].geom), [80, 160], 'partidas antiguas');
  console.log('OK velocidades por tramo');
}

// Edificios desde teselas vectoriales (MVT)
{
  const T = await import('../src/data/edificiosTeselas.js');
  // Codificador mínimo de MVT para la prueba
  const vi = (n) => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return o; };
  const ld = (campo, bytes) => [...vi(campo * 8 + 2), ...vi(bytes.length), ...bytes];
  const zz = (n) => (n < 0 ? -2 * n - 1 : 2 * n);
  const [tx, ty] = T.teselaDe(-3.70, 40.42);
  const N = 2 ** T.Z, ext = 4096;
  const px = (lon, lat) => {
    const x = ((lon + 180) / 360) * N - tx;
    const r = (lat * Math.PI) / 180;
    const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * N - ty;
    return [Math.round(x * ext), Math.round(y * ext)];
  };
  const cuadrado = (lon, lat, m) => {
    const d = m / 111320 / Math.cos((lat * Math.PI) / 180), e = m / 110574;
    return [[lon - d, lat - e], [lon + d, lat - e], [lon + d, lat + e], [lon - d, lat + e]].map(([a, b]) => px(a, b));
  };
  const geomPoly = (anillos) => {
    const g = []; let cx = 0, cy = 0;
    for (const r of anillos) {
      g.push(1 + 8); g.push(zz(r[0][0] - cx), zz(r[0][1] - cy)); [cx, cy] = r[0];
      g.push(2 + 8 * (r.length - 1));
      for (const p of r.slice(1)) { g.push(zz(p[0] - cx), zz(p[1] - cy)); [cx, cy] = p; }
      g.push(7 + 8);
    }
    return g;
  };
  const feat = (anillos) => ld(2, [...vi(3 * 8), ...vi(3), ...ld(4, geomPoly(anillos).flatMap(vi))]);
  const nombre = [...new TextEncoder().encode('building')];
  // Edificio de 30 m en (-3.700, 40.420) y otro con patio grande (anillo interior) en (-3.690, 40.420)
  const patio = [cuadrado(-3.69, 40.42, 60), cuadrado(-3.69, 40.42, 45).reverse()];
  const capa = ld(3, [...ld(1, nombre), ...feat([cuadrado(-3.70, 40.42, 15)]), ...feat(patio), ...vi(5 * 8), ...vi(ext)]);
  const otra = ld(3, [...ld(1, [...new TextEncoder().encode('water')]), ...feat([cuadrado(-3.695, 40.42, 30)])]);
  const buf = new Uint8Array([...otra, ...capa]).buffer;
  const eds = T.edificiosDeTesela(buf, T.Z, tx, ty);
  assert.equal(eds.length, 2, 'solo la capa building');
  assert.ok(Math.abs(eds[0].caja[0] - (-3.70 - 15 / 111320 / Math.cos(40.42 * Math.PI / 180))) < 1e-5);
  globalThis.fetch = async (url) => ({ ok: true, arrayBuffer: async () => (url.includes(`/${tx}/${ty}`) ? buf : new Uint8Array([]).buffer) });
  T.fijarPlantilla('https://x/{z}/{x}/{y}.pbf');
  const r1 = await T.edificiosTramo([[-3.705, 40.42], [-3.6955, 40.42]], 8);
  assert.equal(r1.n, 1, 'atraviesa el primero');
  assert.equal(r1.trozos.length, 1);
  const largo = distKm(r1.trozos[0][0], r1.trozos[0].at(-1)) * 1000;
  assert.ok(largo < 120 && largo > 30, `trozo marcado ${largo.toFixed(0)} m`);
  assert.equal((await T.edificiosTramo([[-3.705, 40.4206], [-3.6955, 40.4206]], 8)).n, 0, 'pasa a 52 m del borde');
  assert.equal((await T.edificiosTramo([[-3.705, 40.42025], [-3.6955, 40.42025]], 8)).n, 0, 'a 13 m del borde no choca');
  assert.equal((await T.edificiosTramo([[-3.705, 40.4202], [-3.6955, 40.4202]], 8)).n, 1, 'roza: a 7 m del borde');
  // Por el patio sin tocar el edificio; y cruzándolo
  assert.equal((await T.edificiosTramo([[-3.6902, 40.4198], [-3.6898, 40.4202]], 8)).n, 0, 'dentro del patio');
  assert.equal((await T.edificiosTramo([[-3.692, 40.42], [-3.688, 40.42]], 8)).n, 1, 'cruza el edificio con patio');
  assert.equal(await T.edificiosPunto([-3.70, 40.4201], 20), 1);
  assert.equal(await T.edificiosPunto([-3.70, 40.4215], 20), 0);
  assert.ok(T.edificiosTramoSiCache([[-3.705, 40.42], [-3.6955, 40.42]], 8).n === 1, 'síncrono con caché');
  assert.equal(T.edificiosTramoSiCache([[-3.5, 40.6], [-3.49, 40.6]], 8), null, 'sin caché → null');
  console.log('OK edificios por teselas');
}

// Desvíos: una línea nueva comparte parte de una vía y se separa en un punto sin parada
{
  const { viaCercana, tramoHastaDesvio } = await import('../src/sim/red.js');
  const P = (x, y = 0) => [-3.7 + x * 0.01, 40.42 + y * 0.01];
  let r = redVacia();
  ({ red: r } = construirLinea(r, { tipoVia: 'superficie', puntos: [{ pos: P(0), nombre: 'E0' }, { pos: P(3), nombre: 'E1' }, { pos: P(5), nombre: 'E2' }] }));
  const [e0, e1] = r.estaciones.map((e) => e.id);
  const infoAntes = infoLinea(r, r.lineas[0]);
  const costeAntes = costesRed(r);
  const vc = viaCercana(r, [P(1)[0], P(1)[1] + 0.0002], 40);
  assert.ok(vc && Math.abs(vc.frac - 1 / 3) < 0.01, 'desvío sobre la vía E0–E1');
  const tD = tramoHastaDesvio(vc, e0);
  const N = P(1.5, 1);
  const b = { tipoVia: 'superficie', puntos: [{ id: e0 }, { desvio: true, pos: vc.P, nombre: 'Desvío', enVia: vc.via.id }, { pos: N, nombre: 'N' }],
    tramos: [tD, { geom: [vc.P, N], km: distKm(vc.P, N), existente: false }] };
  const pr = presupuestoBorrador(r, b);
  const { ECONOMIA } = await import('../src/config/economia.js');
  assert.ok(Math.abs(pr.costeVias - distKm(vc.P, N) * ECONOMIA.via.superficie.eurKm) < 1, 'la parte común no se paga');
  assert.equal(pr.nuevas, 1, 'el desvío no es una estación');
  const { red: r2, linea } = construirLinea(r, b);
  const d = r2.estaciones.find((e) => e.desvio);
  assert.ok(d, 'nodo de desvío');
  assert.deepEqual(r2.lineas[0].ruta, [e0, d.id, e1, r.estaciones[2].id], 'la línea vieja pasa por el desvío');
  assert.deepEqual(r2.lineas[0].paradas, [e0, e1, r.estaciones[2].id], 'pero no para en él');
  assert.deepEqual(linea.ruta.slice(0, 2), [e0, d.id]);
  assert.equal(r2.vias.length, 4, 'E0–D, D–E1, E1–E2 y D–N');
  const kmVias = (x) => x.vias.reduce((s, v) => s + v.km, 0);
  assert.ok(Math.abs(kmVias(r2) - kmVias(r) - distKm(vc.P, N)) < 1e-6, 'sin vía duplicada');
  const infoDespues = infoLinea(r2, r2.lineas[0]);
  assert.ok(Math.abs(infoDespues.minIda - infoAntes.minIda) < 1e-6, 'el desvío no cambia el tiempo de la línea vieja');
  assert.equal(costesRed(r2).estaciones - costeAntes.estaciones, ECONOMIA.costeEstacionDia, 'el desvío no cuesta como estación');
  const a = asignar(madrid, r2);
  assert.equal(a.estaciones[d.id].subidas, 0, 'nadie sube en un desvío');
  assert.ok(Math.abs(a.viajerosDia - asignar(madrid, r).viajerosDia) > -1);
  for (let m = 6 * 60; m < 7 * 60; m += 2) posicionesTrenes(r2, r2.lineas.map((l) => infoLinea(r2, l)), m);
  // Cerrar la línea nueva: el desvío sigue (lo usa la vieja) y no rompe nada
  const { cerrarLinea } = await import('../src/sim/red.js');
  const c = cerrarLinea(r2, linea.id);
  assert.equal(c.red.vias.length, 4);
  infoLinea(c.red, c.red.lineas[0]);
  console.log('OK desvíos');
}

// Desvío sobre la vía real: también entre dos nodos muy separados
{
  const { construirGrafoFerro, puntoEnVia } = await import('../src/sim/ferro.js');
  const g = construirGrafoFerro({ ways: [{ nodes: [1, 2], coords: [[-3.70, 40.40], [-3.66, 40.40]] }], estaciones: [] });
  const r = puntoEnVia(g, [-3.68, 40.4002], 40);
  assert.ok(r && Math.abs(r.P[1] - 40.40) < 1e-9 && r.d < 25, 'a mitad de un tramo recto de 3,4 km');
  assert.equal(puntoEnVia(g, [-3.68, 40.401], 40), null, 'a 110 m no');
  console.log('OK desvío sobre vía real');
}

// Modelo v2: líneas = paradas + ruta por la red
{
  const { migrarRed, rutaLinea, caminoRed } = await import('../src/sim/red.js');
  const P = (x, y = 0) => [-3.7 + x * 0.01, 40.42 + y * 0.01];
  // Red en «Y»: A —(n)— B y n — C. Nodo n sin parada.
  const est = [{ id: 1, nombre: 'A', pos: P(0) }, { id: 2, nombre: 'n', pos: P(2), desvio: true }, { id: 3, nombre: 'B', pos: P(4) }, { id: 4, nombre: 'C', pos: P(3, 2) }];
  const via = (id, a, b) => ({ id, a, b, tipo: 'superficie', km: distKm(est.find((e) => e.id === a).pos, est.find((e) => e.id === b).pos), geom: [est.find((e) => e.id === a).pos, est.find((e) => e.id === b).pos] });
  const vieja = { estaciones: est, vias: [via(10, 1, 2), via(11, 2, 3), via(12, 2, 4)], lineas: [{ id: 20, nombre: 'C-1', color: '#f00', estaciones: [1, 2, 3], trenes: 4 }], sig: 30 };
  const r = migrarRed(vieja);
  assert.equal(r.v, 2);
  assert.deepEqual(r.lineas[0].ruta, [1, 2, 3]);
  assert.deepEqual(r.lineas[0].paradas, [1, 3]);
  assert.equal(migrarRed(r), r, 'migrar dos veces no cambia nada');
  const inf = infoLinea(r, r.lineas[0]);
  assert.equal(inf.tramos.length, 1, 'un tramo entre las dos paradas, aunque pase por el nodo');
  assert.ok(Math.abs(inf.kmTotal - (r.vias[0].km + r.vias[1].km)) < 1e-9);
  // Línea nueva definida solo por paradas: la ruta se traza por la red
  const r2 = { ...r, lineas: [...r.lineas, { id: 21, nombre: 'C-2', color: '#0f0', paradas: [1, 4], trenes: 3 }] };
  assert.deepEqual(rutaLinea(r2, r2.lineas[1]), [1, 2, 4]);
  assert.deepEqual(caminoRed(r2, 3, 4), [3, 2, 4]);
  const a = asignar(madrid, r2);
  assert.ok(a.lineas[21] !== undefined);
  // Sin vía entre paradas: la línea no circula, pero nada se rompe
  const r3 = { ...r2, vias: r2.vias.filter((v) => v.id !== 12) };
  const i3 = infoLinea(r3, r3.lineas[1]);
  assert.ok(i3.sinRuta && i3.trenesHora === 0);
  asignar(madrid, r3); costesRed(r3);
  assert.equal(posicionesTrenes(r3, r3.lineas.map((l) => infoLinea(r3, l)), 8 * 60).filter((t) => t.lineaId === 21).length, 0);
  console.log('OK modelo v2 (paradas y ruta por la red)');
}

// Fase 2: obras de vía
{
  const O = await import('../src/sim/obras.js');
  const { rutaLinea } = await import('../src/sim/red.js');
  const { ECONOMIA } = await import('../src/config/economia.js');
  const P = (x, y = 0) => [-3.7 + x * 0.01, 40.42 + y * 0.01];
  let r = redVacia();
  ({ red: r } = construirLinea(r, { tipoVia: 'superficie', puntos: [{ pos: P(0), nombre: 'A' }, { pos: P(4), nombre: 'B' }] }));
  const [A, B] = r.estaciones.map((e) => e.id);
  // Vía libre que sale en plena vía A–B (enganche en vía) y acaba en el campo
  const e1 = O.engancheEn(r, [P(2)[0], P(2)[1] + 0.0002], 40);
  assert.ok(e1 && e1.via != null, 'engancha en plena vía');
  const obra = { tipo: 'superficie', puntos: [{ pos: e1.pos, eng: e1 }, { pos: P(3, 2) }, { pos: P(5, 3) }] };
  const g = O.geomObra(r, obra);
  assert.ok(g.coords.length > 5 && g.km > 3);
  // Sale tangente: el primer segmento va en la dirección de la vía (este-oeste)
  const d0 = [g.coords[1][0] - g.coords[0][0], g.coords[1][1] - g.coords[0][1]];
  assert.ok(Math.abs(d0[1] / d0[0]) < 0.05, 'sale tangente a la vía');
  assert.ok(Math.abs(O.costeObra(obra, g.km) - g.km * ECONOMIA.via.superficie.eurKm) < 1);
  assert.equal(O.crucesObra(r, obra, g.coords).length, 0, 'su propio enganche no es un cruce');
  const res = O.construirObra(r, obra, g);
  assert.ok(!res.error);
  r = res.red;
  assert.equal(r.vias.length, 3, 'A–D, D–B y la nueva');
  assert.ok(r.estaciones.find((e) => e.id === res.a).desvio && r.estaciones.find((e) => e.id === res.b).desvio);
  assert.deepEqual(rutaLinea(r, r.lineas[0]).length, 3, 'la línea A–B pasa por el desvío');
  // Otra obra que cruza A–B sin engancharse: cruce a nivel
  const obra2 = { tipo: 'superficie', puntos: [{ pos: P(1, -1) }, { pos: P(1, 1) }] };
  const c2 = O.crucesObra(r, obra2, O.geomObra(r, obra2).coords);
  assert.equal(c2.length, 1); assert.ok(c2[0].aNivel);
  // Línea por la vía nueva: de A al final de la vía
  const lin = { id: 99, nombre: 'X', color: '#000', paradas: [A, res.b], trenes: 2 };
  const r4 = { ...r, lineas: [...r.lineas, lin] };
  assert.deepEqual(rutaLinea(r4, lin), [A, res.a, res.b]);
  // Demoler: no si una línea la usa; sí si no
  const rutas = r4.lineas.map((l) => rutaLinea(r4, l));
  assert.equal(O.viaEnUso(r4, res.via.id, rutas).length, 1);
  const r5 = O.demolerVia(r, res.via.id);
  assert.equal(r5.vias.length, 2);
  assert.ok(!r5.estaciones.some((e) => e.id === res.b), 'el final de vía suelto desaparece');
  // Enganche a una estación
  const e2 = O.engancheEn(r, [P(4)[0] + 0.0001, P(4)[1]], 40);
  assert.equal(e2.nodo, B);
  console.log('OK obras de vía');
}

// Fase 3: la vía real también es tuya (sin canon): las líneas y las obras la usan
{
  const R = await import('../src/sim/red.js');
  const O = await import('../src/sim/obras.js');
  const { construirGrafoFerro } = await import('../src/sim/ferro.js');
  const { ECONOMIA } = await import('../src/config/economia.js');
  // Vía real recta de 0 a 10 (nodos 500..510), con un ramal en 5 hacia el norte (600..603)
  const P = (x, y = 0) => [-3.7 + x * 0.01, 40.42 + y * 0.01];
  const ways = [
    { nodes: Array.from({ length: 11 }, (_, i) => 500 + i), coords: Array.from({ length: 11 }, (_, i) => P(i)) },
    { nodes: [505, 600, 601, 602, 603], coords: [P(5), P(5, 1), P(5, 2), P(5, 3), P(5, 4)], nivel: 1 },
  ];
  const g = construirGrafoFerro({ ways, estaciones: [] });
  R.fijarRedReal(g);
  try {
    let r = R.redVacia();
    // Dos estaciones tuyas enganchadas a la vía real (en mitad de segmentos)
    const eA = O.engancheEn(r, P(1.5, 0.002), 40), eC = O.engancheEn(r, P(5, 3.5), 40);
    assert.ok(eA.osm && eC.osm, 'enganche sobre la vía real');
    r = { ...r, estaciones: [{ id: 1, nombre: 'A', pos: eA.pos, osm: eA.osm }, { id: 2, nombre: 'C', pos: eC.pos, osm: eC.osm }], sig: 10 };
    const lin = { id: 50, nombre: 'C-1', color: '#f00', paradas: [1, 2], trenes: 4 };
    r = { ...r, lineas: [lin] };
    const ruta = R.rutaLinea(r, lin);
    assert.ok(ruta && ruta.includes('o505') && ruta.includes('o602'), 'va por la vía real y gira en el ramal');
    const inf = infoLinea(r, lin);
    const esperado = distKm(P(1.5), P(5)) + distKm(P(5), P(5, 3.5));
    assert.ok(Math.abs(inf.kmTotal - esperado) < 0.01, `km ${inf.kmTotal} vs ${esperado}`);
    assert.ok(inf.piezas.some((x) => x.niveles && x.niveles[0] === 1), 'el ramal va en túnel');
    const c = costesRed(r);
    assert.equal(c.canon, 0, 'sin canon');
    assert.ok(Math.abs(c.mantenimiento - esperado * ECONOMIA.mantenimientoViaKmDia) < 1, 'mantenimiento de la vía real usada');
    asignar(madrid, r);
    for (let m = 6 * 60; m < 7 * 60; m += 5) posicionesTrenes(r, [inf], m);
    // Obra que sale de la vía real en plena vía y cruza el ramal… sin cruzarlo: va al sur
    const ini = O.engancheEn(r, P(8, 0.001), 40);
    const obra = { tipo: 'superficie', puntos: [{ pos: ini.pos, eng: ini }, { pos: P(9, -2) }] };
    const gO = O.geomObra(r, obra);
    assert.equal(O.crucesObra(r, obra, gO.coords).length, 0);
    const res = O.construirObra(r, obra, gO);
    const nodo = res.red.estaciones.find((x) => x.id === res.a);
    assert.ok(nodo.osm, 'el desvío queda enganchado a la vía real');
    // Línea de A al final de la vía nueva: vía real + vía nueva
    const lin2 = { id: 51, nombre: 'C-2', color: '#0f0', paradas: [1, res.b], trenes: 2 };
    const r2 = { ...res.red, lineas: [...res.red.lineas, lin2] };
    const ru2 = R.rutaLinea(r2, lin2);
    assert.ok(ru2 && ru2.at(-2) === res.a, 'pasa por el desvío y sigue por la vía nueva');
    // Una obra que cruza la vía real a nivel
    const obra3 = { tipo: 'superficie', puntos: [{ pos: P(3, -1) }, { pos: P(3, 1) }] };
    const cr = O.crucesObra(r2, obra3, O.geomObra(r2, obra3).coords);
    assert.ok(cr.length === 1 && cr[0].real && cr[0].aNivel);
    const obra4 = { tipo: 'superficie', puntos: [{ pos: P(4, 3) }, { pos: P(6, 3) }] };
    assert.ok(!O.crucesObra(r2, obra4, O.geomObra(r2, obra4).coords)[0].aNivel, 'el ramal va en túnel: no es cruce a nivel');
  } finally { R.fijarRedReal(null); }
  console.log('OK vía real como red propia');
}

// Fase 4: estaciones sobre la vía y líneas que solo eligen paradas
{
  const R = await import('../src/sim/red.js');
  const O = await import('../src/sim/obras.js');
  const { construirGrafoFerro } = await import('../src/sim/ferro.js');
  const { ECONOMIA } = await import('../src/config/economia.js');
  const P = (x, y = 0) => [-3.7 + x * 0.01, 40.42 + y * 0.01];
  const ways = [
    { nodes: Array.from({ length: 11 }, (_, i) => 700 + i), coords: Array.from({ length: 11 }, (_, i) => P(i)) },
    { nodes: [710, 711], coords: [P(10), P(12)], nivel: 1 },
  ];
  const g = construirGrafoFerro({ ways, estaciones: [{ id: 'n9', nombre: 'Real', pos: P(2, 0.02) }] });
  R.fijarRedReal(g);
  try {
    let r = R.redVacia();
    // Estación real: se adopta enganchada a la vía
    let res = O.adoptarEstacionReal(r, g.estaciones[0]);
    r = res.red; const real = res.id;
    assert.ok(r.estaciones[0].osm && Math.abs(r.estaciones[0].pos[1] - 40.42) < 1e-9);
    assert.equal(O.adoptarEstacionReal(r, g.estaciones[0]).id, real, 'no se duplica');
    // Estación nueva sobre la vía real, y otra en el tramo en túnel (subterránea por fuerza)
    const s1 = O.sitioEstacion(r, P(6, 0.001), 40);
    assert.ok(s1.osm && !s1.tunel);
    assert.equal(O.costeEstacion(s1), ECONOMIA.estacion);
    res = O.construirEstacion(r, s1, 'Seis'); r = res.red; const seis = res.id;
    const s2 = O.sitioEstacion(r, P(11), 40);
    assert.ok(s2.tunel); assert.equal(O.costeEstacion(s2), ECONOMIA.estacionSubterranea);
    res = O.construirEstacion(r, s2, 'Once'); r = res.red; const once = res.id;
    assert.ok(r.estaciones.find((e) => e.id === once).subterranea);
    assert.equal(O.sitioEstacion(r, P(6), 40).error, 'Ahí ya hay una estación');
    assert.equal(O.sitioEstacion(r, P(6, 3), 40), null, 'fuera de la vía no');
    // Línea que solo elige paradas: Real → Seis → Once, por la vía real
    const lin = { id: 90, nombre: 'C-1', color: '#f00', paradas: [real, seis, once], trenes: 3 };
    r = { ...r, lineas: [lin] };
    const inf = infoLinea(r, lin);
    assert.ok(!inf.sinRuta && inf.tramos.length === 2);
    assert.ok(Math.abs(inf.kmTotal - distKm(P(2), P(11))) < 0.01);
    // Estación en una vía tuya: la parte y queda en medio
    const obra = { tipo: 'superficie', puntos: [{ pos: P(4, 0.0005), eng: O.engancheEn(r, P(4, 0.0005), 40) }, { pos: P(4, -3) }] };
    let ob = O.construirObra(r, obra, O.geomObra(r, obra)); r = ob.red;
    const s3 = O.sitioEstacion(r, P(4.05, -1.5), 300);
    assert.ok(s3 && s3.via != null, `sitio en vía tuya ${JSON.stringify(s3)}`);
    res = O.construirEstacion(r, s3, 'Ramal'); r = res.red;
    const ramal = r.estaciones.find((e) => e.id === res.id);
    assert.ok(!ramal.desvio && ramal.nombre === 'Ramal');
    assert.equal(r.vias.length, 2, 'la vía del ramal queda partida en dos');
    const lin2 = { id: 91, nombre: 'C-2', color: '#0f0', paradas: [seis, res.id], trenes: 2 };
    assert.ok(!infoLinea({ ...r, lineas: [lin, lin2] }, lin2).sinRuta, 'Seis → Ramal por la vía real y el ramal');
  } finally { R.fijarRedReal(null); }
  console.log('OK estaciones y líneas por paradas');
}
