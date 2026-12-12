import { useState, useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { toast } from 'sonner';
import { messaging } from '@/lib/firebase';
import { pushSupported, registerThisDevice, needsIOSInstall } from '@/lib/push';

// One registration per signed-in account per page load, however many components use this hook.
let registeredFor: string | null = null;

/**
 * Permission + device registration for push notifications.
 * The notification itself is drawn by public/firebase-messaging-sw.js, and while
 * the app is open the bell shows an in-app banner instead (see NotificationBell).
 */
export function usePushNotifications() {
  const { user } = useAuth();
  const [permissionStatus, setPermissionStatus] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    if (!pushSupported()) { setPermissionStatus('unsupported'); return; }
    setPermissionStatus(Notification.permission);

    if (Notification.permission === 'granted' && user && registeredFor !== user.id) {
      registeredFor = user.id;
      registerThisDevice().then((r) => { if (r === 'failed') registeredFor = null; });
    }
    if (!user) registeredFor = null;
  }, [user?.id]);

  // Follows the browser's own settings page: if the person flips the switch there, we notice.
  useEffect(() => {
    if (!pushSupported() || !('permissions' in navigator)) return;
    let status: PermissionStatus | null = null;
    const sync = () => status && setPermissionStatus(status.state === 'prompt' ? 'default' : status.state);
    (navigator.permissions as any).query({ name: 'notifications' }).then((s: PermissionStatus) => {
      status = s; s.addEventListener('change', sync);
    }).catch(() => { });
    return () => { status?.removeEventListener('change', sync); };
  }, []);

  const requestPermissionAndGetToken = async () => {
    if (needsIOSInstall()) {
      toast.info('On iPhone, tap Share, then "Add to Home Screen", and open the app from there to turn on notifications.');
      return;
    }
    if (!pushSupported()) { toast.error('This browser does not support notifications.'); return; }
    if (!(await messaging())) { toast.error('Notifications could not start on this browser.'); return; }
    if (!import.meta.env.VITE_FIREBASE_VAPID_KEY) { toast.error('Notification setup is incomplete (missing key).'); return; }

    const permission = await Notification.requestPermission();
    setPermissionStatus(permission);

    if (permission === 'granted') {
      const result = await registerThisDevice();
      if (result === 'ok' && user) { registeredFor = user.id; toast.success('Notifications are on for this device.'); }
      else toast.error('Could not finish setting up notifications. Please try again.');
    } else if (permission === 'denied') {
      toast.error('Notifications are blocked. Allow them in your browser settings for this site.');
    }
  };

  return { requestPermissionAndGetToken, permissionStatus };
}