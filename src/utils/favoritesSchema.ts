import { isValidSecureStreamUrl, sanitizePlainText } from '../services/radioBrowser';
import type { FavoritesBackupPayload, RadioStation } from '../types/radio';

export type ImportResult =
  | { valid: true; stations: RadioStation[]; skippedCount: number }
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

  return {
    id,
    name,
    streamUrl,
    country: sanitizePlainText(obj.country, 64),
    countryCode: sanitizePlainText(obj.countryCode, 4).toUpperCase(),
    state: sanitizePlainText(obj.state, 64),
    tags,
    codec: sanitizePlainText(obj.codec, 16).toUpperCase(),
    bitrate: typeof obj.bitrate === 'number' && Number.isFinite(obj.bitrate) ? Math.max(0, Math.round(obj.bitrate)) : 0,
    clicks: typeof obj.clicks === 'number' && Number.isFinite(obj.clicks) ? Math.max(0, Math.round(obj.clicks)) : 0,
    votes: typeof obj.votes === 'number' && Number.isFinite(obj.votes) ? Math.max(0, Math.round(obj.votes)) : 0,
    language: sanitizePlainText(obj.language, 48),
  };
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
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const payload = parsed as Record<string, unknown>;
    if (payload.app !== undefined && payload.app !== 'nexo-fm') {
      return { valid: false, error: 'El respaldo no pertenece a Nexo FM.' };
    }
    if (payload.version !== undefined && payload.version !== 1) {
      return { valid: false, error: 'Versión de esquema de respaldo no soportada.' };
    }
    if (Array.isArray(payload.favorites)) {
      rawList = payload.favorites;
    }
  }

  if (!rawList) {
    return { valid: false, error: 'Estructura inválida: falta el arreglo "favorites".' };
  }

  const seenIds = new Set<string>();
  const stations: RadioStation[] = [];
  let skippedCount = 0;

  for (const item of rawList) {
    const validStation = validateStationRecord(item);
    if (!validStation || seenIds.has(validStation.id)) {
      skippedCount++;
      continue;
    }
    seenIds.add(validStation.id);
    stations.push(validStation);
  }

  if (stations.length === 0) {
    return {
      valid: false,
      error: 'No se encontraron emisoras HTTPS válidas en el archivo importado.',
    };
  }

  return { valid: true, stations, skippedCount };
}

export function exportFavoritesToJson(favorites: RadioStation[]): void {
  const payload: FavoritesBackupPayload = {
    app: 'nexo-fm',
    version: 1,
    exportedAt: new Date().toISOString(),
    favorites,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  anchor.href = url;
  anchor.download = `nexo-fm-favoritos-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
