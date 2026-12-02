import { useCallback, useEffect, useRef, useState } from 'react';
import type { SleepTimerMinutes } from '../types/radio';

export const SLEEP_TIMER_OPTIONS: readonly SleepTimerMinutes[] = [15, 30, 60, 0];

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useSleepTimer(onExpire: () => void) {
  const [selectedMinutes, setSelectedMinutes] = useState<SleepTimerMinutes>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const setTimer = useCallback((minutes: SleepTimerMinutes) => {
    setSelectedMinutes(minutes);
    setRemainingSeconds(minutes * 60);
  }, []);

  useEffect(() => {
    if (remainingSeconds <= 0) return;

    const intervalId = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          window.clearInterval(intervalId);
          setSelectedMinutes(0);
          onExpireRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [remainingSeconds > 0]);

  const isActive = remainingSeconds > 0;

  return {
    selectedMinutes,
    remainingSeconds,
    isActive,
    formattedRemaining: isActive ? formatCountdown(remainingSeconds) : null,
    setTimer,
  };
}
