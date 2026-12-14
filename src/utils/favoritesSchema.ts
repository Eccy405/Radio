import {
  isHlsStreamUrl,
  isValidSecureStreamUrl,
  sanitizePlainText,
} from '../services/radioBrowser';
import type { FavoritesBackupPayload, QuickDialSlots, RadioStation } from '../types/radio';

export const EMPTY_QUICK_DIAL: QuickDialSlots = [null, null, null, null, null];

export type ImportResult =
  | {
      valid: true;
      stations: RadioStation[];
      quickDial?: QuickDialSlots;
      skippedCount: number;
    }
  | { valid: false; error: string };

function validateStationRecord(record: unknown): RadioStation | null {
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const obj = record as Record<string, unknown>;

  const id = sanitizePlainText(obj.id, 64);
  const name = sanitizePlainText(obj.name, 100);
  const streamUrl = typeof obj.streamUrl === 'string' ? obj.streamUrl.trim() : '';

  if (!id || !name || !isValidSecureStreamUrl(streamUrl)) return null;

  const rawTags = Array.isArray(obj.tags) ? obj.tags : [];
  const tags: string[] = [];
  for (const tag of rawTags) {
    const clean = sanitizePlainText(tag, 32).toLowerCase();
    if (clean && !tags.includes(clean)) tags.push(clean);
    if (tags.length >= 6) break;
  }

  const fallbackStreamUrl =
    typeof obj.fallbackStreamUrl === 'string' && isValidSecureStreamUrl(obj.fallbackStreamUrl)
      ? obj.fallbackStreamUrl.trim()
      : undefined;

  return {
    id,
    name,
    streamUrl,
    ...(fallbackStreamUrl ? { fallbackStreamUrl } : {}),
    country: sanitizePlainText(obj.country, 64),
    countryCode: sanitizePlainText(obj.countryCode, 4).toUpperCase(),
    state: sanitizePlainText(obj.state, 64),
    tags,
    codec: sanitizePlainText(obj.codec, 16).toUpperCase(),
    bitrate: typeof obj.bitrate === 'number' && Number.isFinite(obj.bitrate) ? Math.max(0, Math.round(obj.bitrate)) : 0,
    clicks: typeof obj.clicks === 'number' && Number.isFinite(obj.clicks) ? Math.max(0, Math.round(obj.clicks)) : 0,
    votes: typeof obj.votes === 'number' && Number.isFinite(obj.votes) ? Math.max(0, Math.round(obj.votes)) : 0,
    language: sanitizePlainText(obj.language, 48),
    ...(obj.isHls === true || isHlsStreamUrl(streamUrl) ? { isHls: true } : {}),
    ...(obj.isCustom === true || id.startsWith('custom-') ? { isCustom: true } : {}),
  };
}

export type CustomStationResult =
  | { valid: true; station: RadioStation }
  | { valid: false; error: string };

/**
 * Valida y construye una emisora personalizada aplicando exactamente las mismas reglas
 * estrictas de seguridad (solo HTTPS, sin .m3u/.pls, texto plano sanitizado).
 */
export function createCustomStation(input: {
  name: string;
  streamUrl: string;
  tag?: string;
}): CustomStationResult {
  const cleanName = sanitizePlainText(input.name, 90);
  if (!cleanName) {
    return { valid: false, error: 'Ingresa un nombre válido para la emisora.' };
  }

  const cleanUrl = input.streamUrl.trim();
  if (!isValidSecureStreamUrl(cleanUrl)) {
    return {
      valid: false,
      error: 'La URL debe empezar con https:// y no puede terminar en .m3u ni .pls.',
    };
  }

  const cleanTag = sanitizePlainText(input.tag ?? '', 28).toLowerCase();
  const uniquePart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

  const candidate = validateStationRecord({
    id: `custom-${uniquePart}`,
    name: cleanName,
    streamUrl: cleanUrl,
    country: '',
    countryCode: '',
    state: 'Manual',
    tags: cleanTag ? [cleanTag] : [],
    codec: isHlsStreamUrl(cleanUrl) ? 'HLS' : 'HTTPS',
    bitrate: 0,
    clicks: 0,
    votes: 0,
    language: '',
    isHls: isHlsStreamUrl(cleanUrl),
    isCustom: true,
  });

  if (!candidate) {
    return { valid: false, error: 'Los datos ingresados no superaron la validación de seguridad.' };
  }

  return { valid: true, station: candidate };
}

export function normalizeQuickDialSlots(raw: unknown): QuickDialSlots {
  const result: QuickDialSlots = [null, null, null, null, null];
  if (!Array.isArray(raw)) return result;

  for (let i = 0; i < 5; i++) {
    const item = raw[i];
    if (item === null || item === undefined) {
      result[i] = null;
      continue;
    }
    result[i] = validateStationRecord(item);
  }

  return result;
}

export function parseAndValidateFavoritesJson(rawText: string): ImportResult {
  if (!rawText.trim()) {
    return { valid: false, error: 'El archivo JSON está vacío.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { valid: false, error: 'El archivo no tiene un formato JSON válido.' };
  }

  let rawList: unknown[] | null = null;
  let rawQuickDial: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const payload = parsed as Record<string, unknown>;
    if (
      payload.app !== undefined &&
      payload.app !== 'black-dragon-fm' &&
      payload.app !== 'nexo-fm'
    ) {
      return { valid: false, error: 'El respaldo no pertenece a Black Dragon FM.' };
    }
    if (payload.version !== undefined && payload.version !== 1) {
      return { valid: false, error: 'Versión de esquema de respaldo no soportada.' };
    }
    if (Array.isArray(payload.favorites)) {
      rawList = payload.favorites;
    }
    if (Array.isArray(payload.quickDial)) {
      rawQuickDial = payload.quickDial;
    }
  }

  if (!rawList && !rawQuickDial) {
    return { valid: false, error: 'Estructura inválida: falta el arreglo "favorites".' };
  }

  const seenIds = new Set<string>();
  const stations: RadioStation[] = [];
  let skippedCount = 0;

  for (const item of rawList ?? []) {
    const validStation = validateStationRecord(item);
    if (!validStation || seenIds.has(validStation.id)) {
      skippedCount++;
      continue;
    }
    seenIds.add(validStation.id);
    stations.push(validStation);
  }

  const quickDial = rawQuickDial ? normalizeQuickDialSlots(rawQuickDial) : undefined;
  const hasQuickDial = Boolean(quickDial && quickDial.some((slot) => slot !== null));

  if (stations.length === 0 && !hasQuickDial) {
    return {
      valid: false,
      error: 'No se encontraron emisoras HTTPS válidas en el archivo importado.',
    };
  }

  return { valid: true, stations, ...(hasQuickDial ? { quickDial } : {}), skippedCount };
}

export function exportFavoritesToJson(
  favorites: RadioStation[],
  quickDial?: QuickDialSlots
): void {
  const hasQuickDial = Boolean(quickDial && quickDial.some((slot) => slot !== null));
  const payload: FavoritesBackupPayload = {
    app: 'black-dragon-fm',
    version: 1,
    exportedAt: new Date().toISOString(),
    favorites,
    ...(hasQuickDial && quickDial ? { quickDial } : {}),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'black-dragon-fm-favorites.json';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
