import { Radio } from 'lucide-react';

interface StationBadgeProps {
  id: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
  isActive?: boolean;
}

const PALETTES = [
  'from-cyan-500/25 via-sky-500/15 to-fuchsia-600/25 text-cyan-200 ring-cyan-400/25',
  'from-fuchsia-500/25 via-purple-500/15 to-indigo-600/25 text-fuchsia-200 ring-fuchsia-400/25',
  'from-violet-500/25 via-indigo-500/15 to-cyan-500/25 text-violet-200 ring-violet-400/25',
  'from-emerald-500/25 via-teal-500/15 to-cyan-600/25 text-emerald-200 ring-emerald-400/25',
  'from-rose-500/25 via-fuchsia-500/15 to-purple-600/25 text-rose-200 ring-rose-400/25',
  'from-amber-500/25 via-rose-500/15 to-fuchsia-600/25 text-amber-200 ring-amber-400/25',
] as const;

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

function extractDialOrInitials(name: string): { label: string; isFreq: boolean } {
  const freqMatch = name.match(/\b(8[7-9]|9\d|10[0-8])\.\d\b/);
  if (freqMatch) {
    return { label: freqMatch[0], isFreq: true };
  }

  const words = name
    .replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return { label: 'FM', isFreq: false };
  if (words.length === 1) return { label: words[0].slice(0, 2).toUpperCase(), isFreq: false };
  return {
    label: `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase(),
    isFreq: false,
  };
}

export function StationBadge({ id, name, size = 'md', isActive = false }: StationBadgeProps) {
  const palette = PALETTES[hashString(`${id}:${name}`) % PALETTES.length];
  const { label, isFreq } = extractDialOrInitials(name);

  const sizeClasses =
    size === 'sm'
      ? 'h-9 w-9 rounded-lg text-[11px]'
      : size === 'lg'
        ? 'h-12 w-12 rounded-xl text-sm'
        : 'h-11 w-11 rounded-xl text-xs';

  return (
    <div
      className={`relative flex shrink-0 flex-col items-center justify-center bg-gradient-to-br ring-1 select-none font-mono font-semibold tracking-tight transition-all ${palette} ${sizeClasses} ${
        isActive ? 'ring-cyan-400/70 shadow-[0_0_16px_rgba(34,211,238,0.28)]' : ''
      }`}
      aria-hidden="true"
    >
      {isFreq ? (
        <>
          <span className="leading-none">{label}</span>
          <span className="mt-0.5 text-[8px] font-normal tracking-widest opacity-70">FM</span>
        </>
      ) : (
        <>
          <span className="leading-none">{label}</span>
          <Radio className="mt-0.5 h-2.5 w-2.5 opacity-60" />
        </>
      )}
    </div>
  );
}
