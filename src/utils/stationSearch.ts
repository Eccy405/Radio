import type { RadioStation } from '../types/radio';

const FM_FREQ_REGEX = /\b(?:8[7-9]|9\d|10[0-8])\.\d\b/g;
const AM_FREQ_REGEX = /\b(?:5[3-9]\d|[6-9]\d{2}|1[0-6]\d{2}|170\d|1710)\b/g;
const BAND_WORDS = new Set(['fm', 'am', 'mhz', 'khz']);

/**
 * Normaliza texto para búsqueda inteligente:
 * - Convierte comas decimales entre dígitos a punto (104,9 -> 104.9)
 * - Elimina tildes/diacríticos (NFD)
 * - Convierte a minúsculas
 * - Reemplaza paréntesis y puntuación por espacios (preservando puntos decimales de dial)
 */
export function normalizeSearchText(value: string): string {
  return value
    .replace(/(\d),(\d)/g, '$1.$2')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .replace(/(^|\s)\.+|\.+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extrae frecuencias FM (87.5–108.9) y AM (530–1710) presentes en un texto normalizado.
 */
export function extractFrequencies(normalizedText: string): string[] {
  const found = new Set<string>();

  for (const match of normalizedText.matchAll(FM_FREQ_REGEX)) {
    found.add(match[0]);
  }

  for (const match of normalizedText.matchAll(AM_FREQ_REGEX)) {
    found.add(match[0]);
  }

  return Array.from(found);
}

/**
 * Distancia de Levenshtein con corte temprano para alto rendimiento en cliente.
 */
function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Int32Array(lenB + 1);
  let curr = new Int32Array(lenB + 1);

  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = i;
    const codeA = a.charCodeAt(i - 1);

    for (let j = 1; j <= lenB; j++) {
      const cost = codeA === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }

    if (rowMin > maxDist) return maxDist + 1;

    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[lenB];
}

function getAllowedEditDistance(token: string): number {
  if (/^\d+(\.\d+)?$/.test(token)) return 0;
  if (token.length >= 7) return 2;
  if (token.length >= 4) return 1;
  return 0;
}

function scoreTokenAgainstWords(
  token: string,
  words: string[],
  fullText: string,
  weights: { exact: number; prefix: number; substring: number; fuzzyBase: number }
): number {
  let best = 0;
  const maxDist = getAllowedEditDistance(token);

  for (const word of words) {
    if (word === token) {
      return weights.exact;
    }
    if (word.startsWith(token)) {
      best = Math.max(best, weights.prefix);
      continue;
    }
    if (word.includes(token)) {
      best = Math.max(best, weights.substring);
      continue;
    }
    if (maxDist > 0) {
      const dist = boundedLevenshtein(token, word, maxDist);
      if (dist <= maxDist) {
        best = Math.max(best, weights.fuzzyBase - (dist - 1) * 20);
      }
    }
  }

  if (best === 0 && fullText.includes(token)) {
    best = weights.substring - 15;
  }

  return best;
}

/**
 * Filtra y ordena emisoras con búsqueda inteligente:
 * - Tolerancia a tildes, mayúsculas, puntuación y paréntesis
 * - Búsqueda exacta por frecuencia FM/AM (104.9, 104,9, 750 am, 89.9 fm)
 * - Coincidencia difusa (Levenshtein: 1 error en 4-6 letras, 2 errores en 7+ letras)
 * - Ranking: frecuencia/nombre exacto > inicio de palabra > parcial > difusa > popularidad
 */
export function rankStationsByQuery(stations: RadioStation[], rawQuery: string): RadioStation[] {
  const normQuery = normalizeSearchText(rawQuery);
  if (!normQuery) {
    return [...stations].sort((a, b) => b.clicks - a.clicks);
  }

  const queryFreqs = extractFrequencies(normQuery);
  const allTokens = normQuery.split(' ').filter(Boolean);
  // Si el usuario buscó "89.9 fm" o "750 am", tratar "fm"/"am" como bonus y no como filtro excluyente
  const requiredTokens =
    queryFreqs.length > 0
      ? allTokens.filter((t) => !BAND_WORDS.has(t))
      : allTokens;

  const tokensToMatch = requiredTokens.length > 0 ? requiredTokens : allTokens;
  const scored: Array<{ station: RadioStation; score: number }> = [];

  for (const station of stations) {
    const normName = normalizeSearchText(station.name);
    const normMeta = normalizeSearchText(
      `${station.state} ${station.country} ${station.tags.join(' ')}`
    );
    const nameWords = normName.split(' ').filter(Boolean);
    const metaWords = normMeta.split(' ').filter(Boolean);
    const stationFreqs = extractFrequencies(`${normName} ${normMeta}`);

    let totalScore = 0;
    let allMatched = true;

    // Bonus por frase exacta o inicio de nombre completo
    if (normName === normQuery) {
      totalScore += 950;
    } else if (normName.startsWith(normQuery)) {
      totalScore += 280;
    } else if (normName.includes(normQuery)) {
      totalScore += 140;
    }

    for (const token of tokensToMatch) {
      let tokenScore = 0;

      // 1. Coincidencia exacta de frecuencia FM/AM
      if (stationFreqs.includes(token)) {
        tokenScore = 1000;
      } else {
        // 2. Coincidencia en nombre
        const nameScore = scoreTokenAgainstWords(token, nameWords, normName, {
          exact: 520,
          prefix: 360,
          substring: 230,
          fuzzyBase: 90,
        });

        // 3. Coincidencia en ubicación y tags
        const metaScore = scoreTokenAgainstWords(token, metaWords, normMeta, {
          exact: 190,
          prefix: 145,
          substring: 105,
          fuzzyBase: 50,
        });

        tokenScore = Math.max(nameScore, metaScore);
      }

      if (tokenScore === 0) {
        allMatched = false;
        break;
      }

      totalScore += tokenScore;
    }

    if (!allMatched) continue;

    // Pequeño bonus si se especificó "fm" o "am" y aparece en la emisora
    if (queryFreqs.length > 0) {
      for (const band of allTokens) {
        if (BAND_WORDS.has(band) && (nameWords.includes(band) || metaWords.includes(band))) {
          totalScore += 40;
        }
      }
    }

    scored.push({ station, score: totalScore });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.station.clicks - a.station.clicks;
  });

  return scored.map((entry) => entry.station);
}
