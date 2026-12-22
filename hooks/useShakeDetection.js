/** Week 7 Task 03: deteksi gerak dengan cooldown supaya getaran tidak berulang.
 * Diperkaya untuk Ide A: Mode Pengaman Meja Belajar (Anti-Theft Table Guard).
 * Mendeteksi baik guncangan/geseran mendadak antar-sampel maupun pengangkatan/kemiringan
 * ponsel dari posisi diam awal di atas meja (baseline drift).
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, Vibration } from 'react-native';
import { getMotionDelta, isShake } from '../utils/shakeMotion.mjs';

// 0.25 g (~2.45 m/s² atau kemiringan ~15°) ideal untuk mendeteksi ponsel yang digeser/diangkat dari meja
// tanpa terpicu derau diam sensor (~0.01–0.03 g).
export const SHAKE_THRESHOLD_G = 0.25;
export const SHAKE_COOLDOWN_MS = 1800;

export default function useShakeDetection(sample, enabled, customThreshold = SHAKE_THRESHOLD_G) {
  const effectiveThreshold =
    Number.isFinite(customThreshold) && customThreshold > 0 ? customThreshold : SHAKE_THRESHOLD_G;

  const [shaking, setShaking] = useState(false);
  const [count, setCount] = useState(0);
  const [lastAlertTime, setLastAlertTime] = useState(null);
  const [incidents, setIncidents] = useState([]);
  const [liveDelta, setLiveDelta] = useState(0);

  const previous = useRef(null);
  const baseline = useRef(null);
  const lastTriggered = useRef(0);
  const timeout = useRef(null);

  useEffect(() => {
    if (!enabled) {
      previous.current = null;
      baseline.current = null;
      lastTriggered.current = 0;
      setShaking(false);
      setCount(0);
      setLastAlertTime(null);
      setIncidents([]);
      setLiveDelta(0);
      if (timeout.current) clearTimeout(timeout.current);
    }
  }, [enabled]);

  // Saat kepekaan diubah ketika aktif, kalibrasi ulang titik diam meja ke posisi terbaru.
  useEffect(() => {
    if (enabled && previous.current) {
      baseline.current = previous.current;
    }
  }, [effectiveThreshold, enabled]);

  useEffect(() => {
    if (!enabled || !sample) return;
    const now = Number.isFinite(sample.timestamp) ? sample.timestamp : Date.now();

    if (!baseline.current) {
      baseline.current = sample;
      previous.current = sample;
      return;
    }

    const stepDelta = getMotionDelta(previous.current, sample);
    const baselineDelta = getMotionDelta(baseline.current, sample);
    const peakDelta = Math.max(stepDelta, baselineDelta);
    setLiveDelta(peakDelta);

    const stepTriggered = isShake(previous.current, sample, effectiveThreshold);
    const tiltTriggered = isShake(baseline.current, sample, effectiveThreshold * 1.15);

    if (
      (stepTriggered || tiltTriggered) &&
      (lastTriggered.current === 0 || now - lastTriggered.current >= SHAKE_COOLDOWN_MS)
    ) {
      lastTriggered.current = now;
      baseline.current = sample; // Re-anchor posisi baru setelah alarm berbunyi

      const timeString = new Date(now).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setLastAlertTime(timeString);
      setIncidents(prev => [timeString, ...prev.slice(0, 4)]);
      setShaking(true);
      setCount(current => current + 1);

      // Pola getar ganda agar terasa jelas sebagai alarm baik di Android maupun iOS
      if (Platform.OS !== 'web') {
        try {
          Vibration.vibrate([0, 400, 150, 400]);
        } catch {
          try {
            Vibration.vibrate(400);
          } catch {}
        }
      }

      if (timeout.current) clearTimeout(timeout.current);
      timeout.current = setTimeout(() => setShaking(false), 1600);
    } else if (stepDelta < 0.04) {
      // Saat ponsel benar-benar tenang, perhalus baseline perlahan agar tidak drift karena suhu sensor
      baseline.current = {
        x: baseline.current.x * 0.92 + sample.x * 0.08,
        y: baseline.current.y * 0.92 + sample.y * 0.08,
        z: baseline.current.z * 0.92 + sample.z * 0.08,
      };
    }

    previous.current = sample;
  }, [sample, enabled, effectiveThreshold]);

  useEffect(
    () => () => {
      if (timeout.current) clearTimeout(timeout.current);
      if (Platform.OS !== 'web') {
        try {
          Vibration.cancel();
        } catch {}
      }
    },
    []
  );

  return {
    shaking,
    count,
    threshold: effectiveThreshold,
    lastAlertTime,
    incidents,
    liveDelta,
  };
}
