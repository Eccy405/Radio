import { useEffect, useRef } from 'react';
import type { PlaybackStatus, VisualizerMode } from '../types/radio';

interface AudioVisualizerProps {
  analyserRef: React.RefObject<AnalyserNode | null>;
  status: PlaybackStatus;
  mode: VisualizerMode;
  volume: number;
  isMuted: boolean;
}

const BAR_COUNT = 28;

export function AudioVisualizer({
  analyserRef,
  status,
  mode,
  volume,
  isMuted,
}: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let silentFrames = 0;
    const smoothed = new Float32Array(BAR_COUNT);
    let freqData: Uint8Array<ArrayBuffer> | null = null;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const draw = (time: number) => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      ctx.clearRect(0, 0, width, height);

      const t = time * 0.001;
      const effectiveVol = isMuted ? 0.08 : Math.max(0.22, volume);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height - 2);
      ctx.lineTo(width, height - 2);
      ctx.stroke();

      if (status === 'connecting') {
        const scanX = ((Math.sin(t * 3.4) + 1) / 2) * width;
        const grad = ctx.createLinearGradient(scanX - 45, 0, scanX + 45, 0);
        grad.addColorStop(0, 'rgba(34, 211, 238, 0)');
        grad.addColorStop(0.5, 'rgba(34, 211, 238, 0.85)');
        grad.addColorStop(1, 'rgba(217, 70, 239, 0)');

        ctx.fillStyle = grad;
        ctx.fillRect(scanX - 45, height * 0.45, 90, 3);
        rafId = window.requestAnimationFrame(draw);
        return;
      }

      if (status !== 'playing') {
        const gap = 3;
        const barWidth = Math.max(2, (width - gap * (BAR_COUNT - 1)) / BAR_COUNT);
        ctx.fillStyle = status === 'error' ? 'rgba(244, 63, 94, 0.25)' : 'rgba(113, 113, 122, 0.25)';

        for (let i = 0; i < BAR_COUNT; i++) {
          smoothed[i] *= 0.82;
          const barH = Math.max(3, smoothed[i] * height);
          const x = i * (barWidth + gap);
          ctx.beginPath();
          ctx.roundRect(x, height - barH - 2, barWidth, barH, 2);
          ctx.fill();
        }

        if (smoothed.some((v) => v > 0.01)) {
          rafId = window.requestAnimationFrame(draw);
        }
        return;
      }

      let useRealFft = false;
      const analyser = analyserRef.current;

      if (mode === 'realtime' && analyser) {
        if (!freqData || freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        }
        analyser.getByteFrequencyData(freqData);
        let energy = 0;
        for (let i = 0; i < freqData.length; i++) energy += freqData[i];

        if (energy > 12) {
          silentFrames = 0;
          useRealFft = true;
        } else {
          silentFrames++;
          useRealFft = silentFrames < 45;
        }
      }

      const gap = 3;
      const barWidth = Math.max(2, (width - gap * (BAR_COUNT - 1)) / BAR_COUNT);
      const gradient = ctx.createLinearGradient(0, height, width, 0);
      gradient.addColorStop(0, '#22d3ee');
      gradient.addColorStop(0.55, '#a855f7');
      gradient.addColorStop(1, '#ec4899');
      ctx.fillStyle = gradient;

      for (let i = 0; i < BAR_COUNT; i++) {
        let target = 0;

        if (useRealFft && freqData) {
          const binIndex = Math.min(
            freqData.length - 1,
            Math.floor((i / BAR_COUNT) * (freqData.length * 0.78))
          );
          target = (freqData[binIndex] / 255) * 0.92;
        } else {
          const norm = i / (BAR_COUNT - 1);
          const envelope = Math.sin(norm * Math.PI);
          const wave1 = Math.sin(t * 5.2 + i * 0.42);
          const wave2 = Math.cos(t * 3.1 - i * 0.27);
          const pulse = Math.sin(t * 7.8 + Math.sin(i * 0.9)) * 0.35;
          const combined = (wave1 * 0.45 + wave2 * 0.35 + pulse + 1.15) / 2.2;
          target = Math.max(0.08, Math.min(0.95, combined * (0.35 + envelope * 0.65) * effectiveVol));
        }

        smoothed[i] = smoothed[i] * 0.72 + target * 0.28;
        const barH = Math.max(4, smoothed[i] * (height - 6));
        const x = i * (barWidth + gap);

        ctx.beginPath();
        ctx.roundRect(x, height - barH - 2, barWidth, barH, 2);
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [analyserRef, isMuted, mode, status, volume]);

  return (
    <div className="relative h-10 w-full overflow-hidden rounded-lg bg-zinc-950/70 px-2 py-1 ring-1 ring-white/5">
      <canvas
        ref={canvasRef}
        className="h-full w-full block"
        aria-label="Visualizador de frecuencias de audio"
      />
      {status === 'playing' && (
        <span
          className="pointer-events-none absolute top-1 right-1.5 font-mono text-[9px] uppercase tracking-widest text-zinc-500"
          title={
            mode === 'realtime'
              ? 'Espectro en tiempo real (Web Audio API)'
              : 'Onda reactiva (stream sin CORS)'
          }
        >
          {mode === 'realtime' ? 'FFT' : 'WAVE'}
        </span>
      )}
    </div>
  );
}
