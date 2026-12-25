import type { Piece } from '../components/scrub';
import { curvePieces } from './curve';
import type { Curve } from './data';
import { SPRING_MS, easeSpring } from './spring';

/* The search field's line as a curve (components/CurveLine.tsx): where along
   the field it may rise, what it rises into, and how it gets from one curve
   to the next. */

/** How high a peak stands, px: all of them as high, as on their pages. */
export const HIGH = 24;
/** Where it may rise: not before this share of the field, and so far clear
 *  of the words before it and of the field's end, where the cross is, px. */
const FROM = 0.45;
const CLEAR = 22;
const END = 40;
/** With less room than this it stays flat, px. */
const ROOM = 90;
/** How long takes up all of it, in minutes. What lasts longer does too. */
const FULL = 12 * 60;
/** How wide the shortest are drawn, px. To scale, what's over in minutes
 *  would be a nick in the line. */
const LEAST = 24;
/** How much later the far end of the line gets up, or lies down, than the
 *  near, ms. */
const SWEEP = 200;

/** The line's shape, in px: how high its peak stands, and how far along the
 *  field each turn of it is. It's taken, first felt, at its peak, past it and
 *  over. */
export interface Shape {
    high: number;
    turns: readonly number[];
}
export const FLAT: Shape = { high: 0, turns: [0, 0, 0, 0, 0] };

/** From where to where it may rise, on a field this wide whose words end
 *  there, px; null where there's no room. */
export function laneOf(width: number, words: number): [number, number] | null {
    const from = Math.max(width * FROM, words + CLEAR);
    const to = width - END;
    return to - from < ROOM ? null : [from, to];
}

/** The shape for a curve: flat, if there's none or no room for it. */
export function shapeOf(width: number, words: number, curve: Curve | null): Shape {
    const lane = curve && laneOf(width, words);
    if (!curve || !lane) return FLAT;
    const [from, to] = lane;
    const over = curve[3];
    const long = Math.max(LEAST, (to - from) * Math.min(1, over / FULL));
    return { high: HIGH, turns: [0, ...curve].map(m => from + (m / over) * long) };
}

/** A line on its way from one shape to the next, on the site's spring. From
 *  one curve to another its turns slide along the field, so that whatever it
 *  passes through is a curve too, longer or shorter, and never two of them,
 *  which is how the journal draws a second dose. It gets up where it's going
 *  to be and lies down where it stands, the near end first. Each new shape is
 *  one more step, added to those still under way: a change half-way bends the
 *  line on instead of starting it again. */
export class Bend {
    /** What has arrived, what is still coming, and what it will come to. */
    private rest: Shape;
    private steps: (Shape & { at: number })[] = [];
    private goal: Shape;

    constructor(
        shape: Shape,
        private width: number,
    ) {
        this.rest = this.goal = shape;
    }

    get moving() {
        return this.steps.length > 0;
    }

    /** Whether it lies flat, and is staying so. */
    get flat() {
        return !this.moving && !this.goal.high;
    }

    /** Sets off for another shape. False if it's the one it is on its way to
     *  already. */
    to({ high, turns }: Shape, at: number): boolean {
        if (this.flat) this.rest = this.goal = { high: 0, turns };
        const { goal } = this;
        if (!high) turns = goal.turns;
        const step = { at, high: high - goal.high, turns: turns.map((x, i) => x - goal.turns[i]) };
        if (!step.high && step.turns.every(x => !x)) return false;
        this.steps.push(step);
        this.goal = { high, turns };
        return true;
    }

    /** Has whatever is coming set off only now. */
    hold(at: number) {
        for (const s of this.steps) s.at = at;
    }

    /** Its shape at this moment, as pieces: px along the field, and px over
     *  where it lies flat. */
    at(time: number): Piece[] {
        const { steps, width } = this;
        while (steps.length && time - steps[0].at >= SPRING_MS + SWEEP) {
            const { high, turns } = steps.shift()!;
            this.rest = { high: this.rest.high + high, turns: this.rest.turns.map((x, i) => x + turns[i]) };
        }
        if (!this.moving) this.rest = this.goal;
        const { rest } = this;
        const [taken, firstEffects, peakStart, peakEnd, over] = rest.turns.map((x, i) =>
            steps.reduce((sum, s) => sum + s.turns[i] * easeSpring((time - s.at) / SPRING_MS), x),
        );
        const raised = ([x, level]: [number, number]): [number, number] => {
            const late = SWEEP * Math.max(0, (x / width - FROM) / (1 - FROM));
            return [x, level * steps.reduce((sum, s) => sum + s.high * easeSpring((time - s.at - late) / SPRING_MS), rest.high)];
        };
        // Drawn as the journal draws a dose, a minute to a px.
        const course = { firstEffects: firstEffects - taken, peakStart: peakStart - taken, peakEnd: peakEnd - taken, over: over - taken, afterEnd: null, total: null, spans: {} };
        return curvePieces({ time: taken * 60_000, strength: 1.15, course }, t => t / 60_000, level => level).map(
            p => ('line' in p ? { line: p.line.map(raised) } : { cubic: p.cubic.map(raised) }) as Piece,
        );
    }
}

/** A shape as an SVG path across a field this wide, `y` where it lies flat. */
export function pathOf(pieces: Piece[], width: number, y: number): string {
    const point = ([x, h]: [number, number]) => `${x.toFixed(2)} ${(y - h).toFixed(2)}`;
    let d = `M0 ${y}`;
    for (const p of pieces) d += 'line' in p ? `L${p.line.map(point).join('L')}` : `C${p.cubic.slice(1).map(point).join(' ')}`;
    return `${d}H${width}`;
}
