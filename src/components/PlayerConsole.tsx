import {
  AlertCircle,
  Heart,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import type { PlaybackStatus, RadioStation, VisualizerMode } from '../types/radio';
import { AudioVisualizer } from './AudioVisualizer';
import { StationBadge } from './StationBadge';

interface PlayerConsoleProps {
  station: RadioStation | null;
  status: PlaybackStatus;
  errorMessage: string | null;
  visualizerMode: VisualizerMode;
  analyserRef: React.RefObject<AnalyserNode | null>;
  volume: number;
  isMuted: boolean;
  staticEnabled: boolean;
  isFavorite: boolean;
  canNavigate: boolean;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRandom: () => void;
  onRetry: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleStatic: () => void;
  onToggleFavorite: (station: RadioStation) => void;
}

export function PlayerConsole({
  station,
  status,
  errorMessage,
  visualizerMode,
  analyserRef,
  volume,
  isMuted,
  staticEnabled,
  isFavorite,
  canNavigate,
  onTogglePlayPause,
  onPrev,
  onNext,
  onRandom,
  onRetry,
  onVolumeChange,
  onToggleMute,
  onToggleStatic,
  onToggleFavorite,
}: PlayerConsoleProps) {
  const location = station
    ? [station.state, station.country].filter(Boolean).join(', ')
    : 'Selecciona una emisora o pulsa Sintonizar al azar';

  return (
    <footer className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0c0c10]/95 backdrop-blur-xl">
      {status === 'error' && station && (
        <div className="border-b border-rose-500/20 bg-rose-950/40 px-4 py-2">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>{errorMessage ?? 'Error al reproducir el stream.'}</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1 font-medium text-rose-100 ring-1 ring-rose-400/30 transition hover:bg-rose-500/30"
              >
                <RefreshCw className="h-3 w-3" />
                Reintentar
              </button>
              <button
                type="button"
                onClick={onNext}
                disabled={!canNavigate}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-medium text-zinc-100 transition hover:bg-white/15 disabled:opacity-40"
              >
                Siguiente emisora
                <SkipForward className="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-3 px-4 py-3 md:grid-cols-[1.2fr_auto_1fr] lg:gap-6">
        <div className="flex min-w-0 items-center gap-3">
          {station ? (
            <StationBadge
              id={station.id}
              name={station.name}
              size="lg"
              isActive={status === 'playing'}
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-500 ring-1 ring-white/10">
              <Radio className="h-5 w-5" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-semibold text-white">
                {station ? station.name : 'Nexo FM · En espera'}
              </p>
              {status === 'connecting' && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] text-amber-300 ring-1 ring-amber-400/25">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                  Conectando...
                </span>
              )}
              {status === 'playing' && (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-300 ring-1 ring-emerald-400/25">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  En vivo
                </span>
              )}
              {status === 'error' && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 font-mono text-[10px] text-rose-300 ring-1 ring-rose-400/25">
                  Error de stream
                </span>
              )}
            </div>

            <p className="mt-0.5 truncate text-xs text-zinc-400">{location}</p>
          </div>

          {station && (
            <button
              type="button"
              onClick={() => onToggleFavorite(station)}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition ${
                isFavorite
                  ? 'bg-fuchsia-500/15 text-fuchsia-400 hover:bg-fuchsia-500/25'
                  : 'text-zinc-400 hover:bg-white/10 hover:text-white'
              }`}
              aria-label={isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
            >
              <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 md:justify-center">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onPrev}
              disabled={!canNavigate}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
              aria-label="Emisora anterior (Flecha izquierda)"
              title="Anterior (←)"
            >
              <SkipBack className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onTogglePlayPause}
              disabled={!station}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-tr from-cyan-400 to-fuchsia-500 text-zinc-950 shadow-[0_0_20px_rgba(34,211,238,0.35)] transition hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100"
              aria-label={status === 'playing' ? 'Pausar (Espacio)' : 'Reproducir (Espacio)'}
              title="Play / Pause (Espacio)"
            >
              {status === 'connecting' ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : status === 'playing' ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="h-5 w-5 translate-x-0.5 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={onNext}
              disabled={!canNavigate}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-35"
              aria-label="Siguiente emisora (Flecha derecha)"
              title="Siguiente (→)"
            >
              <SkipForward className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onRandom}
              disabled={!canNavigate}
              className="ml-1 flex h-9 items-center gap-1.5 rounded-xl bg-white/[0.06] px-3 text-xs font-medium text-zinc-200 ring-1 ring-white/10 transition hover:bg-fuchsia-500/20 hover:text-fuchsia-200 hover:ring-fuchsia-400/30 disabled:opacity-35"
              title="Sintonizar una emisora activa al azar"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Azar</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 md:hidden">
            <button
              type="button"
              onClick={onToggleStatic}
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
                staticEnabled
                  ? 'bg-cyan-500/15 text-cyan-300'
                  : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-300'
              }`}
              aria-label="Alternar efecto de estática FM"
              title={staticEnabled ? 'Estática FM activada' : 'Estática FM desactivada'}
            >
              <Waves className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-300 hover:bg-white/10"
              aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1">
            <AudioVisualizer
              analyserRef={analyserRef}
              status={status}
              mode={visualizerMode}
              volume={volume}
              isMuted={isMuted}
            />
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={onToggleStatic}
              className={`flex h-8 w-8 items-center justify-center rounded-lg transition ${
                staticEnabled
                  ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25'
                  : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-300'
              }`}
              aria-label="Alternar efecto sonoro de estática al cambiar emisora"
              title={
                staticEnabled
                  ? 'Estática FM al cambiar emisora: Activada'
                  : 'Estática FM al cambiar emisora: Desactivada'
              }
            >
              <Waves className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white"
              aria-label={isMuted ? 'Activar sonido (M)' : 'Silenciar (M)'}
              title={isMuted ? 'Quitar silencio (M)' : 'Silenciar (M)'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="nexo-slider w-20"
              aria-label="Control de volumen"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
