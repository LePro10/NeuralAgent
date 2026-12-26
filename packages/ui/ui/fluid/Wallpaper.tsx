/**
 * The wallpaper behind the window and the phone (R9), drawn as the first child of `FluidApp`:
 * a fixed layer under the glass, so sidebar, bars and menus bend it. Only the image of the theme
 * on screen is fetched (each one lazily, 30–95 KB WebP), and nothing is drawn when none is chosen.
 * A scrim (`--na-wallpaper-scrim`, see styles/wallpaper.css) keeps text readable on the busy ones.
 */
import { useEffect, useState } from 'react';
import { useShownAppearance } from '../lib/design';
import { useWallpaper, type WallpaperId } from '../lib/wallpaper';

const files = import.meta.glob<string>('../assets/wallpapers/*.webp', { query: '?url', import: 'default' });

const small = import.meta.glob<string>('../assets/wallpapers/small/*.webp', { eager: true, query: '?url', import: 'default' });

/** One wallpaper as a tile (320 px wide, 2-8 KB): there at once. */
export const wallpaperTile = (id: WallpaperId, mode: 'light' | 'dark'): string | undefined => small[`../assets/wallpapers/small/${id}-${mode}.webp`];

/** The URL of one wallpaper in one theme (null while it loads). */
export function useWallpaperUrl(id: WallpaperId | null, mode: 'light' | 'dark'): string | null {
  const [url, setUrl] = useState<{ key: string; src: string } | null>(null);
  const key = `${id}-${mode}`;
  useEffect(() => {
    const load = id ? files[`../assets/wallpapers/${key}.webp`] : undefined;
    if (!load) return;
    let live = true;
    void load().then((src) => live && setUrl({ key, src }));
    return () => {
      live = false;
    };
  }, [id, key]);
  return id && url?.key === key ? url.src : null;
}

export function Wallpaper() {
  const id = useWallpaper();
  const mode = useShownAppearance();
  const src = useWallpaperUrl(id, mode);
  useEffect(() => {
    const root = document.documentElement;
    if (id) root.dataset.wallpaper = id;
    else delete root.dataset.wallpaper;
    return () => void delete root.dataset.wallpaper;
  }, [id]);
  if (!id) return null;
  return <div className="na-wallpaper" aria-hidden data-ready={src ? '' : undefined} style={src ? { backgroundImage: `url(${src})` } : undefined} />;
}
