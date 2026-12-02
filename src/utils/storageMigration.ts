const LEGACY_PREFIX = 'nexo-fm:';
const CURRENT_PREFIX = 'black-dragon-fm:';

const MIGRATION_KEYS = [
  'favorites',
  'recent',
  'last-station',
  'volume',
  'static-sfx',
] as const;

/**
 * Migra silenciosamente las claves legadas `nexo-fm:*` a `black-dragon-fm:*`
 * sin sobrescribir datos nuevos ni perder favoritos, emisoras personalizadas o preferencias.
 */
export function migrateLegacyStorage(): void {
  if (typeof window === 'undefined') return;

  try {
    const storage = window.localStorage;
    for (const suffix of MIGRATION_KEYS) {
      const legacyKey = `${LEGACY_PREFIX}${suffix}`;
      const currentKey = `${CURRENT_PREFIX}${suffix}`;
      const legacyValue = storage.getItem(legacyKey);

      if (legacyValue !== null && storage.getItem(currentKey) === null) {
        storage.setItem(currentKey, legacyValue);
      }

      if (legacyValue !== null && storage.getItem(currentKey) !== null) {
        storage.removeItem(legacyKey);
      }
    }
  } catch {
    // Ignorar en entornos donde localStorage esté restringido
  }
}
