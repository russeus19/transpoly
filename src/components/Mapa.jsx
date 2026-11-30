import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { vacio } from '../juego/geojson.js';

// Mapa OSM real (OpenFreeMap, estilo Liberty) con edificios 3D.
const ESTILO = 'https://tiles.openfreemap.org/styles/liberty';
const ROJO = '#e2001a';

const FUENTES = ['zonas', 'zonaSel', 'destinos', 'destinosPts', 'ferro', 'ferroEst', 'captacion', 'vias', 'lineas', 'traza', 'pasos', 'estaciones', 'puntos', 'trenes', 'trenes3d'];
const MARRON = '#6b5d4f';
// Comunidad de Madrid y alrededores (el resto del mundo, más adelante).
export const LIMITES = [[-4.95, 39.6], [-2.7, 41.45]];

function prepararCapas(map) {
  const estilo = map.getStyle();
  const capas = estilo.layers;
  const primerSimbolo = capas.find((l) => l.type === 'symbol')?.id;
  // Sin puntos de interés (comercios, restaurantes, paradas de bus, estaciones reales):
  // solo calles, vías y edificios, para que la red del jugador se lea bien.
  for (const l of capas) if (l['source-layer'] === 'poi') map.setLayoutProperty(l.id, 'visibility', 'none');

  const fuente = capas.find((l) => l.type === 'symbol' && l.layout && l.layout['text-font'])?.layout['text-font'] || ['Noto Sans Regular'];

  // Edificios 3D si el estilo no los trae.
  if (!capas.some((l) => l.type === 'fill-extrusion')) {
    const vector = Object.keys(estilo.sources).find((k) => estilo.sources[k].type === 'vector');
    if (vector) {
      map.addLayer({
        id: 'ru-edificios-3d', type: 'fill-extrusion', source: vector, 'source-layer': 'building', minzoom: 13,
        paint: {
          'fill-extrusion-color': '#e6dfd2',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.9,
        },
      }, primerSimbolo);
    }
  }
  const primerEdificio = map.getStyle().layers.find((l) => l.type === 'fill-extrusion')?.id || primerSimbolo;

  for (const f of FUENTES) map.addSource(`ru-${f}`, { type: 'geojson', data: vacio });

  // Bajo los edificios: demanda y áreas de captación.
  map.addLayer({
    id: 'ru-zonas', type: 'fill', source: 'ru-zonas', layout: { visibility: 'none' },
    paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.62 },
  }, primerEdificio);
  map.addLayer({
    id: 'ru-zonas-borde', type: 'line', source: 'ru-zonas', layout: { visibility: 'none' },
    paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.4, 14, 1.5], 'line-opacity': 0.9 },
  }, primerEdificio);
  map.addLayer({
    id: 'ru-ferro', type: 'line', source: 'ru-ferro', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': MARRON, 'line-opacity': ['case', ['boolean', ['get', 'tunel'], false], 0.25, 0.85], 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.2, 12, 2.5, 16, 5] },
  }, primerEdificio);
  map.addLayer({
    id: 'ru-captacion', type: 'fill', source: 'ru-captacion',
    paint: { 'fill-color': ROJO, 'fill-opacity': 0.08, 'fill-outline-color': ROJO },
  }, primerEdificio);

  // Encima de todo: flujos, red, estaciones y trenes.
  map.addLayer({
    id: 'ru-zona-sel', type: 'line', source: 'ru-zonaSel', layout: { visibility: 'none', 'line-join': 'round' },
    paint: { 'line-color': '#1d2430', 'line-width': 3 },
  });
  map.addLayer({
    id: 'ru-destinos', type: 'line', source: 'ru-destinos', layout: { visibility: 'none', 'line-cap': 'round' },
    paint: { 'line-color': '#1d2430', 'line-opacity': 0.75, 'line-width': ['get', 'ancho'] },
  });
  map.addLayer({
    id: 'ru-destinos-pts', type: 'circle', source: 'ru-destinosPts', layout: { visibility: 'none' },
    paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-color': '#1d2430', 'circle-stroke-width': 2.5 },
  });
  map.addLayer({
    id: 'ru-destinos-nombres', type: 'symbol', source: 'ru-destinosPts', layout: { visibility: 'none', 'text-field': ['get', 'nombre'], 'text-font': fuente, 'text-size': 12, 'text-offset': [0, -1.2], 'text-anchor': 'bottom', 'text-optional': true },
    paint: { 'text-color': '#1d2430', 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  });
  map.addLayer({ id: 'ru-vias', type: 'line', source: 'ru-vias', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#4a4a52', 'line-opacity': ['case', ['boolean', ['get', 'tunel'], false], 0.25, 1], 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 9, 4, 14, 8, 16, 5, 20, 80] } });
  map.addLayer({ id: 'ru-lineas', type: 'line', source: 'ru-lineas', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-opacity': ['case', ['boolean', ['get', 'tunel'], false], 0.25, 0.9], 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 9, 2.5, 14, 5, 16, 3, 20, 48] } });
  map.addLayer({ id: 'ru-traza', type: 'line', source: 'ru-traza', filter: ['!', ['get', 'existente']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'estado'], 'choque', '#1d2430', 'tunel', '#b07a80', ROJO], 'line-width': ['match', ['get', 'estado'], 'choque', 6, 4], 'line-dasharray': [2, 1.2] } });
  map.addLayer({ id: 'ru-traza-ex', type: 'line', source: 'ru-traza', filter: ['get', 'existente'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ROJO, 'line-width': 5, 'line-opacity': ['case', ['boolean', ['get', 'tunel'], false], 0.25, 1] } });
  // Guías de los tiradores de curva (polígono de control).
  map.addLayer({
    id: 'ru-guias', type: 'line', source: 'ru-pasos', filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': ROJO, 'line-opacity': 0.45, 'line-width': 1.5, 'line-dasharray': [1, 2] },
  });
  map.addLayer({
    id: 'ru-ferro-est', type: 'circle', source: 'ru-ferroEst',
    paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 12, 4.5, 16, 7], 'circle-color': ['case', ['boolean', ['get', 'sub'], false], '#cfc6b8', '#f4efe6'], 'circle-stroke-color': MARRON, 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'ru-estaciones', type: 'circle', source: 'ru-estaciones',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['case', ['boolean', ['get', 'desvio'], false], 2.5, 4.5], 15, ['case', ['boolean', ['get', 'desvio'], false], 5, 9]],
      'circle-color': ['case', ['boolean', ['get', 'desvio'], false], '#1d2430', ['get', 'sub'], '#c9cdd4', '#ffffff'],
      'circle-stroke-color': ['case', ['boolean', ['get', 'desvio'], false], '#ffffff', '#1d2430'],
      'circle-stroke-width': ['case', ['boolean', ['get', 'desvio'], false], 1.5, 2.5],
    },
  });
  map.addLayer({
    id: 'ru-puntos', type: 'circle', source: 'ru-puntos',
    paint: { 'circle-radius': ['case', ['boolean', ['get', 'desvio'], false], 5, 7], 'circle-color': ['case', ['boolean', ['get', 'desvio'], false], ROJO, ['get', 'choque'], '#1d2430', ['get', 'nueva'], '#ffffff', ROJO], 'circle-stroke-color': ['case', ['boolean', ['get', 'desvio'], false], '#ffffff', ROJO], 'circle-stroke-width': ['case', ['boolean', ['get', 'desvio'], false], 2, 3] },
  });
  // Tiradores para curvar los tramos nuevos: el punto de control (lleno) y los de añadir (pequeños).
  map.addLayer({
    id: 'ru-tiradores', type: 'circle', source: 'ru-pasos', filter: ['==', ['geometry-type'], 'Point'],
    paint: {
      'circle-radius': ['match', ['get', 'tipo'], 'paso', 9, 6],
      'circle-color': '#ffffff',
      'circle-opacity': ['match', ['get', 'tipo'], 'paso', 1, 0.75],
      'circle-stroke-color': ROJO, 'circle-stroke-width': ['match', ['get', 'tipo'], 'paso', 3, 2],
    },
  });
  // Trenes: punto con el mapa alejado; modelo a escala real al acercarse.
  map.addLayer({
    id: 'ru-trenes', type: 'circle', source: 'ru-trenes', maxzoom: 14.5,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 7],
      'circle-color': ['get', 'color'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2,
      'circle-opacity': ['interpolate', ['linear'], ['zoom'], 13.8, 1, 14.5, 0],
      'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 13.8, 1, 14.5, 0],
    },
  });
  map.addLayer({
    id: 'ru-trenes-3d', type: 'fill-extrusion', source: 'ru-trenes3d', minzoom: 13.5,
    paint: {
      'fill-extrusion-color': ['get', 'color'],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-height': ['get', 'alto'],
      'fill-extrusion-opacity': 1,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  const texto = (id, src, color) => map.addLayer({
    id, type: 'symbol', source: src,
    layout: { 'text-field': ['get', 'nombre'], 'text-font': fuente, 'text-size': 13, 'text-offset': [0, -1.3], 'text-anchor': 'bottom', 'text-optional': true },
    paint: { 'text-color': color, 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
  });
  map.addLayer({
    id: 'ru-ferro-est-nombres', type: 'symbol', source: 'ru-ferroEst', minzoom: 11.5,
    layout: { 'text-field': ['get', 'nombre'], 'text-font': fuente, 'text-size': 11, 'text-offset': [0, -1.1], 'text-anchor': 'bottom', 'text-optional': true },
    paint: { 'text-color': MARRON, 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  });
  texto('ru-estaciones-nombres', 'ru-estaciones', '#1d2430');
  texto('ru-puntos-nombres', 'ru-puntos', ROJO);
}

export default function Mapa({ centro, modo, zoomJuego, capas, demanda, trenes, onTap, onArrastre, onLargo, onError }) {
  const contenedor = useRef(null);
  const mapRef = useRef(null);
  const listo = useRef(false);
  const ultimo = useRef({});
  const onTapRef = useRef(onTap);
  onTapRef.current = onTap;
  const cb = useRef({});
  cb.current = { onArrastre, onLargo };
  const girar = useRef(true);
  const [en3D, setEn3D] = useState(true);

  useEffect(() => {
    const map = new maplibregl.Map({
      container: contenedor.current,
      style: ESTILO,
      center: centro,
      zoom: 15.3,
      pitch: 60,
      bearing: -20,
      maxPitch: 75,
      maxBounds: LIMITES,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.on('load', () => {
      prepararCapas(map);
      listo.current = true;
      for (const [k, v] of Object.entries(ultimo.current)) map.getSource(`ru-${k}`)?.setData(v);
    });
    map.on('error', (e) => { if (e && e.error && !listo.current) onError?.(e.error.message || String(e.error)); });
    // Arrastre de tiradores de curva (ratón y dedo); el mapa no se desplaza mientras tanto.
    let drag = null, ignorarClickHasta = 0;
    const tirador = (pt) => (listo.current ? map.queryRenderedFeatures([[pt.x - 18, pt.y - 18], [pt.x + 18, pt.y + 18]], { layers: ['ru-tiradores'] })[0] : null);
    const inicio = (e) => {
      if (e.originalEvent?.touches && e.originalEvent.touches.length > 1) return;
      let f = tirador(e.point);
      let h = f ? { ...f.properties } : null;
      if (!f && listo.current) {
        // Trazado por vía existente: agarrarlo sirve para salirse de ella.
        const pt = e.point;
        const tr = map.queryRenderedFeatures([[pt.x - 10, pt.y - 10], [pt.x + 10, pt.y + 10]], { layers: ['ru-traza-ex', 'ru-traza'] }).find((x) => x.properties.salida);
        if (tr) h = { tipo: 'salida', i: tr.properties.i, J: [e.lngLat.lng, e.lngLat.lat] };
      }
      if (!h) return;
      e.preventDefault();
      map.dragPan.disable();
      map.touchZoomRotate?.disable();
      drag = { h, p0: e.point, movido: false };
      drag.t = setTimeout(() => {
        if (drag && !drag.movido) { cb.current.onLargo?.(drag.h); ignorarClickHasta = Date.now() + 400; acabar(); }
      }, 550);
    };
    const mover = (e) => {
      if (!drag) return;
      if (!drag.movido) {
        if (Math.hypot(e.point.x - drag.p0.x, e.point.y - drag.p0.y) < 6) return;
        drag.movido = true;
        clearTimeout(drag.t);
        drag.h = cb.current.onArrastre?.(drag.h, [e.lngLat.lng, e.lngLat.lat], 'inicio') || drag.h;
      }
      cb.current.onArrastre?.(drag.h, [e.lngLat.lng, e.lngLat.lat], 'mover');
    };
    const acabar = () => {
      if (!drag) return;
      clearTimeout(drag.t);
      if (drag.movido) { cb.current.onArrastre?.(drag.h, null, 'fin'); ignorarClickHasta = Date.now() + 300; }
      drag = null;
      map.dragPan.enable();
      map.touchZoomRotate?.enable();
    };
    map.on('mousedown', inicio); map.on('touchstart', inicio);
    map.on('mousemove', mover); map.on('touchmove', mover);
    map.on('mouseup', acabar); map.on('touchend', acabar); map.on('touchcancel', acabar);
    map.on('click', (e) => {
      if (Date.now() < ignorarClickHasta || tirador(e.point)) return; // un toque en un tirador no pone estación
      onTapRef.current?.(e, map);
    });
    map.on('moveend', () => setEn3D(map.getPitch() > 5));
    const parar = () => { girar.current = false; };
    map.on('mousedown', parar);
    map.on('touchstart', parar);
    let raf;
    let t0 = performance.now();
    const rotar = (t) => {
      const dt = (t - t0) / 1000; t0 = t;
      if (girar.current && !map.isMoving()) map.setBearing(map.getBearing() + dt * 3);
      raf = requestAnimationFrame(rotar);
    };
    raf = requestAnimationFrame(rotar);
    // El mapa se crea antes de que el contenedor tenga su tamaño final: reajustar siempre.
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(contenedor.current);
    map.once('load', () => map.resize());
    return () => { ro.disconnect(); cancelAnimationFrame(raf); map.remove(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cambio de ciudad en la pantalla inicial / entrada en partida.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (modo === 'inicio') {
      girar.current = true;
      map.jumpTo({ center: centro, zoom: 15.3, pitch: 60 });
    } else {
      girar.current = false;
      map.flyTo({ center: centro, zoom: zoomJuego, pitch: 0, bearing: 0, duration: 2200 }); // partida en planta (cenital)
    }
  }, [modo, centro[0], centro[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  // Datos de las capas.
  useEffect(() => {
    const map = mapRef.current;
    for (const [k, v] of Object.entries(capas)) {
      if (ultimo.current[k] === v) continue;
      ultimo.current[k] = v;
      if (listo.current) map.getSource(`ru-${k}`)?.setData(v);
    }
  }, [capas]);

  useEffect(() => {
    ultimo.current.trenes = trenes.trenes;
    ultimo.current.trenes3d = trenes.trenes3d;
    if (listo.current) {
      mapRef.current.getSource('ru-trenes')?.setData(trenes.trenes);
      mapRef.current.getSource('ru-trenes3d')?.setData(trenes.trenes3d);
    }
  }, [trenes]);

  useEffect(() => {
    const map = mapRef.current;
    const aplicar = () => {
      for (const id of ['ru-zonas', 'ru-zonas-borde', 'ru-zona-sel', 'ru-destinos', 'ru-destinos-pts', 'ru-destinos-nombres']) map.setLayoutProperty(id, 'visibility', demanda ? 'visible' : 'none');
    };
    if (listo.current) aplicar();
    else map?.once('load', aplicar);
  }, [demanda]);

  const alternarVista = () => {
    const map = mapRef.current;
    if (map.getPitch() > 5) map.easeTo({ pitch: 0, bearing: 0, duration: 700 });
    else map.easeTo({ pitch: 55, duration: 700 });
  };

  return (
    <>
      <div ref={contenedor} className="mapa" />
      {modo === 'juego' && (
        <button className="btn3d" onClick={alternarVista} aria-label={en3D ? 'Vista en planta' : 'Vista 3D'}>{en3D ? '2D' : '3D'}</button>
      )}
    </>
  );
}
