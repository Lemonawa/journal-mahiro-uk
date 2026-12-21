import { useEffect, useState } from 'react';

/**
 * Pixel balloons rising up the screen once, on a person's page on their
 * birthday (pages/Hujintao.tsx), as one-among.us sends balloons up a page on
 * a birthday. Drawn in the same grain as the pixel cats and the Christmas
 * snow: each balloon is a 9 by 16 grid of 4px squares, with a highlight on
 * its upper left, a shade on its lower right, a knot and a crooked string.
 *
 * They start below the bottom edge at different depths, rise past the top
 * and are gone; a tap or a pointer over one pops it at once. With reduced
 * motion asked for, none are sent up.
 */

const GRID = [
    '..xxxxx..',
    '.xxxxxxx.',
    'xhhxxxxxx',
    'xhxxxxxxx',
    'xhxxxxxxx',
    'xxxxxxxxx',
    'xxxxxxxxs',
    'xxxxxxxss',
    '.xxxxxxs.',
    '..xxxss..',
    '...xss...',
    '....k....',
    '....l....',
    '...l.....',
    '....l....',
    '.....l...',
];

const PX = 4;

/** Body, shade and highlight of each colour. */
const COLOURS: [string, string, string][] = [
    ['#f08a7e', '#d36d62', '#fbc3bb'], // coral
    ['#f6bfce', '#dfa1b3', '#fde3ea'], // pink
    ['#9fd4ee', '#7fb8d6', '#d6eef9'], // pale blue
    ['#a8dcc4', '#86c1a6', '#d9f1e6'], // mint
    ['#f5d27a', '#dbb45a', '#fcebbf'], // yellow
];

function Balloon({ colour }: { colour: [string, string, string] }) {
    const [body, shade, light] = colour;
    const fill: Record<string, string> = { x: body, s: shade, h: light, k: shade, l: 'var(--text-muted)' };
    return (
        <svg width={9 * PX} height={16 * PX} viewBox="0 0 9 16" shapeRendering="crispEdges" aria-hidden="true">
            {GRID.flatMap((row, y) =>
                [...row].map((c, x) => (c === '.' ? null : <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill[c]} />)),
            )}
        </svg>
    );
}

interface Flight {
    id: number;
    left: number;
    depth: number;
    dur: number;
    delay: number;
    colour: [string, string, string];
    scale: number;
}

const COUNT = 28;

function flights(): Flight[] {
    return Array.from({ length: COUNT }, (_, i) => ({
        id: i,
        // Spread across the width, each in its own lane with a little give.
        left: (i + Math.random() * 0.8) / COUNT,
        depth: 80 + Math.random() * 900,
        dur: 3.6 + Math.random() * 1.6,
        delay: Math.random() * 0.6,
        colour: COLOURS[Math.floor(Math.random() * COLOURS.length)],
        scale: Math.random() < 0.3 ? 0.75 : 1,
    }));
}

export function PixelBalloons() {
    const [left, setLeft] = useState<Flight[]>(() =>
        typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? [] : flights(),
    );

    // All gone once the slowest has risen past the top.
    useEffect(() => {
        if (!left.length) return;
        const t = window.setTimeout(() => setLeft([]), 7000);
        return () => window.clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    if (!left.length) return null;
    const pop = (id: number) => setLeft(l => l.filter(f => f.id !== id));
    return (
        <div className="pixel-balloons" aria-hidden="true">
            {left.map(f => (
                <span
                    key={f.id}
                    className="pixel-balloon"
                    style={{
                        left: `calc(${(f.left * 100).toFixed(2)}% - ${(9 * PX) / 2}px)`,
                        bottom: -f.depth,
                        animationDuration: `${f.dur}s`,
                        animationDelay: `${f.delay}s`,
                        ['--rise' as string]: `calc(-100vh - ${Math.round(f.depth + 120)}px)`,
                        scale: f.scale,
                    }}
                    onPointerEnter={() => pop(f.id)}
                    onPointerDown={() => pop(f.id)}
                    onAnimationEnd={() => pop(f.id)}
                >
                    <Balloon colour={f.colour} />
                </span>
            ))}
        </div>
    );
}
