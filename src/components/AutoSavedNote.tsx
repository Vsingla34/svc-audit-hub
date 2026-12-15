/** Small reassurance text. Plain text on purpose: the profile pages use no icons. */
export function AutoSavedNote({ savedAt }: { savedAt: number | null }) {
    if (!savedAt) return null;
    const time = new Date(savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return <span className="hidden text-[11px] font-medium text-emerald-700 sm:inline" title="Your answers are kept on this device until you submit">Auto-saved {time}</span>;
}