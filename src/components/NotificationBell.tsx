import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Bell, BellRing, Briefcase, CheckCheck, Clock, CreditCard, FileText, Info, ShieldCheck, Send } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { needsIOSInstall, foregroundPushActive } from '@/lib/push';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';

// The generated Supabase types are older than the database, so talk to it untyped.
const db = supabase as unknown as SupabaseClient;

type Notif = {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string | null;
  category: string | null;
  related_assignment_id: string | null;
  read: boolean | null;
  created_at: string;
};

const LIMIT = 30;

const timeAgo = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

const targetOf = (n: Notif) => n.link || (n.related_assignment_id ? `/assignment/${n.related_assignment_id}` : '/dashboard');

// A plain page of this site, such as /download.html, is not one of the app's own screens,
// so the browser has to load it. Other websites are never opened from here.
const isSitePage = (url: string) => {
  const u = new URL(url, window.location.origin);
  return u.origin === window.location.origin && u.pathname.endsWith('.html');
};

function CategoryIcon({ n, className = 'h-4 w-4' }: { n: Pick<Notif, 'category' | 'type'>; className?: string }) {
  switch (n.category) {
    case 'assignment': return <Briefcase className={className} />;
    case 'application': return <FileText className={className} />;
    case 'kyc': return <ShieldCheck className={className} />;
    case 'payment': return <CreditCard className={className} />;
    case 'report': return <FileText className={className} />;
    case 'attendance': return <Clock className={className} />;
    case 'deadline': return <Clock className={className} />;
    case 'test': return <BellRing className={className} />;
    default: return <Info className={className} />;
  }
}

const tone = (type: string) =>
  type === 'success' ? 'bg-emerald-100 text-emerald-700'
    : type === 'warning' ? 'bg-amber-100 text-amber-700'
      : type === 'error' ? 'bg-rose-100 text-rose-700'
        : 'bg-indigo-100 text-indigo-700';

// The banner shown while the app is open, styled like a phone's heads-up notification.
export function NativeBanner({ n, onOpen }: { n: Notif; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-[min(92vw,26rem)] items-start gap-3 rounded-[22px] border border-white/70 bg-white/95 p-3 text-left shadow-[0_14px_44px_rgba(30,27,75,0.28)] active:scale-[0.98] transition-transform"
    >
      <img src="/icon-192.png" alt="" className="h-10 w-10 shrink-0 rounded-[11px] shadow-sm" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          <span>Audit Flow</span><span className="normal-case tracking-normal">now</span>
        </span>
        <span className="mt-0.5 block truncate text-sm font-semibold text-slate-900">{n.title}</span>
        <span className="line-clamp-2 text-[13px] leading-snug text-slate-600">{n.message}</span>
      </span>
    </button>
  );
}

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { requestPermissionAndGetToken, permissionStatus } = usePushNotifications();
  const [items, setItems] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const knownIds = useRef<Set<string>>(new Set());

  const refreshUnread = useCallback(async () => {
    if (!user) return;
    const { count } = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('read', false);
    if (typeof count === 'number') setUnread(count);
  }, [user?.id]);

  const load = useCallback(async () => {
    if (!user) return;
    const { data } = await db.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(LIMIT);
    if (data) {
      knownIds.current = new Set((data as Notif[]).map((n) => n.id));
      setItems(data as Notif[]);
    }
    refreshUnread();
  }, [user?.id, refreshUnread]);

  const markRead = useCallback(async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setUnread((c) => Math.max(0, c - 1));
    await db.from('notifications').update({ read: true }).eq('id', id);
  }, []);

  const openNotification = useCallback((n: Notif) => {
    if (!n.read) markRead(n.id);
    setOpen(false);
    const url = targetOf(n);
    if (isSitePage(url)) window.location.assign(url);
    else navigate(url);
  }, [markRead, navigate]);

  const markAllRead = async () => {
    if (!user) return;
    setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
    await db.from('notifications').update({ read: true }).eq('user_id', user.id).eq('read', false);
  };

  // Live feed: the row appears the moment the database creates it.
  useEffect(() => {
    if (!user) { setItems([]); setUnread(0); return; }
    load();

    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const n = payload.new as Notif;
          if (knownIds.current.has(n.id)) return;
          knownIds.current.add(n.id);
          setItems((prev) => [n, ...prev].slice(0, LIMIT));
          setUnread((c) => c + 1);
          // App is open: show an in-app banner. When it is closed or in the background,
          // the phone's own notification (sent by the server) does the job instead.
          // On a phone with alerts on, the phone's notification bar already shows it.
          if (document.visibilityState === 'visible' && !foregroundPushActive() && n.category !== 'test') {
            toast.custom((id) => (
              <NativeBanner n={n} onOpen={() => { toast.dismiss(id); openNotification(n); }} />
            ), { duration: 6000, position: 'top-center' });
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        (payload) => {
          const n = payload.new as Notif;
          setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, ...n } : x)));
          refreshUnread(); // read on another device or tab
        },
      )
      .subscribe((status) => { if (status === 'SUBSCRIBED') load(); }); // catches anything missed while offline

    const onVisible = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  // Tapping a phone notification while the app is open: go there without reloading.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (ev: MessageEvent) => {
      if (ev.data?.type !== 'NOTIFICATION_CLICK') return;
      if (ev.data.id) markRead(ev.data.id);
      const url = ev.data.url || '/dashboard';
      if (isSitePage(url)) window.location.assign(url);
      else navigate(url);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [markRead, navigate]);

  // The number on the app icon (Android / desktop installed app, iPhone home-screen app).
  useEffect(() => {
    const nav = navigator as any;
    try {
      if (unread > 0) nav.setAppBadge?.(unread);
      else nav.clearAppBadge?.();
    } catch { /* not supported */ }
  }, [unread]);

  const sendTest = async () => {
    setTesting(true);
    const { data, error } = await db.rpc('sc_send_test_notification');
    setTesting(false);
    if (error) { toast.error(error.message || 'Could not send a test'); return; }
    const devices = Number(data) || 0;
    if (devices === 0) toast.error('No device is registered for alerts yet. Open the app on your phone, sign in and tap "Turn on notifications" there.');
    else toast.success(`Test sent to ${devices} signed-in device${devices > 1 ? 's' : ''}. Check your phone's notification bar.`);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unread > 0 ? `${unread} unread notifications` : 'Notifications'}
          className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/70 bg-white/60 text-slate-700 shadow-sm backdrop-blur transition hover:bg-white active:scale-95"
        >
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && (
            <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="end" sideOffset={10} className="w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border-white/70 bg-white/90 p-0 shadow-2xl backdrop-blur-xl">
        <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3">
          <h4 className="text-sm font-semibold text-slate-900">Notifications</h4>
          {unread > 0 && (
            <button type="button" onClick={markAllRead} className="flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-800">
              <CheckCheck className="h-3.5 w-3.5" /> Mark all read
            </button>
          )}
        </div>

        <ScrollArea className="h-[min(420px,60vh)]">
          {items.length === 0 ? (
            <div className="flex h-60 flex-col items-center justify-center px-6 text-center text-slate-500">
              <Bell className="mb-2 h-8 w-8 opacity-30" />
              <p className="text-sm font-medium text-slate-700">You're all caught up</p>
              <p className="mt-1 text-xs">New assignments and updates will show up here.</p>
            </div>
          ) : (
            <ul>
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openNotification(n)}
                    className={`flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3 text-left transition hover:bg-indigo-50/60 ${!n.read ? 'bg-indigo-50/40' : ''}`}
                  >
                    <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${tone(n.type)}`}>
                      <CategoryIcon n={n} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className={`text-sm leading-snug ${!n.read ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'}`}>{n.title}</span>
                        <span className="shrink-0 text-[11px] text-slate-400">{timeAgo(n.created_at)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-slate-500">{n.message}</span>
                    </span>
                    {!n.read && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-indigo-600" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </ScrollArea>

        <div className="border-t border-slate-200/70 bg-slate-50/70 px-4 py-2.5 text-xs">
          {permissionStatus === 'granted' ? (
            <div className="flex items-center justify-between gap-2 text-slate-600">
              <span className="flex items-center gap-1.5"><BellRing className="h-3.5 w-3.5 text-emerald-600" /> Alerts are on for this device</span>
              <button type="button" onClick={sendTest} disabled={testing} className="flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800 disabled:opacity-50">
                <Send className="h-3 w-3" /> {testing ? 'Sending…' : 'Send test'}
              </button>
            </div>
          ) : permissionStatus === 'denied' ? (
            <p className="text-slate-600">Alerts are blocked. Allow notifications for this site in your browser settings.</p>
          ) : needsIOSInstall() ? (
            <p className="text-slate-600">To get alerts on iPhone: tap Share, then "Add to Home Screen", and open the app from there.</p>
          ) : permissionStatus === 'default' ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">Get alerts even when the app is closed</span>
              <Button size="sm" className="h-7 rounded-full bg-indigo-600 px-3 text-xs hover:bg-indigo-700" onClick={requestPermissionAndGetToken}>Turn on</Button>
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}