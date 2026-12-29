import { Download, Smartphone } from 'lucide-react';

/**
 * A slim bar across the top of every signed-in page, pointing at the
 * Android app. /download.html is a plain page in public/, not a route of
 * this app, so this is an ordinary link and not react-router navigation.
 */
export function AppDownloadBar() {
    return (
        <a
            href="/download.html"
            className="group z-20 flex shrink-0 items-center justify-center gap-2 border-b border-indigo-900/20 bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-600 px-3 py-2 text-white transition-colors hover:from-indigo-800 hover:via-indigo-700 hover:to-violet-700 sm:gap-3 sm:px-6"
        >
            <Smartphone className="h-4 w-4 shrink-0" />
            <span className="min-w-0 truncate text-xs font-semibold sm:text-sm">
                {/* the short wording keeps it on one line on the narrowest phones */}
                <span className="sm:hidden">Get the Android app</span>
                <span className="hidden sm:inline">Working on site? Get the AuditFlow Android app</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-bold group-hover:bg-white/30 sm:px-3">
                <Download className="h-3.5 w-3.5" />
                Download
            </span>
        </a>
    );
}