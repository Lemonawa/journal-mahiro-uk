import { useRef, type PointerEvent as ReactPointerEvent } from 'react';

/** How far a finger goes before it is known where it's going, in px. */
const SLOP = 8;
/** How much more sideways than up or down a slide along the rail is. A thumb
 *  scrolling a page moves in an arc, never quite straight. */
const SIDEWAYS = 1.5;

/** Whether a finger that has gone this far is sliding along the rail, is
 *  scrolling the page past it, or can't be told yet. */
export function heading(dx: number, dy: number): 'slide' | 'scroll' | null {
    if (Math.hypot(dx, dy) < SLOP) return null;
    return Math.abs(dx) > Math.abs(dy) * SIDEWAYS ? 'slide' : 'scroll';
}

interface Rail {
    /** The rail is taken hold of, just before the first `to`. */
    begin?: () => void;
    /** Move the reading to where the pointer is. */
    to: (el: HTMLElement, clientX: number) => void;
    /** Let go; `slid` is false for a press that stayed where it was. */
    end?: (slid: boolean) => void;
    /** The browser took the pointer away in the middle: put back what `begin` found. */
    undo?: () => void;
    /** Whether a finger's tap moves it too, once lifted, or only a slide does. */
    tap: boolean;
}

/** A LevelRail that takes the pointer. A mouse takes hold as it is pressed. A
 *  finger may only be scrolling the page past the rail, so nothing changes
 *  until it has plainly gone sideways, or been lifted where it came down. The
 *  element needs `touch-action: pan-y`. */
export function useRailPress({ begin, to, end, undo, tap }: Rail) {
    const press = useRef<{ id: number; x: number; y: number; held: boolean; slid: boolean } | null>(null);

    const hold = (el: HTMLElement, id: number) => {
        // A press that began in a text field or on a line of prose may still
        // be holding a selection; a drag here would stretch it.
        window.getSelection()?.removeAllRanges();
        try {
            el.setPointerCapture(id);
        } catch {
            /* a pointer the browser has already let go of */
        }
        begin?.();
    };

    return {
        onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
            if (e.button !== 0 || !e.isPrimary) return;
            const held = e.pointerType === 'mouse';
            press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, held, slid: false };
            if (!held) return;
            hold(e.currentTarget, e.pointerId);
            to(e.currentTarget, e.clientX);
        },
        onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
            const p = press.current;
            if (p?.id !== e.pointerId) return;
            const going = p.slid ? 'slide' : heading(e.clientX - p.x, e.clientY - p.y);
            if (!p.held) {
                if (!going) return;
                if (going === 'scroll') {
                    press.current = null;
                    return;
                }
                p.held = true;
                hold(e.currentTarget, e.pointerId);
            }
            if (going) p.slid = true;
            to(e.currentTarget, e.clientX);
        },
        onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
            const p = press.current;
            if (p?.id !== e.pointerId) return;
            press.current = null;
            if (!p.held) {
                if (!tap) return;
                begin?.();
                to(e.currentTarget, e.clientX);
            }
            end?.(p.slid);
        },
        onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
            const p = press.current;
            if (p?.id !== e.pointerId) return;
            press.current = null;
            if (p.held) undo?.();
        },
    };
}
