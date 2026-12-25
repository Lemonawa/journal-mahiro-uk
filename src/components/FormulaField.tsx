import { memo, useEffect, useRef } from 'react';
import { canvasColour } from '../lib/canvasColour';
import { INTRO_MOLECULES, type IntroMolecule } from '../lib/introMolecules';
import { BL, FONT, FS, GAP, INSET, WEDGE } from '../lib/molsvg';
import { easeSpring, reducedMotion } from '../lib/spring';

/* The intro's welcome screen: "Know what you take", said by a formula, large
   and by itself. Half a second after it's written its bonds are lifted off the
   page, left to right, until only its atoms are left. They travel to where
   the next one's go, and its bonds are inked between them the way the first
   one's went. Tapping goes on to the next without waiting.

   Each atom goes to the nearest place that wants one of its kind, so what two
   substances share hardly moves and what makes them different does. Where the
   next one has more, an atom parts in two on the way; where it has fewer, two
   meet. A corner has no letter, so it's a dot while there are no lines to
   make it a corner.

   Drawn on a canvas, since every line of it changes at once. Nothing is drawn
   while nothing changes. */

/** How long each stays once it's all there, ms. */
const HOLD = 500;
/** A bond being lifted off; how much later the rightmost one is. */
const LIFT = 200;
const LIFT_SPREAD = 160;
/** An atom on its way. The bonds don't wait for the last of it, which is slow. */
const TRAVEL = 760;
const NEARLY = 0.5;
/** A bond being inked; how much later the rightmost one is. */
const INK = 260;
const INK_SPREAD = 340;
/** When the first bond of the next is inked, and when it's all there. */
const WRITE = LIFT + LIFT_SPREAD + TRAVEL * NEARLY;
const END = WRITE + INK_SPREAD + INK;
/** Sending an N to an O's place, against sending it further: in bonds, squared. */
const OTHER_KIND = 7;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** A pen's stroke: slow off the mark, quick, and slow to stop. */
const stroke = (t: number) => {
    const c = clamp(t);
    return c < 0.5 ? 4 * c ** 3 : 1 - (2 - 2 * c) ** 3 / 2;
};

/** How far each atom of a formula is from its left end to its right, 0 to 1:
 *  what's done to it is done in that order. */
const across = (m: IntroMolecule) => {
    const xs = m.a.map(a => a[5]);
    const [lo, hi] = [Math.min(...xs), Math.max(...xs)];
    return xs.map(x => (x - lo) / Math.max(1, hi - lo));
};

/** An atom on its way: which it is in the one that's going, which in the one
 *  that's coming, and whether it's really in both. */
interface Mover {
    from: number;
    to: number;
    parts?: boolean;
    joins?: boolean;
}

/** Which atom goes where, for the least travelling between them. */
function movers(a: IntroMolecule, b: IntroMolecule): Mover[] {
    const cost = (i: number, j: number) => {
        const [p, q] = [a.a[i], b.a[j]];
        return ((p[5] - q[5]) ** 2 + (p[6] - q[6]) ** 2) / BL ** 2 + (p[0] === q[0] ? 0 : OTHER_KIND);
    };
    const all = a.a.flatMap((_, i) => b.a.map((_, j) => ({ i, j, c: cost(i, j) }))).sort((p, q) => p.c - q.c);
    const to = new Map<number, number>();
    const taken = new Set<number>();
    for (const { i, j } of all) {
        if (to.has(i) || taken.has(j)) continue;
        to.set(i, j);
        taken.add(j);
    }
    // Nearest first leaves the last ones a long way to go: trade places while
    // any trade is shorter.
    const paired = [...to.keys()];
    for (let better = true, n = 0; better && n < 20; n++) {
        better = false;
        for (const i of paired)
            for (const k of paired) {
                const [j, l] = [to.get(i)!, to.get(k)!];
                if (cost(i, l) + cost(k, j) < cost(i, j) + cost(k, l) - 1e-6) {
                    to.set(i, l);
                    to.set(k, j);
                    better = true;
                }
            }
    }
    const out: Mover[] = paired.map(i => ({ from: i, to: to.get(i)! }));
    const nearest = (n: number, c: (k: number) => number) => Array.from({ length: n }, (_, k) => k).reduce((m, k) => (c(k) < c(m) ? k : m), 0);
    b.a.forEach((_, j) => {
        if (!taken.has(j)) out.push({ from: nearest(a.a.length, i => cost(i, j)), to: j, parts: true });
    });
    a.a.forEach((_, i) => {
        if (!to.has(i)) out.push({ from: i, to: nearest(b.a.length, j => cost(i, j)), joins: true });
    });
    return out;
}

type Point = { x: number; y: number };

class Field {
    private ctx: CanvasRenderingContext2D | null;
    private w = 0;
    private h = 0;
    private ink = '#c96';
    /** The one that's here, or coming; and the one that's going, if any. */
    private k = 0;
    private old: number | null = null;
    private going: Mover[] = [];
    /** How far into the change it is, ms: a clock that stops with the drawing. */
    private t = 0;
    private last = 0;
    private raf = 0;
    private timer = 0;
    private begun = false;
    private active = false;
    /** Tapped while one was still on its way. */
    private asked = false;

    constructor(
        private canvas: HTMLCanvasElement,
        private onShow: (k: number) => void,
    ) {
        this.ctx = canvas.getContext('2d');
    }

    layout() {
        const { canvas } = this;
        const [w, h] = [canvas.clientWidth, canvas.clientHeight];
        if (!w || !h) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
        this.w = w;
        this.h = h;
        this.draw();
    }

    colours() {
        this.ink = canvasColour(getComputedStyle(this.canvas).getPropertyValue('--illustration-line').trim()) || this.ink;
        this.draw();
    }

    /** Its screen is the one shown, or isn't. A change that has begun is
     *  finished; only the next is held back. */
    show(on: boolean) {
        this.active = on;
        window.clearTimeout(this.timer);
        if (!on) return;
        if (!this.begun) {
            this.begun = true;
            // The first has nothing to come from: its atoms are put down where they go.
            this.t = reducedMotion() ? END : WRITE - LIFT - LIFT_SPREAD;
        }
        if (this.t < END) this.wake();
        else {
            this.draw();
            this.soon();
        }
    }

    private soon() {
        window.clearTimeout(this.timer);
        if (this.active && !reducedMotion()) this.timer = window.setTimeout(() => this.next(), HOLD);
    }

    /** On to the next one. */
    next() {
        window.clearTimeout(this.timer);
        if (this.t < END) {
            this.asked = true;
            return;
        }
        this.asked = false;
        this.old = this.k;
        this.k = (this.k + 1) % INTRO_MOLECULES.length;
        this.going = movers(INTRO_MOLECULES[this.old], INTRO_MOLECULES[this.k]);
        this.t = 0;
        this.onShow(this.k);
        if (reducedMotion()) {
            this.t = END;
            this.draw();
        } else this.wake();
    }

    destroy() {
        cancelAnimationFrame(this.raf);
        window.clearTimeout(this.timer);
    }

    private wake() {
        if (this.raf) return;
        this.last = performance.now();
        this.raf = requestAnimationFrame(this.frame);
    }

    private frame = (now: number) => {
        this.raf = 0;
        // A frame that was long in coming moves things no further than a short one.
        this.t = Math.min(END, this.t + clamp(now - this.last, 0, 50));
        this.last = now;
        this.draw();
        // The clock runs on through the drawing, however long that took.
        if (this.t < END) this.raf = requestAnimationFrame(this.frame);
        else if (this.asked) this.next();
        else this.soon();
    };

    /* ── drawing ── */

    /** As large as fits, and where each atom is at that size. */
    private place(m: IntroMolecule): { s: number; at: Point[] } {
        const { w, h } = this;
        let [rx, ry] = [0, 0];
        for (const [el, n, side, half, hWidth, x, y] of m.a) {
            rx = Math.max(rx, Math.abs(x) + (el ? half + (n && (side === 'l' || side === 'r') ? hWidth : 0) : 0));
            ry = Math.max(ry, Math.abs(y) + (el ? FS / 2 : 0));
        }
        const s = Math.min((w * 0.74) / (2 * rx), (h * 0.5) / (2 * ry), 1.4);
        return { s, at: m.a.map(a => ({ x: w * 0.5 + a[5] * s, y: h * 0.4 + a[6] * s })) };
    }

    private draw() {
        const { ctx, w, h, t, old, k } = this;
        if (!ctx || !w || !this.begun) return;
        ctx.clearRect(0, 0, w, h);
        ctx.strokeStyle = ctx.fillStyle = this.ink;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.textBaseline = 'alphabetic';

        const b = INTRO_MOLECULES[k];
        const to = this.place(b);
        const inTurn = across(b);
        /** How much of what's at `f` across the next one has been inked. */
        const inked = (f: number) => stroke((t - WRITE - f * INK_SPREAD) / INK);
        if (t >= END || old === null) {
            const put = (f: number) => (t >= END ? 1 : clamp((t - (WRITE - LIFT - LIFT_SPREAD) - f * LIFT_SPREAD) / LIFT));
            this.bonds(ctx, b, to.at, to.s, f => [0, inked(f)], inTurn);
            b.a.forEach((_, i) => this.atom(ctx, to.at[i], to.s, b, i, put(inTurn[i]), inked(inTurn[i])));
            ctx.globalAlpha = 1;
            return;
        }

        const a = INTRO_MOLECULES[old];
        const from = this.place(a);
        const outTurn = across(a);
        const lifted = (f: number) => stroke((t - f * LIFT_SPREAD) / LIFT);
        // Where the next one's atoms have got to: its bonds are inked between
        // them there, so the end of their journey carries its lines in with it.
        const at: Point[] = [];
        for (const { from: i, to: j, parts, joins } of this.going) {
            const gone = clamp((t - LIFT - outTurn[i] * LIFT_SPREAD) / TRAVEL);
            const e = easeSpring(gone);
            const p = { x: mix(from.at[i].x, to.at[j].x, e), y: mix(from.at[i].y, to.at[j].y, e) };
            if (!joins) at[j] = p;
            const s = mix(from.s, to.s, e);
            const lines = [1 - lifted(outTurn[i]), inked(inTurn[j])];
            // One letter gives way to another in mid-journey.
            const turned = a.a[i][0] === b.a[j][0] ? (e < 0.5 ? 0 : 1) : clamp(e * 2 - 0.5);
            // One that parts from another comes up as it leaves; one that joins goes as it arrives.
            const there = parts ? clamp(e * 4) : joins ? clamp((1 - e) * 4) : 1;
            if (turned < 1) this.atom(ctx, p, s, a, i, there * (1 - turned), lines[0]);
            if (turned > 0) this.atom(ctx, p, s, b, j, there * turned, lines[1]);
        }
        ctx.globalAlpha = 1;
        this.bonds(ctx, a, from.at, from.s, f => [lifted(f), 1], outTurn);
        this.bonds(ctx, b, at, to.s, f => [0, inked(f)], inTurn);
    }

    private line(s: number) {
        return 1.1 + 0.75 * clamp((s - 0.28) / 0.55);
    }

    /** An atom: its letter, with `lines` (how far its bonds are there) its
     *  hydrogens too; or for a corner, a dot no wider than the bonds once they are. */
    private atom(ctx: CanvasRenderingContext2D, { x, y }: Point, s: number, m: IntroMolecule, i: number, ink: number, lines: number) {
        const [el, n, side, half, hWidth] = m.a[i];
        if (ink <= 0) return;
        ctx.globalAlpha = ink;
        if (!el) {
            ctx.beginPath();
            ctx.arc(x, y, this.line(s) * mix(1.25, 0.5, lines), 0, Math.PI * 2);
            ctx.fill();
            return;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(s, s);
        const base = FS * 0.35;
        ctx.font = `${FS}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillText(el, 0, base);
        if (n && lines > 0) {
            ctx.globalAlpha = ink * lines;
            ctx.textAlign = 'left';
            const one = n > 1 ? hWidth - FS * 0.4 : hWidth;
            const hx = side === 'r' ? half : side === 'l' ? -half - hWidth : -one / 2;
            const hy = base + (side === 'd' ? FS * 0.95 : side === 'u' ? -FS * 0.95 : 0);
            ctx.fillText('H', hx, hy);
            if (n > 1) {
                ctx.font = `${FS * 0.68}px ${FONT}`;
                ctx.fillText(String(n), hx + one, hy + FS * 0.28);
            }
        }
        ctx.restore();
    }

    /** Every bond, between atoms at `at`, as much of it as `part` says for how
     *  far across it is: from one share of its length to another, from its left end. */
    private bonds(ctx: CanvasRenderingContext2D, m: IntroMolecule, at: Point[], s: number, part: (f: number) => [number, number], turn: number[]) {
        /** How far a bond leaving in (ux, uy) stops short of an atom's letter. */
        const short = (i: number, ux: number, uy: number) => {
            const [el, n, side, half, hWidth] = m.a[i];
            if (!el) return 0;
            const pad = FS * 0.16;
            const hw = half + pad + (n && side === (ux >= 0 ? 'r' : 'l') ? hWidth : 0);
            const hh = FS * 0.44 + pad + (n && side === (uy >= 0 ? 'd' : 'u') ? FS * 0.95 : 0);
            return Math.min(Math.abs(ux) > 1e-6 ? hw / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? hh / Math.abs(uy) : Infinity, BL * 0.45) * s;
        };
        ctx.lineWidth = this.line(s);
        for (const [i, j, order, stereo, side] of m.b) {
            const [p, q] = [at[i], at[j]];
            const len = Math.hypot(q.x - p.x, q.y - p.y);
            const [lo, hi] = part(Math.min(turn[i], turn[j]));
            if (hi <= lo || len < 1) continue;
            const [ux, uy] = [(q.x - p.x) / len, (q.y - p.y) / len];
            const [nx, ny] = [-uy, ux];
            const [s0, s1] = [short(i, ux, uy), short(j, -ux, -uy)];
            const [x1, y1] = [p.x + ux * s0, p.y + uy * s0];
            const [x2, y2] = [q.x - ux * s1, q.y - uy * s1];
            // Its left end may be either of its atoms.
            const [f0, f1] = turn[i] <= turn[j] ? [lo, hi] : [1 - hi, 1 - lo];
            const rule = (o: number, in0 = 0, in1 = 0) => {
                const [ax, ay] = [x1 + nx * o + ux * in0, y1 + ny * o + uy * in0];
                const [bx, by] = [x2 + nx * o - ux * in1, y2 + ny * o - uy * in1];
                ctx.beginPath();
                ctx.moveTo(mix(ax, bx, f0), mix(ay, by, f0));
                ctx.lineTo(mix(ax, bx, f1), mix(ay, by, f1));
                ctx.stroke();
            };
            if (stereo === 1) {
                const [a, z] = [mix(0.3, WEDGE * s, f0), mix(0.3, WEDGE * s, f1)];
                const [ax, ay, bx, by] = [mix(x1, x2, f0), mix(y1, y2, f0), mix(x1, x2, f1), mix(y1, y2, f1)];
                ctx.beginPath();
                ctx.moveTo(ax + nx * a, ay + ny * a);
                ctx.lineTo(bx + nx * z, by + ny * z);
                ctx.lineTo(bx - nx * z, by - ny * z);
                ctx.lineTo(ax - nx * a, ay - ny * a);
                ctx.fill();
            } else if (stereo === 6) {
                const n = 7;
                for (let c = 1; c <= n; c++) {
                    const f = c / n;
                    if (f < f0 || f > f1) continue;
                    const half = WEDGE * s * Math.max(f, 0.2);
                    const [x, y] = [mix(x1, x2, f), mix(y1, y2, f)];
                    ctx.beginPath();
                    ctx.moveTo(x - nx * half, y - ny * half);
                    ctx.lineTo(x + nx * half, y + ny * half);
                    ctx.stroke();
                }
            } else if (order === 2 && side) {
                rule(0);
                rule(GAP * s * side, m.a[i][0] ? 0 : INSET * s, m.a[j][0] ? 0 : INSET * s);
            } else if (order === 2) {
                rule((GAP * s) / 2);
                rule((-GAP * s) / 2);
            } else {
                rule(0);
            }
        }
    }
}

function FormulaField({ active, onShow }: { active: boolean; onShow: (k: number) => void }) {
    const canvas = useRef<HTMLCanvasElement>(null);
    const field = useRef<Field | null>(null);
    const press = useRef<[number, number]>([0, 0]);

    useEffect(() => {
        const el = canvas.current;
        if (!el) return;
        const f = new Field(el, onShow);
        field.current = f;
        f.colours();
        const ro = new ResizeObserver(() => f.layout());
        ro.observe(el);
        // The theme can change under it.
        const mo = new MutationObserver(() => f.colours());
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
        return () => {
            ro.disconnect();
            mo.disconnect();
            f.destroy();
            field.current = null;
        };
    }, [onShow]);
    useEffect(() => field.current?.show(active), [active]);

    return (
        <canvas
            ref={canvas}
            aria-hidden="true"
            className="absolute inset-0 size-full"
            onPointerDown={e => (press.current = [e.clientX, e.clientY])}
            onClick={e => {
                // A swipe to the next screen ends in a click as well.
                if (Math.hypot(e.clientX - press.current[0], e.clientY - press.current[1]) <= 8) field.current?.next();
            }}
        />
    );
}

/** Drawn again only when its own screen comes or goes, not with the rest of the intro. */
export default memo(FormulaField);
