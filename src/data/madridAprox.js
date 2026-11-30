// Madrid aproximado para la vista previa: 21 distritos + municipios del área
// metropolitana con población redondeada del padrón y empleo estimado.
// Coordenadas aproximadas (centro de la zona habitada). Se sustituye por MITMA.
import { gravedad } from './sintetico.js';

// [nombre, lon, lat, población (miles), área habitada km², empleo (miles)]
const ZONAS = [
  ['Centro', -3.7070, 40.4155, 140, 5.2, 160],
  ['Arganzuela', -3.6990, 40.3980, 155, 6.5, 60],
  ['Retiro', -3.6760, 40.4110, 118, 5.4, 70],
  ['Salamanca', -3.6760, 40.4300, 145, 5.4, 180],
  ['Chamartín', -3.6770, 40.4590, 145, 9.2, 170],
  ['Tetuán', -3.7010, 40.4600, 160, 5.4, 90],
  ['Chamberí', -3.7040, 40.4360, 137, 4.7, 120],
  ['Fuencarral-El Pardo', -3.7100, 40.4950, 250, 30, 110],
  ['Moncloa-Aravaca', -3.7450, 40.4400, 120, 20, 120],
  ['Latina', -3.7500, 40.3950, 240, 18, 40],
  ['Carabanchel', -3.7350, 40.3800, 260, 14, 45],
  ['Usera', -3.7080, 40.3820, 140, 7.8, 30],
  ['Puente de Vallecas', -3.6600, 40.3900, 240, 15, 45],
  ['Moratalaz', -3.6450, 40.4070, 93, 6.1, 25],
  ['Ciudad Lineal', -3.6500, 40.4450, 220, 11.4, 60],
  ['Hortaleza', -3.6400, 40.4750, 195, 22, 90],
  ['Villaverde', -3.7000, 40.3500, 155, 16, 40],
  ['Villa de Vallecas', -3.6200, 40.3700, 115, 18, 35],
  ['Vicálvaro', -3.6000, 40.4000, 75, 12, 20],
  ['San Blas-Canillejas', -3.6100, 40.4300, 160, 18, 60],
  ['Barajas', -3.5800, 40.4730, 50, 12, 70],
  ['Móstoles', -3.8640, 40.3230, 210, 20, 70],
  ['Alcalá de Henares', -3.3640, 40.4820, 197, 25, 70],
  ['Fuenlabrada', -3.7940, 40.2840, 192, 15, 65],
  ['Leganés', -3.7640, 40.3280, 190, 15, 60],
  ['Getafe', -3.7320, 40.3050, 185, 20, 90],
  ['Alcorcón', -3.8240, 40.3450, 172, 12, 50],
  ['Torrejón de Ardoz', -3.4800, 40.4590, 135, 14, 50],
  ['Parla', -3.7670, 40.2380, 132, 10, 30],
  ['Alcobendas', -3.6410, 40.5370, 118, 15, 95],
  ['Rivas-Vaciamadrid', -3.5200, 40.3530, 97, 15, 30],
  ['Las Rozas', -3.8740, 40.4920, 96, 25, 50],
  ['San Sebastián de los Reyes', -3.6260, 40.5470, 92, 15, 45],
  ['Pozuelo de Alarcón', -3.8120, 40.4350, 87, 20, 55],
  ['Coslada', -3.5610, 40.4240, 81, 8, 40],
  ['Valdemoro', -3.6740, 40.1900, 80, 12, 25],
  ['Majadahonda', -3.8720, 40.4730, 72, 12, 35],
  ['Collado Villalba', -4.0050, 40.6350, 64, 12, 25],
  ['Aranjuez', -3.6020, 40.0320, 60, 15, 25],
  ['Boadilla del Monte', -3.8780, 40.4050, 60, 15, 25],
  ['Arganda del Rey', -3.4380, 40.3000, 57, 12, 30],
  ['Pinto', -3.6990, 40.2420, 54, 10, 25],
  ['Colmenar Viejo', -3.7650, 40.6590, 52, 12, 18],
  ['Tres Cantos', -3.7110, 40.6010, 50, 10, 35],
  ['San Fernando de Henares', -3.5350, 40.4240, 40, 8, 25],
  ['Villaviciosa de Odón', -3.9000, 40.3580, 28, 10, 8],
  ['Navalcarnero', -4.0130, 40.2890, 30, 10, 9],
  ['Galapagar', -4.0040, 40.5780, 35, 15, 9],
  ['Torrelodones', -3.9270, 40.5760, 24, 10, 7],
  ['Mejorada del Campo', -3.4860, 40.3950, 23, 6, 8],
  ['Ciempozuelos', -3.6200, 40.1590, 24, 8, 7],
  ['Humanes de Madrid', -3.8280, 40.2510, 20, 6, 9],
  ['Paracuellos de Jarama', -3.5290, 40.5050, 26, 8, 6],
  ['Algete', -3.4970, 40.5970, 21, 8, 8],
  ['Villanueva de la Cañada', -4.0040, 40.4470, 22, 8, 8],
  ['San Martín de la Vega', -3.5700, 40.2090, 19, 8, 6],
];

// Trazado simplificado del Manzanares (decorativo).
export const RIO_MANZANARES = [
  [-3.7900, 40.5600], [-3.7700, 40.5200], [-3.7450, 40.4700], [-3.7300, 40.4400],
  [-3.7210, 40.4130], [-3.7120, 40.3950], [-3.6980, 40.3760], [-3.6800, 40.3500],
  [-3.6600, 40.3250], [-3.6300, 40.2900], [-3.5950, 40.2450], [-3.5700, 40.2000],
];

export function ciudadMadridAprox() {
  const zonas = ZONAS.map(([nombre, lon, lat, pob, area, emp], i) => ({
    id: `M${i}`, nombre, c: [lon, lat], area, pob: pob * 1000, emp: emp * 1000,
  }));
  const od = gravedad(zonas, { viajesPorHab: 2.5, gamma: 0.1, autoAtraccion: 1.5 });
  return {
    version: 1, real: false,
    fuente: 'Madrid aproximado (padrón redondeado + modelo gravitatorio)',
    zonas: zonas.map(({ emp, ...z }) => ({ ...z, emp })),
    od,
  };
}
