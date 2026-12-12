import { getToken } from 'firebase/messaging';
import type { SupabaseClient } from '@supabase/supabase-js';
import { messaging } from '@/lib/firebase';
import { supabase } from '@/integrations/supabase/client';

// The generated Supabase types are older than the database, so talk to it untyped.
const db = supabase as unknown as SupabaseClient;

export const PUSH_TOKEN_KEY = 'sc360_push_token';

export const isIOS = () =>
    typeof navigator !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && (navigator as any).maxTouchPoints > 1));

/** True when the app was opened from the home screen / app launcher (not a browser tab). */
export const isStandalone = () =>
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true);

export const pushSupported = () =>
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window;

/** iPhones only allow web notifications once the app has been added to the Home Screen. */
export const needsIOSInstall = () => isIOS() && !isStandalone();

const platformLabel = () => {
    const base = /android/i.test(navigator.userAgent) ? 'android' : isIOS() ? 'ios' : 'desktop';
    return isStandalone() ? `${base}-app` : `${base}-browser`;
};

async function getSwRegistration(): Promise<ServiceWorkerRegistration> {
    await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/', updateViaCache: 'none' });
    return navigator.serviceWorker.ready;
}

/** Gets this device's push token and saves it against the signed-in account. */
export async function registerThisDevice(): Promise<'ok' | 'unsupported' | 'no-key' | 'failed'> {
    try {
        if (!pushSupported() || Notification.permission !== 'granted') return 'unsupported';
        const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
        if (!vapidKey) { console.error('VITE_FIREBASE_VAPID_KEY is missing'); return 'no-key'; }

        const msg = await messaging();
        if (!msg) return 'unsupported';

        const reg = await getSwRegistration();
        const token = await getToken(msg, { vapidKey, serviceWorkerRegistration: reg });
        if (!token) return 'failed';

        const { error } = await db.rpc('sc_register_push_token', {
            _token: token,
            _platform: platformLabel(),
            _ua: navigator.userAgent,
        });
        if (error) {
            console.error('[push] could not save device:', error.message);
            return 'failed';
        }
        try { localStorage.setItem(PUSH_TOKEN_KEY, token); } catch { /* ignore */ }
        return 'ok';
    } catch (e) {
        console.error('[push] registerThisDevice failed:', e);
        return 'failed';
    }
}

// ---- "Install app" prompt (Android / desktop Chrome and Edge) ----
// The browser fires this once, early. We keep it so a button can use it later.
let installEvent: any = null;
const installListeners = new Set<() => void>();
if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        installEvent = e;
        installListeners.forEach((l) => l());
    });
    window.addEventListener('appinstalled', () => {
        installEvent = null;
        installListeners.forEach((l) => l());
    });
}
export const canInstallApp = () => !!installEvent;
export const onInstallChange = (fn: () => void) => { installListeners.add(fn); return () => { installListeners.delete(fn); }; };
export async function promptInstall(): Promise<boolean> {
    if (!installEvent) return false;
    installEvent.prompt();
    const choice = await installEvent.userChoice.catch(() => null);
    installEvent = null;
    installListeners.forEach((l) => l());
    return choice?.outcome === 'accepted';
}