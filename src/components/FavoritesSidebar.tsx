import { Clock, Download, Heart, Plus, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { PlaybackStatus, QuickDialSlots, RadioStation } from '../types/radio';
import {
  createCustomStation,
  exportFavoritesToJson,
  parseAndValidateFavoritesJson,
} from '../utils/favoritesSchema';
import { StationBadge } from './StationBadge';

interface FavoritesSidebarProps {
  favorites: RadioStation[];
  quickDial: QuickDialSlots;
  recent: RadioStation[];
  currentStationId: string | null;
  status: PlaybackStatus;
  activeTab: 'favorites' | 'recent';
  onTabChange: (tab: 'favorites' | 'recent') => void;
  onSelectStation: (station: RadioStation) => void;
  onRemoveFavorite: (station: RadioStation) => void;
  onAddCustomStation: (station: RadioStation) => void;
  onImportFavorites: (imported: RadioStation[], importedQuickDial?: QuickDialSlots) => void;
  onClearRecent: () => void;
}

export function FavoritesSidebar({
  favorites,
  quickDial,
  recent,
  currentStationId,
  status,
  activeTab,
  onTabChange,
  onSelectStation,
  onRemoveFavorite,
  onAddCustomStation,
  onImportFavorites,
  onClearRecent,
}: FavoritesSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customTag, setCustomTag] = useState('');

  const handleCustomSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = createCustomStation({
      name: customName,
      streamUrl: customUrl,
      tag: customTag,
    });

    if (!result.valid) {
      setFeedback({ type: 'error', text: result.error });
      return;
    }

    const alreadyExists = favorites.some(
      (f) => f.streamUrl.toLowerCase() === result.station.streamUrl.toLowerCase()
    );
    if (alreadyExists) {
      setFeedback({ type: 'error', text: 'Esa URL de stream ya está guardada en Favoritos.' });
      return;
    }

    onAddCustomStation(result.station);
    setCustomName('');
    setCustomUrl('');
    setCustomTag('');
    setShowCustomForm(false);
    setFeedback({ type: 'ok', text: `Añadida "${result.station.name}" a Favoritos.` });
  };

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

      onImportFavorites(result.stations, result.quickDial);
      const quickDialCount = result.quickDial
        ? result.quickDial.filter((slot) => slot !== null).length
        : 0;
      const quickDialMsg =
        quickDialCount > 0 ? ` y ${quickDialCount} memorias del Dial rápido` : '';
      const skippedMsg =
        result.skippedCount > 0 ? ` (${result.skippedCount} omitidas por seguridad/duplicado)` : '';
      setFeedback({
        type: 'ok',
        text: `Importadas ${result.stations.length} emisoras válidas${quickDialMsg}${skippedMsg}.`,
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
        <div className="mt-3 space-y-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportFavoritesToJson(favorites, quickDial)}
              disabled={favorites.length === 0 && !quickDial.some(Boolean)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-300 ring-1 ring-white/[0.07] transition hover:bg-white/[0.08] hover:text-white disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Exportar
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-zinc-300 ring-1 ring-white/[0.07] transition hover:bg-white/[0.08] hover:text-white"
            >
              <Upload className="h-3.5 w-3.5 text-fuchsia-400" />
              Importar
            </button>

            <button
              type="button"
              onClick={() => {
                setShowCustomForm((prev) => !prev);
                setFeedback(null);
              }}
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ring-1 transition ${
                showCustomForm
                  ? 'bg-cyan-500/20 text-cyan-200 ring-cyan-400/40'
                  : 'bg-white/[0.04] text-zinc-300 ring-white/[0.07] hover:bg-white/[0.08] hover:text-white'
              }`}
              aria-label="Añadir stream HTTPS personalizado"
              title="Añadir stream HTTPS propio"
            >
              {showCustomForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {showCustomForm && (
            <form
              onSubmit={handleCustomSubmit}
              className="space-y-2 rounded-xl border border-cyan-500/25 bg-[#09090b] p-3"
            >
              <p className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                Añadir stream HTTPS propio
              </p>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Nombre (ej. Mi Radio Lo-Fi)"
                maxLength={90}
                required
                className="w-full rounded-lg border border-white/10 bg-[#121216] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
              />
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://servidor.com/stream"
                required
                className="w-full rounded-lg border border-white/10 bg-[#121216] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
              />
              <input
                type="text"
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                placeholder="Etiqueta opcional (ej. electrónica)"
                maxLength={28}
                className="w-full rounded-lg border border-white/10 bg-[#121216] px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-cyan-400/50 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCustomForm(false)}
                  className="rounded-lg px-2.5 py-1 text-[11px] text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-cyan-500/20 px-3 py-1 text-[11px] font-medium text-cyan-200 ring-1 ring-cyan-400/35 transition hover:bg-cyan-500/30"
                >
                  Guardar
                </button>
              </div>
            </form>
          )}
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
                    <div className="flex items-center gap-1.5">
                      <p
                        className={`truncate text-xs font-medium ${
                          isCurrent ? 'text-cyan-200' : 'text-zinc-200'
                        }`}
                      >
                        {station.name}
                      </p>
                      {(station.isCustom || station.id.startsWith('custom-')) && (
                        <span className="shrink-0 rounded bg-cyan-500/15 px-1 py-0.5 font-mono text-[9px] uppercase tracking-wide text-cyan-300 ring-1 ring-cyan-400/25">
                          Manual
                        </span>
                      )}
                    </div>
                    <p className="truncate text-[11px] text-zinc-500">
                      {[station.state, station.country].filter(Boolean).join(', ') ||
                        station.tags[0] ||
                        'En vivo'}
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
