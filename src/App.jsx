import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Mapa from './components/Mapa.jsx';
import { PanelVia, PanelLinea, PanelLineas, PanelDemanda, PanelFinanzas, PanelEstacion } from './components/Paneles.jsx';
import { CIUDADES, ciudadPorId } from './config/cities.js';
import { ECONOMIA, OPERACION } from './config/economia.js';
import { distKm } from './sim/geo.js';
import { migrarRed, fijarRedReal, cambiarTrenes, infoLinea, costesRed, rutaLinea, caminoTotal, viaCercana, cerrarLinea, editarLinea, COLORES_LINEA } from './sim/red.js';
import { edificiosEnTramo, edificiosEnTramoYa, edificiosEnEstacion } from './data/edificios.js';
import { construirGrafoFerro, nivelesGeom, velocidadesGeom } from './sim/ferro.js';
import { cargarFerrocarril } from './data/ferrocarril.js';
import { prepararCiudad, asignar } from './sim/demanda.js';
import { posicionesTrenes } from './sim/trenes.js';
import { cargarCiudad } from './data/cargarCiudad.js';
import { zonasGeo, seleccionGeo, redGeo, lineaGeo, trenesGeo, ferroGeo, obraGeo } from './juego/geojson.js';
import { obraVacia, engancheEn, geomObra, crucesObra, costeObra, construirObra, viaEnUso, demolerVia, sitioEstacion, costeEstacion, construirEstacion, adoptarEstacionReal } from './sim/obras.js';
import { VELOCIDADES, ETIQUETAS_VEL, partidaNueva, guardar, leerGuardado, avanzar, eur, fechaTxt, horaTxt } from './juego/partida.js';

const HERRAMIENTAS = [
  { id: 'explorar', t: 'Explorar', d: <><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></> },
  { id: 'via', t: 'Vía', d: <><path d="M7 3 5 21M17 3l2 18" /><path d="M5.5 8h13M5 14h14" /></> },
  { id: 'linea', t: 'Nueva línea', d: <><circle cx="5" cy="18" r="2.5" /><circle cx="19" cy="6" r="2.5" /><path d="M7 16.5 17 7.5" /><path d="M12 3v4M10 5h4" /></> },
  { id: 'lineas', t: 'Líneas', d: <><rect x="5" y="3" width="14" height="14" rx="4" /><path d="M8 21l2-4M16 21l-2-4M5 11h14" /></> },
  { id: 'demanda', t: 'Demanda', d: <><path d="M3 18c4-9 14-9 18 0" /><path d="M7 18c2-4.5 8-4.5 10 0" /></> },
  { id: 'finanzas', t: 'Finanzas', d: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /> },
];

// Margen para acertar con el dedo: unos 25 px en pantalla, al menos 30 m.
function toleranciaM(map, pos) {
  const mPorPx = (156543 * Math.cos((pos[1] * Math.PI) / 180)) / 2 ** map.getZoom();
  return Math.max(30, 25 * mPorPx);
}

// Nombre de estación: calle o lugar más cercano del mapa; si no, la zona.
function nombreDesdeMapa(map, punto) {
  const b = 40;
  const feats = map.queryRenderedFeatures([[punto.x - b, punto.y - b], [punto.x + b, punto.y + b]]);
  const cand = feats.filter((f) => f.properties && f.properties.name && f.layer.type === 'symbol' &&
    ['transportation_name', 'place'].includes(f.sourceLayer));
  const orden = { place: 0, transportation_name: 1 };
  cand.sort((a, c) => orden[a.sourceLayer] - orden[c.sourceLayer]);
  return cand[0]?.properties['name:es'] || cand[0]?.properties.name || null;
}

export default function App() {
  const [ciudadId, setCiudadId] = useState('madrid');
  const ciudad = ciudadPorId(ciudadId);
  const [datos, setDatos] = useState(null);
  const [modo, setModo] = useState('inicio');
  const [S, setS] = useState(null);
  const [panel, setPanel] = useState(null);
  const [borrador, setBorrador] = useState(null);
  const [estacionSel, setEstacionSel] = useState(null);
  const [vel, setVel] = useState(1);
  const [metrica, setMetrica] = useState('poblacion');
  const [zonaSel, setZonaSel] = useState(null);
  const [avisos, setAvisos] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    let vivo = true;
    setDatos(null);
    cargarCiudad(ciudad).then((d) => { if (vivo) setDatos(d); });
    return () => { vivo = false; };
  }, [ciudad]);

  // Red ferroviaria real (OSM): vías y estaciones existentes.
  const [ferro, setFerro] = useState({ estado: 'cargando', g: null });
  useEffect(() => {
    let vivo = true;
    cargarFerrocarril()
      .then((d) => { if (vivo) { const g = construirGrafoFerro(d); fijarRedReal(g); setFerro({ estado: 'ok', g }); } })
      .catch((e) => { if (vivo) setFerro({ estado: 'error', g: null, msg: e.message }); });
    return () => { vivo = false; };
  }, []);

  // Partidas anteriores a los túneles: se completa el nivel de las vías existentes
  // con la red real, y se marcan las estaciones reales subterráneas.
  useEffect(() => {
    if (!S || !ferro.g || S.red.datosViaOk) return;
    const subReal = new Set(ferro.g.estaciones.filter((e) => e.sub).map((e) => e.id));
    const vias = S.red.vias.map((v) => {
      if (v.tipo !== 'existente' || !v.geom) return v;
      const n = v.niveles || nivelesGeom(ferro.g, v.geom);
      const vv = v.vVia || velocidadesGeom(ferro.g, v.geom);
      return { ...v, ...(n ? { niveles: n } : {}), ...(vv ? { vVia: vv } : {}) };
    });
    const estaciones = S.red.estaciones.map((e) => (e.real && subReal.has(e.real) && !e.subterranea ? { ...e, subterranea: true } : e));
    setS((s) => ({ ...s, red: { ...s.red, vias, estaciones, nivelesOk: true, datosViaOk: true } }));
  }, [S, ferro.g]);

  const prep = useMemo(() => (datos ? prepararCiudad(datos) : null), [datos]);
  const red = S ? S.red : null;
  // ferro.g: al cargar la vía real cambian las rutas posibles de las líneas.
  const infos = useMemo(() => (red ? red.lineas.map((l) => infoLinea(red, l)) : []), [red, ferro.g]); // eslint-disable-line react-hooks/exhaustive-deps
  const asig = useMemo(() => (prep && red ? asignar(prep, red) : null), [prep, red, ferro.g]); // eslint-disable-line react-hooks/exhaustive-deps
  const costes = useMemo(() => (red ? costesRed(red) : null), [red, ferro.g]); // eslint-disable-line react-hooks/exhaustive-deps

  const aviso = useCallback((txt) => {
    const id = Math.random();
    setAvisos((a) => [...a, { id, txt }]);
    setTimeout(() => setAvisos((a) => a.filter((x) => x.id !== id)), 2800);
  }, []);

  // Bucle de tiempo
  const vivo = useRef({});
  vivo.current = { S, asig, costes, vel, modo, aviso };
  useEffect(() => {
    let raf, t0 = performance.now();
    const paso = (t) => {
      const dt = Math.min(0.1, (t - t0) / 1000); t0 = t;
      const v = vivo.current;
      if (v.modo === 'juego' && v.S && v.asig && VELOCIDADES[v.vel] > 0) {
        const r = avanzar(v.S, dt * VELOCIDADES[v.vel], v.asig, v.costes);
        vivo.current.S = r.S;
        setS(r.S);
        r.avisos.forEach(v.aviso);
        if (r.finDia) guardar(r.S);
      }
      raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    const ocultar = () => { if (document.hidden && vivo.current.S) guardar(vivo.current.S); };
    document.addEventListener('visibilitychange', ocultar);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', ocultar); };
  }, []);

  // Capas del mapa
  const capaDemanda = useMemo(() => (prep ? zonasGeo(prep, asig, metrica) : null), [prep, asig, metrica]);
  const geoSel = useMemo(() => (prep ? seleccionGeo(prep, zonaSel) : null), [prep, zonaSel]);
  const geoRed = useMemo(() => (red ? redGeo(red) : null), [red, ferro.g]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- Borrador de línea: solo se eligen paradas; la ruta va por la red ----
  // borrador = { red (con las estaciones reales que se van usando), paradas, editando }
  const lineaB = useMemo(() => {
    if (!borrador || borrador.paradas.length < 2) return null;
    const base = borrador.red;
    const previa = borrador.editando != null ? base.lineas.find((l) => l.id === borrador.editando) : null;
    const l = previa ? { ...previa, paradas: borrador.paradas, ruta: null } : { id: -1, nombre: 'Nueva', color: '#e2001a', paradas: borrador.paradas, trenes: OPERACION.trenesIniciales };
    const redB = { ...base, lineas: previa ? base.lineas.map((x) => (x.id === previa.id ? l : x)) : [...base.lineas, l] };
    return { linea: l, red: redB, info: infoLinea(redB, l) };
  }, [borrador, ferro.g]); // eslint-disable-line react-hooks/exhaustive-deps
  // Paradas consecutivas sin vía que las una
  const sinCamino = useMemo(() => {
    if (!lineaB || !lineaB.info.sinRuta) return [];
    const p = borrador.paradas, out = [];
    for (let i = 1; i < p.length; i++) if (!caminoTotal(lineaB.red, p[i - 1], p[i])) out.push(i - 1);
    return out;
  }, [lineaB]); // eslint-disable-line react-hooks/exhaustive-deps
  const geoBorr = useMemo(() => (borrador ? lineaGeo(borrador.red, borrador.paradas, lineaB && lineaB.info) : null), [borrador, lineaB]);
  const prevision = useMemo(() => {
    if (!lineaB || lineaB.info.sinRuta || !asig) return null;
    const a = asignar(prep, lineaB.red);
    const c = costesRed(lineaB.red);
    return { viajeros: a.viajerosDia - asig.viajerosDia, ingresos: a.ingresosDia - asig.ingresosDia, costes: c.totalDia - costes.totalDia, perdidos: a.perdidosDia - asig.perdidosDia };
  }, [lineaB, prep, asig, costes]);


  // Obra de vía en curso
  const [obra, setObra] = useState(null);
  const [obraModo, setObraModo] = useState('construir');
  const [viaSel, setViaSel] = useState(null);
  const [estPend, setEstPend] = useState(null); // estación pendiente de construir (Vía → Estación)
  const gObra = useMemo(() => (red && obra ? geomObra(red, obra) : { coords: [], km: 0, radioMinM: Infinity }), [red, obra]);
  const crucesO = useMemo(() => (red && obra ? crucesObra(red, obra, gObra.coords) : []), [red, obra, gObra]);
  const [edifObra, setEdifObra] = useState(null);
  const geoObra = useMemo(() => (red && panel === 'via' ? obraGeo(red, obraModo === 'construir' ? obra : null, gObra, edifObra && edifObra.coords === gObra.coords ? edifObra : null, crucesO, viaSel, estPend) : null), [red, panel, obra, obraModo, gObra, edifObra, crucesO, viaSel, estPend]);
  const geoFerro = useMemo(() => ferroGeo(ferro.g), [ferro.g]);
  const adoptadas = useMemo(() => new Set((red?.estaciones || []).filter((e) => e.real).map((e) => e.real)), [red]);
  const ferroEst = useMemo(() => ({ ...geoFerro.ferroEst, features: geoFerro.ferroEst.features.filter((f) => !adoptadas.has(f.properties.osm)) }), [geoFerro, adoptadas]);
  const capas = useMemo(() => {
    const c = { ferro: geoFerro.ferro, ferroEst };
    if (capaDemanda) { c.zonas = capaDemanda.geo; Object.assign(c, geoSel); }
    if (geoRed && modo === 'juego') Object.assign(c, geoRed, geoObra || geoBorr);
    return c;
  }, [capaDemanda, geoSel, geoRed, geoBorr, geoObra, modo, geoFerro, ferroEst]);
  const minDia = S ? S.tMin % 1440 : 0; // continuo: el movimiento de los trenes es suave
  const trenes = useMemo(() => trenesGeo(red && modo === 'juego' ? posicionesTrenes(red, infos, minDia) : []), [red, infos, minDia, modo]);

  // ---- Acciones ----
  const abrir = (p) => {
    setPanel(p);
    if (p !== 'demanda') setZonaSel(null);
    if (p !== 'linea') setBorrador(null);
    if (p !== 'estacion') setEstacionSel(null);
    if (p !== 'via') { setObra(null); setViaSel(null); setEstPend(null); }
  };
  const empezarLinea = (desde = null, editando = null) => {
    const l = editando != null ? S.red.lineas.find((x) => x.id === editando) : null;
    setBorrador({ red: S.red, paradas: l ? [...l.paradas] : desde != null ? [desde] : [], editando });
    setPanel('linea');
    setEstacionSel(null);
  };
  const herramienta = (id) => {
    if (id === 'explorar') abrir(null);
    else if (id === 'linea') { if (panel !== 'linea') empezarLinea(); }
    else if (id === 'via') { if (panel !== 'via') { abrir('via'); setObra(obraVacia()); setObraModo('construir'); } }
    else abrir(panel === id ? null : id);
  };


  const borradorVivo = useRef(null);
  borradorVivo.current = borrador;
  const onTap = useCallback((e, map) => {
    if (modo !== 'juego' || !S) return;
    const borrador = borradorVivo.current;
    const b = 14;
    const caja = [[e.point.x - b, e.point.y - b], [e.point.x + b, e.point.y + b]];
    if (panel === 'demanda') {
      const z = map.queryRenderedFeatures(e.point, { layers: ['ru-zonas'] });
      return setZonaSel(z.length ? z[0].properties.i : null);
    }
    const pos = [e.lngLat.lng, e.lngLat.lat];
    const enEst = map.queryRenderedFeatures(caja, { layers: ['ru-estaciones'] }).filter((f) => !f.properties.desvio);
    const enReal = map.queryRenderedFeatures(caja, { layers: ['ru-ferro-est'] });
    // Herramienta Vía
    if (panel === 'via') {
      const tol = toleranciaM(map, pos);
      if (obraModo === 'demoler') {
        const vc = viaCercana(S.red, pos, tol);
        return setViaSel(vc ? vc.via.id : null);
      }
      if (obraModo === 'estacion') {
        if (enReal.length) return aviso('Esa estación real ya es tuya: úsala desde «Nueva línea»');
        const sitio = sitioEstacion(S.red, pos, tol);
        if (!sitio) return aviso('La estación va sobre una vía: tuya o la real (marrón)');
        if (sitio.error) return aviso(sitio.error);
        const otras = [...S.red.estaciones.filter((x) => !x.desvio && x.id !== sitio.nodo).map((x) => x.pos),
          ...(ferro.g ? ferro.g.estaciones.filter((x) => !adoptadas.has(x.id)).map((x) => x.pos) : [])];
        if (otras.some((p) => distKm(p, sitio.pos) * 1000 < OPERACION.distMinEstacionesM)) return aviso(`Las estaciones deben estar a más de ${OPERACION.distMinEstacionesM} m`);
        let nombre = nombreDesdeMapa(map, e.point);
        if (!nombre) {
          let dMin = Infinity;
          for (const z of prep.zonas) { const d = distKm(sitio.pos, z.c); if (d < dMin) { dMin = d; nombre = z.nombre; } }
        }
        const usados = new Set(S.red.estaciones.map((x) => x.nombre));
        let final = nombre || 'Estación';
        for (let i = 2; usados.has(final); i++) final = `${nombre} ${i}`;
        const p = { ...sitio, nombre: final, comprobando: !sitio.tunel };
        setEstPend(p);
        if (!sitio.tunel) {
          edificiosEnEstacion(sitio.pos)
            .then((n) => setEstPend((x) => (x && x.pos === sitio.pos ? { ...x, comprobando: false, edificios: n, subterranea: n > 0 } : x)))
            .catch(() => setEstPend((x) => (x && x.pos === sitio.pos ? { ...x, comprobando: false, errorEdificios: true } : x)));
        }
        return;
      }
      const eng = engancheEn(S.red, pos, tol);
      return setObra((o) => ({ ...(o || obraVacia()), puntos: [...(o ? o.puntos : []), eng ? { pos: eng.pos, eng } : { pos }] }));
    }
    // Nueva línea: se tocan estaciones (tuyas o reales) en orden
    if (panel === 'linea' && borrador) {
      let red2 = borrador.red, id = null;
      if (enEst.length) id = enEst[0].properties.id;
      else if (enReal.length) {
        const real = ferro.g && ferro.g.estaciones.find((x) => x.id === enReal[0].properties.osm);
        if (real) { const r = adoptarEstacionReal(red2, real); red2 = r.red; id = r.id; }
      }
      if (id == null) return aviso('Toca una estación: las tuyas o las reales (marrones). Las nuevas se ponen en Vía → Estación');
      if (borrador.paradas.includes(id)) return aviso('Esa estación ya está en la línea');
      // Si la estación está en el recorrido entre dos paradas, se intercala ahí.
      let paradas = [...borrador.paradas, id];
      const info = lineaB && lineaB.info;
      if (info && info.ruta) {
        const k = info.ruta.indexOf(id);
        if (k > 0) {
          let j = 0;
          for (let q = 0; q < k; q++) if (info.ruta[q] === borrador.paradas[j]) j++;
          if (j < borrador.paradas.length) paradas = [...borrador.paradas.slice(0, j), id, ...borrador.paradas.slice(j)];
        }
      }
      const nuevo = { ...borrador, red: red2, paradas };
      borradorVivo.current = nuevo;
      return setBorrador(nuevo);
    }
    if (enEst.length) { setEstacionSel(enEst[0].properties.id); setPanel('estacion'); setBorrador(null); }
    else if (panel === 'estacion') abrir(null);
  }, [modo, S, panel, prep, aviso, ferro.g, obraModo, adoptadas, lineaB]); // eslint-disable-line react-hooks/exhaustive-deps

  const [arrastrando, setArrastrando] = useState(false);
  // Puntos de control de la obra de vía: arrastrar, añadir (los pequeños) y quitar (pulsación larga).
  const onArrastre = (h, c, fase) => {
    const k = +h.k;
    if (!h.obra) return { tipo: 'nada' };
    if (fase === 'inicio') {
      setArrastrando(true);
      if (h.tipo === 'nuevo') { setObra((o) => { const p = [...o.puntos]; p.splice(k + 1, 0, { pos: c }); return { ...o, puntos: p }; }); return { tipo: 'paso', obra: true, k: k + 1 }; }
      return h;
    }
    if (fase === 'mover') return setObra((o) => { const p = [...o.puntos]; p[k] = { pos: c }; return { ...o, puntos: p }; });
    setArrastrando(false);
    // Al soltar un extremo, se vuelve a enganchar si cae sobre la red.
    setObra((o) => {
      if (k !== 0 && k !== o.puntos.length - 1) return o;
      const eng = engancheEn(S.red, o.puntos[k].pos, 30);
      if (!eng) return o;
      const p = [...o.puntos]; p[k] = { pos: eng.pos, eng };
      return { ...o, puntos: p };
    });
  };
  const onLargo = (h) => {
    if (h.obra && h.tipo === 'paso') setObra((o) => ({ ...o, puntos: o.puntos.filter((_, j) => j !== +h.k) }));
  };

  // Edificios bajo la obra (instantáneo si el mapa de la zona ya está descargado).
  useEffect(() => {
    if (arrastrando || !obra || gObra.coords.length < 2 || obra.tipo === 'tunel') { if (!obra || gObra.coords.length < 2) setEdifObra(null); return; }
    const coords = gObra.coords;
    const ya = edificiosEnTramoYa(coords);
    if (ya) return setEdifObra({ coords, ...ya });
    setEdifObra({ coords, comprobando: true });
    edificiosEnTramo(coords)
      .then((r) => setEdifObra((x) => (x && x.coords === coords ? { coords, ...r } : x)))
      .catch(() => setEdifObra((x) => (x && x.coords === coords ? { coords, error: true } : x)));
  }, [gObra, arrastrando, obra?.tipo]); // eslint-disable-line react-hooks/exhaustive-deps

  const construirVia = () => {
    if (!obra || obra.puntos.length < 2) return;
    const coste = costeObra(obra, gObra.km);
    if (coste > S.dinero) return aviso('No hay dinero suficiente');
    const res = construirObra(S.red, obra, gObra);
    if (res.error) return aviso(res.error);
    const nuevo = { ...S, red: res.red, dinero: S.dinero - coste };
    setS(nuevo); guardar(nuevo);
    aviso(`Vía construida: ${gObra.km.toFixed(1)} km, ${eur(coste)}`);
    // Se sigue tendiendo vía desde el final de la que se acaba de construir.
    const fin = res.red.estaciones.find((x) => x.id === res.b);
    setObra({ ...obraVacia(obra.tipo), puntos: [{ pos: fin.pos, eng: { nodo: fin.id, pos: fin.pos } }] });
  };
  const construirEst = () => {
    if (!estPend || estPend.comprobando) return;
    const coste = costeEstacion(estPend);
    if (coste > S.dinero) return aviso('No hay dinero suficiente');
    const res = construirEstacion(S.red, estPend, estPend.nombre);
    const nuevo = { ...S, red: res.red, dinero: S.dinero - coste };
    setS(nuevo); guardar(nuevo);
    aviso(`Estación ${estPend.nombre}: ${eur(coste)}`);
    setEstPend(null);
  };
  const demolerSel = () => {
    const rutas = S.red.lineas.map((l) => rutaLinea(S.red, l));
    if (viaEnUso(S.red, viaSel, rutas).length) return;
    const nuevo = { ...S, red: demolerVia(S.red, viaSel) };
    setS(nuevo); guardar(nuevo);
    setViaSel(null);
    aviso('Vía demolida');
  };

  const cambiarLinea = (id, cambios) => {
    const nuevo = { ...S, red: editarLinea(S.red, id, cambios) };
    setS(nuevo); guardar(nuevo);
  };
  const cerrar = (id) => {
    const l = S.red.lineas.find((x) => x.id === id);
    const r = cerrarLinea(S.red, id);
    const nuevo = { ...S, red: r.red, dinero: S.dinero + r.venta };
    setS(nuevo); guardar(nuevo);
    aviso(`${l.nombre} cerrada: trenes vendidos por ${eur(r.venta)}`);
  };
  const quitarParada = (i) => setBorrador((b) => ({ ...b, paradas: b.paradas.filter((_, k) => k !== i) }));
  const invertir = () => setBorrador((b) => ({ ...b, paradas: [...b.paradas].reverse() }));
  const deshacer = () => setBorrador((b) => ({ ...b, paradas: b.paradas.slice(0, -1) }));
  const construir = () => {
    if (!lineaB || lineaB.info.sinRuta) return;
    const coste = borrador.editando != null ? 0 : OPERACION.trenesIniciales * ECONOMIA.tren;
    if (coste > S.dinero) return aviso('No hay dinero suficiente');
    let red2;
    let nombre;
    const ruta = lineaB.info.ruta;
    if (borrador.editando != null) {
      red2 = { ...lineaB.red, lineas: lineaB.red.lineas.map((l) => (l.id === borrador.editando ? { ...l, ruta } : l)) };
      nombre = S.red.lineas.find((l) => l.id === borrador.editando).nombre;
    } else {
      const base = borrador.red;
      const nombres = new Set(base.lineas.map((l) => l.nombre));
      let k = 1;
      while (nombres.has(`C-${k}`)) k++;
      const usados = new Set(base.lineas.map((l) => l.color));
      const color = COLORES_LINEA.find((c) => !usados.has(c)) || COLORES_LINEA[base.lineas.length % COLORES_LINEA.length];
      nombre = `C-${k}`;
      const l = { id: base.sig, nombre, color, paradas: borrador.paradas, ruta, trenes: OPERACION.trenesIniciales };
      red2 = { ...base, sig: base.sig + 1, lineas: [...base.lineas, l] };
    }
    const nuevo = { ...S, red: red2, dinero: S.dinero - coste };
    setS(nuevo); guardar(nuevo);
    aviso(`${nombre} ${borrador.editando != null ? 'modificada' : `creada: ${eur(coste)}`}`);
    abrir('lineas');
  };

  const trenesLinea = (id, d) => {
    if (d > 0 && S.dinero < ECONOMIA.tren) return aviso('No hay dinero para otro tren');
    const dinero = S.dinero + (d > 0 ? -ECONOMIA.tren : ECONOMIA.tren * ECONOMIA.ventaTrenFactor);
    const nuevo = { ...S, dinero, red: cambiarTrenes(S.red, id, d) };
    setS(nuevo); guardar(nuevo);
  };

  const empezar = (guardada) => {
    setS(guardada ? { ...guardada, red: migrarRed(guardada.red) } : partidaNueva(ciudadId));
    setModo('juego');
    setPanel(null);
    if (!guardada) setTimeout(() => aviso('Pulsa «Demanda» para ver hacia dónde viaja la gente'), 2500);
  };

  useEffect(() => {
    const tecla = (ev) => {
      if (modo !== 'juego') return;
      if (ev.target.closest && ev.target.closest('input,textarea')) return;
      if (ev.key === 'Escape') abrir(null);
      else if (ev.key === ' ') { ev.preventDefault(); setVel((v) => (v ? 0 : 1)); }
      else if (/^[0-4]$/.test(ev.key)) setVel(+ev.key);
      else if ((ev.key === 'Backspace' || ev.key === 'z') && borrador?.paradas.length) deshacer();
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  });

  const guardada = modo === 'inicio' ? leerGuardado(ciudadId) : null;
  const toolActiva = panel === 'via' || panel === 'linea' || panel === 'lineas' || panel === 'demanda' || panel === 'finanzas' ? panel : 'explorar';

  let contenidoPanel = null;
  if (modo === 'juego' && S && asig) {
    if (panel === 'via' && obra) {
      const usadaPor = viaSel != null ? viaEnUso(S.red, viaSel, S.red.lineas.map((l) => rutaLinea(S.red, l))) : [];
      contenidoPanel = <PanelVia S={S} obra={obra} g={gObra} estPend={estPend} onSubterranea={() => setEstPend({ ...estPend, subterranea: !estPend.subterranea })} onConstruirEst={construirEst} onCancelarEst={() => setEstPend(null)} edif={edifObra && edifObra.coords === gObra.coords ? edifObra : null} cruces={crucesO}
        modo={obraModo} onModo={(m) => { setObraModo(m); setViaSel(null); setEstPend(null); }} viaSel={viaSel} usadaPor={usadaPor} onDemoler={demolerSel}
        onTipo={(t) => setObra({ ...obra, tipo: t })} onDeshacer={() => setObra({ ...obra, puntos: obra.puntos.slice(0, -1) })}
        onCerrar={() => abrir(null)} onConstruir={construirVia} />;
    }
    if (panel === 'linea' && borrador) contenidoPanel = <PanelLinea S={S} borrador={borrador} lineaB={lineaB} sinCamino={sinCamino} prevision={prevision} onDeshacer={deshacer} onQuitar={quitarParada} onInvertir={invertir} onCerrar={() => abrir(borrador.editando != null ? 'lineas' : null)} onConstruir={construir} />;
    if (panel === 'lineas') contenidoPanel = <PanelLineas S={S} asig={asig} costes={costes} infos={infos} onTrenes={trenesLinea} onNueva={() => empezarLinea()} onTrazado={(id) => empezarLinea(null, id)} onCambiar={cambiarLinea} onCerrarLinea={cerrar} onCerrar={() => abrir(null)} />;
    if (panel === 'demanda') contenidoPanel = <PanelDemanda prep={prep} asig={asig} metrica={metrica} onMetrica={setMetrica} leyenda={capaDemanda.leyenda} zonaSel={zonaSel} onCerrarZona={() => setZonaSel(null)} onCerrar={() => abrir(null)} />;
    if (panel === 'finanzas') contenidoPanel = <PanelFinanzas S={S} asig={asig} costes={costes} onCerrar={() => abrir(null)} />;
    if (panel === 'estacion') contenidoPanel = <PanelEstacion S={S} asig={asig} estacionId={estacionSel} onDesde={() => empezarLinea(estacionSel)} onCerrar={() => abrir(null)} />;
  }

  return (
    <>
      <Mapa centro={ciudad.centro} modo={modo} zoomJuego={ciudad.zoomJuego} capas={capas} demanda={panel === 'demanda'} trenes={trenes} onTap={onTap} onArrastre={onArrastre} onLargo={onLargo} onError={setError} />

      {modo === 'juego' && S && (
        <>
          <header id="hud">
            <div id="brand" className="chip"><i>T</i><span>{ciudad.nombre}</span></div>
            <div className="chip"><div id="money" className={`num ${S.dinero < 0 ? 'neg' : ''}`}>{eur(S.dinero)}</div></div>
            <div id="clock" className="chip"><b className="num">{horaTxt(S.tMin)}</b><span>{fechaTxt(Math.floor(S.tMin / 1440), false)}</span></div>
            <div id="speeds" className="chip" role="group" aria-label="Velocidad">
              {VELOCIDADES.map((_, i) => (
                <button key={i} className={vel === i ? 'on' : ''} onClick={() => setVel(i)} aria-label={i ? `Velocidad ${ETIQUETAS_VEL[i]}` : 'Pausa'}>
                  {i ? ETIQUETAS_VEL[i] : <svg viewBox="0 0 14 14"><rect x="2" y="1" width="3.5" height="12" rx="1" fill="currentColor" /><rect x="8.5" y="1" width="3.5" height="12" rx="1" fill="currentColor" /></svg>}
                </button>
              ))}
            </div>
          </header>

          <nav id="tools"><div className="bar">
            {HERRAMIENTAS.map((h) => (
              <button key={h.id} className={toolActiva === h.id ? 'on' : ''} onClick={() => herramienta(h.id)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{h.d}</svg>{h.t}
              </button>
            ))}
          </div></nav>

          {contenidoPanel && <section id="sheet">{contenidoPanel}</section>}
        </>
      )}

      {modo === 'inicio' && (
        <div id="start">
          <div className="st">
            <h1>Trans<b>poly</b></h1>
            <p>Diseña la red de trenes de tu ciudad. Si tus líneas son rentables, podrás seguir construyendo.</p>
            <div className="cities">
              {CIUDADES.map((c) => (
                <button key={c.id} className={c.id === ciudadId ? 'on' : ''} disabled={c.id !== 'madrid'} onClick={() => setCiudadId(c.id)}>
                  <b>{c.nombre}</b><small>{c.id === 'madrid' ? 'Comunidad de Madrid' : 'Próximamente'}</small>
                </button>
              ))}
            </div>
            <div className="src"><i className={datos?.real ? 'real' : ''} /><span>{!datos ? 'Cargando datos de movilidad…' : datos.real
              ? `Demanda real: ${datos.fuente}`
              : `${datos.fuente}. ${ciudad.mitma ? 'Esta ciudad podrá usar los datos reales del MITMA.' : ''}`}</span></div>
            <div className="src"><i className={ferro.estado === 'ok' ? 'real' : ''} /><span>{ferro.estado === 'cargando'
              ? 'Descargando la red ferroviaria real (OpenStreetMap)…'
              : ferro.estado === 'ok'
                ? `Red ferroviaria real: ${Math.round(ferro.g.km).toLocaleString('es-ES')} km de vía (${Math.round(100 * ferro.g.kmConVel / ferro.g.km)} % con velocidad máxima) y ${ferro.g.estaciones.length} estaciones (OpenStreetMap).`
                : 'No se ha podido descargar la red ferroviaria real; podrás construir vía nueva igualmente.'}</span></div>
            <div className="acts" style={{ marginTop: 0 }}>
              {guardada && <button className="btn" onClick={() => empezar(guardada)}>Continuar</button>}
              <button className="btn pri" disabled={!datos} onClick={() => empezar(null)}>Nueva partida</button>
            </div>
          </div>
        </div>
      )}

      <div id="toast">{avisos.map((a) => <div key={a.id}>{a.txt}</div>)}</div>
      {error && <div id="err">No se ha podido cargar el mapa: {error}</div>}
    </>
  );
}
