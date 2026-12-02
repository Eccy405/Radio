import { Heart, Loader2, MapPin, Pause, Play, Volume2 } from 'lucide-react';
import type { PlaybackStatus, RadioStation } from '../types/radio';
import { StationBadge } from './StationBadge';

interface StationCardProps {
  station: RadioStation;
  isCurrent: boolean;
  status: PlaybackStatus;
  isFavorite: boolean;
  onSelect: (station: RadioStation) => void;
  onToggleFavorite: (station: RadioStation) => void;
}

export function StationCard({
  station,
  isCurrent,
  status,
  isFavorite,
  onSelect,
  onToggleFavorite,
}: StationCardProps) {
  const isPlaying = isCurrent && status === 'playing';
  const isConnecting = isCurrent && status === 'connecting';
  const locationText = [station.state, station.country].filter(Boolean).join(', ');

  return (
    <article
      className={`group relative flex items-center gap-3.5 rounded-2xl border p-3.5 transition-all duration-200 ${
        isCurrent
          ? 'border-cyan-400/40 bg-[#14141b] shadow-[0_0_24px_rgba(34,211,238,0.08)]'
          : 'border-white/[0.06] bg-[#121216] hover:border-white/15 hover:bg-[#16161d]'
      }`}
    >
      <button
        type="button"
        onClick={() => onSelect(station)}
        className="flex min-w-0 flex-1 items-center gap-3.5 text-left focus:outline-none"
        aria-label={isPlaying ? `Pausar ${station.name}` : `Sintonizar ${station.name}`}
      >
        <div className="relative">
          <StationBadge id={station.id} name={station.name} isActive={isCurrent} />
          <span
            className={`absolute inset-0 flex items-center justify-center rounded-xl bg-zinc-950/90 backdrop-blur-xs transition-opacity ${
              isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {isConnecting ? (
              <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
            ) : isPlaying ? (
              <Pause className="h-4 w-4 fill-cyan-300 text-cyan-300" />
            ) : (
              <Play className="h-4 w-4 translate-x-0.5 fill-white text-white" />
            )}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3
              className={`truncate text-sm font-semibold tracking-tight ${
                isCurrent ? 'text-cyan-200' : 'text-zinc-100 group-hover:text-white'
              }`}
            >
              {station.name}
            </h3>
            {isPlaying && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-cyan-300">
                <Volume2 className="h-2.5 w-2.5" />
                EN VIVO
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400">
            {locationText && (
              <span className="inline-flex min-w-0 items-center gap-1 truncate">
                <MapPin className="h-3 w-3 shrink-0 text-zinc-500" />
                <span className="truncate">{locationText}</span>
              </span>
            )}
            {(station.codec || station.bitrate > 0) && (
              <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                {[station.codec, station.bitrate > 0 ? `${station.bitrate}k` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </div>

          {station.tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {station.tags.slice(0, 3).map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-zinc-400 ring-1 ring-white/[0.05]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </button>

      <button
        type="button"
        onClick={() => onToggleFavorite(station)}
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
          isFavorite
            ? 'bg-fuchsia-500/15 text-fuchsia-400 hover:bg-fuchsia-500/25'
            : 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200'
        }`}
        aria-label={isFavorite ? `Quitar ${station.name} de favoritos` : `Guardar ${station.name} en favoritos`}
        title={isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
      >
        <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
      </button>
    </article>
  );
}
