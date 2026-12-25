import { useEffect, useRef } from 'react';
import { canvasColour } from '../lib/canvasColour';
import { levelAt } from '../lib/curve';
import { DRIFT_CURVES } from '../lib/driftCurves';
import { easeSpring, reducedMotion } from '../lib/spring';
import { courseOf } from '../lib/time';

/* A journal with nothing in it yet: one line going slowly by, flat until
   something is felt, then rising and coming down as it does. A point stays
   where now is and is carried up and down by it. Behind the point the line is
   inked; ahead of it, it's faint, since it hasn't happened yet.

   Each rise is one of the site's own substances (lib/driftCurves.ts), drawn
   from the times on its page as the journal draws a dose, and all of them to
   one scale: what lasts twice as long is twice as wide.

   One line, one point, one colour: it stands where a drawing would, and asks
   for no more attention than one. Point at it and the point comes along; tap
   it and there's one more of what it's on.

   There are no names, doses or clock times on it, so it can't be read as a
   night that was logged. Drawn on a canvas, only while it's on the screen; with
   reduced motion it's a still drawing. */

/** How fast the line goes by, px a second. */
const SPEED = 25;
/** The line rising from flat as it appears, and where it's tapped, ms. */
const RISE = 1300;
/** How strongly what hasn't happened yet is inked. */
const AHEAD = 0.28;
/** How wide an hour is, and the flat between one and the next, px. */
const HOUR = 44;
const REST = 20;
/** How high a dose reaches, 0 to 1: all of them as high, as on their pages,
 *  with room above for one more. */
const HIGH = 0.74;
/** Points along a rise: under a px apart, or its steepest climbs have corners. */
const STEPS = 600;

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Pixels of the screen to a px. */
const density = () => Math.min(window.devicePixelRatio || 1, 3);

interface Rise {
    /** Its levels, 0 to 1, from when it's taken to when it's over. */
    levels: number[];
    /** How long that is, how far along the middle of its peak is, and where
     *  in the round it starts, px. */
    long: number;
    peak: number;
    from: number;
}

/** The rises, one after another, over and over. Worked out when there's first
 *  a line to draw, since most journals have something in them. */
const RISES: Rise[] = [];
let ROUND = 0;
function workOut() {
    if (RISES.length) return;
    for (const { row } of DRIFT_CURVES) {
        const course = courseOf(row);
        if (!course) continue;
        const px = HOUR / 60;
        const levels = Array.from({ length: STEPS + 1 }, (_, k) =>
            levelAt({ time: 0, course, strength: 1.15 }, (k / STEPS) * course.over * 60_000),
        );
        RISES.push({ levels, long: course.over * px, peak: ((course.peakStart + course.peakEnd) / 2) * px, from: ROUND });
        ROUND += course.over * px + REST;
    }
}

/** How strong one is, 0 to 1, `x` px after it began. */
function level(r: Rise, x: number): number {
    if (x <= 0 || x >= r.long) return 0;
    const k = (x / r.long) * STEPS;
    const i = Math.floor(k);
    return r.levels[i] + (r.levels[i + 1] - r.levels[i]) * (k - i);
}

class Line {
    private ctx: CanvasRenderingContext2D | null;
    private w = 0;
    private h = 0;
    private ink = '#cc9966';
    private paper = '#fff';
    /** How much of the line has gone by, px. It begins with the point
     *  at the top of a rise. */
    private gone = 0;
    private now = 0;
    private aim: number | null = null;
    /** What was tapped for, where, and how long ago, ms. */
    private taps: { rise: Rise; at: number; age: number }[] = [];
    private age = 0;
    private raf = 0;
    private last = 0;
    private on = false;

    constructor(private canvas: HTMLCanvasElement) {
        workOut();
        this.ctx = canvas.getContext('2d');
        if (reducedMotion()) this.age = RISE;
    }

    layout() {
        const { canvas } = this;
        const [w, h] = [canvas.clientWidth, canvas.clientHeight];
        if (!w || !h) return;
        const dpr = density();
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (!this.w) this.gone = RISES[0].peak - w / 2;
        this.w = w;
        this.h = h;
        this.now = this.aim ?? w / 2;
        this.draw();
    }

    read() {
        const cs = getComputedStyle(this.canvas);
        this.ink = canvasColour(cs.getPropertyValue('--illustration-line').trim()) || this.ink;
        this.paper = canvasColour(cs.getPropertyValue('--bg').trim()) || this.paper;
        this.draw();
    }

    show(on: boolean) {
        this.on = on;
        if (on) this.wake();
    }

    /** The point goes where it's pointed at, or back to the middle. */
    point(x: number | null) {
        this.aim = x === null ? null : clamp(x, this.w * 0.14, this.w * 0.86);
        if (!reducedMotion()) return;
        this.now = this.aim ?? this.w / 2;
        this.draw();
    }

    /** One more of what the point is on, or is coming to. */
    tap() {
        if (reducedMotion()) return;
        const at = this.gone + this.now;
        const along = at - Math.floor(at / ROUND) * ROUND;
        const rise = RISES.find(r => along < r.from + r.long) ?? RISES[0];
        this.taps.push({ rise, at: at + 6, age: 0 });
    }

    destroy() {
        this.on = false;
        cancelAnimationFrame(this.raf);
    }

    private wake() {
        if (this.raf || !this.on || reducedMotion()) return;
        this.raf = requestAnimationFrame(this.frame);
    }

    private frame = (t: number) => {
        this.raf = 0;
        // Onto a screen with finer or coarser pixels.
        if (this.canvas.width !== Math.round(this.w * density())) this.layout();
        // A frame that was long in coming moves things no further than a short one.
        const dt = clamp(t - this.last, 0, 50);
        this.last = t;
        this.age += dt;
        this.gone += (SPEED * dt) / 1000;
        this.now += ((this.aim ?? this.w / 2) - this.now) * (1 - Math.exp(-dt / 160));
        for (const p of this.taps) p.age += dt;
        this.taps = this.taps.filter(p => p.at + p.rise.long > this.gone);
        this.draw();
        this.wake();
    };

    /** The line's height at a place on the stage. */
    private y(x: number): number {
        const at = this.gone + x;
        const round = Math.floor(at / ROUND) * ROUND;
        let sum = 0;
        for (const r of RISES) sum += level(r, at - round - r.from) * HIGH;
        for (const p of this.taps) sum += level(p.rise, at - p.at) * HIGH * easeSpring(p.age / RISE);
        // Two at once add up, as two doses do, but not off the top.
        const most = 1.04;
        const l = sum > 0.8 ? 0.8 + (most - 0.8) * (1 - Math.exp(-(sum - 0.8) / (most - 0.8))) : sum;
        return this.h - 8 - l * easeSpring(this.age / RISE) * (this.h - 22);
    }

    private draw() {
        const { ctx, w, h, now } = this;
        if (!ctx || !w) return;
        ctx.clearRect(0, 0, w, h);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2;
        ctx.strokeStyle = this.ink;
        const trace = (from: number, to: number) => {
            ctx.beginPath();
            ctx.moveTo(from, this.y(from));
            for (let x = from + 1; x < to; x++) ctx.lineTo(x, this.y(x));
            ctx.lineTo(to, this.y(to));
        };
        // Under what has been, the lightest wash: gone before it reaches the
        // foot, and gone by the point, with no edge at either.
        trace(0, w);
        ctx.lineTo(w, h - 8);
        ctx.lineTo(0, h - 8);
        const down = ctx.createLinearGradient(0, 8, 0, h - 8);
        down.addColorStop(0, `${this.ink}33`);
        down.addColorStop(1, `${this.ink}00`);
        ctx.fillStyle = down;
        ctx.fill();
        const along = ctx.createLinearGradient(now - 110, 0, now + 14, 0);
        along.addColorStop(0, '#000f');
        along.addColorStop(1, '#0000');
        ctx.globalCompositeOperation = 'destination-in';
        ctx.fillStyle = along;
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'source-over';

        ctx.globalAlpha = AHEAD;
        trace(now, w);
        ctx.stroke();
        ctx.globalAlpha = 1;
        trace(0, now);
        ctx.stroke();

        const r = 5 * easeSpring(this.age / RISE);
        if (r <= 0) return;
        ctx.beginPath();
        ctx.arc(now, this.y(now), r, 0, Math.PI * 2);
        ctx.fillStyle = this.ink;
        ctx.strokeStyle = this.paper;
        ctx.lineWidth = r;
        ctx.stroke();
        ctx.fill();
    }
}

export default function CurveDrift() {
    const canvas = useRef<HTMLCanvasElement>(null);
    const line = useRef<Line | null>(null);

    useEffect(() => {
        const el = canvas.current;
        if (!el) return;
        const l = new Line(el);
        line.current = l;
        l.read();
        l.layout();
        const ro = new ResizeObserver(() => l.layout());
        ro.observe(el);
        const io = new IntersectionObserver(([e]) => l.show(e.isIntersecting));
        io.observe(el);
        // The theme can change under it.
        const mo = new MutationObserver(() => l.read());
        mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme', 'style'] });
        return () => {
            ro.disconnect();
            io.disconnect();
            mo.disconnect();
            l.destroy();
            line.current = null;
        };
    }, []);

    return (
        <canvas
            ref={canvas}
            aria-hidden="true"
            className="curve-drift select-none"
            onPointerMove={e => {
                if (e.pointerType === 'mouse') line.current?.point(e.clientX - e.currentTarget.getBoundingClientRect().left);
            }}
            onPointerLeave={() => line.current?.point(null)}
            onClick={() => line.current?.tap()}
        />
    );
}
