# Transpoly

Juego de gestión de transporte público: diseña líneas de tren sobre el mapa real de la ciudad y haz que sean rentables para seguir construyendo.

## Arrancar

```
npm install
npm run dev
```

Pruebas de la lógica (sin navegador): `npm test`.

## Estructura

- `src/sim/` — lógica pura: red (estaciones, vías, líneas, costes), demanda (captación, reparto tren/coche, capacidad), trenes, red ferroviaria real (grafo y rutas por la vía).
- `src/config/` — economía y operación (precios, velocidades, tarifas) y ciudades.
- `src/data/ferrocarril.js` — vías y estaciones reales de la Comunidad de Madrid desde OpenStreetMap (Overpass), con caché de 30 días en el navegador.
- `src/data/` — datos de movilidad: reales en `public/data/<ciudad>/ciudad.json` si existen; si no, Madrid aproximado o ciudad genérica.
- `src/juego/` — paso del tiempo, guardado y conversión a GeoJSON.
- `src/components/` — mapa (MapLibre + OpenFreeMap, edificios 3D de OSM) y paneles.

## Datos reales (pendiente)

Script para descargar las matrices origen-destino del MITMA por distrito y hora y generar `public/data/<ciudad>/ciudad.json` + `meta.json`.
