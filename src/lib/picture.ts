import { loadStructure } from '../components/Molecule';
import { chartTop, clipPieces, clockTimes, curvePieces, doseMarks, lasting, loads, nightSpan, SHADE, stackEnd, stackPieces, stackShade, stacks, WITHOUT, type CurveDose, type LoadKind } from './curve';
import { canvasColour as colour } from './canvasColour';
import { currentLang, dateLocale, tr } from './i18n';
import { featureOn } from './features';
import { molToSvg } from './molsvg';
import { SITE } from './preview';

/* A night in the journal kept as a picture, 1080 wide and as tall as
   what's on it, drawn on this device on a canvas: the night never leaves it.

   Laid out as the app lays out a page, at twice its size, in the theme the
   app is in (oyama-tokens.css), its tokens and nothing else:

   - At the top, the day of the month as a reading, and beside it the
     night's name over the month, the weekday and the times.
   - The night in a card: along a line, as the session chart draws it (the
     default), or round a dial (chosen in Settings).
   - Its substances in a card, a row each: the structure on a tile, the
     name in its colour with how it was taken in a chip, what it came to,
     each dose, and when it peaked and was mostly over.
   - What didn't mix and the rating, as pills in their status colours.
   - At the foot, the logo and the site's name, and its host.

   Flat throughout: no gradient, glow or shadow. The page hands over its
   words already in the reader's language; nothing here translates.
   Loaded only when a picture is first drawn. */

/** Its width; its height is what's on it. */
export const SIZE = { w: 1080 };

/** The light theme's tokens (oyama-tokens.css), as the canvas reads
 *  them: the page is `bg`, its cards `surface-muted`, a structure's tile
 *  `bg` again, set into its card. Gridlines inside a card are `border`,
 *  which shows on `surface-muted` in both themes, as `chart-grid` doesn't
 *  in the dark. */
const LIGHT = {
    bg: colour('oklch(100% 0 0)'),
    card: colour('oklch(97.3% 0.004 90)'),
    text: colour('oklch(20.5% 0.006 90)'),
    muted: colour('oklch(51.7% 0.013 90)'),
    border: colour('oklch(91% 0.007 89)'),
    grid: colour('oklch(91% 0.007 89)'),
    brand: colour('oklch(65.8% 0.1131 39.15)'),
    warning: colour('oklch(53% 0.13 55)'),
    danger: colour('oklch(53% 0.19 27)'),
    positive: colour('oklch(52% 0.11 162)'),
    info: colour('oklch(52% 0.17 255)'),
    depressant: colour('oklch(45% 0.15 280)'),
    stimulant: colour('oklch(55% 0.2 32)'),
};

/** The dark theme's, from the same file's `.dark`. */
const DARK: typeof LIGHT = {
    bg: colour('oklch(20.5% 0.006 90)'),
    card: colour('oklch(25% 0.007 88)'),
    text: colour('oklch(98.7% 0.002 89)'),
    muted: colour('oklch(72% 0.01 88)'),
    border: colour('oklch(33% 0.009 88)'),
    grid: colour('oklch(33% 0.009 88)'),
    brand: colour('oklch(72.5% 0.105 39)'),
    warning: colour('oklch(82% 0.13 75)'),
    danger: colour('oklch(74% 0.15 22)'),
    positive: colour('oklch(80% 0.13 162)'),
    info: colour('oklch(78% 0.11 250)'),
    depressant: colour('oklch(74% 0.12 280)'),
    stimulant: colour('oklch(73% 0.16 32)'),
};

/** The tokens of the picture being drawn. */
let C = LIGHT;

export type Status = 'danger' | 'warning' | 'info' | 'positive' | 'muted';

/** A dose round the dial, and what's written at its tip. */
export interface ChartDose extends CurveDose {
    color: string;
    /** Its kind, where different drugs of it add up. */
    load?: LoadKind;
    name: string;
    /** Its time and amount, under the name. */
    detail: string;
}

/** The night round a dial, or along a line as the session chart draws it. */
export type PictureStyle = 'dial' | 'lines';

export interface NightPicture {
    style: PictureStyle;
    /** The night's own name, if it was given one. */
    title?: string;
    /** In the middle of the dial: the month over the day, the weekday and the times under it. */
    month: string;
    day: string;
    weekday: string;
    span: string;
    /** Each substance of the night, in the order first taken, and what it came to. */
    substances: {
        id: string;
        name: string;
        color: string;
        total?: string;
        /** How it was taken, in the reader's words ("Oral"), in a chip by its name. */
        route?: string;
        /** Each dose of it, its time and amount ("11:58 330 mL"). */
        doses?: string[];
        /** Its own words for the times, where the night's don't fit it:
         *  water is absorbed most and passed, not at a peak and over. */
        words?: { peak: string; over: string };
    }[];
    doses: ChartDose[];
    now?: { at: number; label: string };
    /** What didn't mix. */
    pairs?: { label: string; word: string; status: Status }[];
    /** The rating, in a muted line. */
    rating?: string;
    /** Drawn in the theme the app is in. */
    theme?: 'light' | 'dark';
    /** Whether the night's chart is drawn (it is unless false). */
    chart?: boolean;
    /** Whether each substance has its structure on a tile beside it (it does unless false). */
    structures?: boolean;
    /** The words beside each substance's times, already in the reader's language. */
    words?: { peak: string; over: string };
    /** What the file is called, without .png. */
    file: string;
}

/* ── type ─────────────────────────────────────────────────────────────── */

/** The tokens' families (oyama-tokens.css `--font-sans`, `--font-display`),
 *  with the PingFang the page language picks. */
function faces() {
    const cjk = currentLang() === 'zh-Hant' ? '"PingFang TC", "Noto Sans CJK TC", "Microsoft JhengHei"' : '"PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei"';
    const rest = `ui-sans-serif, system-ui, ${cjk}, "Hiragino Sans", "Apple SD Gothic Neo", "Segoe UI", Helvetica, Arial, sans-serif`;
    return { sans: `-apple-system, BlinkMacSystemFont, "SF Pro Text", ${rest}`, display: `"SF Pro Display", -apple-system, BlinkMacSystemFont, ${rest}` };
}
const font = (size: number, weight: 300 | 400 | 500 | 600 = 400, display = false) => `${weight} ${size}px ${display ? faces().display : faces().sans}`;
/** Letter spacing in em, where the canvas takes it. */
function track_(ctx: CanvasRenderingContext2D, em: number, size: number) {
    if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${em * size}px`;
}

/** One character of Chinese or Japanese, or a word, or a space. */
const TOKEN = /[⺀-鿿豈-﫿＀-￯　-〿]|[^\s⺀-鿿豈-﫿＀-￯　-〿]+|\s+/g;
/** What may not start a line: it hangs off the end of the one before. */
const NO_START = /^[，。、；：！？）」』》〉,.;:!?)\]%％]/;

/** A paragraph broken into lines no wider than `width`; with `max`, the
 *  last one kept ends in an ellipsis. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max = Infinity): string[] {
    const fits = (s: string) => ctx.measureText(s.trimEnd()).width <= width;
    const out: string[] = [];
    let cur = '';
    for (const tok of text.match(TOKEN) ?? []) {
        if (/^\s+$/.test(tok)) {
            if (cur) cur += ' ';
            continue;
        }
        if (fits(cur + tok) || NO_START.test(tok)) {
            cur += tok;
            continue;
        }
        if (cur.trim()) out.push(cur.trimEnd());
        cur = '';
        let word = tok;
        while (!fits(word)) {
            let k = word.length - 1;
            while (k > 1 && !fits(word.slice(0, k))) k--;
            out.push(word.slice(0, k));
            word = word.slice(k);
        }
        cur = word;
    }
    if (cur.trim()) out.push(cur.trimEnd());
    if (out.length > max) {
        const kept = out.slice(0, max);
        let last = kept[max - 1];
        while (last && !fits(`${last}…`)) last = last.slice(0, -1);
        kept[max - 1] = `${last.trimEnd()}…`;
        return kept;
    }
    return out;
}

/** Lines drawn from `top`, each centred in its own line box. */
function lines(ctx: CanvasRenderingContext2D, ls: string[], x: number, top: number, size: number, leading: number, align: CanvasTextAlign = 'left') {
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ls.forEach((l, i) => ctx.fillText(l, x, top + (i + 0.5) * size * leading));
}

/* ── pictures ─────────────────────────────────────────────────────────── */

function loadImage(src: string): Promise<HTMLImageElement | null> {
    return new Promise(res => {
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => res(null);
        img.src = src;
    });
}

/** A structure's drawing and its size in the renderer's own units (a bond
 *  is 30), framed on what was drawn. */
interface Drawn {
    markup: string;
    x: number;
    y: number;
    w: number;
    h: number;
}
async function structureOf(id: string): Promise<Drawn | null> {
    const s = await loadStructure(id);
    if (!s) return null;
    const markup = molToSvg(s);
    const view = markup.match(/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/)?.slice(1).map(Number);
    if (!view) return null;
    // The renderer frames what it drew with a margin of its own (0.3 of a bond).
    const pad = 9;
    return { markup, x: view[0] + pad, y: view[1] + pad, w: view[2] - 2 * pad, h: view[3] - 2 * pad };
}

/** A structure drawn at `scale` pixels to its unit, its bonds `stroke`
 *  pixels wide, in `color`. */
function structureImage(d: Drawn, scale: number, stroke: number, color: string): Promise<HTMLImageElement | null> {
    const w = Math.ceil(d.w * scale) + 8,
        h = Math.ceil(d.h * scale) + 8;
    const inner = d.markup
        .replace(/^<svg[^>]*>/, '')
        .replace(/<\/svg>\s*$/, '')
        .replace(/stroke-width="[\d.]+"/, `stroke-width="${(stroke / scale).toFixed(2)}"`);
    const m = 4 / scale;
    return loadImage(
        `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" color="${color}" viewBox="${(d.x - m).toFixed(2)} ${(d.y - m).toFixed(2)} ${(w / scale).toFixed(2)} ${(h / scale).toFixed(2)}">${inner}</svg>`,
        )}`,
    );
}

/** The hours a night's picture shows: the session chart's, so longer, as
 *  there, with Shaded range turned on (Settings, Features). */
const spanOf = (p: NightPicture) => nightSpan(p.doses, p.now?.at ?? null, featureOn('shade'));

/* ── the dial ─────────────────────────────────────────────────────────── */

/** The gap at the top of the dial, where the night begins and ends. */
const GAP = (34 * Math.PI) / 180;
const START = -Math.PI / 2 + GAP / 2;
const SWEEP = Math.PI * 2 - GAP;

/** The night round the dial: from its start at the top, clockwise, to its end. */
function angler(span: { start: number; end: number }) {
    return (t: number) => START + ((t - span.start) / (span.end - span.start)) * SWEEP;
}

/** Samples along a dose's curve: its time, and its level from 0 to 1. */
function samples(d: CurveDose, until?: number): [number, number][] {
    const out: [number, number][] = [];
    const ps = curvePieces(d, t => t, l => l);
    for (const p of until == null ? ps : clipPieces(ps, until)) {
        if ('line' in p) {
            const [[t0, l0], [t1, l1]] = p.line;
            for (let k = 0; k <= 24; k++) out.push([t0 + ((t1 - t0) * k) / 24, l0 + ((l1 - l0) * k) / 24]);
        } else {
            const [a, b, c, e] = p.cubic;
            for (let k = 0; k <= 48; k++) {
                const s = k / 48,
                    u = 1 - s;
                out.push([
                    u * u * u * a[0] + 3 * u * u * s * b[0] + 3 * u * s * s * c[0] + s * s * s * e[0],
                    u * u * u * a[1] + 3 * u * u * s * b[1] + 3 * u * s * s * c[1] + s * s * s * e[1],
                ]);
            }
        }
    }
    return out;
}

/** The night on its dial, `outer` the outermost ring's reach; what's
 *  written beside it stays inside `bounds`.
 *
 *  Each dose has its own ring, the first innermost, as a tree's rings go.
 *  Along it, from the time it was taken, a ribbon as wide as the effect
 *  is strong: a point where it was taken, full at its peak, thinning as it
 *  wears off (its level is the session chart's curve); with Shaded range
 *  turned on, a faint one on from there for as long as it may still be going
 *  on. Round the outside, a mark for every hour. In the middle, the date. */
function dial(ctx: CanvasRenderingContext2D, p: NightPicture, cx: number, cy: number, outer: number, bounds: { top: number; bottom: number }) {
    const inner = outer * 0.5;
    const span = spanOf(p);
    const withShade = featureOn('shade');
    const angle = angler(span);
    const order = [...p.doses].filter(d => d.time >= span.start && d.time <= span.end).sort((a, b) => a.time - b.time);
    const n = order.length;
    const pitch = (outer - inner) / Math.max(n, 1);
    const width = Math.max(6, Math.min(40, pitch - 10));
    const radius = (k: number) => inner + pitch * (k + 0.5);

    // The rings, faint, round the night's part of the dial.
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 2;
    order.forEach((_, k) => {
        ctx.beginPath();
        ctx.arc(cx, cy, radius(k), START, START + SWEEP);
        ctx.stroke();
    });

    // Every hour, a mark round the outside.
    const first = new Date(span.start);
    first.setMinutes(0, 0, 0);
    ctx.strokeStyle = C.border;
    ctx.lineCap = 'round';
    for (let t = first.getTime() + 3_600_000; t < span.end; t += 3_600_000) {
        const a = angle(t);
        ctx.beginPath();
        ctx.moveTo(cx + (outer + 10) * Math.cos(a), cy + (outer + 10) * Math.sin(a));
        ctx.lineTo(cx + (outer + 22) * Math.cos(a), cy + (outer + 22) * Math.sin(a));
        ctx.stroke();
    }

    // The ribbons, stopped at the dial's end so a long curve never crosses the gap.
    order.forEach((d, k) => {
        if (!d.course) return;
        const r = radius(k);
        ctx.fillStyle = colour(d.color);
        const ribbon = (d: CurveDose) => {
            const pts = samples(d, span.end);
            if (pts.length < 2) return;
            const edge = (sign: 1 | -1) => pts.map(([t, l]): [number, number] => {
                const a = angle(t);
                const rr = r + sign * Math.max(1.5, (l * width) / 2);
                return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)];
            });
            const out = edge(1),
                back = edge(-1).reverse();
            ctx.beginPath();
            ctx.moveTo(out[0][0], out[0][1]);
            for (const [x, y] of out) ctx.lineTo(x, y);
            for (const [x, y] of back) ctx.lineTo(x, y);
            ctx.closePath();
            ctx.fill();
        };
        if (withShade) {
            ctx.globalAlpha = 0.2;
            ribbon(lasting(d));
            ctx.globalAlpha = 1;
        }
        ribbon(d);
    });

    // A hollow ring where each was taken.
    order.forEach((d, k) => {
        const a = angle(d.time);
        const r = radius(k);
        ctx.beginPath();
        ctx.arc(cx + r * Math.cos(a), cy + r * Math.sin(a), 8, 0, Math.PI * 2);
        ctx.fillStyle = C.card;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = colour(d.color);
        ctx.stroke();
    });

    // Now, on a night still going: a dotted line across the rings.
    if (p.now && p.now.at >= span.start && p.now.at <= span.end) {
        const a = angle(p.now.at);
        ctx.strokeStyle = C.text;
        ctx.lineWidth = 2;
        ctx.setLineDash([2, 6]);
        ctx.beginPath();
        ctx.moveTo(cx + (inner - 6) * Math.cos(a), cy + (inner - 6) * Math.sin(a));
        ctx.lineTo(cx + (outer + 22) * Math.cos(a), cy + (outer + 22) * Math.sin(a));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = C.muted;
        ctx.font = font(24);
        lines(ctx, [p.now.label], cx + (outer + 46) * Math.cos(a), cy + (outer + 46) * Math.sin(a) - 15, 24, 1.3, 'center');
    }

    // In the middle: the month, the day as a reading, the weekday and the times.
    const daySize = Math.round(Math.min(168, inner * 0.78));
    const stack = 26 * 1.3 + daySize * 0.96 + 26 * 1.3 + 24 * 1.3;
    let y = cy - stack / 2;
    ctx.fillStyle = C.muted;
    ctx.font = font(26);
    lines(ctx, [p.month], cx, y, 26, 1.3, 'center');
    y += 26 * 1.3;
    ctx.fillStyle = C.text;
    ctx.font = font(daySize, 300, true);
    track_(ctx, -0.035, daySize);
    lines(ctx, [p.day], cx, y, daySize, 0.96, 'center');
    track_(ctx, 0, 1);
    y += daySize * 0.96;
    ctx.fillStyle = C.muted;
    ctx.font = font(26);
    lines(ctx, [p.weekday], cx, y, 26, 1.3, 'center');
    y += 26 * 1.3;
    ctx.font = font(24);
    lines(ctx, [p.span], cx, y, 24, 1.3, 'center');

    // Each dose's name, time and amount in one of two columns beside the
    // dial, the right for those taken on its right half, the left for the
    // rest, in the order they come down the page. A hairline runs straight
    // out from where each was taken, then level to its words.
    const NAME = 26,
        DETAIL = 24;
    const boxH = NAME * 1.3 + DETAIL * 1.3;
    const items = order.map((d, k) => {
        const a = angle(d.time);
        return { d, a, r: radius(k), want: cy + (outer + 30) * Math.sin(a) - boxH / 2 };
    });
    for (const side of [1, -1] as const) {
        const col = items.filter(it => (side === 1 ? Math.cos(it.a) >= 0 : Math.cos(it.a) < 0)).sort((a, b) => a.want - b.want);
        // Spread down the page so none lies over another, then back up if the last runs out of room.
        const ys = col.map(it => it.want);
        for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], bounds.top, i ? ys[i - 1] + boxH + 16 : -Infinity);
        for (let i = ys.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], bounds.bottom - boxH, i < ys.length - 1 ? ys[i + 1] - boxH - 16 : Infinity);
        const colX = cx + side * (outer + 64);
        col.forEach((it, i) => {
            const y0 = ys[i];
            const mid = y0 + boxH / 2;
            const px = cx + (outer + 18) * Math.cos(it.a),
                py = cy + (outer + 18) * Math.sin(it.a);
            ctx.strokeStyle = C.border;
            ctx.lineWidth = 2;
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(cx + (it.r + 10) * Math.cos(it.a), cy + (it.r + 10) * Math.sin(it.a));
            ctx.lineTo(px, py);
            ctx.lineTo(px + side * 16, mid);
            ctx.lineTo(colX - side * 12, mid);
            ctx.stroke();
            ctx.textAlign = side === 1 ? 'left' : 'right';
            ctx.textBaseline = 'middle';
            ctx.font = font(NAME, 500);
            ctx.fillStyle = colour(it.d.color);
            ctx.fillText(it.d.name, colX, y0 + (NAME * 1.3) / 2);
            ctx.font = font(DETAIL);
            ctx.fillStyle = C.muted;
            ctx.fillText(it.d.detail, colX, y0 + NAME * 1.3 + (DETAIL * 1.3) / 2);
        });
    }
}

/** The widest of the doses' words, so the dial leaves room for its columns. */
function labelWidth(ctx: CanvasRenderingContext2D, doses: ChartDose[]) {
    let w = 0;
    for (const d of doses) {
        ctx.font = font(26, 500);
        w = Math.max(w, ctx.measureText(d.name).width);
        ctx.font = font(24);
        w = Math.max(w, ctx.measureText(d.detail).width);
    }
    return w;
}

/** How tall the line's chart is against its width: the session chart's
 *  proportion on a phone. */
const FLAT = 0.4;

/** The chart's height at width `w`: "now" over it, the plot, the times
 *  under it, and the dates under those on a night past midnight. */
function timelineBox(p: NightPicture, w: number) {
    const span = spanOf(p);
    const now = p.now && p.now.at >= span.start && p.now.at <= span.end;
    const head = now ? 24 * 1.3 + 4 : 0;
    const plotH = Math.round(w * FLAT);
    const days = new Date(span.start).toDateString() !== new Date(span.end).toDateString();
    return { head, plotH, h: head + 16 + plotH + 56 + (days ? 32 : 0) };
}

/** A day as short as it is written under a time: "30 Nov", "11月30日". */
const shortDay = (t: number) => new Date(t).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' });

/* ── the line ─────────────────────────────────────────────────────────── */

/** The night along a line, just as the session chart draws it
 *  (SessionChart), at twice its size, in the app's light theme: three
 *  gridlines, each dose's curve in its colour over a faint fill of it, a
 *  hollow ring on that curve where it was taken (on the baseline for a
 *  first dose) with a faint line on from it as the curve would have gone
 *  without that dose, the clock times under, and "now" a dotted upright with the word over it; with Shaded range
 *  turned on, a fainter fill after each curve too, for as long as it may
 *  still be going on. Which curve is which is said under the chart, each
 *  substance's name in its colour. */
function timeline(ctx: CanvasRenderingContext2D, p: NightPicture, x0: number, y0: number, w: number) {
    const span = spanOf(p);
    const x = (t: number) => x0 + ((t - span.start) / (span.end - span.start)) * w;
    const now = p.now && p.now.at >= span.start && p.now.at <= span.end ? p.now : null;

    // The chart's own measures (TOP, BASE, its times' line) at 2x, and its
    // own proportion, as flat as it is on a phone: the gridlines' height
    // FLAT of the width.
    const { head, plotH } = timelineBox(p, w);
    const nowTop = y0 + head;
    const base = nowTop + 16 + plotH;
    const y = (level: number) => base - level * plotH;

    ctx.fillStyle = C.grid;
    for (const l of [0, 0.5, 1]) ctx.fillRect(x0, Math.round(y(l)) - 1, w, 2);
    // Doses of one thing are one curve, their levels added, as on the chart.
    const withLoads = featureOn('together');
    const withShade = featureOn('shade');
    const top = chartTop(p.doses, withLoads, span.end);
    const yc = (level: number) => y(level / top);
    const drawnGroups = stacks(p.doses)
        .filter(ds => ds.some(d => d.course))
        .map(ds => ({ ds, ps: stackPieces(ds, x, yc, span.end) }))
        .filter(g => g.ps.length > 0);
    const trace = (ps: ReturnType<typeof stackPieces>) => {
        ctx.beginPath();
        ps.forEach((piece, k) => {
            if ('line' in piece) {
                if (!k) ctx.moveTo(piece.line[0][0], piece.line[0][1]);
                ctx.lineTo(piece.line[1][0], piece.line[1][1]);
            } else {
                const [s, c1, c2, e] = piece.cubic;
                if (!k) ctx.moveTo(s[0], s[1]);
                ctx.bezierCurveTo(c1[0], c1[1], c2[0], c2[1], e[0], e[1]);
            }
        });
    };
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 - 2, nowTop, w + 2, base - nowTop + 4);
    ctx.clip();
    for (const { ds, ps } of drawnGroups) {
        const firstPt = 'line' in ps[0] ? ps[0].line[0] : ps[0].cubic[0];
        const last = ps[ps.length - 1];
        const lastPt = 'line' in last ? last.line[1] : last.cubic[3];
        trace(ps);
        ctx.lineTo(lastPt[0], base);
        ctx.lineTo(firstPt[0], base);
        ctx.closePath();
        ctx.fillStyle = colour(ds[0].color);
        ctx.globalAlpha = 0.1;
        ctx.fill();
        const shade = withShade ? stackShade(ds, x, yc, span.end) : [];
        if (shade.length) {
            trace(shade);
            ctx.closePath();
            ctx.globalAlpha = 0.1 * SHADE;
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Under the curves: how each would have gone on without each later dose.
    const marks = stacks(p.doses).flatMap(ds => doseMarks(ds, x, yc, span.end));
    ctx.lineWidth = 3;
    ctx.globalAlpha = WITHOUT;
    for (const m of marks) {
        if (!m.without.length) continue;
        trace(m.without);
        ctx.strokeStyle = colour(m.dose.color);
        ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4;
    for (const { ds, ps } of drawnGroups) {
        trace(ps);
        ctx.strokeStyle = colour(ds[0].color);
        ctx.stroke();
    }
    // Different drugs of one kind at work together: their sum, dashed.
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 8]);
    ctx.globalAlpha = 0.85;
    for (const l of withLoads ? loads(p.doses) : []) {
        const ps = stackPieces(l.ds, x, yc, span.end);
        if (!ps.length) continue;
        trace(ps);
        ctx.strokeStyle = l.kind === 'depressant' ? C.depressant : C.stimulant;
        ctx.stroke();
    }
    ctx.restore();
    for (const { dose: d, y: dy } of marks) {
        if (d.time < span.start || d.time > span.end) continue;
        ctx.beginPath();
        ctx.arc(x(d.time), dy, 8, 0, Math.PI * 2);
        ctx.fillStyle = C.card;
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = colour(d.color);
        ctx.stroke();
    }

    ctx.fillStyle = C.muted;
    ctx.font = font(24);
    ctx.textBaseline = 'alphabetic';
    // A night that runs past midnight: the first time on each new day has
    // the date under it, as the substance page's long courses are marked.
    const dayOf = (t: number) => new Date(t).toDateString();
    let lastDay = dayOf(span.first);
    for (const t of clockTimes(span, w, x, 150, 120).filter(t => t === span.first || (x(t) > x0 + 36 && x(t) < x0 + w - 36))) {
        const d = new Date(t);
        ctx.textAlign = t === span.first && x(t) < x0 + 40 ? 'left' : x(t) > x0 + w - 60 ? 'right' : 'center';
        ctx.fillStyle = C.muted;
        ctx.fillText(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, x(t), base + 44);
        if (dayOf(t) !== lastDay) {
            lastDay = dayOf(t);
            ctx.fillStyle = C.text;
            ctx.fillText(shortDay(t), x(t), base + 44 + 32);
        }
    }
    if (now) {
        const nx = x(now.at);
        ctx.strokeStyle = C.text;
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 2;
        ctx.lineCap = 'butt';
        ctx.setLineDash([2, 6]);
        ctx.beginPath();
        ctx.moveTo(nx, nowTop);
        ctx.lineTo(nx, base);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = C.muted;
        ctx.textAlign = nx > x0 + w - 60 ? 'right' : 'center';
        ctx.fillText(now.label, nx, nowTop - 8);
    }
}

/* ── the page ─────────────────────────────────────────────────────────── */

/* The page as the app lays one out, at twice its size: a 32px gutter
   (space-8), cards of `surface-muted` with the large radius, 24px between
   them (space-6), and as tall as what's on it: nothing is spread to fill
   a frame. */
const LEFT = 64;
const ACROSS = SIZE.w - 2 * LEFT;
const TOP = 72;
const BOTTOM = 64;
const GAP_ = 24;
const RADIUS = 32;
/** A card's inner padding. */
const PAD = 36;
/** A structure's tile, in its row. */
const TILE = 124;
/** The tile of the picture being drawn, and the gap after it: none, with structures off. */
let T = TILE;
let T_GAP = 28;
/** The logo at the foot. */
const LOGO = 64;
/** Room round the dial for what's written at the doses' tips. */
const MARGIN = 72;

/** A card: `surface-muted`, the large radius, flat. */
function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, RADIUS);
    ctx.fillStyle = C.card;
    ctx.fill();
}

/** A pill, as the app's chips are: a wash of `ink` and its words in it. */
function pill(ctx: CanvasRenderingContext2D, x: number, cy: number, parts: { text: string; ink: string; weight?: 400 | 500 | 600 }[], wash: string, size = 24) {
    const padX = size * 0.75;
    const widths = parts.map(t => ((ctx.font = font(size, t.weight ?? 500)), ctx.measureText(t.text).width));
    const w = widths.reduce((a, b) => a + b, 0) + (parts.length - 1) * size * 0.5 + 2 * padX;
    const h = size * 1.75;
    ctx.beginPath();
    ctx.roundRect(x, cy - h / 2, w, h, h / 2);
    ctx.fillStyle = wash;
    ctx.fill();
    let tx = x + padX;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    parts.forEach((t, k) => {
        ctx.font = font(size, t.weight ?? 500);
        ctx.fillStyle = t.ink;
        ctx.fillText(t.text, tx, cy + 1);
        tx += widths[k] + size * 0.5;
    });
    return w;
}
const pillWidth = (ctx: CanvasRenderingContext2D, parts: { text: string; weight?: 400 | 500 | 600 }[], size = 24) =>
    parts.reduce((sum, t) => sum + ((ctx.font = font(size, t.weight ?? 500)), ctx.measureText(t.text).width), 0) + (parts.length - 1) * size * 0.5 + 1.5 * size;

/** A colour at `alpha`, as the app washes a chip in its ink. */
function wash(css: string, alpha: number) {
    const hex = colour(css);
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

const hhmm = (t: number) => `${String(new Date(t).getHours()).padStart(2, '0')}:${String(new Date(t).getMinutes()).padStart(2, '0')}`;
/** A time, with its day when it isn't the night's first. */
const when = (t: number, first: number) => (new Date(t).toDateString() === new Date(first).toDateString() ? hhmm(t) : `${shortDay(t)} ${hhmm(t)}`);

/** A substance's row: its structure on a tile, its name in its colour with
 *  how it was taken beside it, what it came to at the right, each dose
 *  under it, and when it peaked and was over. */
interface Row {
    s: NightPicture['substances'][number];
    d: Drawn | null;
    doses: string;
    peak?: string;
    over?: string;
    h: number;
}

const NAME = 32;
const LINE = 26;

function rowsOf(ctx: CanvasRenderingContext2D, p: NightPicture, drawn: (Drawn | null)[], first: number): Row[] {
    const textW = ACROSS - 2 * PAD - T - T_GAP;
    return p.substances.map((s, k) => {
        const ds = p.doses.filter(d => (d.group ?? d.name) === s.id);
        const timed = ds.filter(d => d.course);
        const peak = timed.length
            ? `${when(Math.min(...timed.map(d => d.time + d.course!.peakStart * 60_000)), first)}–${when(Math.max(...timed.map(d => d.time + d.course!.peakEnd * 60_000)), first)}`
            : undefined;
        const end = stackEnd(ds);
        ctx.font = font(LINE);
        const doses = wrap(ctx, (s.doses ?? ds.map(d => d.detail)).join('  ·  '), textW, 1)[0] ?? '';
        const lines = 1 + (doses ? 1 : 0) + (peak && (s.words ?? p.words) ? 1 : 0);
        const text = NAME * 1.3 + (lines - 1) * LINE * 1.55 + 4;
        return { s, d: drawn[k], doses, peak, over: end ? when(end, first) : undefined, h: Math.max(T, text) };
    });
}

function drawRow(ctx: CanvasRenderingContext2D, p: NightPicture, r: Row, img: HTMLImageElement | null, x: number, y: number, w: number) {
    // The tile, `bg` set into the card, the structure in `brand` at its middle.
    if (T) {
        ctx.beginPath();
        ctx.roundRect(x, y, TILE, TILE, 24);
        ctx.fillStyle = C.bg;
        ctx.fill();
        if (img) ctx.drawImage(img, x + (TILE - img.width) / 2, y + (TILE - img.height) / 2);
        else {
            ctx.fillStyle = colour(r.s.color);
            ctx.font = font(48, 500, true);
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText([...r.s.name][0] ?? '', x + TILE / 2, y + TILE / 2 + 2);
        }
    }

    const tx = x + T + T_GAP;
    const right = x + w;
    // What it came to, at the right of the name.
    let totalW = 0;
    if (r.s.total) {
        ctx.font = font(NAME, 500);
        totalW = ctx.measureText(r.s.total).width;
    }
    const textH = r.h === T ? NAME * 1.3 + (r.doses ? LINE * 1.55 : 0) + (r.peak && (r.s.words ?? p.words) ? LINE * 1.55 : 0) : r.h;
    let ty = y + (r.h - textH) / 2;
    const mid = ty + (NAME * 1.3) / 2;
    ctx.textBaseline = 'middle';
    ctx.font = font(NAME, 600);
    ctx.fillStyle = colour(r.s.color);
    ctx.textAlign = 'left';
    const routeW = r.s.route ? pillWidth(ctx, [{ text: r.s.route }], 22) + 14 : 0;
    const name = wrap(ctx, r.s.name, Math.max(80, right - tx - totalW - routeW - 24), 1)[0] ?? '';
    ctx.font = font(NAME, 600);
    track_(ctx, -0.015, NAME);
    ctx.fillText(name, tx, mid);
    const nameW = ctx.measureText(name).width;
    track_(ctx, 0, 1);
    if (r.s.route) pill(ctx, tx + nameW + 14, mid, [{ text: r.s.route, ink: colour(r.s.color) }], wash(r.s.color, 0.14), 22);
    if (r.s.total) {
        ctx.font = font(NAME, 500);
        ctx.fillStyle = C.text;
        ctx.textAlign = 'right';
        ctx.fillText(r.s.total, right, mid);
        ctx.textAlign = 'left';
    }
    ty += NAME * 1.3;
    if (r.doses) {
        ctx.font = font(LINE);
        ctx.fillStyle = C.muted;
        ctx.fillText(r.doses, tx, ty + (LINE * 1.55) / 2 + 2);
        ty += LINE * 1.55;
    }
    const words = r.s.words ?? p.words;
    if (r.peak && words) {
        // "Peak 12:53–14:28   Mostly over by 17:28": the words muted, the times in ink.
        let lx = tx;
        const yy = ty + (LINE * 1.55) / 2 + 2;
        const part = (text: string, ink: string, after: number) => {
            ctx.font = font(LINE, ink === C.text ? 500 : 400);
            ctx.fillStyle = ink;
            ctx.fillText(text, lx, yy);
            lx += ctx.measureText(text).width + after;
        };
        part(words.peak, C.muted, 10);
        part(r.peak, C.text, 32);
        ctx.font = font(LINE);
        const overW = r.over ? ctx.measureText(`${words.over} `).width + ((ctx.font = font(LINE, 500)), ctx.measureText(r.over).width) : 0;
        if (r.over && lx + overW <= right) {
            part(words.over, C.muted, 10);
            part(r.over, C.text, 0);
        }
    }
}

export async function draw(p: NightPicture): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE.w;
    canvas.height = 10;
    let ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No canvas');
    C = p.theme === 'dark' ? DARK : LIGHT;
    T = p.structures === false ? 0 : TILE;
    T_GAP = T ? 28 : 0;
    const showChart = p.chart !== false;
    // Without its chart a dial has nowhere for the date, so it's headed as the line is.
    const dialHead = p.style === 'dial' && showChart;

    const [logo, drawn] = await Promise.all([loadImage('/logo.png'), Promise.all(p.substances.map(s => (T ? structureOf(s.id) : Promise.resolve(null))))]);
    const first = Math.min(...p.doses.map(d => d.time));

    /* ── measure, top to bottom ── */
    const inner = ACROSS - 2 * PAD;
    // The head: the day as a reading, and beside it the night's name (if it
    // has one) over the month, the weekday and the times. On a dial the
    // date is in the dial's middle, so the head is the name alone.
    const DAY = 136;
    ctx.font = font(DAY, 300, true);
    track_(ctx, -0.035, DAY);
    const dayW = ctx.measureText(p.day).width;
    track_(ctx, 0, 1);
    const sideX = LEFT + dayW + 32;
    const TITLE = 44;
    ctx.font = font(TITLE, 600);
    track_(ctx, -0.02, TITLE);
    const title = p.title ? wrap(ctx, p.title, dialHead ? ACROSS : SIZE.w - LEFT - sideX, 2) : [];
    track_(ctx, 0, 1);
    // "Sunday, November 2026"; "2026年11月 星期日".
    const dateLine = currentLang() === 'en' ? `${p.weekday}, ${p.month}` : `${p.month} ${p.weekday}`;
    const sideH = title.length * TITLE * 1.2 + (title.length ? 10 : 0) + 2 * 28 * 1.4;
    const headH = dialHead ? title.length * TITLE * 1.2 : Math.max(DAY * 0.96, sideH);

    let chartH = 0;
    let outer = 0;
    if (dialHead) {
        const span = spanOf(p);
        const visible = p.doses.filter(d => d.time >= span.start && d.time <= span.end);
        const sideways = (ACROSS - 2 * 24) / 2 - 64 - labelWidth(ctx, visible);
        outer = Math.max(180, Math.min(300, sideways));
        chartH = 2 * outer + 2 * MARGIN;
    } else if (showChart) chartH = timelineBox(p, inner).h + 2 * PAD - 8;

    const rows = rowsOf(ctx, p, drawn, first);
    const listH = rows.length ? rows.reduce((sum, r) => sum + r.h, 0) + (rows.length - 1) * 2 * 24 + 2 * 28 : 0;

    // What didn't mix and the rating, as pills, as many to a line as fit.
    const pills: { parts: { text: string; ink: string; weight?: 400 | 500 | 600 }[]; wash: string }[] = [
        ...(p.pairs ?? []).map(r => ({
            parts: [
                { text: r.label, ink: C.text, weight: 400 as const },
                { text: r.word, ink: C[r.status], weight: 600 as const },
            ],
            wash: wash(C[r.status], p.theme === 'dark' ? 0.16 : 0.1),
        })),
        ...(p.rating ? [{ parts: [{ text: p.rating, ink: C.muted, weight: 400 as const }], wash: C.card }] : []),
    ];
    const pillRows: (typeof pills)[] = [];
    {
        let row: typeof pills = [];
        let used = 0;
        for (const q of pills) {
            const w = pillWidth(ctx, q.parts, 26);
            if (row.length && used + w > ACROSS) {
                pillRows.push(row);
                row = [];
                used = 0;
            }
            row.push(q);
            used += w + 12;
        }
        if (row.length) pillRows.push(row);
        pillRows.splice(3);
    }
    const PILL_H = 26 * 1.75;
    const pillsH = pillRows.length ? pillRows.length * PILL_H + (pillRows.length - 1) * 12 : 0;

    const FOOT = LOGO;
    let h = TOP + headH + (headH && chartH ? 40 : 0) + chartH;
    // Under the head 40, between cards GAP_.
    const listGap = chartH ? GAP_ : 40;
    const pillsGap = chartH || listH ? GAP_ : 40;
    if (listH) h += listGap + listH;
    if (pillsH) h += pillsGap + pillsH;
    h += 48 + FOOT + BOTTOM;

    /* ── draw ── */
    canvas.height = Math.ceil(h);
    ctx = canvas.getContext('2d')!;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let y = TOP;
    if (dialHead) {
        if (title.length) {
            ctx.fillStyle = C.text;
            ctx.font = font(TITLE, 600);
            track_(ctx, -0.02, TITLE);
            lines(ctx, title, LEFT, y, TITLE, 1.2);
            track_(ctx, 0, 1);
            y += headH + 40;
        }
        card(ctx, LEFT, y, ACROSS, chartH);
        dial(ctx, p, SIZE.w / 2, y + chartH / 2, outer, { top: y + 24, bottom: y + chartH - 24 });
        y += chartH;
    } else {
        ctx.fillStyle = C.text;
        ctx.font = font(DAY, 300, true);
        track_(ctx, -0.035, DAY);
        lines(ctx, [p.day], LEFT - 6, y + (headH - DAY * 0.96) / 2, DAY, 0.96);
        track_(ctx, 0, 1);
        let sy = y + (headH - sideH) / 2;
        if (title.length) {
            ctx.fillStyle = C.text;
            ctx.font = font(TITLE, 600);
            track_(ctx, -0.02, TITLE);
            lines(ctx, title, sideX, sy, TITLE, 1.2);
            track_(ctx, 0, 1);
            sy += title.length * TITLE * 1.2 + 10;
        }
        ctx.fillStyle = C.muted;
        ctx.font = font(28);
        lines(ctx, [dateLine, p.span], sideX, sy, 28, 1.4);
        y += headH;
        if (showChart) {
            y += 40;
            card(ctx, LEFT, y, ACROSS, chartH);
            timeline(ctx, p, LEFT + PAD, y + PAD, inner);
            y += chartH;
        }
    }

    if (listH) {
        y += listGap;
        card(ctx, LEFT, y, ACROSS, listH);
        // Each structure as large as its tile lets it be, and no larger than a small one drawn at half size.
        const images = await Promise.all(
            rows.map(r => (r.d ? structureImage(r.d, Math.min(0.5, (TILE - 28) / Math.max(r.d.w, r.d.h)), 2.5, C.brand) : Promise.resolve(null))),
        );
        let ry = y + 28;
        rows.forEach((r, k) => {
            if (k) {
                ctx!.fillStyle = C.border;
                ctx!.fillRect(LEFT + PAD + T + T_GAP, ry - 24 - 1, ACROSS - 2 * PAD - T - T_GAP, 2);
            }
            drawRow(ctx!, p, r, images[k], LEFT + PAD - (T ? 8 : 0), ry, ACROSS - 2 * PAD + (T ? 8 : 0));
            ry += r.h + 48;
        });
        y += listH;
    }

    if (pillsH) {
        y += pillsGap;
        pillRows.forEach((row, k) => {
            let x = LEFT;
            const cy = y + k * (PILL_H + 12) + PILL_H / 2;
            for (const q of row) x += pill(ctx!, x, cy, q.parts, q.wash, 26) + 12;
        });
        y += pillsH;
    }

    // The foot: the logo and the site's name on the left, its host on the right.
    y += 48;
    if (logo) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(LEFT + LOGO / 2, y + LOGO / 2, LOGO / 2, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(logo, LEFT, y, LOGO, LOGO);
        ctx.restore();
    }
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.text;
    ctx.font = font(30, 600);
    track_(ctx, -0.02, 30);
    ctx.fillText(tr('Oyama Journal'), LEFT + LOGO + 20, y + LOGO / 2 + 1);
    track_(ctx, 0, 1);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.muted;
    ctx.font = font(26);
    ctx.fillText(SITE.host, LEFT + ACROSS, y + LOGO / 2 + 1);

    return new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('No picture'))), 'image/png'));
}
