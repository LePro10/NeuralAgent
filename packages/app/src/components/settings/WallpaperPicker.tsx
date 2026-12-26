// Settings → Appearance → Background: "None" (the window's own light, the default) and the nine
// wallpapers of the library as small tiles that show the image of the theme on screen.
import { WALLPAPERS, haptic, setWallpaper, useShownAppearance, useWallpaper, wallpaperTile, type WallpaperId } from "@neuralagent/ui";
import "./wallpaper-picker.css";

function Tile({ id, name, selected }: { id: WallpaperId | null; name: string; selected: boolean }) {
  const mode = useShownAppearance();
  const src = id && wallpaperTile(id, mode);
  return (
    <button
      type="button"
      className="na-wp__tile"
      role="radio"
      aria-checked={selected}
      aria-label={name}
      data-none={id ? undefined : ""}
      onClick={() => {
        haptic("select");
        setWallpaper(id);
      }}
    >
      <span className="na-wp__thumb" style={src ? { backgroundImage: `url(${src})` } : undefined}>
        {/* A miniature window: the glass sidebar that bends the image. */}
        <span className="na-wp__glass" />
      </span>
      <span className="na-wp__name">{name}</span>
    </button>
  );
}

export function WallpaperPicker() {
  const current = useWallpaper();
  return (
    <div className="na-wp" role="radiogroup" aria-label="Background">
      <Tile id={null} name="None" selected={current === null} />
      {WALLPAPERS.map((w) => (
        <Tile key={w.id} id={w.id} name={w.name} selected={current === w.id} />
      ))}
    </div>
  );
}
