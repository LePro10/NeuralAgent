// Numbers from a film: what moved, flashed, jumped or came late. Pure functions (tested).

const GRID = [12, 8];

/** Per frame: the mean brightness of each tile of the grey thumbnail. */
export function tiles(thumbs, w, h, count, grid = GRID) {
  const [gx, gy] = grid;
  const out = [];
  for (let f = 0; f < count; f++) {
    const sum = new Float64Array(gx * gy);
    const n = new Uint32Array(gx * gy);
    const base = f * w * h;
    for (let y = 0; y < h; y++) {
      const row = Math.floor((y * gy) / h) * gx;
      for (let x = 0; x < w; x++) {
        const i = row + Math.floor((x * gx) / w);
        sum[i] += thumbs[base + y * w + x];
        n[i]++;
      }
    }
    out.push(Array.from(sum, (s, i) => s / (n[i] || 1)));
  }
  return out;
}

/** Share of thumbnail pixels that changed from each frame to the next (0..1). */
export function changes(thumbs, w, h, count, step = 6) {
  const out = [0];
  for (let f = 1; f < count; f++) {
    let n = 0;
    for (let i = 0; i < w * h; i++) if (Math.abs(thumbs[f * w * h + i] - thumbs[(f - 1) * w * h + i]) > step) n++;
    out.push(n / (w * h));
  }
  return out;
}

/**
 * A region that jumps and comes back within `within` frames: a blank, a flash, a double paint.
 * A region that changes and stays is an ordinary change.
 */
export function flashes(series, { jump = 14, back = 5, within = 4 } = {}) {
  const out = [];
  const count = series.length;
  for (let tile = 0; tile < (series[0]?.length ?? 0); tile++) {
    for (let i = 1; i < count; i++) {
      const before = series[i - 1][tile];
      const d = series[i][tile] - before;
      if (Math.abs(d) < jump) continue;
      for (let j = i + 1; j <= Math.min(count - 1, i + within); j++) {
        if (Math.abs(series[j][tile] - before) <= back) {
          out.push({ frame: i, until: j, tile, by: Math.round(d) });
          i = j;
          break;
        }
      }
    }
  }
  return out.sort((a, b) => a.frame - b.frame);
}

/**
 * Elements that jump: there and back within a few frames (`back`), or a single step much larger
 * than the steps before and after it (`step`).
 */
export function jumps({ names, frames }, { min = 6 } = {}) {
  const tracks = new Map();
  frames.forEach((f, i) => {
    for (const [id, x, y, w, h] of f.b) {
      if (!tracks.has(id)) tracks.set(id, []);
      tracks.get(id).push([i, x, y, w, h]);
    }
  });
  const out = [];
  const dist = (a, b) => Math.max(Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]), Math.abs(a[3] - b[3]), Math.abs(a[4] - b[4]));
  for (const [id, t] of tracks) {
    for (let i = 1; i < t.length; i++) {
      const d = dist(t[i], t[i - 1]);
      if (d < min) continue;
      const back = t.slice(i + 1, i + 5).find((q) => dist(q, t[i - 1]) < min / 3);
      const prev = i > 1 ? dist(t[i - 1], t[i - 2]) : 0;
      const next = i + 1 < t.length ? dist(t[i + 1], t[i]) : 0;
      if (back) out.push({ what: names[id], kind: "there-and-back", frame: t[i][0], px: Math.round(d) });
      else if (d >= min * 2 && prev < 1 && next < 1) out.push({ what: names[id], kind: "one-step", frame: t[i][0], px: Math.round(d) });
    }
  }
  return out.sort((a, b) => b.px - a.px);
}

const gaps = (ts) => ts.slice(1).map((t, i) => t - ts[i]);
export const longest = (ts) => Math.round(Math.max(0, ...gaps(ts)));

/**
 * One film in numbers. `meta` is frames.json, `raf` the page's frame times, `boxes` from page.js,
 * `at` when the input was sent (ms into the film).
 */
export function measure(meta, thumbs, raf, boxes, at = 0) {
  const n = meta.frames.length;
  const t = meta.frames.map((f) => f.t);
  const moved = changes(thumbs, meta.tw, meta.th, n);
  const first = moved.findIndex((c, i) => c > 0.0005 && t[i] >= at);
  const last = moved.findLastIndex((c) => c > 0.002);
  return {
    frames: n,
    captureMs: n > 1 ? Math.round((t[n - 1] - t[0]) / (n - 1)) : 0,
    longestFrameMs: longest(raf),
    slowFrames: gaps(raf).filter((g) => g > 25).length,
    firstChangeMs: first < 0 ? null : Math.round(t[first] - at),
    settledMs: last < 0 || t[last] < at ? null : Math.round(t[last] - at),
    flashes: flashes(tiles(thumbs, meta.tw, meta.th, n)).filter((f) => t[f.frame] >= at),
    jumps: jumps(boxes),
  };
}

/** What differs between the first time and the third. */
export function compare(cold, warm) {
  const out = [];
  const worse = (name, a, b, by) => a != null && b != null && a - b > by && out.push(`${name}: ${a} ms cold, ${b} ms warm`);
  worse("longest frame", cold.longestFrameMs, warm.longestFrameMs, 16);
  worse("first change", cold.firstChangeMs, warm.firstChangeMs, 60);
  worse("settled", cold.settledMs, warm.settledMs, 150);
  if (cold.flashes.length > warm.flashes.length) out.push(`flashing regions: ${cold.flashes.length} cold, ${warm.flashes.length} warm`);
  const seen = new Set(warm.jumps.map((j) => j.what));
  const only = cold.jumps.filter((j) => !seen.has(j.what));
  if (only.length) out.push(`jumps only when cold: ${only.slice(0, 5).map((j) => `${j.what} ${j.px}px ${j.kind}`).join("; ")}`);
  return out;
}
