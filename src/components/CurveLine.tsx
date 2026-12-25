import { useEffect, useRef } from 'react';
import type { Curve } from '../lib/data';
import { Bend, FLAT, laneOf, pathOf, shapeOf } from '../lib/fieldLine';
import { reducedMotion } from '../lib/spring';

/* The search field's own line, which takes the shape of what's marked in the
   results: past the words it lifts into the curve that substance's page opens
   on, grows longer or shorter into the next as the mark moves, and lies flat
   again where there's none. Its times are the page's (scripts/curves.mjs), drawn as the
   journal draws a dose, on one scale: twelve hours take up all the room, and
   half as long takes half of it.

   Flat, the line is the field's own (.input-base), inked as it takes the
   cursor. Only while it's anything else is it drawn here, in the same place
   and the same ink, so nobody sees it change hands. */

/** The drawing's height (.curve-line), and where in it the line lies flat:
 *  2.75px over the field's foot, as --ink-run does. */
const FOOT = 28 - 2.75;
/** How long after a letter the line sets off, ms: long enough for the next to
 *  come, so a name sends it once and not after every letter's result. The
 *  same for one an input method is putting together: it can't just wait for
 *  the word, since on Android every word is typed that way. */
const TYPING = 400;
/** And after what comes whole: a step of the arrow keys, a word that has been
 *  put together. */
const SETTLE = 90;
/** As wide as an m, the widest letter most names have, px. */
const LETTER = 14;

class Line {
    private path: SVGPathElement;
    private input: HTMLInputElement;
    /** The words again, where they can't be seen, to be measured. */
    private copy: HTMLElement;
    private bend = new Bend(FLAT, 1);
    private width = 0;
    private text = '';
    private curve: Curve | null = null;
    /** Where the words ended when it last set off. */
    private words = 0;
    private spelling = false;
    /** When a letter was last typed, or taken away. */
    private typed = -TYPING;
    /** Drawn here, rather than by the field. */
    private lifted = false;
    private wait = 0;
    private raf = 0;
    private seen: ResizeObserver;

    constructor(svg: SVGSVGElement) {
        const field = svg.parentElement!;
        this.path = svg.querySelector('path')!;
        this.input = field.querySelector('input')!;
        this.copy = field.querySelector('.curve-words')!;
        this.input.addEventListener('compositionstart', this.spell);
        this.input.addEventListener('compositionend', this.spelt);
        // The box around it, not the drawing: older Safaris measure an SVG
        // by what's drawn in it.
        this.seen = new ResizeObserver(([e]) => this.fit(e.contentRect.width));
        this.seen.observe(field);
    }

    stop() {
        window.clearTimeout(this.wait);
        cancelAnimationFrame(this.raf);
        this.seen.disconnect();
        this.input.removeEventListener('compositionstart', this.spell);
        this.input.removeEventListener('compositionend', this.spelt);
        this.give();
    }

    private spell = () => {
        this.spelling = true;
    };
    private spelt = () => {
        this.spelling = false;
        this.typed = -TYPING;
        this.aim(this.text, this.curve);
    };

    /** What's in the field now, and the curve of what's marked. */
    aim(text: string, curve: Curve | null) {
        const now = performance.now();
        if (this.spelling || Math.abs(text.length - this.text.length) === 1) this.typed = now;
        this.text = text;
        this.curve = curve;
        window.clearTimeout(this.wait);
        // An emptied field doesn't wait, nor do words within a letter of a
        // curve, which need it moved on.
        const lane = this.lifted && laneOf(this.width, this.words);
        const met = lane && this.end() + LETTER > lane[0];
        this.wait = window.setTimeout(this.set, !text || met ? 0 : Math.max(SETTLE, this.typed + TYPING - now));
    }

    /** Sets off for the shape that's wanted now. */
    private set = () => {
        this.words = this.end();
        const shape = shapeOf(this.width, this.words, this.curve);
        if (reducedMotion()) {
            this.bend = new Bend(shape, this.width);
            this.draw(0);
        } else if (this.bend.to(shape, performance.now())) {
            cancelAnimationFrame(this.raf);
            this.raf = requestAnimationFrame(this.draw);
        }
    };

    /** Another width: the same line across it, at once. One that lay flat
     *  for want of room may have it now, and sets off a moment later. */
    private fit(width: number) {
        if (width === this.width) return;
        this.width = width;
        this.words = this.end();
        this.bend = new Bend(shapeOf(width, this.words, this.lifted ? this.curve : null), width);
        if (this.lifted) this.draw(0);
        this.aim(this.text, this.curve);
    }

    private draw = (time: number) => {
        cancelAnimationFrame(this.raf);
        if (this.bend.flat) return this.give();
        // The field's own stroke is still being drawn: let it arrive first.
        if (!this.lifted && this.input.getAnimations?.().length) {
            this.bend.hold(time);
            this.raf = requestAnimationFrame(this.draw);
            return;
        }
        this.path.setAttribute('d', pathOf(this.bend.at(time), this.width, FOOT));
        if (!this.lifted) {
            this.lifted = true;
            this.input.dataset.lifted = '';
        }
        if (this.bend.moving) this.raf = requestAnimationFrame(this.draw);
        else if (this.bend.flat) this.give();
    };

    /** The line is the field's again. */
    private give() {
        this.lifted = false;
        delete this.input.dataset.lifted;
        this.path.removeAttribute('d');
    }

    /** Where the words end, px from the field's start. Measured in the page
     *  and not on a canvas, which in Safari takes no notice of text the
     *  reader has made bigger. */
    private end(): number {
        const css = getComputedStyle(this.input);
        this.copy.style.font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        this.copy.style.letterSpacing = css.letterSpacing;
        return parseFloat(css.paddingInlineStart) + this.copy.offsetWidth;
    }
}

export default function CurveLine({ text, curve }: { text: string; curve: Curve | null }) {
    const svg = useRef<SVGSVGElement>(null);
    const line = useRef<Line | null>(null);
    useEffect(() => {
        const l = (line.current = new Line(svg.current!));
        return () => l.stop();
    }, []);
    useEffect(() => line.current?.aim(text, curve), [text, curve]);
    return (
        <>
            <svg ref={svg} className="curve-line" aria-hidden="true">
                <path />
            </svg>
            <span className="curve-words">{text}</span>
        </>
    );
}
