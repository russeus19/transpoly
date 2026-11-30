import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Mapa from './components/Mapa.jsx';
import { PanelVia, PanelLinea, PanelLineas, PanelDemanda, PanelFinanzas, PanelEstacion } from './components/Paneles.jsx';
import { CIUDADES, ciudadPorId } from './config/cities.js';
import { ECONOMIA, OPERACION } from './config/economia.js';
import { distKm, longitudKm } from './sim/geo.js';
import { construirLinea, migrarRed, fijarRedReal, presupuestoBorrador, cambiarTrenes, infoLinea, costesRed, mapaVias, viaKey, geomVia, estadoTramos, caminoRed, encadenar, rutaLinea, esDesvio, viaCercana, viaEnPunto, tramoHastaDesvio, proyectar, partirGeom, borradorDeLinea, invertirBorrador, cerrarLinea, editarLinea } from './sim/red.js';
import { edificiosEnTramo, edificiosEnTramoYa, edificiosEnEstacion } from './data/edificios.js';
import { construirGrafoFerro, nodoCercano, calcularTramo, tramoConPasos, nivelesGeom, velocidadesGeom, SNAP_ESTACION_KM } from './sim/ferro.js';
import { cargarFerrocarril } from './data/ferrocarril.js';
import { prepararCiudad, asignar } from './sim/demanda.js';
import { posicionesTrenes } from './sim/trenes.js';
import { cargarCiudad } from './data/cargarCiudad.js';
import { zonasGeo, seleccionGeo, redGeo, borradorGeo, trenesGeo, ferroGeo, obraGeo } from './juego/geojson.js';
import { obraVacia, engancheEn, geomObra, crucesObra, costeObra, construirObra, viaEnUso, demolerVia } from './sim/obras.js';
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
  const geoBorr = useMemo(() => (red ? borradorGeo(red, borrador) : null), [red, borrador]);
  // Obra de vía en curso
  const [obra, setObra] = useState(null);
  const [obraModo, setObraModo] = useState('construir');
  const [viaSel, setViaSel] = useState(null);
  const gObra = useMemo(() => (red && obra ? geomObra(red, obra) : { coords: [], km: 0, radioMinM: Infinity }), [red, obra]);
  const crucesO = useMemo(() => (red && obra ? crucesObra(red, obra, gObra.coords) : []), [red, obra, gObra]);
  const [edifObra, setEdifObra] = useState(null);
  const geoObra = useMemo(() => (red && panel === 'via' ? obraGeo(red, obra, gObra, edifObra && edifObra.coords === gObra.coords ? edifObra : null, crucesO, viaSel) : null), [red, panel, obra, gObra, edifObra, crucesO, viaSel]);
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

  // Mientras se arrastra un tirador, la previsión (cara de calcular) se congela.
  const [arrastrando, setArrastrando] = useState(false);
  const previsionRef = useRef(null);
  const prevision = useMemo(() => {
    if (arrastrando) return previsionRef.current;
    previsionRef.current = calcPrevision();
    return previsionRef.current;
  }, [borrador, red, prep, asig, costes, arrastrando]); // eslint-disable-line react-hooks/exhaustive-deps
  function calcPrevision() {
    if (!borrador || borrador.puntos.length < 2 || !asig) return null;
    const { red: r2 } = construirLinea(red, borrador);
    const a = asignar(prep, r2);
    const c = costesRed(r2);
    return { viajeros: a.viajerosDia - asig.viajerosDia, ingresos: a.ingresosDia - asig.ingresosDia, costes: c.totalDia - costes.totalDia, perdidos: a.perdidosDia - asig.perdidosDia };
  }

  // ---- Acciones ----
  const abrir = (p) => {
    setPanel(p);
    if (p !== 'demanda') setZonaSel(null);
    if (p !== 'linea') setBorrador(null);
    if (p !== 'estacion') setEstacionSel(null);
    if (p !== 'via') { setObra(null); setViaSel(null); }
  };
  const empezarLinea = (desde = null) => {
    setBorrador({ tipoVia: 'superficie', modo: 'estacion', puntos: desde != null ? [{ id: desde }] : [], tramos: [], pendientes: [] });
    setPanel('linea');
    setEstacionSel(null);
  };
  const herramienta = (id) => {
    if (id === 'explorar') abrir(null);
    else if (id === 'linea') { if (panel !== 'linea') empezarLinea(); }
    else if (id === 'via') { if (panel !== 'via') { abrir('via'); setObra(obraVacia()); setObraModo('construir'); } }
    else abrir(panel === id ? null : id);
  };

  // Último borrador (también entre dos toques muy seguidos, antes de que React repinte).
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
    // Herramienta Vía: cada toque es un punto de control; los extremos se enganchan a la red.
    if (panel === 'via') {
      const pos = [e.lngLat.lng, e.lngLat.lat];
      const tol = toleranciaM(map, pos);
      if (obraModo === 'demoler') {
        const vc = viaCercana(S.red, pos, tol);
        return setViaSel(vc ? vc.via.id : null);
      }
      const eng = engancheEn(S.red, pos, tol);
      return setObra((o) => ({ ...(o || obraVacia()), puntos: [...(o ? o.puntos : []), eng ? { pos: eng.pos, eng } : { pos }] }));
    }
    const enEst = map.queryRenderedFeatures(caja, { layers: ['ru-estaciones'] });
    const estId = enEst.length ? enEst[0].properties.id : null;
    const enReal = estId == null && panel === 'linea' ? map.queryRenderedFeatures(caja, { layers: ['ru-ferro-est'] }) : [];
    if (panel === 'linea' && borrador) {
      const est = new Map(S.red.estaciones.map((x) => [x.id, x]));
      const posDe = (p) => (p.id != null ? est.get(p.id).pos : p.pos);
      // Añade un punto y calcula el tramo desde el anterior (por vía existente si es posible).
      const pasos = [];
      const anadir = (p) => {
        const puntos = [...borrador.puntos, p];
        const tramos = [...(borrador.tramos || [])];
        let pendiente = null;
        if (puntos.length > 1) {
          const i = puntos.length - 2;
          tramos[i] = tramoEntre(puntos[i], p, pasos);
          if (tramos[i].comprobando) pendiente = [i, tramos[i]];
        }
        const nueva = p.id == null && !p.real && !p.desvio;
        if (nueva) puntos[puntos.length - 1] = { ...p, comprobando: true };
        const nuevo = { ...borrador, ...(p.desvio ? { modo: 'estacion' } : {}), puntos, tramos, pendientes: [] };
        borradorVivo.current = nuevo;
        setBorrador(nuevo);
        if (pendiente) comprobarEdificios(...pendiente);
        if (nueva) comprobarEstacion(puntos.length - 1, puntos[puntos.length - 1]);
      };
      if (estId != null) {
        if (borrador.puntos.some((p) => p.id === estId)) return aviso('Esa estación ya está en la línea');
        return anadir({ id: estId });
      }
      if (enReal.length) {
        const f = enReal[0];
        const osm = f.properties.osm;
        if (borrador.puntos.some((p) => p.real === osm)) return aviso('Esa estación ya está en la línea');
        return anadir({ pos: f.geometry.coordinates, nombre: f.properties.nombre, real: osm, ...(f.properties.sub ? { subterranea: true } : {}) });
      }
      let pos = [e.lngLat.lng, e.lngLat.lat];
      // Junto a la vía real, la estación se coloca sobre ella.
      const cerca = ferro.g && nodoCercano(ferro.g, pos, SNAP_ESTACION_KM);
      if (cerca) pos = cerca.nodo.c;
      const todas = [...S.red.estaciones.filter((x) => !x.desvio).map((x) => x.pos), ...borrador.puntos.filter((p) => !esDesvio(p, est)).map(posDe)];
      if (todas.some((p) => distKm(p, pos) * 1000 < OPERACION.distMinEstacionesM)) return aviso(`Las estaciones deben estar a más de ${OPERACION.distMinEstacionesM} m`);
      let nombre = nombreDesdeMapa(map, e.point);
      if (!nombre) {
        let dMin = Infinity;
        for (const z of prep.zonas) { const d = distKm(pos, z.c); if (d < dMin) { dMin = d; nombre = z.nombre; } }
      }
      const usados = new Set([...S.red.estaciones.map((x) => x.nombre), ...borrador.puntos.map((p) => p.nombre)]);
      let final = nombre || 'Estación';
      for (let i = 2; usados.has(final); i++) final = `${nombre} ${i}`;
      return anadir({ pos, nombre: final });
    }
    if (estId != null) { setEstacionSel(estId); setPanel('estacion'); setBorrador(null); }
    else if (panel === 'estacion') abrir(null);
  }, [modo, S, panel, borrador, prep, aviso, ferro.g, obraModo]);

  // Tramo entre dos puntos del borrador: la vía ya construida, la vía real o vía nueva.
  const tramoEntre = (prev, p, pasos = []) => {
    const est = new Map(S.red.estaciones.map((x) => [x.id, x]));
    const posDe = (q) => (q.id != null ? est.get(q.id).pos : q.pos);
    const via = prev.id != null && p.id != null ? mapaVias(S.red).get(viaKey(prev.id, p.id)) : null;
    if (via) return { geom: geomVia(via, prev.id, est), km: via.km, existente: via.tipo === 'existente', minMarcha: via.minMarcha };
    // Entre dos puntos de tu red unidos por tus vías: la línea va por ellas.
    if (prev.id != null && p.id != null) {
      const c = caminoRed(S.red, prev.id, p.id);
      if (c) {
        const vias = mapaVias(S.red);
        const geoms = [];
        let km = 0, minMarcha = 0;
        for (let k = 1; k < c.length; k++) {
          const v = vias.get(viaKey(c[k - 1], c[k]));
          geoms.push(geomVia(v, c[k - 1], est));
          km += v.km;
          minMarcha += v.minMarcha != null ? v.minMarcha : (v.km / Math.min(OPERACION.velMaxKmh, OPERACION.velTrenKmh)) * 60;
        }
        return { geom: encadenar(geoms).path, km, minMarcha, porRed: c, existente: false };
      }
    }
    // Hasta un desvío puesto sobre una vía tuya, desde uno de sus extremos: se reutiliza esa vía.
    if (p.desvio && p.enVia != null && prev.id != null) {
      const vc = viaCercana(S.red, p.pos, 3);
      if (vc && (vc.via.a === prev.id || vc.via.b === prev.id)) return tramoHastaDesvio(vc, prev.id);
    }
    // Desde un desvío sale vía nueva.
    const desdeDesvio = esDesvio(prev, est);
    const t = pasos.length ? tramoConPasos(posDe(prev), pasos, posDe(p))
      : desdeDesvio ? calcularTramo(null, posDe(prev), posDe(p)) : calcularTramo(ferro.g, posDe(prev), posDe(p));
    if (t.existente) return t;
    const ya = edificiosEnTramoYa(t.geom);
    return ya ? { ...t, edificios: ya.n, choques: ya.trozos } : { ...t, comprobando: true };
  };
  // Quita una parada del borrador; si está en medio, une sus vecinas con un tramo nuevo.
  const quitarPunto = (i) => {
    const b = borrador;
    if (!b || b.puntos.length <= 2) return aviso('La línea necesita al menos dos estaciones');
    const puntos = b.puntos.filter((_, k) => k !== i);
    const tramos = [...(b.tramos || [])];
    let pendiente = null;
    if (i === 0) tramos.splice(0, 1);
    else if (i === b.puntos.length - 1) tramos.splice(i - 1, 1);
    else {
      const { pasos, ...sig } = puntos[i];
      puntos[i] = sig;
      const t = tramoEntre(puntos[i - 1], sig);
      tramos.splice(i - 1, 2, t);
      if (t.comprobando) pendiente = [i - 1, t];
    }
    if (i === 0 && puntos[0].pasos) { const { pasos, ...p0 } = puntos[0]; puntos[0] = p0; }
    setBorrador({ ...b, puntos, tramos, pendientes: [] });
    if (pendiente) comprobarEdificios(...pendiente);
  };
  // Curvas: arrastrar un tirador mueve (o crea) un punto de paso del tramo i.
  const rehacerTramo = (b, i) => {
    const est = new Map(S.red.estaciones.map((x) => [x.id, x]));
    const posDe = (q) => (q.id != null ? est.get(q.id).pos : q.pos);
    const pasos = b.puntos[i + 1].pasos || [];
    const t = tramoConPasos(posDe(b.puntos[i]), pasos, posDe(b.puntos[i + 1]));
    const tramos = [...b.tramos];
    const tunel = b.tramos[i]?.tunel;
    const ya = edificiosEnTramoYa(t.geom); // instantáneo si el mapa de la zona ya está descargado
    tramos[i] = ya
      ? { ...t, edificios: ya.n, choques: ya.trozos, ...(tunel && ya.n > 0 ? { tunel: true } : {}) }
      : { ...t, comprobando: true, porComprobar: true, ...(tunel ? { tunel: true } : {}) };
    return { ...b, tramos };
  };
  const conPasos = (b, i, f) => {
    const puntos = [...b.puntos];
    const pasos = f([...(puntos[i + 1].pasos || [])]);
    const { pasos: _p, ...resto } = puntos[i + 1];
    puntos[i + 1] = pasos.length ? { ...resto, pasos } : resto;
    return rehacerTramo({ ...b, puntos }, i);
  };
  // Salirse de una vía que ya existe (real o tuya): se agarra el trazado del tramo y
  // se tira. Hasta el punto agarrado la línea sigue por esa vía (desvío, sin parada);
  // desde ahí, vía nueva curvada hasta la siguiente parada. Junto a la estación de
  // salida, la vía nueva sale directamente de ella.
  const salirDeVia = (b, i, J, c) => {
    const A = b.puntos[i], B = b.puntos[i + 1], t = b.tramos[i];
    if (!t || !A || !B) return null;
    const pr = proyectar(t.geom, J);
    const [gA, gB] = partirGeom(t.geom, pr);
    const mA = longitudKm(gA) * 1000, mB = longitudKm(gB) * 1000;
    if (mB < 25) return null;
    const { pasos: _p, ...Bs } = B;
    if (mA < 25) {
      const puntos = [...b.puntos];
      puntos[i + 1] = { ...Bs, pasos: [c] };
      return { b: rehacerTramo({ ...b, puntos }, i), h: { tipo: 'paso', i, k: 0 } };
    }
    const via = A.id != null && B.id != null && mapaVias(S.red).get(viaKey(A.id, B.id));
    let D, tA;
    if (via) {
      const vc = viaEnPunto(S.red, via, pr.P);
      D = { desvio: true, pos: vc.P, nombre: 'Desvío', enVia: via.id };
      tA = tramoHastaDesvio(vc, A.id);
    } else {
      const f = mA / (mA + mB);
      D = { desvio: true, pos: pr.P, nombre: 'Desvío' };
      tA = { geom: gA, km: t.km * f, existente: true, sobreVia: true,
        ...(t.minMarcha != null ? { minMarcha: t.minMarcha * f } : {}),
        ...(t.niveles ? { niveles: t.niveles.slice(0, gA.length - 1) } : {}), ...(t.vVia ? { vVia: t.vVia } : {}) };
    }
    const puntos = [...b.puntos.slice(0, i + 1), D, { ...Bs, pasos: [c] }, ...b.puntos.slice(i + 2)];
    const tramos = [...b.tramos.slice(0, i), tA, null, ...b.tramos.slice(i + 1)];
    return { b: rehacerTramo({ ...b, puntos, tramos }, i + 1), h: { tipo: 'paso', i: i + 1, k: 0 } };
  };
  const onArrastre = (h, c, fase) => {
    const i = +h.i, k = +h.k;
    if (h.tipo === 'nada') return h;
    if (h.obra) { // puntos de control de la obra de vía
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
      return;
    }
    if (fase === 'inicio') {
      if (h.tipo === 'salida') {
        const r = borrador && salirDeVia(borrador, i, h.J, c);
        if (!r) return { tipo: 'nada' };
        setArrastrando(true);
        setBorrador(r.b);
        return r.h;
      }
      setArrastrando(true);
      if (h.tipo === 'nuevo') {
        setBorrador((b) => conPasos(b, i, (p) => { p.splice(k, 0, c); return p; }));
        return { tipo: 'paso', i, k };
      }
      return h;
    }
    if (fase === 'mover') return setBorrador((b) => conPasos(b, i, (p) => { p[k] = c; return p; }));
    setArrastrando(false);
  };
  const onLargo = (h) => {
    if (h.obra && h.tipo === 'paso') return setObra((o) => ({ ...o, puntos: o.puntos.filter((_, j) => j !== +h.k) }));
    if (h.tipo !== 'paso') return;
    const i = +h.i, k = +h.k;
    setBorrador((b) => conPasos(b, i, (p) => p.filter((_, j) => j !== k)));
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
  const demolerSel = () => {
    const rutas = S.red.lineas.map((l) => rutaLinea(S.red, l));
    if (viaEnUso(S.red, viaSel, rutas).length) return;
    const nuevo = { ...S, red: demolerVia(S.red, viaSel) };
    setS(nuevo); guardar(nuevo);
    setViaSel(null);
    aviso('Vía demolida');
  };

  // Al soltar un tirador, se comprueba si el tramo curvado atraviesa edificios.
  useEffect(() => {
    if (arrastrando || !borrador || !borrador.tramos) return;
    const lista = borrador.tramos.map((t, i) => (t && t.porComprobar ? i : -1)).filter((i) => i >= 0);
    if (!lista.length) return;
    const tramos = borrador.tramos;
    setBorrador((b) => ({ ...b, tramos: b.tramos.map((t) => (t && t.porComprobar ? { ...t, porComprobar: false } : t)) }));
    lista.forEach((i) => comprobarEdificios(i, tramos[i]));
  }, [borrador, arrastrando]); // eslint-disable-line react-hooks/exhaustive-deps

  const editarTrazado = (lineaId) => {
    const l = S.red.lineas.find((x) => x.id === lineaId);
    setBorrador(borradorDeLinea(S.red, l));
    setPanel('linea');
    setEstacionSel(null);
  };
  const invertir = () => setBorrador((b) => invertirBorrador(b));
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

  // Actualiza un tramo del borrador si sigue siendo el mismo (no se deshizo entretanto).
  const actualizarTramo = (i, t, cambios) => setBorrador((b) => {
    if (!b || !b.tramos || !b.tramos[i] || b.tramos[i].geom !== t.geom) return b;
    const tramos = [...b.tramos];
    tramos[i] = { ...tramos[i], ...cambios };
    return { ...b, tramos };
  });
  const comprobarEdificios = (i, t) => {
    edificiosEnTramo(t.geom)
      .then(({ n, trozos }) => actualizarTramo(i, t, { comprobando: false, edificios: n, choques: trozos, tunel: n > 0 ? t.tunel : false }))
      .catch(() => actualizarTramo(i, t, { comprobando: false, errorEdificios: true }));
  };
  const actualizarPunto = (i, p, cambios) => setBorrador((b) => {
    if (!b || !b.puntos[i] || b.puntos[i].pos !== p.pos) return b;
    const puntos = [...b.puntos];
    puntos[i] = { ...puntos[i], ...cambios };
    return { ...b, puntos };
  });
  const comprobarEstacion = (i, p) => {
    edificiosEnEstacion(p.pos)
      .then((n) => actualizarPunto(i, p, { comprobando: false, edificios: n, subterranea: n > 0 ? p.subterranea : false }))
      .catch(() => actualizarPunto(i, p, { comprobando: false, errorEdificios: true }));
  };
  const alternarSubterranea = (i) => setBorrador((b) => {
    const puntos = [...b.puntos];
    puntos[i] = { ...puntos[i], subterranea: !puntos[i].subterranea };
    return { ...b, puntos };
  });
  const alternarTunel = (i) => setBorrador((b) => {
    const tramos = [...b.tramos];
    tramos[i] = { ...tramos[i], tunel: !tramos[i].tunel };
    return { ...b, tramos };
  });
  // Deshacer: quita la última estación.
  const deshacer = () => setBorrador((b) => ({ ...b, puntos: b.puntos.slice(0, -1), tramos: (b.tramos || []).slice(0, Math.max(0, b.puntos.length - 2)), pendientes: [] }));
  const construir = () => {
    const p = presupuestoBorrador(S.red, borrador);
    const e = estadoTramos(S.red, borrador);
    const est = new Map(S.red.estaciones.map((x) => [x.id, x]));
    if (esDesvio(borrador.puntos[0], est) || esDesvio(borrador.puntos[borrador.puntos.length - 1], est)) return aviso('La línea tiene que empezar y acabar en una estación');
    if (p.total > S.dinero || borrador.puntos.length < 2 || e.choques.length || e.comprobando.length || e.puntosChoque.length || e.puntosComprobando.length) return;
    const r = construirLinea(S.red, borrador);
    const nuevo = { ...S, red: r.red, dinero: S.dinero - p.total };
    setS(nuevo); guardar(nuevo);
    aviso(`${r.linea.nombre} ${borrador.editando != null ? 'modificada' : 'construida'}: ${eur(p.total)}`);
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
      else if ((ev.key === 'Backspace' || ev.key === 'z') && (borrador?.puntos.length || borrador?.pendientes?.length)) deshacer();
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
      contenidoPanel = <PanelVia S={S} obra={obra} g={gObra} edif={edifObra && edifObra.coords === gObra.coords ? edifObra : null} cruces={crucesO}
        modo={obraModo} onModo={(m) => { setObraModo(m); setViaSel(null); }} viaSel={viaSel} usadaPor={usadaPor} onDemoler={demolerSel}
        onTipo={(t) => setObra({ ...obra, tipo: t })} onDeshacer={() => setObra({ ...obra, puntos: obra.puntos.slice(0, -1) })}
        onCerrar={() => abrir(null)} onConstruir={construirVia} />;
    }
    if (panel === 'linea' && borrador) contenidoPanel = <PanelLinea S={S} borrador={borrador} prevision={prevision} estado={estadoTramos(S.red, borrador)} onTunel={alternarTunel} onSubterranea={alternarSubterranea} onTipo={(t) => setBorrador({ ...borrador, tipoVia: t })} onDeshacer={deshacer} onQuitar={quitarPunto} onInvertir={invertir} onCerrar={() => abrir(borrador.editando != null ? 'lineas' : null)} onConstruir={construir} />;
    if (panel === 'lineas') contenidoPanel = <PanelLineas S={S} asig={asig} costes={costes} infos={infos} onTrenes={trenesLinea} onNueva={() => empezarLinea()} onTrazado={editarTrazado} onCambiar={cambiarLinea} onCerrarLinea={cerrar} onCerrar={() => abrir(null)} />;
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
