// Parámetros económicos y operativos. Órdenes de magnitud de Cercanías/ferrocarril
// metropolitano en España; ajustables desde aquí sin tocar la lógica.

export const ECONOMIA = {
  dineroInicial: 300e6,

  // Construcción (€)
  estacion: 8e6,
  estacionExistente: 2e6, // adaptar una estación real (andenes, venta, accesos)
  estacionSubterranea: 35e6, // cajón bajo la ciudad, accesos y ventilación
  via: {
    superficie: { nombre: 'Superficie', eurKm: 10e6 },
    viaducto: { nombre: 'Viaducto', eurKm: 25e6 },
    tunel: { nombre: 'Túnel', eurKm: 60e6 },
    existente: { nombre: 'Vía existente', eurKm: 1e6, soloAuto: true }, // adaptación de vía real
  },
  canonTrenKm: 3, // €/tren-km por circular por vía existente (canon al administrador)
  tren: 6.5e6, // unidad tipo Civia
  ventaTrenFactor: 0.5,

  // Explotación
  costeTrenKm: 12, // €/tren-km (energía, personal, mantenimiento del material)
  mantenimientoViaKmDia: 300, // €/km/día
  costeEstacionDia: 1400, // €/estación/día
  costeEstacionSubDia: 3500, // estación subterránea: ventilación, bombeo, escaleras, iluminación (estimación)

  // Tarifa
  tarifaBase: 1.7,
  tarifaKm: 0.07,
  tarifaMax: 5.5,
  factorIngreso: 0.6, // ingreso medio real por viaje (abonos, descuentos)
};

export const OPERACION = {
  capacidadTren: 900, // plazas (sentados + de pie)
  velMaxKmh: 100, // velocidad de proyecto de la vía nueva
  velTrenKmh: 120, // máxima del tren (tipo Civia)
  velViaSinDatoKmh: 80, // vía existente sin maxspeed en OSM
  penalAcelMin: 1.0, // pérdida por aceleración/frenado en cada tramo
  paradaMin: 0.5,
  retornoMin: 6, // tiempo de vuelta en cabecera
  horaInicio: 6, // servicio de 6:00 a 24:00
  horaFin: 24,
  esperaMaxMin: 12, // con frecuencias bajas la gente consulta horarios
  transbordoMin: 4,
  trenesIniciales: 2,
  distMinEstacionesM: 600,
};

export const DEMANDA = {
  radioAndandoKm: 0.9,
  accesoAndandoMin: 8,
  radioAlimentacionKm: 4,
  accesoAlimentacionMin: 18,
  distMinViajeKm: 1.5, // por debajo domina ir andando
  // Coche
  factorRutaCoche: 1.35,
  velUrbanaKmh: { valle: 30, punta: 20 },
  velInterurbanaKmh: { valle: 75, punta: 50 },
  aparcarMin: 6,
  horasPunta: [7, 8, 9, 18, 19, 20],
  // Reparto modal (logit binomial)
  beta: 0.07, // por minuto de diferencia
  penalTransporte: 0.3,
  cuotaMax: 0.8, // usuarios cautivos del coche
  // Factor por día de la semana (0 = domingo)
  factorDia: [0.5, 1, 1, 1, 1, 1, 0.62],
};
