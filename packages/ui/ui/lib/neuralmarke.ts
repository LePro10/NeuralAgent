// Kopie des Zeichners aus ~/Documents/neuralmarke (src/marke.mjs, Logo-System „Impuls“), nur mit Typen.
// NICHT hier ändern: in neuralmarke ändern und neu kopieren. Stand: neuralmarke 90f3c7e.

export const FARBEN = {
  kachel: '#101217', linie: '#ffffff', blau: '#0a84ff',
  bernstein: '#ff9f0a', gruen: '#30d158', rot: '#ff453a',
};
export const ZUSTAENDE = ['ruhe', 'arbeitet', 'wartet', 'fertig', 'stoerung', 'aus'] as const;
export type Zustand = (typeof ZUSTAENDE)[number];
export type Stufe = 'voll' | 'klein' | 'mini';
type Pt = [number, number];
/** Ein Gerüst aus neuralmarke/gerueste/<id>.json. */
export type Geruest = { id: string; pfade: Pt[][]; punkt: Pt; zuerst?: boolean; nach?: number; geste?: string };
/** Optionen von svg() (siehe unten). */
export type SvgOpt = { zustand?: Zustand; stufe?: Stufe; kachel?: boolean; animiert?: boolean; css?: boolean; spielen?: boolean; rand?: number; radius?: number };
type Seg = { a: Pt; b: Pt; len: number; cum: number };
type Knoten = { x: number; y: number; d: number };

// Detailstufen je Grösse: unter 64 px fällt das Raster weg, Linien werden kräftiger.
export const STUFEN: Record<Stufe, { raster: boolean; linie: number; deck: number; knoten: number; punkt: number }> = {
  voll:  { raster: true,  linie: 1.5, deck: .5,  knoten: 1.85, punkt: 2.8 },
  klein: { raster: false, linie: 2.2, deck: .7,  knoten: 2.2,  punkt: 3.3 },
  mini:  { raster: false, linie: 3.2, deck: .95, knoten: 0,    punkt: 4.4 },
};
export const stufeFuer = (px: number): Stufe => px >= 64 ? 'voll' : px >= 24 ? 'klein' : 'mini';

const r2 = (v: number) => +v.toFixed(2);
const dstr = (p: Pt[]) => 'M' + p.map(q => q.join(' ')).join('L');

/** Längen, Startpunkte und Knoten eines Gerüsts. */
export function geometrie(g: Geruest) {
  const segs: Seg[] = [], starts: number[] = [], lens: number[] = []; let cum = 0;
  g.pfade.forEach((p, pi) => {
    starts[pi] = cum; let l = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segs.push({ a, b, len, cum: cum + l }); l += len;
    }
    lens[pi] = l; cum += l;
  });
  const knoten = new Map<string, Knoten>();
  segs.forEach(s => {
    const diag = s.a[0] !== s.b[0] && s.a[1] !== s.b[1];
    const n = Math.max(1, Math.round(s.len / (diag ? 8.49 : 6)));
    for (let k = 0; k <= n; k++) {
      const x = r2(s.a[0] + (s.b[0] - s.a[0]) * k / n), y = r2(s.a[1] + (s.b[1] - s.a[1]) * k / n);
      const d = s.cum + s.len * k / n, key = x + ',' + y;
      if (!knoten.has(key) || knoten.get(key)!.d > d) knoten.set(key, { x, y, d });
    }
  });
  return { segs, starts, lens, L: cum, knoten: [...knoten.values()] };
}

/** Zeitplan der Öffnung in ms (Linien in 750 ms; „zuerst“ = Punkt startet). */
export function zeitplan(g: Geruest, G = geometrie(g)) {
  const T = 750, off = g.zuerst ? 260 : 0, t = (d: number) => off + d / G.L * T;
  const pi = g.nach ?? g.pfade.length - 1;
  const punkt = g.zuerst ? 0 : t(G.starts[pi] + G.lens[pi]) + 40;
  return { T, off, t, punkt, ende: Math.max(punkt + 900, off + T + 100) };
}

function punktStil(z: Zustand): { fill: string; stroke: string; ring?: string } {
  if (z === 'wartet') return { fill: FARBEN.bernstein, stroke: 'none', ring: FARBEN.bernstein };
  if (z === 'fertig') return { fill: FARBEN.gruen, stroke: 'none' };
  if (z === 'stoerung') return { fill: 'none', stroke: FARBEN.rot };
  if (z === 'aus') return { fill: 'none', stroke: 'rgba(255,255,255,.5)' };
  return { fill: FARBEN.blau, stroke: 'none' };
}

/** CSS für animierte SVGs und die Web-Komponente. */
export const CSS = `
.nm-lit,.nm-dot,.nm-ring,.nm-wave{transform-box:fill-box;transform-origin:50% 50%}
.nm-ring,.nm-wave,.nm-head{opacity:0}
.nm-draw{stroke-dasharray:1;stroke-dashoffset:0}
.nm-head{stroke-dasharray:.07 2}
.nm-play .nm-draw{animation:nm-draw var(--du) var(--dd) linear both}
.nm-play .nm-head{animation:nm-head var(--du) var(--dd) linear both}
.nm-play .nm-lit{animation:nm-pop .35s var(--d) cubic-bezier(.3,.8,.3,1.5) both}
.nm-play .nm-dot{animation:var(--g,nm-pop) var(--gd,.5s) var(--da) cubic-bezier(.3,.8,.3,1.4) both}
.nm-play .nm-ring{animation:nm-ring .7s var(--rr) ease-out both}
.nm-play .nm-wave{animation:nm-wave .9s ease-out both}
.nm-loop .nm-head{animation:nm-head 1.5s var(--dd2) linear infinite}
@keyframes nm-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes nm-head{0%{opacity:0;stroke-dashoffset:.07}2%{opacity:1}97%{opacity:1}100%{opacity:0;stroke-dashoffset:-1}}
@keyframes nm-pop{from{transform:scale(0)}to{transform:none}}
@keyframes nm-blink{0%,24%{opacity:0}25%,49%{opacity:1}50%,74%{opacity:0}75%,100%{opacity:1}}
@keyframes nm-hop{0%{transform:scale(0)}18%{transform:scale(1.15,.85)}45%{transform:translateY(-150%) scale(.9,1.1)}68%{transform:translateY(0) scale(1.3,.7)}84%{transform:scale(.95,1.05)}100%{transform:none}}
@keyframes nm-ring{0%{opacity:0;transform:scale(1)}5%{opacity:.8}100%{opacity:0;transform:scale(3.2)}}
@keyframes nm-wave{0%{opacity:0;transform:scale(.05)}8%{opacity:.6}100%{opacity:0;transform:scale(1)}}
@media (prefers-reduced-motion:reduce){.nm-play *,.nm-loop *{animation:none!important}}
`;

/**
 * SVG eines Logos.
 * opt: zustand (ruhe…aus), stufe (voll|klein|mini), kachel (true = dunkle Kachel),
 *      animiert (Klassen + Zeiten für CSS), css (CSS einbetten), spielen (Öffnung beim Laden),
 *      rand (0–0.2: Innenabstand, z. B. Mac-Icon), radius (Kachelradius in 48er-Einheiten)
 */
export function svg(g: Geruest, opt: SvgOpt = {}): string {
  const z = opt.zustand || 'ruhe', S = STUFEN[opt.stufe || 'voll'], an = !!opt.animiert;
  const G = geometrie(g), tp = zeitplan(g, G), [px, py] = g.punkt, P = punktStil(z);
  const cls = (c: string, st?: string) => an ? ` class="${c}"${st ? ` style="${st}"` : ''}` : '';
  let raster = '';
  if (S.raster) for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const x = 6 + 6 * i, y = 6 + 6 * j;
    if (G.knoten.some(n => Math.hypot(n.x - x, n.y - y) < 2.5) || Math.hypot(px - x, py - y) < 4) continue;
    if (G.segs.some(s => { const vx = s.b[0] - s.a[0], vy = s.b[1] - s.a[1];
      const q = Math.max(0, Math.min(1, ((x - s.a[0]) * vx + (y - s.a[1]) * vy) / (vx * vx + vy * vy)));
      return Math.hypot(x - s.a[0] - q * vx, y - s.a[1] - q * vy) < 1.6; })) continue;
    raster += `<circle cx="${x}" cy="${y}" r=".55" fill="#fff" fill-opacity=".13"/>`;
  }
  let linien = '', koepfe = '';
  g.pfade.forEach((p, i) => {
    const dd = tp.t(G.starts[i]) | 0, du = Math.max(80, G.lens[i] / G.L * tp.T) | 0, d2 = (G.starts[i] / G.L * 1500) | 0;
    linien += `<path${cls('nm-draw', `--dd:${dd}ms;--du:${du}ms`)}${an ? ' pathLength="1"' : ''} d="${dstr(p)}"/>`;
    if (an) koepfe += `<path class="nm-head" pathLength="1" style="--dd:${dd}ms;--du:${du}ms;--dd2:${d2}ms" d="${dstr(p)}"/>`;
  });
  const knoten = S.knoten ? G.knoten.map(n =>
    `<circle${cls('nm-lit', `--d:${tp.t(n.d) | 0}ms`)} cx="${n.x}" cy="${n.y}" r="${S.knoten}" fill="#fff" fill-opacity=".95"/>`).join('') : '';
  const geste = g.geste === 'blink' ? '--g:nm-blink;--gd:.9s;' : g.geste === 'hop' ? '--g:nm-hop;--gd:.75s;' : '';
  const r = S.punkt;
  const punkt = `${P.ring ? `<circle cx="${px}" cy="${py}" r="${r + 1.6}" fill="none" stroke="${P.ring}" stroke-width=".8" stroke-opacity=".75"/>` : ''}
${an ? `<circle class="nm-ring" style="--rr:${(tp.punkt + (g.geste === 'hop' ? 480 : 120)) | 0}ms" cx="${px}" cy="${py}" r="${r}" fill="none" stroke="${FARBEN.blau}" stroke-width=".7"/>` : ''}
<circle${cls('nm-dot', `${geste}--da:${tp.punkt | 0}ms`)} cx="${px}" cy="${py}" r="${r}" fill="${P.fill}"${P.stroke !== 'none' ? ` stroke="${P.stroke}" stroke-width="1"` : ''}/>
${an && g.zuerst ? `<circle class="nm-wave" cx="${px}" cy="${py}" r="26" fill="none" stroke="${FARBEN.blau}" stroke-width="1"/>` : ''}`;
  const inhalt = `<g opacity="${z === 'aus' ? .35 : 1}">${raster}
<g fill="none" stroke="#fff" stroke-opacity="${S.deck}" stroke-width="${S.linie}" stroke-linecap="round" stroke-linejoin="round">${linien}</g>
${koepfe ? `<g fill="none" stroke="${FARBEN.blau}" stroke-width="2.6" stroke-linecap="round">${koepfe}</g>` : ''}${knoten}${punkt}</g>`;
  const rand = opt.rand || 0, s = 1 - 2 * rand, o = 48 * rand;
  const rad = opt.radius ?? 10.75;
  const kachel = opt.kachel !== false ? `<rect x="${o}" y="${o}" width="${48 * s}" height="${48 * s}" rx="${rad * s}" fill="${FARBEN.kachel}"/>` : '';
  const wurzel = [an && opt.spielen ? 'nm-play' : '', an && z === 'arbeitet' ? 'nm-loop' : ''].filter(Boolean).join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"${wurzel ? ` class="${wurzel}"` : ''}>${opt.css ? `<style>${CSS}</style>` : ''}${kachel}<g transform="translate(${o} ${o}) scale(${s})">${inhalt}</g></svg>`;
}


/** Gerüste aus neuralmarke/gerueste/hub.json und agent.json. */
export const HUB: Geruest = { id: 'hub', geste: 'hop', pfade: [[[12, 36], [12, 24], [18, 18], [30, 18], [36, 24], [36, 30]]], punkt: [36, 36] };
export const AGENT: Geruest = { id: 'agent', geste: 'blink', pfade: [[[10, 14], [19, 23], [10, 32]], [[18, 32], [33, 32]]], punkt: [39, 32] };
