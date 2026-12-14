import { Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { PlaybackStatus, QuickDialSlots, RadioStation } from '../types/radio';

interface QuickDialProps {
  slots: QuickDialSlots;
  currentStation: RadioStation | null;
  status: PlaybackStatus;
  onSelectStation: (station: RadioStation) => void;
  onSaveSlot: (index: number, station: RadioStation) => void;
  onClearSlot: (index: number) => void;
}

export function QuickDial({
  slots,
  currentStation,
  status,
  onSelectStation,
  onSaveSlot,
  onClearSlot,
}: QuickDialProps) {
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const showNotice = (message: string) => {
    setNotice(message);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice(null);
      noticeTimerRef.current = null;
    }, 2800);
  };

  return (
    <div className="mt-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
          Dial rápido · 1–5
        </span>
        {notice && (
          <span className="truncate text-[11px] text-amber-300/90" role="status">
            {notice}
          </span>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:grid md:grid-cols-5 md:overflow-visible md:pb-0">
        {slots.map((station, index) => {
          const slotNumber = index + 1;

          if (!station) {
            return (
              <button
                key={`slot-empty-${slotNumber}`}
                type="button"
                onClick={() => {
                  if (currentStation) {
                    onSaveSlot(index, currentStation);
                    setNotice(null);
                  } else {
                    showNotice(`Sintoniza una emisora para guardarla en la memoria ${slotNumber}.`);
                  }
                }}
                title={
                  currentStation
                    ? `Guardar «${currentStation.name}» en la memoria ${slotNumber}`
                    : `Memoria ${slotNumber} vacía (sintoniza una emisora para guardar)`
                }
                aria-label={`Guardar emisora actual en memoria ${slotNumber}`}
                className="flex h-10 min-w-[116px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/10 bg-[#121216]/50 px-2.5 text-xs text-zinc-500 transition hover:border-violet-400/35 hover:bg-violet-500/10 hover:text-violet-200 md:min-w-0"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono text-[11px] font-medium">{slotNumber}</span>
              </button>
            );
          }

          const isCurrent = currentStation?.id === station.id;
          const isPlaying = isCurrent && status === 'playing';
          const isConnecting = isCurrent && status === 'connecting';

          return (
            <div
              key={`slot-${slotNumber}-${station.id}`}
              className={`group flex h-10 min-w-[152px] shrink-0 items-center gap-1.5 rounded-xl border px-2 transition md:min-w-0 ${
                isPlaying || isConnecting
                  ? 'border-cyan-400/45 bg-cyan-500/12 text-cyan-100 shadow-[0_0_16px_rgba(34,211,238,0.12)]'
                  : isCurrent
                    ? 'border-violet-400/35 bg-violet-500/12 text-violet-100'
                    : 'border-white/[0.08] bg-[#121216] text-zinc-200 hover:border-violet-400/35 hover:bg-[#16161d]'
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectStation(station)}
                title={`Memoria ${slotNumber}: ${station.name} (Tecla ${slotNumber})`}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold transition ${
                    isPlaying
                      ? 'bg-cyan-400 text-zinc-950'
                      : isCurrent
                        ? 'bg-violet-400/30 text-violet-100'
                        : 'bg-white/[0.07] text-zinc-400 group-hover:bg-violet-500/20 group-hover:text-violet-200'
                  }`}
                >
                  {slotNumber}
                </span>
                <span className="truncate text-xs font-medium">{station.name}</span>
                {isPlaying && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400"
                    aria-hidden="true"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearSlot(index);
                }}
                aria-label={`Quitar ${station.name} de la memoria ${slotNumber}`}
                title={`Liberar memoria ${slotNumber}`}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-zinc-500 opacity-75 transition hover:bg-rose-500/15 hover:text-rose-300 hover:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
