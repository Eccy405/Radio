import {
  AlertCircle,
  Headphones,
  Heart,
  Loader2,
  Moon,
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
import { useEffect, useRef, useState } from 'react';
import { SLEEP_TIMER_OPTIONS } from '../hooks/useSleepTimer';
import type {
  PlaybackStatus,
  RadioStation,
  SleepTimerMinutes,
  VisualizerMode,
} from '../types/radio';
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
  isMono: boolean;
  canToggleMono: boolean;
  isFavorite: boolean;
  canNavigate: boolean;
  sleepTimerMinutes: SleepTimerMinutes;
  sleepTimerRemaining: string | null;
  hiddenOnMobile?: boolean;
  onSelectSleepTimer: (minutes: SleepTimerMinutes) => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRandom: () => void;
  onRetry: () => void;
  onVolumeChange: (vol: number) => void;
  onToggleMute: () => void;
  onToggleStatic: () => void;
  onToggleMono: () => void;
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
  isMono,
  canToggleMono,
  isFavorite,
  canNavigate,
  sleepTimerMinutes,
  sleepTimerRemaining,
  hiddenOnMobile = false,
  onSelectSleepTimer,
  onTogglePlayPause,
  onPrev,
  onNext,
  onRandom,
  onRetry,
  onVolumeChange,
  onToggleMute,
  onToggleStatic,
  onToggleMono,
  onToggleFavorite,
}: PlayerConsoleProps) {
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const sleepMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sleepMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (sleepMenuRef.current && !sleepMenuRef.current.contains(event.target as Node)) {
        setSleepMenuOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSleepMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [sleepMenuOpen]);

  const location = station
    ? [station.state, station.country].filter(Boolean).join(', ')
    : 'Selecciona una emisora o pulsa Sintonizar al azar';

  const monoTooltip = !canToggleMono
    ? 'Disponible en streams compatibles con procesamiento de audio'
    : isMono
      ? 'Modo Mono activado (mezcla L+R en ambos audífonos)'
      : 'Activar modo Mono (mezcla L+R en ambos audífonos)';

  return (
    <footer
      className={`fixed inset-x-0 bottom-0 z-40 select-none touch-manipulation border-t border-white/10 bg-[#0c0c10]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl ${
        hiddenOnMobile ? 'hidden md:block' : 'block'
      }`}
    >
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
                {station ? station.name : 'Black Dragon FM · En espera'}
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
              {status === 'paused' && station && (
                <span className="inline-flex shrink-0 items-center rounded-full bg-zinc-800/90 px-2 py-0.5 font-mono text-[10px] text-zinc-400 ring-1 ring-white/10">
                  Pausado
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
              onClick={() => setSleepMenuOpen((prev) => !prev)}
              className={`flex h-9 items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-mono transition ${
                sleepTimerRemaining
                  ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35'
                  : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-300'
              }`}
              aria-label="Temporizador de apagado"
              title="Sleep Timer"
            >
              <Moon className="h-3.5 w-3.5" />
              {sleepTimerRemaining && <span>{sleepTimerRemaining}</span>}
            </button>
            <button
              type="button"
              onClick={onToggleStatic}
              className={`flex h-9 items-center justify-center gap-1 rounded-xl px-2 font-mono text-[10px] transition ${
                staticEnabled
                  ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25'
                  : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-300'
              }`}
              aria-label="Alternar efecto de estática FM"
              title={staticEnabled ? 'Estática FM activada' : 'Estática FM desactivada'}
            >
              <Waves className="h-3.5 w-3.5" />
              <span>FX</span>
            </button>
            <button
              type="button"
              onClick={onToggleMono}
              disabled={!canToggleMono}
              className={`flex h-9 items-center justify-center gap-1 rounded-xl px-2 font-mono text-[10px] transition ${
                !canToggleMono
                  ? 'cursor-not-allowed bg-zinc-950/60 text-zinc-600 opacity-45 ring-1 ring-white/5'
                  : isMono
                    ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35'
                    : 'bg-zinc-950/60 text-zinc-400 ring-1 ring-white/5 hover:bg-violet-500/10 hover:text-violet-200'
              }`}
              aria-label={
                canToggleMono
                  ? isMono
                    ? 'Desactivar modo Mono'
                    : 'Activar modo Mono'
                  : 'Modo Mono no disponible en este stream'
              }
              aria-pressed={canToggleMono ? isMono : false}
              title={monoTooltip}
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>Mono</span>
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
              hasStation={Boolean(station)}
            />
          </div>

          <div className="relative flex items-center gap-2" ref={sleepMenuRef}>
            {sleepMenuOpen && (
              <div
                role="menu"
                aria-label="Temporizador de apagado"
                className="absolute right-0 bottom-12 z-50 w-40 rounded-xl border border-white/10 bg-[#121216] p-1.5 shadow-2xl"
              >
                <p className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Sleep Timer
                </p>
                {SLEEP_TIMER_OPTIONS.map((mins) => {
                  const isSelected = sleepTimerMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSelectSleepTimer(mins);
                        setSleepMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                        isSelected
                          ? 'bg-violet-500/20 font-medium text-violet-200 ring-1 ring-violet-400/30'
                          : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                      }`}
                    >
                      <span>{mins === 0 ? 'Desactivar (Off)' : `${mins} minutos`}</span>
                      {isSelected && mins > 0 && sleepTimerRemaining && (
                        <span className="font-mono text-[10px] text-violet-300">
                          {sleepTimerRemaining}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setSleepMenuOpen((prev) => !prev)}
              className={`hidden h-8 items-center justify-center gap-1 rounded-lg px-2 font-mono text-[11px] transition md:inline-flex ${
                sleepTimerRemaining
                  ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35'
                  : 'text-zinc-500 hover:bg-white/10 hover:text-zinc-300'
              }`}
              aria-label="Configurar temporizador de apagado"
              aria-expanded={sleepMenuOpen}
              title={
                sleepTimerRemaining
                  ? `Apagado automático en ${sleepTimerRemaining}`
                  : 'Sleep Timer (15, 30, 60 min)'
              }
            >
              <Moon className="h-3.5 w-3.5" />
              {sleepTimerRemaining && <span>{sleepTimerRemaining}</span>}
            </button>

            <button
              type="button"
              onClick={onToggleStatic}
              className={`hidden h-8 items-center justify-center gap-1 rounded-lg px-2 font-mono text-[11px] transition md:inline-flex ${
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
              <span>Dial FX</span>
            </button>

            <button
              type="button"
              onClick={onToggleMono}
              disabled={!canToggleMono}
              className={`hidden h-8 items-center justify-center gap-1 rounded-lg px-2 font-mono text-[11px] transition md:inline-flex ${
                !canToggleMono
                  ? 'cursor-not-allowed bg-zinc-950/60 text-zinc-600 opacity-45 ring-1 ring-white/5'
                  : isMono
                    ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35'
                    : 'bg-zinc-950/60 text-zinc-400 ring-1 ring-white/5 hover:bg-violet-500/10 hover:text-violet-200'
              }`}
              aria-label={
                canToggleMono
                  ? isMono
                    ? 'Desactivar modo Mono'
                    : 'Activar modo Mono'
                  : 'Modo Mono no disponible en este stream'
              }
              aria-pressed={canToggleMono ? isMono : false}
              title={monoTooltip}
            >
              <Headphones className="h-3.5 w-3.5" />
              <span>Mono</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-zinc-300 transition hover:bg-white/10 hover:text-white md:flex"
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
              className="bd-slider hidden w-20 md:block"
              aria-label="Control de volumen"
            />
          </div>
        </div>
      </div>
    </footer>
  );
}
