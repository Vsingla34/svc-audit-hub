import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

export const glass =
    'rounded-2xl border border-white/50 bg-gradient-to-br from-white/50 via-white/25 to-white/10 shadow-[0_8px_32px_rgba(31,38,135,0.18),inset_0_1px_0_rgba(255,255,255,0.9),inset_0_-1px_0_rgba(255,255,255,0.2)] backdrop-blur-xl';
export const inputCls =
    'h-11 w-full min-w-0 rounded-xl border-white/60 bg-white/40 text-base shadow-inner backdrop-blur-md placeholder:text-slate-500/70 transition-colors focus-visible:bg-white/70 md:text-sm';

/* ------------------------------------------------------------------ */
/* The step form                                                       */
/* ------------------------------------------------------------------ */

export type StepCtx = {
    /** true after the person pressed Next on this step and something was missing */
    showErrors: boolean;
    /** jump to a step (validates the steps in between, unless the form allows free jumping) */
    goTo: (i: number) => void;
};

export type FormStep = {
    id: string;
    title: string;
    /** one line under the title */
    hint?: string;
    /** short name for the Next button, defaults to the title */
    short?: string;
    /** return a list of things that are missing; empty list = OK */
    validate?: () => string[];
    content: ReactNode | ((ctx: StepCtx) => ReactNode);
};

const KEY = (k: string) => `sc360_step_${k}`;
const STEP_MAX_AGE = 30 * 24 * 60 * 60 * 1000;
/**
 * Brings the top of the form into view by scrolling ONLY the real scroll area.
 * (element.scrollIntoView also scrolls "overflow: hidden" ancestors such as the app frame,
 * which pushed the whole sidebar up and left a gap under it.)
 */
function scrollToTop(el: HTMLElement) {
    const gap = 12;
    let p = el.parentElement;
    while (p && p !== document.body && p !== document.documentElement) {
        const oy = getComputedStyle(p).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight) {
            const top = p.scrollTop + (el.getBoundingClientRect().top - p.getBoundingClientRect().top) - gap;
            p.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
            return;
        }
        p = p.parentElement;
    }
    // the page itself scrolls (no inner scroll area)
    window.scrollTo({ top: Math.max(0, window.scrollY + el.getBoundingClientRect().top - gap), behavior: 'smooth' });
}

export const clearStepProgress = (storageKey: string) => {
    try { localStorage.removeItem(KEY(storageKey)); } catch { /* ignore */ }
    try { sessionStorage.removeItem(KEY(storageKey)); } catch { /* ignore */ }
};
const readStep = (storageKey: string): number => {
    try {
        const o = JSON.parse(localStorage.getItem(KEY(storageKey)) || 'null');
        if (o && Number.isFinite(o.i) && Date.now() - (o.t || 0) < STEP_MAX_AGE) return o.i;
    } catch { /* ignore */ }
    return 0;
};

export function StepForm({
    steps, onSubmit, submitting = false, submitLabel = 'Submit', submittingLabel = 'Saving...',
    freeJump = false, storageKey, disabled = false, headerRight, topNote,
}: {
    steps: FormStep[];
    onSubmit: () => void | Promise<void>;
    submitting?: boolean;
    /** null = no submit button on the last step (read-only view) */
    submitLabel?: string | null;
    submittingLabel?: string;
    /** let people open any step without being blocked by what is missing */
    freeJump?: boolean;
    /** remembers the step on this device (survives closing the browser); include the user id in the key */
    storageKey?: string;
    /** stops Next/Submit while something is uploading */
    disabled?: boolean;
    headerRight?: ReactNode;
    topNote?: ReactNode;
}) {
    const n = steps.length;
    const [index, setIndex] = useState(() => {
        if (!storageKey) return 0;
        const v = readStep(storageKey);
        return v >= 0 && v < n ? v : 0;
    });
    const [furthest, setFurthest] = useState(index);
    const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
    const [showErrors, setShowErrors] = useState(false);
    const [shaking, setShaking] = useState(false);
    const topRef = useRef<HTMLDivElement>(null);
    const first = useRef(true);

    const step = steps[index];
    const last = index === n - 1;

    useEffect(() => {
        if (storageKey) { try { localStorage.setItem(KEY(storageKey), JSON.stringify({ i: index, t: Date.now() })); } catch { /* ignore */ } }
        if (first.current) { first.current = false; return; }
        if (topRef.current) scrollToTop(topRef.current);
    }, [index, storageKey]);

    const fail = (_list?: string[]) => {
        setShowErrors(true);
        setShaking(false);
        // restart the shake animation
        requestAnimationFrame(() => setShaking(true));
        window.setTimeout(() => setShaking(false), 500);
    };

    const move = (to: number) => {
        setDir(to > index ? 'fwd' : 'back');
        setIndex(to);
        setFurthest((f) => Math.max(f, to));
        setShowErrors(false);
    };

    const goTo = (target: number) => {
        if (target === index || target < 0 || target >= n) return;
        if (target > index && !freeJump) {
            for (let i = index; i < target; i++) {
                const p = steps[i].validate?.() ?? [];
                if (p.length) {
                    if (i !== index) { setDir('fwd'); setIndex(i); setFurthest((f) => Math.max(f, i)); }
                    fail(p);
                    return;
                }
            }
        }
        move(target);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (disabled || submitting) return;
        if (!last) { goTo(index + 1); return; }
        if (submitLabel === null) return;
        for (let i = 0; i < n; i++) {
            const p = steps[i].validate?.() ?? [];
            if (p.length) {
                if (i !== index) { setDir('back'); setIndex(i); }
                fail(p);
                return;
            }
        }
        await onSubmit();
    };

    const isDone = (i: number) => i !== index && i <= furthest && (steps[i].validate?.().length ?? 0) === 0;
    const ctx: StepCtx = { showErrors, goTo };
    const body = typeof step.content === 'function' ? step.content(ctx) : step.content;
    const next = steps[index + 1];
    // the list of missing things updates as the person fixes them
    const problems = showErrors ? (step.validate?.() ?? []) : [];

    return (
        <form onSubmit={handleSubmit} noValidate className="mx-auto w-full max-w-3xl min-w-0 pb-28 sm:pb-6">
            {topNote}

            {/* progress */}
            <div ref={topRef} className={cn(glass, 'scroll-mt-4 p-4 sm:p-5')}>
                <div className="flex items-center justify-between gap-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-indigo-700">
                        Step {index + 1} of {n}
                    </p>
                    {headerRight}
                </div>

                <ol className="mt-3 flex items-center" aria-label="Form steps">
                    {steps.map((s, i) => {
                        const current = i === index;
                        const done = isDone(i);
                        return (
                            <li key={s.id} className={cn('flex items-center', i < n - 1 && 'flex-1')}>
                                <button
                                    type="button"
                                    onClick={() => goTo(i)}
                                    title={s.title}
                                    aria-label={`Step ${i + 1}: ${s.title}`}
                                    aria-current={current ? 'step' : undefined}
                                    className={cn(
                                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold transition-all duration-300 active:scale-90',
                                        current && 'scale-110 bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-500/40 ring-4 ring-indigo-300/40',
                                        done && 'bg-emerald-500 text-white shadow-md shadow-emerald-500/30',
                                        !current && !done && 'border border-white/80 bg-white/60 text-slate-500 hover:bg-white',
                                    )}
                                >
                                    {done ? <span className="pop">✓</span> : i + 1}
                                </button>
                                {i < n - 1 && (
                                    <span className="relative mx-1.5 h-1 flex-1 overflow-hidden rounded-full bg-indigo-200/50">
                                        <span
                                            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500 ease-out"
                                            style={{ width: i < index ? '100%' : '0%' }}
                                        />
                                    </span>
                                )}
                            </li>
                        );
                    })}
                </ol>

                <div key={`t${index}`} className={cn('mt-4', dir === 'fwd' ? 'step-fwd' : 'step-back')}>
                    <h2 className="text-lg font-semibold text-slate-900 sm:text-xl">{step.title}</h2>
                    {step.hint && <p className="mt-0.5 text-sm text-slate-600">{step.hint}</p>}
                </div>
            </div>

            {/* the step */}
            <div
                key={index}
                className={cn(glass, 'mt-4 min-w-0 p-5 sm:p-6', dir === 'fwd' ? 'step-fwd' : 'step-back', shaking && 'shake')}
            >
                {problems.length > 0 && (
                    <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50/80 p-3 text-sm text-red-800">
                        <p className="font-semibold">Almost there. Please check:</p>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5">
                            {problems.map((p) => <li key={p}>{p}</li>)}
                        </ul>
                    </div>
                )}
                {body}
            </div>

            {/* buttons: pinned to the bottom on phones so they are always reachable */}
            <div className="fixed inset-x-0 bottom-0 z-30 border-t border-white/60 bg-white/70 p-3 backdrop-blur-xl sm:static sm:z-auto sm:mt-4 sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
                <div className="mx-auto flex w-full max-w-3xl gap-3">
                    {index > 0 && (
                        <Button type="button" variant="outline" onClick={() => goTo(index - 1)}
                            className="h-12 rounded-xl border-white/70 bg-white/60 px-6 font-medium hover:bg-white/90">
                            Back
                        </Button>
                    )}
                    {!last && (
                        <Button type="submit" disabled={disabled}
                            className="h-12 min-w-0 flex-1 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 font-semibold shadow-lg shadow-indigo-500/30 transition-transform hover:from-indigo-700 hover:to-violet-700 active:scale-[0.98] sm:ml-auto sm:flex-none sm:px-10">
                            <span className="truncate">Next: {next.short ?? next.title}</span>
                        </Button>
                    )}
                    {last && submitLabel !== null && (
                        <Button type="submit" disabled={disabled || submitting}
                            className="h-12 min-w-0 flex-1 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 font-semibold shadow-lg shadow-indigo-500/30 transition-transform hover:from-indigo-700 hover:to-violet-700 active:scale-[0.98] sm:ml-auto sm:flex-none sm:px-10">
                            {submitting ? submittingLabel : submitLabel}
                        </Button>
                    )}
                </div>
            </div>
        </form>
    );
}

/* ------------------------------------------------------------------ */
/* Small interactive building blocks                                   */
/* ------------------------------------------------------------------ */

export function Grid({ children, cols = 2 }: { children: ReactNode; cols?: 1 | 2 }) {
    return <div className={cn('grid min-w-0 grid-cols-1 gap-5', cols === 2 && 'sm:grid-cols-2')}>{children}</div>;
}

export function Field({ label, hint, required, error, wide, children }: {
    label: string; hint?: string; required?: boolean; error?: string | false; wide?: boolean; children: ReactNode;
}) {
    return (
        <div className={cn('min-w-0 space-y-1.5', wide && 'sm:col-span-2')}>
            <Label className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-slate-700">
                <span>{label}{required && <span className="ml-0.5 text-red-500">*</span>}</span>
                {hint && <span className="text-xs font-normal text-slate-500">{hint}</span>}
            </Label>
            {children}
            {error && <p role="alert" className="step-fwd text-xs font-medium text-red-600">{error}</p>}
        </div>
    );
}

/** A tap-to-select pill. */
export function Chip({ selected, onClick, disabled, children, className }: {
    selected: boolean; onClick: () => void; disabled?: boolean; children: ReactNode; className?: string;
}) {
    return (
        <button
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={onClick}
            className={cn(
                'select-none rounded-full border px-3.5 py-2 text-left text-sm font-medium leading-tight transition-all duration-200 active:scale-95 disabled:pointer-events-none disabled:opacity-60',
                selected
                    ? 'pop border-transparent bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/30'
                    : 'border-white/80 bg-white/50 text-slate-700 hover:bg-white/90',
                className,
            )}
        >
            {children}
        </button>
    );
}

/** A number with - and + buttons. */
export function NumberStepper({ value, onChange, min = 0, max = 999, step = 1, suffix, disabled, id }: {
    value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string; disabled?: boolean; id?: string;
}) {
    const set = (v: number) => onChange(Math.max(min, Math.min(max, Number.isFinite(v) ? v : min)));
    const btn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/80 bg-white/60 text-xl font-semibold text-indigo-700 transition-all hover:bg-white active:scale-90 disabled:pointer-events-none disabled:opacity-50';
    return (
        <div className="flex items-center gap-2">
            <button type="button" className={btn} aria-label="Decrease" disabled={disabled || value <= min} onClick={() => set(value - step)}>−</button>
            <div className="relative min-w-0 flex-1">
                <Input
                    id={id} type="text" inputMode="numeric" disabled={disabled}
                    value={String(value)}
                    onChange={(e) => set(parseInt(e.target.value.replace(/[^0-9]/g, ''), 10) || 0)}
                    className={cn(inputCls, 'text-center font-semibold', suffix && 'pr-12')}
                />
                {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">{suffix}</span>}
            </div>
            <button type="button" className={btn} aria-label="Increase" disabled={disabled || value >= max} onClick={() => set(value + step)}>+</button>
        </div>
    );
}

/** A big tappable card that switches on and off. */
export function ToggleCard({ checked, onChange, title, desc, disabled }: {
    checked: boolean; onChange: (v: boolean) => void; title: string; desc?: string; disabled?: boolean;
}) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={cn(
                'flex w-full items-center justify-between gap-4 rounded-2xl border p-4 text-left transition-all duration-200 active:scale-[0.99] disabled:pointer-events-none disabled:opacity-60',
                checked
                    ? 'border-indigo-300 bg-gradient-to-br from-indigo-50/90 to-violet-50/70 shadow-md shadow-indigo-500/10'
                    : 'border-white/80 bg-white/45 hover:bg-white/80',
            )}
        >
            <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">{title}</span>
                {desc && <span className="mt-0.5 block text-xs text-slate-600">{desc}</span>}
            </span>
            <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors duration-300', checked ? 'bg-gradient-to-r from-indigo-600 to-violet-600' : 'bg-slate-300')}>
                <span className={cn('absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all duration-300', checked ? 'left-[1.4rem]' : 'left-0.5')} />
            </span>
        </button>
    );
}

/** Dashed upload area that turns green once a file is in. */
export function UploadBox({ label, hint, required, uploading, done, accept, idleText, onFile, onView, disabled, error }: {
    label: string; hint?: string; required?: boolean; uploading: boolean; done: boolean; accept: string; idleText: string;
    onFile: (e: React.ChangeEvent<HTMLInputElement>) => void; onView?: () => void; disabled?: boolean; error?: string | false;
}) {
    return (
        <Field label={label} hint={hint} required={required} error={error}>
            <label
                className={cn(
                    'flex h-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-3 text-center backdrop-blur-md transition-all duration-200 active:scale-[0.99]',
                    done ? 'border-emerald-400/80 bg-emerald-50/60 hover:bg-emerald-50/90'
                        : error ? 'border-red-400/80 bg-red-50/40'
                            : 'border-indigo-300/60 bg-white/30 hover:bg-white/70',
                    (disabled || uploading) && 'pointer-events-none opacity-60',
                )}
            >
                {uploading ? (
                    <span className="flex flex-col items-center gap-2 text-sm text-slate-600">
                        <span className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-600" />
                        Uploading...
                    </span>
                ) : done ? (
                    <>
                        <span className="pop text-sm font-semibold text-emerald-700">Uploaded ✓</span>
                        <span className="mt-0.5 text-xs text-slate-600">Tap to replace</span>
                    </>
                ) : (
                    <>
                        <span className="text-sm font-medium text-slate-800">{idleText}</span>
                        <span className="mt-0.5 text-xs text-slate-500">Max 5 MB</span>
                    </>
                )}
                <input type="file" accept={accept} className="sr-only" onChange={onFile} disabled={disabled || uploading} />
            </label>
            {done && onView && !uploading && (
                <Button type="button" variant="outline" size="sm" onClick={onView}
                    className="h-9 w-full rounded-lg border-indigo-200 bg-white/60 text-indigo-700 hover:bg-white/90">
                    View file
                </Button>
            )}
        </Field>
    );
}