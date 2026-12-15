import { useEffect, useRef, useState } from 'react';
import { Icon, type GlyphName } from './icons';

export interface IconPickOption<K extends string> {
    id: K;
    glyph: GlyphName;
    label: string;
}

/**
 * A few looks for one view, as one hand-drawn icon: the look shown. Pressed,
 * the others open out beside it on the spring (.icon-pick-slot, app.css), in
 * their places, the shown one in the accent; picking one folds them away
 * again. Nothing floats over the page, and at rest it takes one icon's room,
 * where a Segmented would take a row of chips. Escape, or a press anywhere
 * else, folds it too.
 */
function IconPick<K extends string>({
    options,
    value,
    onChange,
    label,
    className = '',
}: {
    options: readonly IconPickOption<K>[];
    value: K;
    onChange: (id: K) => void;
    /** What is being chosen, read out and shown on hover with the look. */
    label: string;
    className?: string;
}) {
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const away = (e: PointerEvent) => {
            if (!box.current?.contains(e.target as Node)) setOpen(false);
        };
        const esc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', away);
        document.addEventListener('keydown', esc);
        return () => {
            document.removeEventListener('pointerdown', away);
            document.removeEventListener('keydown', esc);
        };
    }, [open]);
    const shown = options.find(o => o.id === value);
    return (
        <div ref={box} role="group" aria-label={label} className={`inline-flex items-center ${className}`}>
            {options.map(o => {
                const on = o.id === value;
                return (
                    <span key={o.id} className="icon-pick-slot" data-shown={open || on}>
                        <span>
                            <button
                                type="button"
                                className="icon-pick-btn tap-target"
                                data-on={open && on}
                                aria-pressed={open ? on : undefined}
                                aria-expanded={on ? open : undefined}
                                aria-label={open ? o.label : `${label}, ${shown?.label ?? ''}`}
                                title={open ? o.label : `${label}, ${shown?.label ?? ''}`}
                                tabIndex={open || on ? undefined : -1}
                                onClick={() => {
                                    if (!open) return setOpen(true);
                                    if (!on) onChange(o.id);
                                    setOpen(false);
                                }}
                            >
                                <Icon name={o.glyph} size={20} strokeWidth={on && open ? 2 : 1.75} />
                            </button>
                        </span>
                    </span>
                );
            })}
        </div>
    );
}

export default IconPick;
