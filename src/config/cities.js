// Ciudades jugables. Las españolas pueden usar datos reales MITMA
// (npm run datos -- <id>); el resto usa el modelo estimado.
// mitma.provincia: prefijo INE de las zonas a incluir; radioKm: recorte alrededor del centro.

export const CIUDADES = [
  {
    id: 'madrid', nombre: 'Madrid', pais: 'España',
    centro: [-3.7038, 40.4168], zoomJuego: 10.6,
    mitma: { provincia: '28', radioKm: 45 },
  },
  {
    id: 'barcelona', nombre: 'Barcelona', pais: 'España',
    centro: [2.1734, 41.3851], zoomJuego: 10.8,
    mitma: { provincia: '08', radioKm: 40 },
  },
  {
    id: 'valencia', nombre: 'Valencia', pais: 'España',
    centro: [-0.3763, 39.4699], zoomJuego: 11,
    mitma: { provincia: '46', radioKm: 30 },
  },
  {
    id: 'sevilla', nombre: 'Sevilla', pais: 'España',
    centro: [-5.9845, 37.3891], zoomJuego: 11,
    mitma: { provincia: '41', radioKm: 30 },
  },
  {
    id: 'bilbao', nombre: 'Bilbao', pais: 'España',
    centro: [-2.9350, 43.2630], zoomJuego: 11,
    mitma: { provincia: '48', radioKm: 30 },
  },
  {
    id: 'zaragoza', nombre: 'Zaragoza', pais: 'España',
    centro: [-0.8891, 41.6488], zoomJuego: 11.2,
    mitma: { provincia: '50', radioKm: 25 },
  },
  { id: 'paris', nombre: 'París', pais: 'Francia', centro: [2.3522, 48.8566], zoomJuego: 10.8 },
  { id: 'londres', nombre: 'Londres', pais: 'Reino Unido', centro: [-0.1276, 51.5072], zoomJuego: 10.5 },
  { id: 'nueva-york', nombre: 'Nueva York', pais: 'EE. UU.', centro: [-73.9857, 40.7484], zoomJuego: 10.6 },
  { id: 'tokio', nombre: 'Tokio', pais: 'Japón', centro: [139.7671, 35.6812], zoomJuego: 10.4 },
];

export function ciudadPorId(id) {
  return CIUDADES.find((c) => c.id === id);
}
