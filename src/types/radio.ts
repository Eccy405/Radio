export interface RawRadioBrowserStation {
  stationuuid?: unknown;
  name?: unknown;
  url_resolved?: unknown;
  country?: unknown;
  countrycode?: unknown;
  state?: unknown;
  tags?: unknown;
  codec?: unknown;
  bitrate?: unknown;
  clickcount?: unknown;
  votes?: unknown;
  language?: unknown;
  lastcheckok?: unknown;
  ssl_error?: unknown;
  hls?: unknown;
  // favicon se ignora intencionalmente por privacidad (cero peticiones a terceros)
}

export interface RadioStation {
  id: string;
  name: string;
  streamUrl: string;
  fallbackStreamUrl?: string;
  country: string;
  countryCode: string;
  state: string;
  tags: string[];
  codec: string;
  bitrate: number;
  clicks: number;
  votes: number;
  language: string;
  isHls?: boolean;
  isCustom?: boolean;
}

export type QuickDialSlots = [
  RadioStation | null,
  RadioStation | null,
  RadioStation | null,
  RadioStation | null,
  RadioStation | null,
];

export type RegionScope = 'GLOBAL' | 'CO' | 'ES' | 'MX' | 'AR' | 'US' | 'JP';

export type SpecificCountryCode = Exclude<RegionScope, 'GLOBAL'>;

export interface RegionOption {
  label: string;
  value: string;
  aliases: readonly string[];
}

export interface GenreOption {
  label: string;
  value: string;
}

export type SleepTimerMinutes = 0 | 15 | 30 | 60;

export interface StationSearchFilters {
  scope: RegionScope;
  query: string;
  region: string;
  tag: string;
  offset?: number;
}

export type PlaybackStatus = 'idle' | 'connecting' | 'playing' | 'paused' | 'error';

export type VisualizerMode = 'idle' | 'realtime' | 'reactive';

export interface FavoritesBackupPayload {
  app: 'black-dragon-fm';
  version: 1;
  exportedAt: string;
  favorites: RadioStation[];
  quickDial?: (RadioStation | null)[];
}
