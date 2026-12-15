import { useEffect, useRef, useState } from 'react';

/**
 * Keeps a half-filled form on the person's own device, so closing the browser,
 * a phone restart or the browser discarding the tab never loses what was typed.
 *
 * - Normal fields go to localStorage (survive closing the browser).
 * - "Sensitive" fields (PAN, Aadhaar, bank account number) go to sessionStorage
 *   only: they survive a reload or the phone discarding the tab, but are wiped
 *   when the browser is closed, so they are never left lying around on the device.
 * - Everything is stored per signed-in user and is dropped after 30 days.
 */
const PREFIX = 'sc360_draft_';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;
const fullKey = (k: string) => PREFIX + k;

type Stored = { v: 1; t: number; d: Record<string, unknown> };
const parse = (raw: string | null): Stored | null => {
    if (!raw) return null;
    try {
        const o = JSON.parse(raw);
        return o && typeof o === 'object' && o.v === 1 && o.d && typeof o.d === 'object' ? (o as Stored) : null;
    } catch { return null; }
};

export function writeDraft(key: string, data: Record<string, unknown>, sensitive: readonly string[] = []): number {
    const pub: Record<string, unknown> = {};
    const sec: Record<string, unknown> = {};
    Object.keys(data).forEach((k) => { (sensitive.includes(k) ? sec : pub)[k] = data[k]; });
    const t = Date.now();
    try { localStorage.setItem(fullKey(key), JSON.stringify({ v: 1, t, d: pub } satisfies Stored)); } catch { /* storage full or blocked */ }
    if (sensitive.length) {
        try { sessionStorage.setItem(fullKey(key), JSON.stringify({ v: 1, t, d: sec } satisfies Stored)); } catch { /* ignore */ }
    }
    return t;
}

export function clearDraft(key: string, legacyKey?: string) {
    try { localStorage.removeItem(fullKey(key)); } catch { /* ignore */ }
    try { sessionStorage.removeItem(fullKey(key)); } catch { /* ignore */ }
    if (legacyKey) { try { localStorage.removeItem(legacyKey); } catch { /* ignore */ } }
}

export function readDraft<T = Record<string, any>>(key: string, legacyKey?: string): { data: Partial<T>; savedAt: number } | null {
    let local: Stored | null = null;
    let sess: Stored | null = null;
    try { local = parse(localStorage.getItem(fullKey(key))); } catch { /* ignore */ }
    try { sess = parse(sessionStorage.getItem(fullKey(key))); } catch { /* ignore */ }
    // an older version of the app saved the bare form object under its own key
    if (!local && legacyKey) {
        try {
            const raw = JSON.parse(localStorage.getItem(legacyKey) || 'null');
            if (raw && typeof raw === 'object' && !Array.isArray(raw)) local = { v: 1, t: Date.now(), d: raw };
        } catch { /* ignore */ }
    }
    if (!local && !sess) return null;
    const savedAt = Math.max(local?.t || 0, sess?.t || 0);
    if (Date.now() - savedAt > MAX_AGE) { clearDraft(key, legacyKey); return null; }
    return { data: { ...(local?.d || {}), ...(sess?.d || {}) } as Partial<T>, savedAt };
}

/**
 * Saves `value` shortly after every change (250 ms), and once more the moment the
 * page is hidden or closed. Returns the time of the last save for the "Auto-saved" note.
 */
export function useDraftAutosave(key: string, value: Record<string, unknown>, enabled: boolean, sensitive: readonly string[] = []): number | null {
    const [savedAt, setSavedAt] = useState<number | null>(null);
    const latest = useRef(value);
    latest.current = value;
    const live = useRef(false);
    live.current = enabled && !!key;
    const sens = useRef(sensitive);
    sens.current = sensitive;

    useEffect(() => {
        if (!enabled || !key) return;
        const id = window.setTimeout(() => setSavedAt(writeDraft(key, value, sens.current)), 250);
        return () => window.clearTimeout(id);
    }, [value, key, enabled]);

    useEffect(() => {
        if (!key) return;
        const flush = () => { if (live.current) writeDraft(key, latest.current, sens.current); };
        const onVis = () => { if (document.visibilityState === 'hidden') flush(); };
        document.addEventListener('visibilitychange', onVis);
        window.addEventListener('pagehide', flush);
        return () => { document.removeEventListener('visibilitychange', onVis); window.removeEventListener('pagehide', flush); };
    }, [key]);

    return savedAt;
}

/** Shows the "restored" message only once per browser session, not on every visit. */
export function firstTimeThisSession(tag: string): boolean {
    try {
        const k = `sc360_notice_${tag}`;
        if (sessionStorage.getItem(k)) return false;
        sessionStorage.setItem(k, '1');
        return true;
    } catch { return true; }
}