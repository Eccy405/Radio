import type Hls from 'hls.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isHlsStreamUrl,
  isValidSecureStreamUrl,
  sanitizePlainText,
} from '../services/radioBrowser';
import type { PlaybackStatus, RadioStation, VisualizerMode } from '../types/radio';
import { getSharedAudioContext, playTuningStatic } from '../utils/radioStatic';

const CONNECTION_TIMEOUT_MS = 8000;
const PLAYBACK_VERIFY_MS = 3500;
const CORS_PROBE_TIMEOUT_MS = 450;
const MAX_AUTO_RECONNECTS = 2;
const RECONNECT_BASE_DELAY_MS = 1600;

const VOLUME_STORAGE_KEY = 'black-dragon-fm:volume';
const STATIC_STORAGE_KEY = 'black-dragon-fm:static-sfx';
const MONO_STORAGE_KEY = 'black-dragon-fm:mono';
const LAST_STATION_STORAGE_KEY = 'black-dragon-fm:last-station';
const MONO_GAIN_COMPENSATION = 1.1;

function readStoredLastStation(): RadioStation | null {
  try {
    const raw = window.localStorage.getItem(LAST_STATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

    const id = sanitizePlainText(parsed.id, 64);
    const name = sanitizePlainText(parsed.name, 90);
    const streamUrl = typeof parsed.streamUrl === 'string' ? parsed.streamUrl.trim() : '';
    if (!id || !name || !isValidSecureStreamUrl(streamUrl)) return null;

    const rawTags = Array.isArray(parsed.tags) ? parsed.tags : [];
    const tags: string[] = [];
    for (const t of rawTags) {
      const clean = sanitizePlainText(t, 28).toLowerCase();
      if (clean && !tags.includes(clean)) tags.push(clean);
      if (tags.length >= 6) break;
    }

    const fallbackStreamUrl =
      typeof parsed.fallbackStreamUrl === 'string' &&
      isValidSecureStreamUrl(parsed.fallbackStreamUrl)
        ? parsed.fallbackStreamUrl.trim()
        : undefined;

    return {
      id,
      name,
      streamUrl,
      ...(fallbackStreamUrl ? { fallbackStreamUrl } : {}),
      country: sanitizePlainText(parsed.country, 60),
      countryCode: sanitizePlainText(parsed.countryCode, 4).toUpperCase(),
      state: sanitizePlainText(parsed.state, 60),
      tags,
      codec: sanitizePlainText(parsed.codec, 16).toUpperCase(),
      bitrate:
        typeof parsed.bitrate === 'number' && Number.isFinite(parsed.bitrate) && parsed.bitrate >= 0
          ? Math.round(parsed.bitrate)
          : 0,
      clicks:
        typeof parsed.clicks === 'number' && Number.isFinite(parsed.clicks) && parsed.clicks >= 0
          ? Math.round(parsed.clicks)
          : 0,
      votes:
        typeof parsed.votes === 'number' && Number.isFinite(parsed.votes) && parsed.votes >= 0
          ? Math.round(parsed.votes)
          : 0,
      language: sanitizePlainText(parsed.language, 40),
      ...(parsed.isHls === true || isHlsStreamUrl(streamUrl) ? { isHls: true } : {}),
      ...(parsed.isCustom === true || id.startsWith('custom-') ? { isCustom: true } : {}),
    };
  } catch {
    return null;
  }
}

function writeStoredLastStation(station: RadioStation): void {
  try {
    window.localStorage.setItem(LAST_STATION_STORAGE_KEY, JSON.stringify(station));
  } catch {
    // Ignorar errores de cuota o modo privado
  }
}

function readStoredVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw === null) return 0.8;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.8;
  } catch {
    return 0.8;
  }
}

function readStoredStaticEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(STATIC_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

function readStoredMonoEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(MONO_STORAGE_KEY);
    return raw === 'true';
  } catch {
    return false;
  }
}

async function probeCorsSupport(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), CORS_PROBE_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      signal: controller.signal,
    });
    controller.abort();
    return res.ok || (res.status >= 200 && res.status < 400);
  } catch {
    return false;
  } finally {
    window.clearTimeout(timer);
  }
}

interface UseRadioPlayerOptions {
  onStationPlayed?: (station: RadioStation) => void;
  onNext?: () => void;
  onPrev?: () => void;
}

export function useRadioPlayer(options: UseRadioPlayerOptions = {}) {
  const [initialStation] = useState<RadioStation | null>(() => readStoredLastStation());
  const [currentStation, setCurrentStation] = useState<RadioStation | null>(initialStation);
  const [status, setStatus] = useState<PlaybackStatus>(initialStation ? 'paused' : 'idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('idle');
  const [volume, setVolumeState] = useState<number>(readStoredVolume);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [staticEnabled, setStaticEnabledState] = useState<boolean>(readStoredStaticEnabled);
  const [isMono, setIsMonoState] = useState<boolean>(readStoredMonoEnabled);
  const [canToggleMono, setCanToggleMono] = useState<boolean>(false);

  const plainAudioRef = useRef<HTMLAudioElement | null>(null);
  const corsAudioRef = useRef<HTMLAudioElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const activeEngineRef = useRef<'plain' | 'cors'>('plain');
  const preferredEngineRef = useRef<{ stationId: string; engine: 'plain' | 'cors' } | null>(null);
  const usedFallbackUrlRef = useRef<boolean>(false);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const corsSourceConnectedRef = useRef<boolean>(false);

  const attemptIdRef = useRef<number>(0);
  const timeoutRef = useRef<number | null>(null);
  const watchdogRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const shouldAutoPlayRef = useRef<boolean>(false);
  const hadPlayedInSessionRef = useRef<boolean>(false);
  const tuneStationRef = useRef<
    (
      station: RadioStation,
      opts?: { isAutoReconnect?: boolean; isResume?: boolean; useFallbackUrl?: boolean }
    ) => Promise<void>
  | null>(null);
  const currentStationRef = useRef<RadioStation | null>(null);
  const statusRef = useRef<PlaybackStatus>('idle');
  const volumeRef = useRef<number>(volume);
  const isMutedRef = useRef<boolean>(isMuted);
  const staticEnabledRef = useRef<boolean>(staticEnabled);
  const isMonoRef = useRef<boolean>(isMono);

  const onStationPlayedRef = useRef(options.onStationPlayed);
  const onNextRef = useRef(options.onNext);
  const onPrevRef = useRef(options.onPrev);

  useEffect(() => {
    onStationPlayedRef.current = options.onStationPlayed;
    onNextRef.current = options.onNext;
    onPrevRef.current = options.onPrev;
  }, [options.onStationPlayed, options.onNext, options.onPrev]);

  useEffect(() => {
    currentStationRef.current = currentStation;
  }, [currentStation]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    volumeRef.current = volume;
    isMutedRef.current = isMuted;
    const effective = isMuted ? 0 : volume;
    if (plainAudioRef.current) plainAudioRef.current.volume = effective;
    if (corsAudioRef.current) corsAudioRef.current.volume = effective;
  }, [volume, isMuted]);

  const applyAudioChannelRouting = useCallback((mono: boolean) => {
    const ctx = getSharedAudioContext();
    if (ctx) {
      try {
        if (ctx.destination.maxChannelCount >= 1) {
          ctx.destination.channelCount = Math.min(2, ctx.destination.maxChannelCount);
        }
        ctx.destination.channelInterpretation = 'speakers';
      } catch {
        // Ignorar si el navegador restringe cambios en destination
      }
    }

    const analyser = analyserRef.current;
    if (analyser) {
      analyser.channelInterpretation = 'speakers';
    }

    const outputGain = outputGainRef.current;
    if (!outputGain) return;

    outputGain.channelInterpretation = 'speakers';
    if (mono) {
      outputGain.channelCount = 1;
      outputGain.channelCountMode = 'explicit';
    } else {
      outputGain.channelCount = 2;
      outputGain.channelCountMode = 'max';
    }

    const targetGain = mono ? MONO_GAIN_COMPENSATION : 1.0;
    if (ctx) {
      outputGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.015);
    } else {
      outputGain.gain.value = targetGain;
    }
  }, []);

  useEffect(() => {
    staticEnabledRef.current = staticEnabled;
  }, [staticEnabled]);

  useEffect(() => {
    isMonoRef.current = isMono;
    applyAudioChannelRouting(isMono);
  }, [applyAudioChannelRouting, isMono]);

  const clearConnectionTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const clearWatchdog = useCallback(() => {
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const destroyHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const stopAudioElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    el.onplaying = null;
    el.ontimeupdate = null;
    el.onwaiting = null;
    el.onpause = null;
    el.onerror = null;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }, []);

  const failAttempt = useCallback(
    (attemptId: number, message: string) => {
      if (attemptIdRef.current !== attemptId) return;
      clearConnectionTimer();
      clearWatchdog();
      clearReconnectTimer();
      destroyHls();
      stopAudioElement(plainAudioRef.current);
      stopAudioElement(corsAudioRef.current);

      const station = currentStationRef.current;
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      // Si se perdió la red temporalmente mientras el usuario quería escuchar, esperar evento 'online'
      if (shouldAutoPlayRef.current && station && isOffline) {
        setStatus('connecting');
        setVisualizerMode('idle');
        setErrorMessage(null);
        return;
      }

      // Si la emisora tiene fallbackStreamUrl HTTPS válido y aún no se ha intentado, probarlo una vez
      if (
        shouldAutoPlayRef.current &&
        station &&
        !usedFallbackUrlRef.current &&
        station.fallbackStreamUrl &&
        isValidSecureStreamUrl(station.fallbackStreamUrl)
      ) {
        usedFallbackUrlRef.current = true;
        setStatus('connecting');
        setVisualizerMode('idle');
        setErrorMessage(null);
        void tuneStationRef.current?.(station, { useFallbackUrl: true });
        return;
      }

      // Reconexión automática (máximo 2 intentos) si el stream ya había sonado o hubo corte de red móvil
      if (
        shouldAutoPlayRef.current &&
        station &&
        hadPlayedInSessionRef.current &&
        reconnectAttemptsRef.current < MAX_AUTO_RECONNECTS
      ) {
        reconnectAttemptsRef.current += 1;
        const delayMs = RECONNECT_BASE_DELAY_MS * reconnectAttemptsRef.current;
        setStatus('connecting');
        setVisualizerMode('idle');
        setErrorMessage(null);
        reconnectTimerRef.current = window.setTimeout(() => {
          if (!shouldAutoPlayRef.current || !currentStationRef.current) return;
          void tuneStationRef.current?.(currentStationRef.current, { isAutoReconnect: true });
        }, delayMs);
        return;
      }

      setStatus('error');
      setVisualizerMode('idle');
      setCanToggleMono(false);
      setErrorMessage(message);
    },
    [clearConnectionTimer, clearReconnectTimer, clearWatchdog, destroyHls, stopAudioElement]
  );

  const ensureAudioElements = useCallback(() => {
    if (!plainAudioRef.current) {
      const plain = new Audio();
      plain.preload = 'none';
      plain.setAttribute('playsinline', 'true');
      (plain as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      plain.volume = isMutedRef.current ? 0 : volumeRef.current;
      plainAudioRef.current = plain;
    }
    if (!corsAudioRef.current) {
      const cors = new Audio();
      cors.crossOrigin = 'anonymous';
      cors.preload = 'none';
      cors.setAttribute('playsinline', 'true');
      (cors as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      cors.volume = isMutedRef.current ? 0 : volumeRef.current;
      corsAudioRef.current = cors;
    }
  }, []);

  const ensureCorsAnalyser = useCallback(() => {
    if (corsSourceConnectedRef.current || !corsAudioRef.current) {
      if (corsSourceConnectedRef.current) {
        applyAudioChannelRouting(isMonoRef.current);
      }
      return;
    }
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    try {
      try {
        if (ctx.destination.maxChannelCount >= 1) {
          ctx.destination.channelCount = Math.min(2, ctx.destination.maxChannelCount);
        }
        ctx.destination.channelInterpretation = 'speakers';
      } catch {
        // Ignorar si el navegador restringe cambios en destination
      }

      const source = ctx.createMediaElementSource(corsAudioRef.current);
      source.channelInterpretation = 'speakers';

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.82;
      analyser.channelInterpretation = 'speakers';

      const outputGain = ctx.createGain();
      outputGain.channelInterpretation = 'speakers';

      source.connect(analyser);
      analyser.connect(outputGain);
      outputGain.connect(ctx.destination);

      analyserRef.current = analyser;
      outputGainRef.current = outputGain;
      corsSourceConnectedRef.current = true;

      applyAudioChannelRouting(isMonoRef.current);
    } catch {
      analyserRef.current = null;
      outputGainRef.current = null;
    }
  }, [applyAudioChannelRouting]);

  const attachAudioLifecycle = useCallback(
    (
      audio: HTMLAudioElement,
      station: RadioStation,
      engine: 'plain' | 'cors',
      attemptId: number,
      onErrorFallback?: () => void
    ) => {
      let hasRecordedPlay = false;
      let startTime: number | null = null;
      let baselineTime = 0;
      let waitingBaselineTime: number | null = null;

      const enterPlayingState = (verifyProgress: boolean) => {
        if (attemptIdRef.current !== attemptId) return;
        waitingBaselineTime = null;
        baselineTime = audio.currentTime;
        hadPlayedInSessionRef.current = true;
        reconnectAttemptsRef.current = 0;
        clearConnectionTimer();
        clearReconnectTimer();
        setStatus('playing');
        setErrorMessage(null);
        preferredEngineRef.current = { stationId: station.id, engine };
        const hasCorsGraph = engine === 'cors' && Boolean(outputGainRef.current);
        setCanToggleMono(hasCorsGraph);
        if (hasCorsGraph) {
          applyAudioChannelRouting(isMonoRef.current);
        }
        setVisualizerMode(engine === 'cors' && analyserRef.current ? 'realtime' : 'reactive');

        if (!hasRecordedPlay) {
          hasRecordedPlay = true;
          onStationPlayedRef.current?.(station);
        }

        clearWatchdog();
        if (verifyProgress) {
          // Verificar que currentTime realmente avance (sin exigir readyState >= 3 para compatibilidad AAC+)
          watchdogRef.current = window.setTimeout(() => {
            if (attemptIdRef.current !== attemptId || statusRef.current !== 'playing') return;
            if (audio.paused) return;
            const advanced = audio.currentTime > baselineTime + 0.1;
            if (!advanced) {
              failAttempt(attemptId, 'Stream sin audio o incompatible.');
            }
          }, PLAYBACK_VERIFY_MS);
        }
      };

      audio.onplaying = () => {
        if (attemptIdRef.current !== attemptId || audio.paused) return;
        if (startTime === null) {
          startTime = audio.currentTime;
        }
        const alreadyAdvanced = audio.currentTime > startTime + 0.15;
        if (statusRef.current !== 'playing') {
          enterPlayingState(!alreadyAdvanced);
        } else if (alreadyAdvanced) {
          clearWatchdog();
        }
      };

      audio.ontimeupdate = () => {
        if (attemptIdRef.current !== attemptId || audio.paused) return;
        if (startTime === null) {
          startTime = audio.currentTime;
        }

        if (statusRef.current === 'connecting') {
          if (waitingBaselineTime !== null && audio.currentTime > waitingBaselineTime + 0.1) {
            enterPlayingState(false);
            return;
          }
          if (audio.currentTime > startTime + 0.15) {
            enterPlayingState(false);
            return;
          }
        }

        if (watchdogRef.current !== null && audio.currentTime > baselineTime + 0.15) {
          clearWatchdog();
        }
      };

      audio.onwaiting = () => {
        if (attemptIdRef.current !== attemptId) return;
        if (statusRef.current === 'playing') {
          waitingBaselineTime = audio.currentTime;
          setStatus('connecting');
        }
      };

      audio.onpause = () => {
        if (attemptIdRef.current !== attemptId) return;
        if (statusRef.current === 'playing') {
          clearWatchdog();
          setStatus('paused');
          setVisualizerMode('idle');
        }
      };

      audio.onerror = () => {
        if (attemptIdRef.current !== attemptId) return;
        if (onErrorFallback) {
          onErrorFallback();
          return;
        }
        failAttempt(attemptId, 'Stream sin audio o incompatible.');
      };
    },
    [applyAudioChannelRouting, clearConnectionTimer, clearReconnectTimer, clearWatchdog, failAttempt]
  );

  const startPlaybackOnEngine = useCallback(
    (
      station: RadioStation,
      streamUrl: string,
      engine: 'plain' | 'cors',
      attemptId: number,
      allowFallbackToPlain: boolean
    ) => {
      ensureAudioElements();
      const audio = engine === 'cors' ? corsAudioRef.current : plainAudioRef.current;
      const other = engine === 'cors' ? plainAudioRef.current : corsAudioRef.current;
      if (!audio) return;

      destroyHls();
      clearWatchdog();
      stopAudioElement(other);
      stopAudioElement(audio);
      activeEngineRef.current = engine;

      if (engine === 'cors') {
        ensureCorsAnalyser();
        const hasCorsGraph = Boolean(outputGainRef.current);
        setCanToggleMono(hasCorsGraph);
        if (hasCorsGraph) {
          applyAudioChannelRouting(isMonoRef.current);
        }
        const ctx = getSharedAudioContext();
        if (ctx && ctx.state === 'suspended') {
          void ctx.resume().then(() => {
            applyAudioChannelRouting(isMonoRef.current);
          }).catch(() => {});
        }
      } else {
        setCanToggleMono(false);
      }

      const fallback =
        engine === 'cors' && allowFallbackToPlain
          ? () => startPlaybackOnEngine(station, streamUrl, 'plain', attemptId, false)
          : undefined;

      attachAudioLifecycle(audio, station, engine, attemptId, fallback);

      audio.volume = isMutedRef.current ? 0 : volumeRef.current;
      audio.src = streamUrl;
      audio.load();

      void audio.play().catch((err) => {
        if (attemptIdRef.current !== attemptId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (fallback) {
          fallback();
          return;
        }
        failAttempt(attemptId, 'Stream sin audio o incompatible.');
      });
    },
    [
      applyAudioChannelRouting,
      attachAudioLifecycle,
      clearWatchdog,
      destroyHls,
      ensureAudioElements,
      ensureCorsAnalyser,
      failAttempt,
      stopAudioElement,
    ]
  );

  const startHlsPlayback = useCallback(
    async (station: RadioStation, streamUrl: string, attemptId: number) => {
      ensureAudioElements();
      const audio = plainAudioRef.current;
      if (!audio) return;

      destroyHls();
      clearWatchdog();
      stopAudioElement(corsAudioRef.current);
      stopAudioElement(audio);
      activeEngineRef.current = 'plain';
      setCanToggleMono(false);

      let HlsCtor: typeof Hls;
      try {
        const mod = await import('hls.js');
        HlsCtor = mod.default;
      } catch {
        failAttempt(attemptId, 'No se pudo cargar el decodificador HLS.');
        return;
      }

      if (attemptIdRef.current !== attemptId) return;

      if (!HlsCtor.isSupported()) {
        failAttempt(attemptId, 'Tu navegador no soporta streams HLS.');
        return;
      }

      attachAudioLifecycle(audio, station, 'plain', attemptId);
      audio.volume = isMutedRef.current ? 0 : volumeRef.current;

      const hls = new HlsCtor({
        enableWorker: false,
        lowLatencyMode: false,
      });
      hlsRef.current = hls;

      hls.on(HlsCtor.Events.MEDIA_ATTACHED, () => {
        if (attemptIdRef.current !== attemptId) return;
        hls.loadSource(streamUrl);
      });

      hls.on(HlsCtor.Events.MANIFEST_PARSED, () => {
        if (attemptIdRef.current !== attemptId) return;
        void audio.play().catch((err) => {
          if (attemptIdRef.current !== attemptId) return;
          if (err instanceof DOMException && err.name === 'AbortError') return;
          failAttempt(attemptId, 'Stream sin audio o incompatible.');
        });
      });

      hls.on(HlsCtor.Events.ERROR, (_event, data) => {
        if (attemptIdRef.current !== attemptId) return;
        if (data.fatal) {
          failAttempt(attemptId, 'Stream sin audio o incompatible.');
        }
      });

      hls.attachMedia(audio);
    },
    [
      attachAudioLifecycle,
      clearWatchdog,
      destroyHls,
      ensureAudioElements,
      failAttempt,
      stopAudioElement,
    ]
  );

  const tuneStation = useCallback(
    async (
      station: RadioStation,
      tuneOpts?: { isAutoReconnect?: boolean; isResume?: boolean; useFallbackUrl?: boolean }
    ) => {
      const isAutoReconnect = tuneOpts?.isAutoReconnect === true;
      const isResume = tuneOpts?.isResume === true;
      const useFallbackUrl =
        tuneOpts?.useFallbackUrl === true &&
        Boolean(station.fallbackStreamUrl) &&
        isValidSecureStreamUrl(station.fallbackStreamUrl);
      const targetStreamUrl =
        useFallbackUrl && station.fallbackStreamUrl
          ? station.fallbackStreamUrl.trim()
          : station.streamUrl;

      const attemptId = ++attemptIdRef.current;
      shouldAutoPlayRef.current = true;
      clearConnectionTimer();
      clearWatchdog();
      clearReconnectTimer();
      destroyHls();

      if (!isAutoReconnect && !useFallbackUrl) {
        reconnectAttemptsRef.current = 0;
        hadPlayedInSessionRef.current = false;
        usedFallbackUrlRef.current = false;
      }

      const isBackground =
        typeof document !== 'undefined' && document.visibilityState === 'hidden';

      if (
        !isAutoReconnect &&
        !isResume &&
        !useFallbackUrl &&
        !isBackground &&
        staticEnabledRef.current &&
        !isMutedRef.current
      ) {
        playTuningStatic(volumeRef.current);
      }

      stopAudioElement(plainAudioRef.current);
      stopAudioElement(corsAudioRef.current);

      setCurrentStation(station);
      writeStoredLastStation(station);
      setStatus('connecting');
      setErrorMessage(null);
      setVisualizerMode('idle');
      setCanToggleMono(false);

      timeoutRef.current = window.setTimeout(() => {
        failAttempt(attemptId, 'Stream sin audio o incompatible.');
      }, CONNECTION_TIMEOUT_MS);

      const isHls = useFallbackUrl
        ? isHlsStreamUrl(targetStreamUrl)
        : station.isHls === true || isHlsStreamUrl(targetStreamUrl);
      if (isHls) {
        ensureAudioElements();
        const supportsNativeHls =
          plainAudioRef.current?.canPlayType('application/vnd.apple.mpegurl') !== '';
        if (!supportsNativeHls) {
          void startHlsPlayback(station, targetStreamUrl, attemptId);
          return;
        }
      }

      // En segundo plano (pantalla bloqueada / Bluetooth) usar siempre plainAudioRef sin AudioContext
      if (isBackground) {
        startPlaybackOnEngine(station, targetStreamUrl, 'plain', attemptId, false);
        return;
      }

      // Al reanudar la misma emisora, respetar el modo conocido (CORS vs. directo) y reconectar en vivo
      if (
        isResume &&
        !useFallbackUrl &&
        preferredEngineRef.current?.stationId === station.id
      ) {
        const knownEngine = preferredEngineRef.current.engine;
        startPlaybackOnEngine(
          station,
          targetStreamUrl,
          knownEngine,
          attemptId,
          knownEngine === 'cors'
        );
        return;
      }

      const supportsCors = await probeCorsSupport(targetStreamUrl);
      if (attemptIdRef.current !== attemptId) return;

      if (supportsCors) {
        startPlaybackOnEngine(station, targetStreamUrl, 'cors', attemptId, true);
      } else {
        startPlaybackOnEngine(station, targetStreamUrl, 'plain', attemptId, false);
      }
    },
    [
      clearConnectionTimer,
      clearReconnectTimer,
      clearWatchdog,
      destroyHls,
      ensureAudioElements,
      failAttempt,
      startHlsPlayback,
      startPlaybackOnEngine,
      stopAudioElement,
    ]
  );

  useEffect(() => {
    tuneStationRef.current = tuneStation;
  }, [tuneStation]);

  const pause = useCallback(() => {
    attemptIdRef.current++;
    shouldAutoPlayRef.current = false;
    reconnectAttemptsRef.current = 0;
    clearConnectionTimer();
    clearWatchdog();
    clearReconnectTimer();
    destroyHls();
    // Detener la descarga de búfer en segundo plano sin perder la emisora seleccionada
    stopAudioElement(plainAudioRef.current);
    stopAudioElement(corsAudioRef.current);
    if (currentStationRef.current) {
      setStatus('paused');
    } else {
      setStatus('idle');
    }
    setVisualizerMode('idle');
  }, [clearConnectionTimer, clearReconnectTimer, clearWatchdog, destroyHls, stopAudioElement]);

  const togglePlayPause = useCallback(() => {
    const station = currentStationRef.current;
    if (!station) return;

    if (statusRef.current === 'playing' || statusRef.current === 'connecting') {
      pause();
      return;
    }

    // Siempre reconectar en vivo al reanudar tras una pausa
    void tuneStation(station, { isResume: true });
  }, [pause, tuneStation]);

  const retry = useCallback(() => {
    if (currentStationRef.current) {
      void tuneStation(currentStationRef.current);
    }
  }, [tuneStation]);

  const stop = useCallback(() => {
    attemptIdRef.current++;
    shouldAutoPlayRef.current = false;
    reconnectAttemptsRef.current = 0;
    hadPlayedInSessionRef.current = false;
    clearConnectionTimer();
    clearWatchdog();
    clearReconnectTimer();
    destroyHls();
    stopAudioElement(plainAudioRef.current);
    stopAudioElement(corsAudioRef.current);
    setStatus('idle');
    setErrorMessage(null);
    setVisualizerMode('idle');
    setCanToggleMono(false);
  }, [clearConnectionTimer, clearReconnectTimer, clearWatchdog, destroyHls, stopAudioElement]);

  const setVolume = useCallback((nextVolume: number) => {
    const clamped = Math.min(1, Math.max(0, nextVolume));
    setVolumeState(clamped);
    if (clamped > 0 && isMutedRef.current) {
      setIsMuted(false);
    }
    try {
      window.localStorage.setItem(VOLUME_STORAGE_KEY, String(clamped));
    } catch {
      // Ignorar
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const toggleStaticEnabled = useCallback(() => {
    setStaticEnabledState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STATIC_STORAGE_KEY, String(next));
      } catch {
        // Ignorar
      }
      return next;
    });
  }, []);

  const toggleMono = useCallback(() => {
    setIsMonoState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(MONO_STORAGE_KEY, String(next));
      } catch {
        // Ignorar
      }
      return next;
    });
  }, []);

  // Metadatos nativos de pantalla bloqueada y notificación (solo íconos locales del mismo origen)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    try {
      if (currentStation) {
        const location = [currentStation.state, currentStation.country].filter(Boolean).join(', ');
        const origin = typeof window !== 'undefined' ? window.location.origin : '';
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentStation.name,
          artist: location || 'Black Dragon FM',
          album: 'Black Dragon FM · En vivo',
          artwork: origin
            ? [
                {
                  src: `${origin}/black-dragon-icon-192.png`,
                  sizes: '192x192',
                  type: 'image/png',
                },
                {
                  src: `${origin}/black-dragon-icon-maskable-512.png`,
                  sizes: '512x512',
                  type: 'image/png',
                },
                {
                  src: `${origin}/black-dragon-icon.png`,
                  sizes: '512x512',
                  type: 'image/png',
                },
              ]
            : [],
        });
      } else {
        navigator.mediaSession.metadata = null;
      }
    } catch {
      // Ignorar si el navegador no soporta MediaMetadata
    }
  }, [currentStation]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.playbackState =
        status === 'playing' ? 'playing' : status === 'paused' ? 'paused' : 'none';
    } catch {
      // Ignorar si playbackState es de solo lectura
    }
  }, [status]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const ms = navigator.mediaSession;
    const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignorar acciones no soportadas
      }
    };

    safeSet('play', () => {
      if (currentStationRef.current) void tuneStation(currentStationRef.current, { isResume: true });
    });
    safeSet('pause', () => pause());
    safeSet('stop', () => stop());
    safeSet('previoustrack', () => onPrevRef.current?.());
    safeSet('nexttrack', () => onNextRef.current?.());

    return () => {
      safeSet('play', null);
      safeSet('pause', null);
      safeSet('stop', null);
      safeSet('previoustrack', null);
      safeSet('nexttrack', null);
    };
  }, [pause, stop, tuneStation]);

  // Recuperar AudioContext al volver a primer plano y reconectar ante cambios de red móvil (Wi-Fi <-> datos)
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (statusRef.current === 'playing') {
        const ctx = getSharedAudioContext();
        if (ctx && ctx.state === 'suspended') {
          void ctx.resume().then(() => {
            if (activeEngineRef.current === 'cors') {
              applyAudioChannelRouting(isMonoRef.current);
            }
          }).catch(() => {});
        } else if (activeEngineRef.current === 'cors') {
          applyAudioChannelRouting(isMonoRef.current);
        }
      }
    };

    const handleOnline = () => {
      if (!shouldAutoPlayRef.current || !currentStationRef.current) return;
      if (statusRef.current === 'error' || statusRef.current === 'connecting') {
        clearReconnectTimer();
        reconnectAttemptsRef.current = 0;
        reconnectTimerRef.current = window.setTimeout(() => {
          if (!shouldAutoPlayRef.current || !currentStationRef.current) return;
          void tuneStationRef.current?.(currentStationRef.current, { isAutoReconnect: true });
        }, 900);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [applyAudioChannelRouting, clearReconnectTimer]);

  useEffect(() => {
    return () => {
      clearConnectionTimer();
      clearWatchdog();
      clearReconnectTimer();
      destroyHls();
      stopAudioElement(plainAudioRef.current);
      stopAudioElement(corsAudioRef.current);
    };
  }, [clearConnectionTimer, clearReconnectTimer, clearWatchdog, destroyHls, stopAudioElement]);

  return {
    currentStation,
    status,
    errorMessage,
    visualizerMode,
    analyserRef,
    volume,
    isMuted,
    staticEnabled,
    isMono,
    canToggleMono,
    tuneStation,
    pause,
    togglePlayPause,
    retry,
    stop,
    setVolume,
    toggleMute,
    toggleStaticEnabled,
    toggleMono,
  };
}
