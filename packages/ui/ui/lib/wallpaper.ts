/**
 * The wallpaper behind the window (R9): nine design renders from the Fluid Goo library (Blender,
 * a dark and a light image each). It is a per-device choice like the accent: `null` (the default)
 * keeps the built-in light of the window. Saved under its own key; `fluid/Wallpaper.tsx` draws it.
 * Pure data and storage: no DOM except `localStorage`, so plain Node tests can load it.
 */
import { useSyncExternalStore } from 'react';

export const WALLPAPERS = [
  { id: 'ribbons', name: 'Ribbons' },
  { id: 'panels', name: 'Panels' },
  { id: 'chrome', name: 'Chrome' },
  { id: 'bloom', name: 'Bloom' },
  { id: 'sunrise', name: 'Sunrise' },
  { id: 'prism', name: 'Prism' },
  { id: 'horizon', name: 'Horizon' },
  { id: 'arcs', name: 'Arcs' },
  { id: 'graphite', name: 'Graphite' },
] as const;
export type WallpaperId = (typeof WALLPAPERS)[number]['id'];

const KEY = 'neuralagent.wallpaper';
const browser = typeof localStorage !== 'undefined';

/** A saved value made safe: anything unknown means "none". */
export const wallpaperOf = (v: unknown): WallpaperId | null => (WALLPAPERS.some((w) => w.id === v) ? (v as WallpaperId) : null);

function load(): WallpaperId | null {
  try {
    return wallpaperOf(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

let current: WallpaperId | null = browser ? load() : null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
const emit = () => listeners.forEach((fn) => fn());

export const wallpaper = () => current;
export const useWallpaper = (): WallpaperId | null => useSyncExternalStore(subscribe, wallpaper, wallpaper);

export function setWallpaper(id: WallpaperId | null) {
  current = wallpaperOf(id);
  try {
    if (current) localStorage.setItem(KEY, current);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: the choice lasts for this page */
  }
  emit();
}

if (typeof window !== 'undefined') {
  // Another window of the app changed it: follow.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    current = load();
    emit();
  });
}
