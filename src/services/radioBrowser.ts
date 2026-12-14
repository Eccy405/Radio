import { CURATED_STATIONS } from '../data/curatedStations';
import type {
  RadioStation,
  RawRadioBrowserStation,
  RegionOption,
  RegionScope,
  SpecificCountryCode,
  StationSearchFilters,
} from '../types/radio';
import { normalizeSearchText, rankStationsByQuery } from '../utils/stationSearch';

export const RADIO_BROWSER_NODES = [
  'https://de1.api.radio-browser.info/json',
  'https://at1.api.radio-browser.info/json',
  'https://nl1.api.radio-browser.info/json',
] as const;

const REQUEST_TIMEOUT_MS = 6500;
export const STATIONS_PAGE_SIZE = 60;
export const COUNTRY_CATALOG_LIMIT = 300;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutos
const PERSISTENT_CATALOG_PREFIX = 'bdfm_catalog_v1_';

export function getPageSizeForScope(scope: RegionScope): number {
  return scope === 'GLOBAL' ? STATIONS_PAGE_SIZE : COUNTRY_CATALOG_LIMIT;
}

let preferredNodeIndex = 0;

interface SearchCacheEntry {
  expiresAt: number;
  result: SearchStationsResult;
}

interface CountryCatalogEntry {
  expiresAt: number;
  stations: RadioStation[];
  activeNode: string;
  hasMore: boolean;
}

interface PersistentCatalogPayload {
  updatedAt: number;
  activeNode: string;
  hasMore: boolean;
  stations: RadioStation[];
}

export interface CachedStationsSnapshot {
  stations: RadioStation[];
  activeNode: string;
  hasMore: boolean;
  isStale: boolean;
}

const searchCache = new Map<string, SearchCacheEntry>();
const countryCatalogCache = new Map<string, CountryCatalogEntry>();

function getPersistentCatalogKey(scope: RegionScope): string {
  return `${PERSISTENT_CATALOG_PREFIX}${scope}`;
}

function compactStationForStorage(station: RadioStation): RadioStation {
  return {
    id: station.id,
    name: station.name,
    streamUrl: station.streamUrl,
    ...(station.fallbackStreamUrl && isValidSecureStreamUrl(station.fallbackStreamUrl)
      ? { fallbackStreamUrl: station.fallbackStreamUrl }
      : {}),
    country: station.country,
    countryCode: station.countryCode,
    state: station.state,
    tags: station.tags.slice(0, 6),
    codec: station.codec,
    bitrate: station.bitrate,
    clicks: station.clicks,
    votes: station.votes,
    language: station.language,
    ...(station.isHls ? { isHls: true } : {}),
    ...(station.isCustom ? { isCustom: true } : {}),
  };
}

function readPersistentCatalog(
  scope: RegionScope
): (PersistentCatalogPayload & { isStale: boolean }) | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getPersistentCatalogKey(scope));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistentCatalogPayload> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      typeof parsed.updatedAt !== 'number' ||
      !Number.isFinite(parsed.updatedAt) ||
      !Array.isArray(parsed.stations)
    ) {
      return null;
    }

    const validRemote: RadioStation[] = [];
    for (const item of parsed.stations) {
      if (!item || typeof item !== 'object') continue;
      if (
        typeof item.id !== 'string' ||
        !item.id ||
        typeof item.name !== 'string' ||
        !item.name ||
        !isValidSecureStreamUrl(item.streamUrl)
      ) {
        continue;
      }
      validRemote.push({
        id: item.id,
        name: item.name,
        streamUrl: item.streamUrl.trim(),
        ...(typeof item.fallbackStreamUrl === 'string' &&
        isValidSecureStreamUrl(item.fallbackStreamUrl)
          ? { fallbackStreamUrl: item.fallbackStreamUrl.trim() }
          : {}),
        country: typeof item.country === 'string' ? item.country : '',
        countryCode: typeof item.countryCode === 'string' ? item.countryCode : '',
        state: typeof item.state === 'string' ? item.state : '',
        tags: Array.isArray(item.tags)
          ? item.tags.filter((t): t is string => typeof t === 'string').slice(0, 6)
          : [],
        codec: typeof item.codec === 'string' ? item.codec : '',
        bitrate: typeof item.bitrate === 'number' && Number.isFinite(item.bitrate) ? item.bitrate : 0,
        clicks: typeof item.clicks === 'number' && Number.isFinite(item.clicks) ? item.clicks : 0,
        votes: typeof item.votes === 'number' && Number.isFinite(item.votes) ? item.votes : 0,
        language: typeof item.language === 'string' ? item.language : '',
        ...(item.isHls === true || isHlsStreamUrl(item.streamUrl) ? { isHls: true } : {}),
        ...(item.isCustom === true ? { isCustom: true } : {}),
      });
    }

    const curated = getCuratedStationsForScope(scope);
    const merged = deduplicateStations([...curated, ...validRemote]);
    if (merged.length === 0) return null;

    return {
      updatedAt: parsed.updatedAt,
      activeNode: typeof parsed.activeNode === 'string' ? parsed.activeNode : '',
      hasMore: parsed.hasMore === true,
      stations: merged,
      isStale: Date.now() - parsed.updatedAt > CACHE_TTL_MS,
    };
  } catch {
    return null;
  }
}

function writePersistentCatalog(
  scope: RegionScope,
  stations: RadioStation[],
  activeNode: string,
  hasMore: boolean
): void {
  if (typeof window === 'undefined') return;
  const key = getPersistentCatalogKey(scope);
  const compact = stations.slice(0, COUNTRY_CATALOG_LIMIT).map(compactStationForStorage);
  const payload: PersistentCatalogPayload = {
    updatedAt: Date.now(),
    activeNode,
    hasMore,
    stations: compact,
  };

  try {
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Protección contra QuotaExceededError: intentar guardar un subconjunto más compacto
    try {
      const reducedPayload: PersistentCatalogPayload = {
        ...payload,
        stations: compact.slice(0, 120),
      };
      window.localStorage.setItem(key, JSON.stringify(reducedPayload));
    } catch {
      // Ignorar si el almacenamiento local está lleno o bloqueado
    }
  }
}

function buildCacheKey(filters: StationSearchFilters): string {
  return [
    filters.scope,
    normalizeSearchText(filters.query),
    normalizeText(filters.region),
    normalizeText(filters.tag),
    String(Math.max(0, filters.offset ?? 0)),
  ].join('|');
}

export function clearStationsCache(): void {
  searchCache.clear();
  countryCatalogCache.clear();
}

/**
 * Calcula cuántas coincidencias existen para una búsqueda en todo el catálogo ya cacheado
 * del país activo (sin filtros de región ni género).
 */
export function countCountryWideMatches(scope: RegionScope, query: string): number {
  if (scope === 'GLOBAL' || !query.trim()) return 0;
  const cached = countryCatalogCache.get(`${scope}|0`);
  if (cached && cached.expiresAt > Date.now()) {
    return rankStationsByQuery(cached.stations, query).length;
  }
  const persistent = readPersistentCatalog(scope);
  if (!persistent) return 0;
  return rankStationsByQuery(persistent.stations, query).length;
}

/**
 * Devuelve instantáneamente una vista filtrada del catálogo en caché (memoria o localStorage)
 * fusionada con CURATED_STATIONS para render inmediato stale-while-revalidate.
 */
export function getCachedStationsSnapshot(
  filters: StationSearchFilters
): CachedStationsSnapshot | null {
  const offset = Math.max(0, filters.offset ?? 0);
  if (offset !== 0) return null;

  const { scope, query, region, tag } = filters;
  const trimmedQuery = query.trim();
  const now = Date.now();

  let baseStations: RadioStation[] | null = null;
  let activeNode = '';
  let hasMore = false;
  let isStale = false;

  if (scope !== 'GLOBAL') {
    const mem = countryCatalogCache.get(`${scope}|0`);
    if (mem) {
      baseStations = mem.stations;
      activeNode = mem.activeNode;
      hasMore = mem.hasMore;
      isStale = mem.expiresAt <= now;
    }
  }

  if (!baseStations) {
    const persistent = readPersistentCatalog(scope);
    if (!persistent) return null;
    baseStations = persistent.stations;
    activeNode = persistent.activeNode;
    hasMore = persistent.hasMore;
    isStale = persistent.isStale;

    if (scope !== 'GLOBAL' && !persistent.isStale) {
      countryCatalogCache.set(`${scope}|0`, {
        expiresAt: persistent.updatedAt + CACHE_TTL_MS,
        stations: persistent.stations,
        activeNode: persistent.activeNode,
        hasMore: persistent.hasMore,
      });
    }
  }

  const filtered = rankStationsByQuery(
    baseStations
      .filter((station) => matchesRegion(station, region, scope))
      .filter((station) => matchesTag(station, tag)),
    trimmedQuery
  );

  return {
    stations: filtered,
    activeNode,
    hasMore,
    isStale,
  };
}

/**
 * Normaliza texto para búsquedas insensibles a tildes y mayúsculas.
 */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Sanitiza metadatos como texto plano seguro (sin caracteres de control ni espacios redundantes).
 */
export function sanitizePlainText(value: unknown, maxLength = 120): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Detecta si una URL apunta a un manifiesto HLS (.m3u8).
 */
export function isHlsStreamUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.pathname.toLowerCase().endsWith('.m3u8');
  } catch {
    return url.trim().toLowerCase().split(/[?#]/)[0].endsWith('.m3u8');
  }
}

/**
 * Valida estrictamente que la URL del stream sea HTTPS y no apunte a listas .m3u o .pls.
 * Permite manifiestos HLS (.m3u8) soportados vía hls.js o nativamente.
 */
export function isValidSecureStreamUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('https://')) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const pathname = parsed.pathname.toLowerCase();
    if (pathname.endsWith('.m3u') || pathname.endsWith('.pls')) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Sanitiza y transforma una emisora cruda de Radio Browser en un objeto seguro.
 * Descarta streams no HTTPS, con errores SSL, listas .m3u/.pls, caídos o con códec
 * vacío/UNKNOWN que no sean HLS válidos.
 * Ignora por completo `favicon` para evitar peticiones a terceros.
 */
export function sanitizeStation(raw: RawRadioBrowserStation): RadioStation | null {
  if (!raw || typeof raw !== 'object') return null;

  if (raw.ssl_error !== 0) return null;
  if (raw.lastcheckok !== 1) return null;
  if (!isValidSecureStreamUrl(raw.url_resolved)) return null;

  const streamUrl = raw.url_resolved.trim();
  const isHls =
    raw.hls === 1 || raw.hls === '1' || raw.hls === true || isHlsStreamUrl(streamUrl);

  const rawCodec = sanitizePlainText(raw.codec, 16).toUpperCase();
  const isUnknownCodec = !rawCodec || rawCodec === 'UNKNOWN';

  // Descartar flujos con códec vacío o UNKNOWN que no sean HLS válidos
  if (isUnknownCodec && !isHls) return null;

  const id = sanitizePlainText(raw.stationuuid, 64);
  const name = sanitizePlainText(raw.name, 90);
  if (!id || !name) return null;

  const rawTags = sanitizePlainText(raw.tags, 240);
  const tags = Array.from(
    new Set(
      rawTags
        .split(',')
        .map((t) => sanitizePlainText(t, 28).toLowerCase())
        .filter(Boolean)
    )
  ).slice(0, 6);

  const bitrate =
    typeof raw.bitrate === 'number' && Number.isFinite(raw.bitrate) && raw.bitrate > 0
      ? Math.round(raw.bitrate)
      : 0;

  const clicks =
    typeof raw.clickcount === 'number' && Number.isFinite(raw.clickcount) && raw.clickcount >= 0
      ? Math.round(raw.clickcount)
      : 0;

  const votes =
    typeof raw.votes === 'number' && Number.isFinite(raw.votes) && raw.votes >= 0
      ? Math.round(raw.votes)
      : 0;

  return {
    id,
    name,
    streamUrl,
    country: sanitizePlainText(raw.country, 60),
    countryCode: sanitizePlainText(raw.countrycode, 4).toUpperCase(),
    state: sanitizePlainText(raw.state, 60),
    tags,
    codec: isUnknownCodec ? 'HLS' : rawCodec,
    bitrate,
    clicks,
    votes,
    language: sanitizePlainText(raw.language, 40),
    ...(isHls ? { isHls: true } : {}),
  };
}

function buildSearchParams(
  extra: Record<string, string | undefined>,
  limit = STATIONS_PAGE_SIZE
): URLSearchParams {
  const params = new URLSearchParams({
    lastcheckok: '1',
    hidebroken: 'true',
    order: 'clickcount',
    reverse: 'true',
    limit: String(limit),
  });

  for (const [key, value] of Object.entries(extra)) {
    if (value && value.trim().length > 0) {
      params.set(key, value.trim());
    }
  }

  return params;
}

async function fetchFromRadioBrowser<T>(
  endpoint: string,
  params: URLSearchParams,
  externalSignal?: AbortSignal
): Promise<{ data: T; node: string }> {
  const totalNodes = RADIO_BROWSER_NODES.length;
  let lastError: Error = new Error('No se pudo conectar con los nodos de Radio Browser.');

  for (let attempt = 0; attempt < totalNodes; attempt++) {
    const nodeIdx = (preferredNodeIndex + attempt) % totalNodes;
    const baseUrl = RADIO_BROWSER_NODES[nodeIdx];
    const url = `${baseUrl}${endpoint}?${params.toString()}`;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} desde ${baseUrl}`);
      }

      const data = (await response.json()) as T;
      preferredNodeIndex = nodeIdx;
      return { data, node: baseUrl };
    } catch (err) {
      if (externalSignal?.aborted) {
        throw new DOMException('Solicitud cancelada', 'AbortError');
      }
      lastError = err instanceof Error ? err : new Error(String(err));
    } finally {
      window.clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  throw lastError;
}

const TAG_SYNONYMS: Record<string, string[]> = {
  salsa: ['salsa', 'tropical', 'latin', 'latino'],
  rock: ['rock', 'classic rock', 'indie', 'alternative', 'metal'],
  electronica: ['electronic', 'electronica', 'edm', 'house', 'techno', 'dance', 'trance'],
  noticias: ['news', 'noticias', 'talk', 'information', 'radio hablada'],
  programas: [
    'talk',
    'entretenimiento',
    'entertainment',
    'entrevistas',
    'humor',
    'comedy',
    'cultura',
    'debate',
  ],
  podcasts: [
    'podcast',
    'podcasts',
    'spoken word',
    'mystery',
    'paranormal',
    'storytelling',
    'misterio',
    'tertulia',
  ],
  lofi: ['lofi', 'lo-fi', 'chill', 'chillout', 'ambient', 'study'],
  pop: ['pop', 'top 40', 'hits', 'latin pop'],
  jazz: ['jazz', 'smooth jazz', 'blues', 'soul'],
  reggaeton: ['reggaeton', 'urbano', 'urban', 'perreo', 'latin'],
};

const MULTI_API_TAGS: Record<string, readonly string[]> = {
  programas: ['talk', 'entretenimiento', 'entertainment', 'entrevistas', 'humor', 'cultura'],
  podcasts: ['podcast', 'podcasts', 'spoken word', 'paranormal'],
};

export const COUNTRY_REGIONS: Record<SpecificCountryCode, readonly RegionOption[]> = {
  CO: [
    {
      label: 'Medellín',
      value: 'Medellín',
      aliases: ['medellin', 'antioquia', 'paisa', 'envigado', 'bello', 'itagui'],
    },
    {
      label: 'Antioquia',
      value: 'Antioquia',
      aliases: ['antioquia', 'medellin', 'rionegro', 'envigado'],
    },
    {
      label: 'Bogotá',
      value: 'Bogotá',
      aliases: ['bogota', 'cundinamarca', 'capital', 'd.c.'],
    },
    {
      label: 'Cali',
      value: 'Cali',
      aliases: ['cali', 'valle del cauca', 'valle'],
    },
    {
      label: 'Barranquilla',
      value: 'Barranquilla',
      aliases: ['barranquilla', 'atlantico', 'caribe'],
    },
  ],
  ES: [
    { label: 'Madrid', value: 'Madrid', aliases: ['madrid', 'comunidad de madrid'] },
    { label: 'Barcelona', value: 'Barcelona', aliases: ['barcelona', 'cataluna', 'catalunya'] },
    { label: 'Valencia', value: 'Valencia', aliases: ['valencia', 'comunidad valenciana'] },
    { label: 'Sevilla', value: 'Sevilla', aliases: ['sevilla', 'seville'] },
    {
      label: 'Andalucía',
      value: 'Andalucía',
      aliases: ['andalucia', 'sevilla', 'malaga', 'granada', 'cordoba'],
    },
  ],
  MX: [
    {
      label: 'CDMX',
      value: 'CDMX',
      aliases: ['ciudad de mexico', 'cdmx', 'mexico city', 'distrito federal'],
    },
    { label: 'Guadalajara', value: 'Guadalajara', aliases: ['guadalajara', 'jalisco'] },
    { label: 'Monterrey', value: 'Monterrey', aliases: ['monterrey', 'nuevo leon'] },
    { label: 'Puebla', value: 'Puebla', aliases: ['puebla'] },
    { label: 'Tijuana', value: 'Tijuana', aliases: ['tijuana', 'baja california'] },
  ],
  AR: [
    { label: 'Buenos Aires', value: 'Buenos Aires', aliases: ['buenos aires', 'caba'] },
    { label: 'Córdoba', value: 'Córdoba', aliases: ['cordoba'] },
    { label: 'Rosario', value: 'Rosario', aliases: ['rosario', 'santa fe'] },
    { label: 'Mendoza', value: 'Mendoza', aliases: ['mendoza'] },
    { label: 'Mar del Plata', value: 'Mar del Plata', aliases: ['mar del plata'] },
  ],
  US: [
    { label: 'New York', value: 'New York', aliases: ['new york', 'nyc'] },
    { label: 'Los Angeles', value: 'Los Angeles', aliases: ['los angeles', 'california'] },
    { label: 'Miami', value: 'Miami', aliases: ['miami', 'florida'] },
    { label: 'Chicago', value: 'Chicago', aliases: ['chicago', 'illinois'] },
    { label: 'Texas', value: 'Texas', aliases: ['texas', 'houston', 'dallas', 'austin'] },
  ],
  JP: [
    { label: 'Tokyo', value: 'Tokyo', aliases: ['tokyo', 'tokio'] },
    { label: 'Osaka', value: 'Osaka', aliases: ['osaka'] },
    { label: 'Kanagawa', value: 'Kanagawa', aliases: ['kanagawa', 'yokohama'] },
    { label: 'Kyoto', value: 'Kyoto', aliases: ['kyoto', 'kioto'] },
    { label: 'Hokkaido', value: 'Hokkaido', aliases: ['hokkaido', 'sapporo'] },
  ],
};

function getRegionAliases(region: string, scope: RegionScope): readonly string[] {
  const normRegion = normalizeText(region);
  if (!normRegion) return [];

  if (scope !== 'GLOBAL') {
    const match = COUNTRY_REGIONS[scope].find(
      (opt) => normalizeText(opt.value) === normRegion || normalizeText(opt.label) === normRegion
    );
    if (match) return match.aliases.map(normalizeText);
  }

  for (const options of Object.values(COUNTRY_REGIONS)) {
    const match = options.find(
      (opt) => normalizeText(opt.value) === normRegion || normalizeText(opt.label) === normRegion
    );
    if (match) return match.aliases.map(normalizeText);
  }

  return [normRegion];
}

function matchesRegion(station: RadioStation, region: string, scope: RegionScope): boolean {
  const aliases = getRegionAliases(region, scope);
  if (aliases.length === 0) return true;

  const haystack = normalizeText(
    `${station.state} ${station.name} ${station.tags.join(' ')}`
  );

  return aliases.some((alias) => haystack.includes(alias));
}

function matchesTag(station: RadioStation, tag: string): boolean {
  const normTag = normalizeText(tag);
  if (!normTag) return true;

  const aliases = TAG_SYNONYMS[normTag] ?? [normTag];
  const haystack = normalizeText(`${station.tags.join(' ')} ${station.name}`);

  return aliases.some((alias) => haystack.includes(alias));
}

function normalizeStreamUrl(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

function getCuratedStationsForScope(scope: RegionScope): RadioStation[] {
  return CURATED_STATIONS.filter(
    (station) =>
      isValidSecureStreamUrl(station.streamUrl) &&
      (scope === 'GLOBAL' || station.countryCode.toUpperCase() === scope)
  );
}

function deduplicateStations(stations: RadioStation[]): RadioStation[] {
  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const result: RadioStation[] = [];

  for (const station of stations) {
    const normUrl = normalizeStreamUrl(station.streamUrl);
    if (seenIds.has(station.id) || seenUrls.has(normUrl)) continue;
    seenIds.add(station.id);
    seenUrls.add(normUrl);
    result.push(station);
  }

  return result;
}

export interface SearchStationsResult {
  stations: RadioStation[];
  activeNode: string;
  hasMore: boolean;
  fromCache: boolean;
}

async function fetchCountryCatalog(
  countryCode: SpecificCountryCode,
  offset: number,
  signal?: AbortSignal
): Promise<CountryCatalogEntry> {
  const catalogKey = `${countryCode}|${offset}`;
  const cached = countryCatalogCache.get(catalogKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }
  if (cached) {
    countryCatalogCache.delete(catalogKey);
  }

  const params = buildSearchParams(
    {
      countrycode: countryCode,
      offset: offset > 0 ? String(offset) : undefined,
    },
    COUNTRY_CATALOG_LIMIT
  );

  const { data, node } = await fetchFromRadioBrowser<RawRadioBrowserStation[]>(
    '/stations/search',
    params,
    signal
  );

  const rawList = Array.isArray(data) ? data : [];
  const remoteSanitized = rawList
    .map((item) => sanitizeStation(item))
    .filter((station): station is RadioStation => station !== null);
  const curated = offset === 0 ? getCuratedStationsForScope(countryCode) : [];
  const stations = deduplicateStations([...curated, ...remoteSanitized]);

  const entry: CountryCatalogEntry = {
    expiresAt: Date.now() + CACHE_TTL_MS,
    stations,
    activeNode: node,
    hasMore: rawList.length >= COUNTRY_CATALOG_LIMIT,
  };

  countryCatalogCache.set(catalogKey, entry);
  if (offset === 0) {
    writePersistentCatalog(countryCode, stations, node, entry.hasMore);
  }
  return entry;
}

/**
 * Consulta emisoras verificadas en Radio Browser con fallback automático entre nodos,
 * catálogo ampliado por país (limit=300), paginación por offset, caché en memoria (TTL 5 min),
 * búsqueda inteligente en cliente (fuzzy + frecuencias) y sanitización estricta.
 */
export async function searchStations(
  filters: StationSearchFilters,
  signal?: AbortSignal
): Promise<SearchStationsResult> {
  const offset = Math.max(0, filters.offset ?? 0);
  const cacheKey = buildCacheKey({ ...filters, offset });
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, fromCache: true };
  }
  if (cached) {
    searchCache.delete(cacheKey);
  }

  const { scope, query, region, tag } = filters;
  const trimmedQuery = query.trim();
  const normQuery = normalizeSearchText(trimmedQuery);
  const normTag = normalizeText(tag);
  const multiTags = !trimmedQuery && normTag ? MULTI_API_TAGS[normTag] : undefined;
  const apiTag = normTag ? (TAG_SYNONYMS[normTag]?.[0] ?? normTag) : undefined;
  const countrycode = scope === 'GLOBAL' ? undefined : scope;
  const offsetStr = offset > 0 ? String(offset) : undefined;

  let baseStations: RadioStation[] = [];
  let activeNode = '';
  let hasMore = false;

  // 1. Si hay un país específico seleccionado, priorizar el catálogo amplio cacheado (limit=300)
  if (scope !== 'GLOBAL') {
    const catalog = await fetchCountryCatalog(scope, offset, signal);
    baseStations = catalog.stations;
    activeNode = catalog.activeNode;
    hasMore = catalog.hasMore;

    const localMatches = rankStationsByQuery(
      baseStations
        .filter((station) => matchesRegion(station, region, scope))
        .filter((station) => matchesTag(station, tag)),
      trimmedQuery
    );

    // Si ya tenemos suficientes resultados locales o no hay filtro especial que requiera complemento remoto
    const needsRemoteSupplement =
      (Boolean(normQuery) && localMatches.length < 6) ||
      (Boolean(multiTags) && localMatches.length < 10) ||
      (Boolean(region.trim()) && localMatches.length < 8);

    if (!needsRemoteSupplement) {
      const result: SearchStationsResult = {
        stations: localMatches,
        activeNode,
        hasMore,
        fromCache: false,
      };
      searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, result });
      return result;
    }
  }

  // 2. Consultas remotas (modo GLOBAL o complemento cuando el catálogo de 300 tiene pocas coincidencias)
  const requests: Promise<{ data: RawRadioBrowserStation[]; node: string }>[] = [];

  if (multiTags && multiTags.length > 0) {
    for (const candidateTag of multiTags) {
      const multiParams = buildSearchParams({
        countrycode,
        tag: candidateTag,
        offset: offsetStr,
      });
      requests.push(
        fetchFromRadioBrowser<RawRadioBrowserStation[]>('/stations/search', multiParams, signal)
      );
    }
  } else if (scope === 'GLOBAL' || normQuery) {
    const baseParams = buildSearchParams({
      countrycode,
      name: normQuery || undefined,
      tag: !normQuery && apiTag ? apiTag : undefined,
      offset: offsetStr,
    });
    requests.push(
      fetchFromRadioBrowser<RawRadioBrowserStation[]>('/stations/search', baseParams, signal)
    );
  }

  if (region.trim() && scope !== 'GLOBAL') {
    const regionAliases = getRegionAliases(region, scope);
    const primaryQueryTerm = regionAliases[0] ?? region.trim();

    const regionNameParams = buildSearchParams({
      countrycode: scope,
      name: primaryQueryTerm,
      offset: offsetStr,
    });
    const regionStateParams = buildSearchParams({
      countrycode: scope,
      state: primaryQueryTerm,
      offset: offsetStr,
    });
    requests.push(
      fetchFromRadioBrowser<RawRadioBrowserStation[]>('/stations/search', regionNameParams, signal),
      fetchFromRadioBrowser<RawRadioBrowserStation[]>('/stations/search', regionStateParams, signal)
    );
  }

  if (normQuery && !apiTag) {
    const tagQueryParams = buildSearchParams({
      countrycode,
      tag: normQuery,
      offset: offsetStr,
    });
    requests.push(
      fetchFromRadioBrowser<RawRadioBrowserStation[]>('/stations/search', tagQueryParams, signal)
    );
  }

  let remoteStations: RadioStation[] = [];
  if (requests.length > 0) {
    const settled = await Promise.allSettled(requests);
    const fulfilled = settled.filter(
      (item): item is PromiseFulfilledResult<{ data: RawRadioBrowserStation[]; node: string }> =>
        item.status === 'fulfilled'
    );

    if (fulfilled.length === 0 && baseStations.length === 0) {
      const firstRejected = settled.find(
        (item): item is PromiseRejectedResult => item.status === 'rejected'
      );
      throw firstRejected?.reason ?? new Error('No se pudieron cargar emisoras.');
    }

    if (fulfilled.length > 0) {
      if (!activeNode) activeNode = fulfilled[0].value.node;
      if (scope === 'GLOBAL') {
        hasMore = fulfilled.some(
          (res) => Array.isArray(res.value.data) && res.value.data.length >= STATIONS_PAGE_SIZE
        );
      }
      const rawCombined = fulfilled.flatMap((res) =>
        Array.isArray(res.value.data) ? res.value.data : []
      );
      remoteStations = rawCombined
        .map((item) => sanitizeStation(item))
        .filter((station): station is RadioStation => station !== null);
    }
  }

  const globalCurated =
    scope === 'GLOBAL' && offset === 0 ? getCuratedStationsForScope('GLOBAL') : [];
  const combined = deduplicateStations([...globalCurated, ...baseStations, ...remoteStations]);

  const filtered = rankStationsByQuery(
    combined
      .filter((station) => matchesRegion(station, region, scope))
      .filter((station) => matchesTag(station, tag)),
    trimmedQuery
  );

  const result: SearchStationsResult = {
    stations: filtered,
    activeNode,
    hasMore,
    fromCache: false,
  };

  searchCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    result,
  });

  if (scope === 'GLOBAL' && offset === 0 && !trimmedQuery && !region && !tag) {
    writePersistentCatalog('GLOBAL', combined, activeNode, hasMore);
  }

  return result;
}
