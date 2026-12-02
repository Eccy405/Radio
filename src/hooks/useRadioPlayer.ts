import { useCallback, useEffect, useRef, useState } from 'react';
import { isValidSecureStreamUrl, sanitizePlainText } from '../services/radioBrowser';
import type { PlaybackStatus, RadioStation, VisualizerMode } from '../types/radio';
import { getSharedAudioContext, playTuningStatic } from '../utils/radioStatic';

const CONNECTION_TIMEOUT_MS = 8000;
const CORS_PROBE_TIMEOUT_MS = 450;

const VOLUME_STORAGE_KEY = 'black-dragon-fm:volume';
const STATIC_STORAGE_KEY = 'black-dragon-fm:static-sfx';
const LAST_STATION_STORAGE_KEY = 'black-dragon-fm:last-station';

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

    return {
      id,
      name,
      streamUrl,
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

  const plainAudioRef = useRef<HTMLAudioElement | null>(null);
  const corsAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeEngineRef = useRef<'plain' | 'cors'>('plain');
  const analyserRef = useRef<AnalyserNode | null>(null);
  const corsSourceConnectedRef = useRef<boolean>(false);

  const attemptIdRef = useRef<number>(0);
  const timeoutRef = useRef<number | null>(null);
  const currentStationRef = useRef<RadioStation | null>(null);
  const statusRef = useRef<PlaybackStatus>('idle');
  const volumeRef = useRef<number>(volume);
  const isMutedRef = useRef<boolean>(isMuted);
  const staticEnabledRef = useRef<boolean>(staticEnabled);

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

  useEffect(() => {
    staticEnabledRef.current = staticEnabled;
  }, [staticEnabled]);

  const clearConnectionTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopAudioElement = useCallback((el: HTMLAudioElement | null) => {
    if (!el) return;
    el.pause();
    el.removeAttribute('src');
    el.load();
  }, []);

  const getActiveAudio = useCallback((): HTMLAudioElement | null => {
    return activeEngineRef.current === 'cors' ? corsAudioRef.current : plainAudioRef.current;
  }, []);

  const ensureAudioElements = useCallback(() => {
    if (!plainAudioRef.current) {
      const plain = new Audio();
      plain.preload = 'none';
      plain.volume = isMutedRef.current ? 0 : volumeRef.current;
      plainAudioRef.current = plain;
    }
    if (!corsAudioRef.current) {
      const cors = new Audio();
      cors.crossOrigin = 'anonymous';
      cors.preload = 'none';
      cors.volume = isMutedRef.current ? 0 : volumeRef.current;
      corsAudioRef.current = cors;
    }
  }, []);

  const ensureCorsAnalyser = useCallback(() => {
    if (corsSourceConnectedRef.current || !corsAudioRef.current) return;
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    try {
      const source = ctx.createMediaElementSource(corsAudioRef.current);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      analyserRef.current = analyser;
      corsSourceConnectedRef.current = true;
    } catch {
      analyserRef.current = null;
    }
  }, []);

  const startPlaybackOnEngine = useCallback(
    (
      station: RadioStation,
      engine: 'plain' | 'cors',
      attemptId: number,
      allowFallbackToPlain: boolean
    ) => {
      ensureAudioElements();
      const audio = engine === 'cors' ? corsAudioRef.current : plainAudioRef.current;
      const other = engine === 'cors' ? plainAudioRef.current : corsAudioRef.current;
      if (!audio) return;

      stopAudioElement(other);
      activeEngineRef.current = engine;

      if (engine === 'cors') {
        ensureCorsAnalyser();
        const ctx = getSharedAudioContext();
        if (ctx && ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
      }

      const handlePlaying = () => {
        if (attemptIdRef.current !== attemptId) return;
        clearConnectionTimer();
        setStatus('playing');
        setErrorMessage(null);
        setVisualizerMode(engine === 'cors' && analyserRef.current ? 'realtime' : 'reactive');
        onStationPlayedRef.current?.(station);
      };

      const handleWaiting = () => {
        if (attemptIdRef.current !== attemptId) return;
        if (statusRef.current === 'playing') {
          setStatus('connecting');
        }
      };

      const handlePause = () => {
        if (attemptIdRef.current !== attemptId) return;
        if (statusRef.current === 'playing') {
          setStatus('paused');
          setVisualizerMode('idle');
        }
      };

      const handleError = () => {
        if (attemptIdRef.current !== attemptId) return;
        if (engine === 'cors' && allowFallbackToPlain) {
          startPlaybackOnEngine(station, 'plain', attemptId, false);
          return;
        }
        clearConnectionTimer();
        setStatus('error');
        setVisualizerMode('idle');
        setErrorMessage('No se pudo sintonizar el stream. Prueba reintentar o saltar de emisora.');
      };

      audio.onplaying = handlePlaying;
      audio.onwaiting = handleWaiting;
      audio.onpause = handlePause;
      audio.onerror = handleError;

      audio.volume = isMutedRef.current ? 0 : volumeRef.current;
      audio.src = station.streamUrl;
      audio.load();

      void audio.play().catch((err) => {
        if (attemptIdRef.current !== attemptId) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (engine === 'cors' && allowFallbackToPlain) {
          startPlaybackOnEngine(station, 'plain', attemptId, false);
          return;
        }
        clearConnectionTimer();
        setStatus('error');
        setVisualizerMode('idle');
        setErrorMessage('El navegador detuvo la reproducción o el stream no está disponible.');
      });
    },
    [clearConnectionTimer, ensureAudioElements, ensureCorsAnalyser, stopAudioElement]
  );

  const tuneStation = useCallback(
    async (station: RadioStation) => {
      const attemptId = ++attemptIdRef.current;
      clearConnectionTimer();

      if (staticEnabledRef.current && !isMutedRef.current) {
        playTuningStatic(volumeRef.current);
      }

      stopAudioElement(plainAudioRef.current);
      stopAudioElement(corsAudioRef.current);

      setCurrentStation(station);
      writeStoredLastStation(station);
      setStatus('connecting');
      setErrorMessage(null);
      setVisualizerMode('idle');

      timeoutRef.current = window.setTimeout(() => {
        if (attemptIdRef.current !== attemptId) return;
        stopAudioElement(plainAudioRef.current);
        stopAudioElement(corsAudioRef.current);
        setStatus('error');
        setVisualizerMode('idle');
        setErrorMessage('Tiempo de espera agotado (8s). La emisora no respondió.');
      }, CONNECTION_TIMEOUT_MS);

      const supportsCors = await probeCorsSupport(station.streamUrl);
      if (attemptIdRef.current !== attemptId) return;

      if (supportsCors) {
        startPlaybackOnEngine(station, 'cors', attemptId, true);
      } else {
        startPlaybackOnEngine(station, 'plain', attemptId, false);
      }
    },
    [clearConnectionTimer, startPlaybackOnEngine, stopAudioElement]
  );

  const pause = useCallback(() => {
    attemptIdRef.current++;
    clearConnectionTimer();
    plainAudioRef.current?.pause();
    corsAudioRef.current?.pause();
    if (currentStationRef.current) {
      setStatus('paused');
    } else {
      setStatus('idle');
    }
    setVisualizerMode('idle');
  }, [clearConnectionTimer]);

  const togglePlayPause = useCallback(() => {
    const station = currentStationRef.current;
    if (!station) return;

    if (statusRef.current === 'playing' || statusRef.current === 'connecting') {
      pause();
      return;
    }

    void tuneStation(station);
  }, [pause, tuneStation]);

  const retry = useCallback(() => {
    if (currentStationRef.current) {
      void tuneStation(currentStationRef.current);
    }
  }, [tuneStation]);

  const stop = useCallback(() => {
    attemptIdRef.current++;
    clearConnectionTimer();
    stopAudioElement(plainAudioRef.current);
    stopAudioElement(corsAudioRef.current);
    setStatus('idle');
    setErrorMessage(null);
    setVisualizerMode('idle');
  }, [clearConnectionTimer, stopAudioElement]);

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

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    if (currentStation) {
      const location = [currentStation.state, currentStation.country].filter(Boolean).join(', ');
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentStation.name,
        artist: location || currentStation.tags.slice(0, 2).join(' · ') || 'Radio en vivo',
        album: 'Black Dragon FM',
      });
    } else {
      navigator.mediaSession.metadata = null;
    }
  }, [currentStation]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    navigator.mediaSession.playbackState =
      status === 'playing' ? 'playing' : status === 'paused' ? 'paused' : 'none';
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
      if (currentStationRef.current) void tuneStation(currentStationRef.current);
    });
    safeSet('pause', () => {
      clearConnectionTimer();
      getActiveAudio()?.pause();
      setStatus('paused');
      setVisualizerMode('idle');
    });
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
  }, [clearConnectionTimer, getActiveAudio, stop, tuneStation]);

  useEffect(() => {
    return () => {
      clearConnectionTimer();
      stopAudioElement(plainAudioRef.current);
      stopAudioElement(corsAudioRef.current);
    };
  }, [clearConnectionTimer, stopAudioElement]);

  return {
    currentStation,
    status,
    errorMessage,
    visualizerMode,
    analyserRef,
    volume,
    isMuted,
    staticEnabled,
    tuneStation,
    pause,
    togglePlayPause,
    retry,
    stop,
    setVolume,
    toggleMute,
    toggleStaticEnabled,
  };
}
