import { Clock, Download, Heart, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { PlaybackStatus, RadioStation } from '../types/radio';
import { exportFavoritesToJson, parseAndValidateFavoritesJson } from '../utils/favoritesSchema';
import { StationBadge } from './StationBadge';

interface FavoritesSidebarProps {
  favorites: RadioStation[];
  recent: RadioStation[];
  currentStationId: string | null;
  status: PlaybackStatus;
  activeTab: 'favorites' | 'recent';
  onTabChange: (tab: 'favorites' | 'recent') => void;
  onSelectStation: (station: RadioStation) => void;
  onRemoveFavorite: (station: RadioStation) => void;
  onImportFavorites: (imported: RadioStation[]) => void;
  onClearRecent: () => void;
}

export function FavoritesSidebar({
  favorites,
  recent,
  currentStationId,
  status,
  activeTab,
  onTabChange,
  onSelectStation,
  onRemoveFavorite,
  onImportFavorites,
  onClearRecent,
}: FavoritesSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidateFavoritesJson(text);
      if (!result.valid) {
        setFeedback({ type: 'error', text: result.error });
        return;
      }

      onImportFavorites(result.stations);
      const skippedMsg =
        result.skippedCount > 0 ? ` (${result.skippedCount} omitidas por seguridad/duplicado)` : '';
      setFeedback({
        type: 'ok',
        text: `Importadas ${result.stations.length} emisoras válidas${skippedMsg}.`,
      });
    } catch {
      setFeedback({ type: 'error', text: 'No se pudo leer el archivo seleccionado.' });
    }
  };

  const items = activeTab === 'favorites' ? favorites : recent;

  return (
    <aside className="flex flex-col rounded-2xl border border-white/[0.07] bg-[#121216] p-4">
      <div className="flex items-center gap-1 rounded-xl bg-zinc-950/80 p-1 ring-1 ring-white/[0.05]">
        <button
          type="button"
          onClick={() => onTabChange('favorites')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
            activeTab === 'favorites'
              ? 'bg-fuchsia-500/20 text-fuchsia-200 ring-1 ring-fuchsia-400/30'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Heart className="h-3.5 w-3.5" />
          Favoritos
          <span className="font-mono text-[10px] opacity-75">({favorites.length})</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('recent')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
            activeTab === 'recent'
              ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/30'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Clock className="h-3.5 w-3.5" />
          Recientes
          <span className="font-mono text-[10px] opacity-75">({recent.length})</span>
        </button>
      </div>

      {activeTab === 'favorites' ? (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportFavoritesToJson(favorites)}
            disabled={favorites.length === 0}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-300 ring-1 ring-white/[0.07] transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            Exportar JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-300 ring-1 ring-white/[0.07] transition hover:bg-white/[0.08] hover:text-white"
          >
            <Upload className="h-3.5 w-3.5 text-fuchsia-400" />
            Importar JSON
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      ) : (
        recent.length > 0 && (
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={onClearRecent}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 transition hover:text-rose-400"
            >
              <Trash2 className="h-3 w-3" />
              Limpiar historial
            </button>
          </div>
        )
      )}

      {feedback && (
        <div
          className={`mt-3 rounded-xl px-3 py-2 text-xs ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/25'
              : 'bg-rose-500/10 text-rose-300 ring-1 ring-rose-500/25'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="mt-3 max-h-[55vh] space-y-2 overflow-y-auto pr-1">
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-xs text-zinc-500">
            {activeTab === 'favorites'
              ? 'Guarda tus emisoras favoritas con el ícono de corazón para tener acceso inmediato.'
              : 'Las emisoras que sintonices aparecerán aquí automáticamente.'}
          </p>
        ) : (
          items.map((station) => {
            const isCurrent = station.id === currentStationId;
            const isLive = isCurrent && status === 'playing';
            return (
              <div
                key={station.id}
                className={`group flex items-center gap-2.5 rounded-xl p-2 transition ${
                  isCurrent
                    ? 'bg-cyan-500/10 ring-1 ring-cyan-400/30'
                    : 'hover:bg-white/[0.04]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectStation(station)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <StationBadge
                    id={station.id}
                    name={station.name}
                    size="sm"
                    isActive={isLive}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-xs font-medium ${
                        isCurrent ? 'text-cyan-200' : 'text-zinc-200'
                      }`}
                    >
                      {station.name}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500">
                      {[station.state, station.country].filter(Boolean).join(', ') || 'En vivo'}
                    </p>
                  </div>
                </button>

                {activeTab === 'favorites' && (
                  <button
                    type="button"
                    onClick={() => onRemoveFavorite(station)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-500 opacity-70 transition hover:bg-rose-500/15 hover:text-rose-400 hover:opacity-100"
                    aria-label={`Quitar ${station.name} de favoritos`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
