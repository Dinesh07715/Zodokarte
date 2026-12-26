/** One reading of the device's own position. No device knows it exactly, so `accuracy` always goes along. */
export interface Reading {
  latitude: number;
  longitude: number;
  /** Metres. The device is probably, not certainly, within this distance. */
  accuracy: number;
}
export type LocateProblem = "denied" | "unavailable" | "timeout";

/** Metres. Up to GOOD a pin only needs a look, up to USABLE it needs moving, and beyond that it is only the area. */
export const GOOD = 50;
export const USABLE = 100;
/** No use waiting for better than this. */
const BEST = 20;
const FIRST_MS = 15_000;
const LONGEST_MS = 15_000;
/** A device without GPS answers once and never again. */
const QUIET_MS = 5_000;
/** For browsers that never answer, such as while a question about permission is ignored. */
const SILENT_MS = 60_000;

interface Listener {
  /** Each reading that is better than the one before. */
  onReading: (best: Reading) => void;
  onDone: (best: Reading) => void;
  onProblem: (problem: LocateProblem) => void;
}

/**
 * The first answer of a phone often comes from Wi-Fi or a mobile mast, hundreds of metres off, and GPS
 * follows seconds later. So this listens for a while and keeps the best. Returns a function that stops it.
 */
export function locate({ onReading, onDone, onProblem }: Listener): () => void {
  // Missing where the page is not secure.
  const { geolocation } = navigator as { geolocation?: Geolocation };
  if (!geolocation) {
    onProblem("unavailable");
    return () => undefined;
  }
  let best: Reading | undefined;
  let quiet: ReturnType<typeof setTimeout> | undefined;
  let isOver = false;
  const stop = () => {
    isOver = true;
    geolocation.clearWatch(watch);
    clearTimeout(quiet);
    clearTimeout(end);
  };
  const finish = (problem: LocateProblem) => {
    if (isOver) return;
    stop();
    if (best) onDone(best);
    else onProblem(problem);
  };
  let end = setTimeout(() => finish("timeout"), SILENT_MS);
  const watch = geolocation.watchPosition(
    ({ coords }) => {
      if (isOver) return;
      if (!best) {
        clearTimeout(end);
        end = setTimeout(() => finish("timeout"), LONGEST_MS);
      }
      if (best && coords.accuracy >= best.accuracy) return;
      best = { latitude: Number(coords.latitude.toFixed(6)), longitude: Number(coords.longitude.toFixed(6)), accuracy: coords.accuracy };
      onReading(best);
      if (best.accuracy <= BEST) return finish("timeout");
      clearTimeout(quiet);
      if (best.accuracy <= USABLE) quiet = setTimeout(() => finish("timeout"), QUIET_MS);
    },
    ({ code }) => finish(code === 1 ? "denied" : code === 2 ? "unavailable" : "timeout"),
    // maximumAge 0: never where the device was a minute ago.
    { enableHighAccuracy: true, timeout: FIRST_MS, maximumAge: 0 },
  );
  return stop;
}

/** Close enough to see the entrance, and far enough to see the whole circle on the smallest map. */
export const zoomFor = ({ latitude, accuracy }: Reading) => Math.max(10, Math.min(18, Math.floor(Math.log2((156_543 * Math.cos((latitude * Math.PI) / 180) * 120) / Math.max(accuracy, 1)))));

/** "12 m", "130 m" or "1.5 km": never more exact than it is. */
export function metres(distance: number): string {
  if (distance >= 1000) return `${(distance / 1000).toFixed(1)} km`;
  return `${distance < 50 ? Math.max(1, Math.ceil(distance)) : Math.ceil(distance / 10) * 10} m`;
}
