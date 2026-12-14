import {
  Compass,
  Globe,
  Heart,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FavoritesSidebar } from './components/FavoritesSidebar';
import { PlayerConsole } from './components/PlayerConsole';
import { QuickDial } from './components/QuickDial';
import { StationCard } from './components/StationCard';
import { useDebounce } from './hooks/useDebounce';
import { useLocalStorage } from './hooks/useLocalStorage';
import { useRadioPlayer } from './hooks/useRadioPlayer';
import { useSleepTimer } from './hooks/useSleepTimer';
import {
  clearStationsCache,
  countCountryWideMatches,
  COUNTRY_REGIONS,
  getCachedStationsSnapshot,
  getPageSizeForScope,
  searchStations,
} from './services/radioBrowser';
import type { GenreOption, QuickDialSlots, RadioStation, RegionScope } from './types/radio';
import { EMPTY_QUICK_DIAL, normalizeQuickDialSlots } from './utils/favoritesSchema';

const FAVORITES_KEY = 'black-dragon-fm:favorites';
const RECENT_KEY = 'black-dragon-fm:recent';
const QUICK_DIAL_KEY = 'black-dragon-fm:quick-dial';
const MAX_RECENT = 20;

const COUNTRY_OPTIONS: readonly { code: RegionScope; label: string; short: string }[] = [
  { code: 'CO', label: 'Colombia', short: 'CO' },
  { code: 'GLOBAL', label: 'Global / Todos', short: 'ALL' },
  { code: 'ES', label: 'España', short: 'ES' },
  { code: 'MX', label: 'México', short: 'MX' },
  { code: 'AR', label: 'Argentina', short: 'AR' },
  { code: 'US', label: 'Estados Unidos', short: 'US' },
  { code: 'JP', label: 'Japón', short: 'JP' },
];

const GENRE_TAGS: readonly GenreOption[] = [
  { label: 'Todos', value: '' },
  { label: 'Programas / Talk', value: 'programas' },
  { label: 'Podcasts', value: 'podcasts' },
  { label: 'Noticias', value: 'noticias' },
  { label: 'Salsa', value: 'salsa' },
  { label: 'Rock', value: 'rock' },
  { label: 'Electrónica', value: 'electronica' },
  { label: 'Lo-Fi', value: 'lofi' },
  { label: 'Pop', value: 'pop' },
  { label: 'Jazz', value: 'jazz' },
  { label: 'Reggaetón', value: 'reggaeton' },
];

export function App() {
  const [initialSnapshot] = useState(() =>
    getCachedStationsSnapshot({ scope: 'CO', query: '', region: '', tag: '', offset: 0 })
  );
  const [scope, setScope] = useState<RegionScope>('CO');
  const [searchInput, setSearchInput] = useState('');
  const [region, setRegion] = useState('');
  const [tag, setTag] = useState('');
  const [stations, setStations] = useState<RadioStation[]>(() => initialSnapshot?.stations ?? []);
  const [activeNode, setActiveNode] = useState<string>(() =>
    initialSnapshot?.activeNode
      ? initialSnapshot.activeNode.replace('https://', '').replace('/json', '')
      : ''
  );
  const [offset, setOffset] = useState<number>(0);
  const [hasMore, setHasMore] = useState<boolean>(() => initialSnapshot?.hasMore ?? false);
  const [isLoading, setIsLoading] = useState<boolean>(() => !initialSnapshot);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [mobileView, setMobileView] = useState<'explore' | 'library'>('explore');
  const [libraryTab, setLibraryTab] = useState<'favorites' | 'recent'>('favorites');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState<boolean>(false);
  const [isSearchFocused, setIsSearchFocused] = useState<boolean>(false);
  const [isMobileKeyboardOpen, setIsMobileKeyboardOpen] = useState<boolean>(false);

  const [favorites, setFavorites] = useLocalStorage<RadioStation[]>(FAVORITES_KEY, []);
  const [recent, setRecent] = useLocalStorage<RadioStation[]>(RECENT_KEY, []);
  const [rawQuickDial, setQuickDial] = useLocalStorage<QuickDialSlots>(
    QUICK_DIAL_KEY,
    EMPTY_QUICK_DIAL
  );
  const quickDial = useMemo(() => normalizeQuickDialSlots(rawQuickDial), [rawQuickDial]);

  const debouncedQuery = useDebounce(searchInput, 320);

  const favoriteIds = useMemo(() => new Set(favorites.map((f) => f.id)), [favorites]);

  const recordRecent = useCallback(
    (station: RadioStation) => {
      setRecent((prev) => [station, ...prev.filter((s) => s.id !== station.id)].slice(0, MAX_RECENT));
    },
    [setRecent]
  );

  const navPool = useMemo(
    () => (stations.length > 0 ? stations : favorites),
    [stations, favorites]
  );

  const [playerCallbacks, setPlayerCallbacks] = useState<{
    next: () => void;
    prev: () => void;
  }>({ next: () => {}, prev: () => {} });

  const player = useRadioPlayer({
    onStationPlayed: recordRecent,
    onNext: playerCallbacks.next,
    onPrev: playerCallbacks.prev,
  });

  const sleepTimer = useSleepTimer(player.pause);

  const handleSelectStation = useCallback(
    (station: RadioStation) => {
      if (player.currentStation?.id === station.id) {
        player.togglePlayPause();
      } else {
        void player.tuneStation(station);
      }
    },
    [player]
  );

  const handleStepStation = useCallback(
    (delta: 1 | -1) => {
      if (navPool.length === 0) return;
      const currentIdx = player.currentStation
        ? navPool.findIndex((s) => s.id === player.currentStation?.id)
        : -1;
      const nextIdx =
        currentIdx === -1
          ? 0
          : (currentIdx + delta + navPool.length) % navPool.length;
      void player.tuneStation(navPool[nextIdx]);
    },
    [navPool, player]
  );

  const handleRandomStation = useCallback(() => {
    if (navPool.length === 0) return;
    if (navPool.length === 1) {
      void player.tuneStation(navPool[0]);
      return;
    }
    const candidates = navPool.filter((s) => s.id !== player.currentStation?.id);
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    if (picked) {
      void player.tuneStation(picked);
    }
  }, [navPool, player]);

  useEffect(() => {
    setPlayerCallbacks({
      next: () => handleStepStation(1),
      prev: () => handleStepStation(-1),
    });
  }, [handleStepStation]);

  useEffect(() => {
    const controller = new AbortController();
    const effectiveRegion = scope === 'GLOBAL' ? '' : region;
    const filters = {
      scope,
      query: debouncedQuery,
      region: effectiveRegion,
      tag,
      offset: 0,
    };

    const snapshot = getCachedStationsSnapshot(filters);
    const hasInstantCache = Boolean(snapshot);

    setFetchError(null);
    setOffset(0);

    if (snapshot) {
      setStations(snapshot.stations);
      if (snapshot.activeNode) {
        setActiveNode(snapshot.activeNode.replace('https://', '').replace('/json', ''));
      }
      setHasMore(snapshot.hasMore);
      setIsLoading(false);

      // Si el caché está vigente (< 5 min) y no hay filtros activos que requieran complemento remoto, evitar fetch extra
      const isPlainBrowse = !debouncedQuery.trim() && !effectiveRegion && !tag;
      if (!snapshot.isStale && isPlainBrowse) {
        return () => controller.abort();
      }
    } else {
      setIsLoading(true);
    }

    searchStations(filters, controller.signal)
      .then((result) => {
        setStations(result.stations);
        if (result.activeNode) {
          setActiveNode(result.activeNode.replace('https://', '').replace('/json', ''));
        }
        setHasMore(result.hasMore);
        setIsLoading(false);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        // Si ya mostramos caché válido en pantalla, no reemplazar la lista con error en revalidación de fondo
        if (!hasInstantCache) {
          setFetchError(
            err instanceof Error
              ? err.message
              : 'No se pudieron consultar los servidores de Radio Browser.'
          );
          setHasMore(false);
        }
        setIsLoading(false);
      });

    return () => controller.abort();
  }, [scope, debouncedQuery, region, tag, reloadNonce]);

  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || isLoading || !hasMore) return;
    const nextOffset = offset + getPageSizeForScope(scope);
    setIsLoadingMore(true);

    try {
      const result = await searchStations({
        scope,
        query: debouncedQuery,
        region: scope === 'GLOBAL' ? '' : region,
        tag,
        offset: nextOffset,
      });

      let addedCount = 0;
      setStations((prev) => {
        const seenIds = new Set(prev.map((s) => s.id));
        const seenUrls = new Set(prev.map((s) => s.streamUrl));
        const appended: RadioStation[] = [];
        for (const item of result.stations) {
          if (!seenIds.has(item.id) && !seenUrls.has(item.streamUrl)) {
            seenIds.add(item.id);
            seenUrls.add(item.streamUrl);
            appended.push(item);
          }
        }
        addedCount = appended.length;
        return appended.length > 0 ? [...prev, ...appended] : prev;
      });

      setOffset(nextOffset);
      setHasMore(result.hasMore && addedCount > 0);
      setActiveNode(result.activeNode.replace('https://', '').replace('/json', ''));
    } catch {
      setHasMore(false);
    } finally {
      setIsLoadingMore(false);
    }
  }, [debouncedQuery, hasMore, isLoading, isLoadingMore, offset, region, scope, tag]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        if (player.currentStation) {
          player.togglePlayPause();
        } else if (navPool.length > 0) {
          void player.tuneStation(navPool[0]);
        }
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        handleStepStation(1);
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        handleStepStation(-1);
      } else if (event.key.toLowerCase() === 'm' && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        player.toggleMute();
      } else if (
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        event.key >= '1' &&
        event.key <= '5'
      ) {
        const slotIndex = Number(event.key) - 1;
        const preset = quickDial[slotIndex];
        if (preset) {
          event.preventDefault();
          void player.tuneStation(preset);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStepStation, navPool, player, quickDial]);

  const handleToggleFavorite = useCallback(
    (station: RadioStation) => {
      setFavorites((prev) =>
        prev.some((f) => f.id === station.id)
          ? prev.filter((f) => f.id !== station.id)
          : [station, ...prev]
      );
    },
    [setFavorites]
  );

  const handleAddCustomStation = useCallback(
    (station: RadioStation) => {
      setFavorites((prev) => [station, ...prev.filter((f) => f.id !== station.id)]);
    },
    [setFavorites]
  );

  const handleSaveQuickDialSlot = useCallback(
    (index: number, station: RadioStation) => {
      if (index < 0 || index >= 5) return;
      setQuickDial((prev) => {
        const next = [...normalizeQuickDialSlots(prev)] as QuickDialSlots;
        next[index] = station;
        return next;
      });
    },
    [setQuickDial]
  );

  const handleClearQuickDialSlot = useCallback(
    (index: number) => {
      if (index < 0 || index >= 5) return;
      setQuickDial((prev) => {
        const next = [...normalizeQuickDialSlots(prev)] as QuickDialSlots;
        next[index] = null;
        return next;
      });
    },
    [setQuickDial]
  );

  const handleImportFavorites = useCallback(
    (imported: RadioStation[], importedQuickDial?: QuickDialSlots) => {
      setFavorites((prev) => {
        const existingIds = new Set(prev.map((s) => s.id));
        const merged = [...prev];
        for (const station of imported) {
          if (!existingIds.has(station.id)) {
            existingIds.add(station.id);
            merged.push(station);
          }
        }
        return merged;
      });

      if (importedQuickDial) {
        setQuickDial((prev) => {
          const current = normalizeQuickDialSlots(prev);
          const next = [...current] as QuickDialSlots;
          for (let i = 0; i < 5; i++) {
            if (importedQuickDial[i]) {
              next[i] = importedQuickDial[i];
            }
          }
          return next;
        });
      }
    },
    [setFavorites, setQuickDial]
  );

  const handleScopeChange = (nextScope: RegionScope) => {
    setScope(nextScope);
    setRegion('');
  };

  const activeRegions = scope === 'GLOBAL' ? [] : COUNTRY_REGIONS[scope];

  const activeCountryLabel =
    COUNTRY_OPTIONS.find((item) => item.code === scope)?.label ?? 'Global';

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    let baselineHeight = window.innerHeight;

    const handleViewportResize = () => {
      if (window.innerWidth >= 768) {
        setIsMobileKeyboardOpen(false);
        return;
      }
      if (window.innerHeight > baselineHeight) {
        baselineHeight = window.innerHeight;
      }
      setIsMobileKeyboardOpen(vv.height < baselineHeight * 0.78);
    };

    vv.addEventListener('resize', handleViewportResize);
    window.addEventListener('resize', handleViewportResize);
    return () => {
      vv.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('resize', handleViewportResize);
    };
  }, []);

  const hasActiveFilters = Boolean(searchInput.trim() || region || tag);
  const activeFilterCount = (region ? 1 : 0) + (tag ? 1 : 0);

  const canSuggestCountryWide =
    !isLoading &&
    !fetchError &&
    stations.length === 0 &&
    scope !== 'GLOBAL' &&
    Boolean(searchInput.trim()) &&
    Boolean(region || tag);

  const countryWideMatches = useMemo(() => {
    if (!canSuggestCountryWide) return 0;
    return countCountryWideMatches(scope, debouncedQuery || searchInput);
  }, [canSuggestCountryWide, debouncedQuery, scope, searchInput]);

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100">
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.09),rgba(168,85,247,0.04)_45%,transparent_75%)]"
        aria-hidden="true"
      />

      <header className="z-20 border-b border-white/[0.07] bg-[#09090b]/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:sticky md:top-0">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <img
              src="/black-dragon-icon.png"
              alt="Black Dragon FM"
              className="h-12 w-12 shrink-0 object-contain drop-shadow-[0_0_12px_rgba(168,85,247,0.45)]"
            />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">Black Dragon FM</h1>
                <span className="hidden items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300 ring-1 ring-emerald-500/20 sm:inline-flex">
                  <ShieldCheck className="h-3 w-3" />
                  HTTPS · 0 Rastreadores
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Dial minimalista en vivo · Colombia y el mundo
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRandomStation}
              disabled={navPool.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500/20 to-fuchsia-500/20 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-fuchsia-400/35 transition hover:from-cyan-500/30 hover:to-fuchsia-500/30 disabled:opacity-40"
            >
              <Shuffle className="h-3.5 w-3.5 text-fuchsia-300" />
              <span className="hidden sm:inline">Sintonizar al azar</span>
              <span className="sm:hidden">Azar</span>
            </button>
          </div>
        </div>

        <div className="mx-auto flex max-w-7xl gap-2 px-4 pb-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileView('explore')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
              mobileView === 'explore'
                ? 'bg-white/10 text-white'
                : 'bg-[#121216] text-zinc-400'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Explorar
          </button>
          <button
            type="button"
            onClick={() => setMobileView('library')}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium transition ${
              mobileView === 'library'
                ? 'bg-white/10 text-white'
                : 'bg-[#121216] text-zinc-400'
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            Favoritos y Recientes ({favorites.length})
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 pt-3 pb-44 md:pt-5 md:pb-32 lg:grid-cols-[1fr_320px]">
        <section className={mobileView === 'library' ? 'hidden lg:block' : 'block'}>
          <div className="sticky top-0 z-30 -mx-4 space-y-3 border-b border-white/[0.07] bg-[#09090b]/95 px-4 py-2.5 backdrop-blur-xl md:static md:mx-0 md:rounded-2xl md:border md:bg-[#121216] md:p-4">
            <div className="flex items-center gap-2 md:gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  spellCheck={false}
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onFocus={() => {
                    setIsSearchFocused(true);
                    setMobileFiltersOpen(false);
                  }}
                  onBlur={() => setIsSearchFocused(false)}
                  placeholder={
                    scope === 'CO'
                      ? 'Buscar emisora o dial (ej. 104.9, Caracol, Medellín)...'
                      : scope === 'GLOBAL'
                        ? 'Buscar emisoras o frecuencias en todo el mundo...'
                        : `Buscar emisoras o dial en ${activeCountryLabel}...`
                  }
                  className="w-full rounded-xl border border-white/10 bg-[#121216] py-2.5 pr-9 pl-10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none focus:ring-2 focus:ring-cyan-400/15 md:bg-[#09090b]"
                />
                {searchInput && (
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setSearchInput('')}
                    className="absolute top-1/2 right-2.5 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-white"
                    aria-label="Limpiar búsqueda"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                aria-expanded={mobileFiltersOpen}
                aria-label="Mostrar u ocultar filtros"
                className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition md:hidden ${
                  mobileFiltersOpen || activeFilterCount > 0
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                    : 'border-white/10 bg-[#121216] text-zinc-300'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filtros</span>
                {activeFilterCount > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-400 px-1 font-mono text-[10px] font-bold text-zinc-950">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              <label className="relative hidden shrink-0 items-center md:flex md:w-48">
                <span className="sr-only">Seleccionar país</span>
                {scope === 'CO' ? (
                  <MapPin className="pointer-events-none absolute left-3 h-4 w-4 text-cyan-400" />
                ) : (
                  <Globe className="pointer-events-none absolute left-3 h-4 w-4 text-fuchsia-400" />
                )}
                <select
                  value={scope}
                  onChange={(e) => handleScopeChange(e.target.value as RegionScope)}
                  aria-label="País de emisoras"
                  className="w-full cursor-pointer appearance-none rounded-xl border border-white/10 bg-[#09090b] py-2.5 pr-8 pl-9 text-sm font-medium text-zinc-100 transition hover:border-white/20 focus:border-cyan-400/50 focus:outline-none focus:ring-2 focus:ring-cyan-400/15"
                >
                  {COUNTRY_OPTIONS.map((country) => (
                    <option key={country.code} value={country.code} className="bg-[#121216] text-zinc-100">
                      {country.label}
                    </option>
                  ))}
                </select>
                <span
                  className="pointer-events-none absolute right-3 text-[10px] text-zinc-400"
                  aria-hidden="true"
                >
                  ▾
                </span>
              </label>
            </div>

            <div className={`${mobileFiltersOpen ? 'block' : 'hidden'} space-y-3 pt-1 md:block md:pt-0`}>
              <label className="relative flex w-full items-center md:hidden">
                <span className="sr-only">Seleccionar país</span>
                {scope === 'CO' ? (
                  <MapPin className="pointer-events-none absolute left-3 h-4 w-4 text-cyan-400" />
                ) : (
                  <Globe className="pointer-events-none absolute left-3 h-4 w-4 text-fuchsia-400" />
                )}
                <select
                  value={scope}
                  onChange={(e) => handleScopeChange(e.target.value as RegionScope)}
                  aria-label="País de emisoras (móvil)"
                  className="w-full cursor-pointer appearance-none rounded-xl border border-white/10 bg-[#121216] py-2 pr-8 pl-9 text-xs font-medium text-zinc-100 focus:border-cyan-400/50 focus:outline-none"
                >
                  {COUNTRY_OPTIONS.map((country) => (
                    <option key={country.code} value={country.code} className="bg-[#121216] text-zinc-100">
                      {country.label}
                    </option>
                  ))}
                </select>
                <span
                  className="pointer-events-none absolute right-3 text-[10px] text-zinc-400"
                  aria-hidden="true"
                >
                  ▾
                </span>
              </label>

              {activeRegions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    Región:
                  </span>
                  <button
                    type="button"
                    onClick={() => setRegion('')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      region === ''
                        ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                        : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                    }`}
                  >
                    Todas
                  </button>
                  {activeRegions.map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setRegion(item.value)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        region === item.value
                          ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/40'
                          : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Género:
                </span>
                {GENRE_TAGS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => setTag(item.value)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      tag === item.value
                        ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/40'
                        : 'bg-white/[0.04] text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <QuickDial
            slots={quickDial}
            currentStation={player.currentStation}
            status={player.status}
            onSelectStation={handleSelectStation}
            onSaveSlot={handleSaveQuickDialSlot}
            onClearSlot={handleClearQuickDialSlot}
          />

          <div className="mt-4 mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            <div className="flex items-center gap-2">
              <span>
                {isLoading
                  ? 'Consultando emisoras verificadas...'
                  : `${stations.length} emisoras seguras (HTTPS)`}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setRegion('');
                    setTag('');
                  }}
                  className="text-cyan-400 hover:underline"
                >
                  Limpiar filtros
                </button>
              )}
            </div>

            <div className="hidden items-center gap-3 font-mono text-[10px] text-zinc-500 sm:flex">
              {activeNode && <span>Nodo: {activeNode}</span>}
              <span>Atajos: 1–5 · Espacio · ←/→ · M</span>
            </div>
          </div>

          {fetchError ? (
            <div className="rounded-2xl border border-rose-500/25 bg-rose-950/20 p-6 text-center">
              <p className="text-sm font-medium text-rose-200">
                No se pudo cargar el catálogo de emisoras
              </p>
              <p className="mt-1 text-xs text-rose-300/80">{fetchError}</p>
              <button
                type="button"
                onClick={() => {
                  clearStationsCache();
                  setReloadNonce((n) => n + 1);
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-medium text-rose-100 ring-1 ring-rose-400/30 transition hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reintentar conexión
              </button>
            </div>
          ) : isLoading ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="flex animate-pulse items-center gap-3.5 rounded-2xl border border-white/[0.05] bg-[#121216] p-3.5"
                >
                  <div className="h-11 w-11 rounded-xl bg-zinc-800/80" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-2/3 rounded bg-zinc-800/80" />
                    <div className="h-2.5 w-1/2 rounded bg-zinc-800/60" />
                  </div>
                </div>
              ))}
            </div>
          ) : stations.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 bg-[#121216]/60 px-6 py-12 text-center">
              <p className="text-sm font-medium text-zinc-200">
                No encontramos emisoras HTTPS activas con esos filtros
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Prueba otra ciudad, cambia de género o amplía la búsqueda a modo Global.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {canSuggestCountryWide && (
                  <button
                    type="button"
                    onClick={() => {
                      setRegion('');
                      setTag('');
                    }}
                    className="rounded-xl bg-cyan-500/20 px-4 py-2 text-xs font-semibold text-cyan-200 ring-1 ring-cyan-400/40 transition hover:bg-cyan-500/30"
                  >
                    Buscar «{searchInput.trim()}» en todo {activeCountryLabel}
                    {countryWideMatches > 0 ? ` (${countryWideMatches})` : ''}
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setRegion('');
                      setTag('');
                    }}
                    className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-white/15"
                  >
                    Ver todas
                  </button>
                )}
                {scope !== 'GLOBAL' && (
                  <button
                    type="button"
                    onClick={() => handleScopeChange('GLOBAL')}
                    className="rounded-xl bg-fuchsia-500/20 px-3.5 py-2 text-xs font-medium text-fuchsia-200 ring-1 ring-fuchsia-400/30 transition hover:bg-fuchsia-500/30"
                  >
                    Buscar en Global
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {stations.map((station) => (
                  <StationCard
                    key={station.id}
                    station={station}
                    isCurrent={player.currentStation?.id === station.id}
                    status={player.status}
                    isFavorite={favoriteIds.has(station.id)}
                    onSelect={handleSelectStation}
                    onToggleFavorite={handleToggleFavorite}
                  />
                ))}
              </div>

              {hasMore && (
                <div className="mt-5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => void handleLoadMore()}
                    disabled={isLoadingMore}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121216] px-5 py-2.5 text-xs font-medium text-zinc-200 transition hover:border-cyan-400/40 hover:bg-[#17171f] hover:text-cyan-200 disabled:opacity-50"
                  >
                    {isLoadingMore ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300" />
                        Cargando más emisoras...
                      </>
                    ) : (
                      'Cargar más emisoras'
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        <div
          className={`self-start lg:sticky lg:top-6 ${
            mobileView === 'explore' ? 'hidden lg:block' : 'block'
          }`}
        >
          <FavoritesSidebar
            favorites={favorites}
            quickDial={quickDial}
            recent={recent}
            currentStationId={player.currentStation?.id ?? null}
            status={player.status}
            activeTab={libraryTab}
            onTabChange={setLibraryTab}
            onSelectStation={handleSelectStation}
            onRemoveFavorite={handleToggleFavorite}
            onAddCustomStation={handleAddCustomStation}
            onImportFavorites={handleImportFavorites}
            onClearRecent={() => setRecent([])}
          />
        </div>
      </main>

      <PlayerConsole
        station={player.currentStation}
        status={player.status}
        errorMessage={player.errorMessage}
        visualizerMode={player.visualizerMode}
        analyserRef={player.analyserRef}
        volume={player.volume}
        isMuted={player.isMuted}
        staticEnabled={player.staticEnabled}
        isMono={player.isMono}
        canToggleMono={player.canToggleMono}
        isFavorite={player.currentStation ? favoriteIds.has(player.currentStation.id) : false}
        canNavigate={navPool.length > 0}
        sleepTimerMinutes={sleepTimer.selectedMinutes}
        sleepTimerRemaining={sleepTimer.formattedRemaining}
        hiddenOnMobile={isSearchFocused || isMobileKeyboardOpen}
        onSelectSleepTimer={sleepTimer.setTimer}
        onTogglePlayPause={player.togglePlayPause}
        onPrev={() => handleStepStation(-1)}
        onNext={() => handleStepStation(1)}
        onRandom={handleRandomStation}
        onRetry={player.retry}
        onVolumeChange={player.setVolume}
        onToggleMute={player.toggleMute}
        onToggleStatic={player.toggleStaticEnabled}
        onToggleMono={player.toggleMono}
        onToggleFavorite={handleToggleFavorite}
      />
    </div>
  );
}

export default App;
