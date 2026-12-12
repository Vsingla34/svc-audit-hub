import { useEffect, useState } from 'react';
import { BellRing, Download, Share, X } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { canInstallApp, needsIOSInstall, onInstallChange, promptInstall, isStandalone } from '@/lib/push';
import { Button } from '@/components/ui/button';

const DISMISS_KEY = 'sc360_push_prompt_dismissed';
const SNOOZE_MS = 7 * 24 * 3600 * 1000;

const snoozed = () => {
    try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < SNOOZE_MS; } catch { return false; }
};

/**
 * A friendly bottom card asking to turn on alerts (and to install the app, which is
 * what makes notifications look like a phone app's). It never pops up on its own
 * before sign-in, and "Not now" hides it for a week.
 */
export function NotificationPrompt() {
    const { user } = useAuth();
    const { requestPermissionAndGetToken, permissionStatus } = usePushNotifications();
    const [ready, setReady] = useState(false);
    const [hidden, setHidden] = useState(snoozed());
    const [installable, setInstallable] = useState(canInstallApp());

    useEffect(() => onInstallChange(() => setInstallable(canInstallApp())), []);

    // Wait a moment after sign-in so it never competes with the page loading.
    useEffect(() => {
        if (!user) { setReady(false); return; }
        const t = setTimeout(() => setReady(true), 3500);
        return () => clearTimeout(t);
    }, [user?.id]);

    const iosNeedsInstall = needsIOSInstall();
    const canAsk = permissionStatus === 'default';
    const show = ready && !hidden && !!user && (iosNeedsInstall || canAsk || (installable && !isStandalone()));
    if (!show) return null;

    const dismiss = () => {
        try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
        setHidden(true);
    };

    return (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center p-3 sm:justify-end sm:p-5">
            <div className="pointer-events-auto w-full max-w-md animate-in slide-in-from-bottom-6 fade-in duration-300 rounded-3xl border border-white/70 bg-white/90 p-4 shadow-[0_18px_50px_rgba(30,27,75,0.3)] backdrop-blur-xl">
                <div className="flex items-start gap-3">
                    <img src="/icon-192.png" alt="" className="h-11 w-11 shrink-0 rounded-xl shadow-sm" />
                    <div className="min-w-0 flex-1">
                        {iosNeedsInstall ? (
                            <>
                                <p className="text-sm font-semibold text-slate-900">Add Audit Flow to your Home Screen</p>
                                <p className="mt-0.5 text-[13px] leading-snug text-slate-600">
                                    iPhone only sends alerts to installed apps. Tap <Share className="mx-0.5 inline h-3.5 w-3.5 -translate-y-px" /> Share,
                                    then <span className="font-medium">Add to Home Screen</span>, and open the app from there.
                                </p>
                            </>
                        ) : (
                            <>
                                <p className="text-sm font-semibold text-slate-900">Get instant alerts</p>
                                <p className="mt-0.5 text-[13px] leading-snug text-slate-600">
                                    New assignments, applicant updates and payments, right on your phone, even when the app is closed.
                                </p>
                            </>
                        )}
                    </div>
                    <button type="button" aria-label="Not now" onClick={dismiss} className="-mr-1 -mt-1 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                        <X className="h-4 w-4" />
                    </button>
                </div>

                {!iosNeedsInstall && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        {canAsk && (
                            <Button
                                className="h-9 flex-1 rounded-full bg-indigo-600 px-4 text-sm hover:bg-indigo-700"
                                onClick={async () => { await requestPermissionAndGetToken(); }}
                            >
                                <BellRing className="mr-1.5 h-4 w-4" /> Turn on notifications
                            </Button>
                        )}
                        {installable && !isStandalone() && (
                            <Button
                                variant="outline"
                                className="h-9 flex-1 rounded-full border-indigo-200 bg-white/70 px-4 text-sm text-indigo-700 hover:bg-indigo-50"
                                onClick={async () => { await promptInstall(); }}
                            >
                                <Download className="mr-1.5 h-4 w-4" /> Install app
                            </Button>
                        )}
                        <button type="button" onClick={dismiss} className="px-2 text-xs font-medium text-slate-500 hover:text-slate-700">Not now</button>
                    </div>
                )}
            </div>
        </div>
    );
}