import type { RadioStation } from '../types/radio';

/**
 * Catálogo local curado de emisoras HTTPS verificadas que aún no figuran
 * (o tienen streams desactualizados) en Radio Browser.
 * Regla de privacidad: solo streams HTTPS válidos, sin favicons externos.
 *
 * Plantilla lista para agregar futuras emisoras verificadas o respaldos alternativos:
 * {
 *   id: 'curated-<pais>-<slug>',
 *   name: 'Nombre Emisora - 00.0 FM',
 *   streamUrl: 'https://servidor-principal.ejemplo/stream',
 *   fallbackStreamUrl: 'https://servidor-respaldo.ejemplo/stream', // Opcional: solo HTTPS válido
 *   country: 'Colombia',
 *   countryCode: 'CO',
 *   state: 'Medellín',
 *   tags: ['fm', 'noticias', 'musica'],
 *   codec: 'AAC+',
 *   bitrate: 64,
 *   clicks: 10000,
 *   votes: 100,
 *   language: 'spanish',
 *   isHls: false,
 * }
 */
export const CURATED_STATIONS: RadioStation[] = [
  {
    id: 'curated-co-caracol-medellin',
    name: 'Caracol Radio Medellín - 90.3 FM / 750 AM',
    streamUrl: 'https://playerservices.streamtheworld.com/api/livestream-redirect/CR_MEDELLINAAC_SC',
    country: 'Colombia',
    countryCode: 'CO',
    state: 'Medellín',
    tags: [
      '90.3 fm',
      '750 am',
      'medellin',
      'antioquia',
      'caracol radio',
      'noticias',
      'deportes',
      'talk',
      'entretenimiento',
      'prisa radio',
    ],
    codec: 'AAC+',
    bitrate: 32,
    clicks: 50000,
    votes: 500,
    language: 'spanish',
    isHls: false,
  },
];
