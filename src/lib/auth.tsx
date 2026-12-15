import { createContext, useContext, useEffect, useState, ReactNode, useRef } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  userRole: string | null;
  isProfileComplete: boolean;
  /** Call right after the profile is saved, so the app stops sending the person back to the form. */
  markProfileComplete: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, session: null, loading: true, userRole: null, isProfileComplete: false, markProfileComplete: () => { }, signOut: async () => { },
});

export const useAuth = () => useContext(AuthContext);

// The last role we confirmed for each account. It stops the admin tabs (and
// admin pages) from vanishing for a moment whenever a background refresh
// returns an empty or partial answer.
const roleCacheKey = (uid: string) => `sc360_role_${uid}`;
const readCachedRole = (uid: string): string | null => {
  try { return localStorage.getItem(roleCacheKey(uid)); } catch { return null; }
};
const writeCachedRole = (uid: string, role: string) => {
  try { localStorage.setItem(roleCacheKey(uid), role); } catch { /* ignore */ }
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isProfileComplete, setIsProfileComplete] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const isFetchingContext = useRef(false);
  // The account id whose role we have confirmed from the database this session,
  // and the pending retry timers for an account whose role read came back empty.
  const roleConfirmedFor = useRef<string | null>(null);
  const retryTimers = useRef<number[]>([]);
  const clearRetries = () => { retryTimers.current.forEach((t) => window.clearTimeout(t)); retryTimers.current = []; };
  const isInitialized = useRef(false);

  // FIX: A reference outside of the closure to track the active session.
  // This prevents the mobile file picker from tricking the app into unmounting!
  const activeSessionRef = useRef<Session | null>(null);

  // Returns true only when the database actually told us the role. An empty or
  // failed read (the request went out before the login token was attached, a
  // slow network, a timeout) returns false so the caller can try again.
  const fetchUserContext = async (userId: string, userEmail?: string): Promise<boolean> => {
    if (isFetchingContext.current) return false;
    isFetchingContext.current = true;
    let confirmed = false;

    try {
      const fetchPromise = Promise.all([
        supabase.from("profiles").select("role").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId),
        supabase.from("auditor_profiles").select("id").eq("user_id", userId).maybeSingle(),
      ]);

      const [profileRoleRes, userRoleRes, auditorProfileRes] = await Promise.race([
        fetchPromise,
        new Promise<any>((_, reject) => setTimeout(() => reject(new Error("Context timeout")), 5000))
      ]);

      // Role resolution must mirror public.is_admin() in the database, or the
      // UI will show admin screens whose queries then fail under RLS (or the
      // reverse). The DB treats user_roles as the source of truth and only
      // falls back to profiles.role when the account has no user_roles row.
      //
      // Removed: the hardcoded `userEmail === '...@gmail.com'` admin bypass.
      // It granted admin purely on an email string, independent of the
      // database, so a compromise of that single mailbox was a full takeover,
      // and the account's real privileges were invisible to any DB-side audit.
      // Grant that account admin properly instead (see ADMIN_BACKFILL.sql).
      // A failed lookup (expired token, network blip) must NEVER demote the
      // account: keep the role we already know instead of guessing "auditor".
      const lookupFailed = !!profileRoleRes?.error || !!userRoleRes?.error;

      const pRole = profileRoleRes?.data?.role?.toLowerCase().trim();
      // An account can hold more than one user_roles row (e.g. auditor + admin).
      // Take the highest privilege rather than failing on the ambiguity.
      const uRoles: string[] = ((userRoleRes?.data as any[]) || [])
        .map((r) => String(r?.role || '').toLowerCase().trim())
        .filter(Boolean);
      const uRole = uRoles.includes('super_admin') ? 'super_admin'
        : uRoles.includes('admin') ? 'admin'
          : uRoles[0];

      // Only change the role when the database actually told us one. An empty or
      // failed answer (token refresh in progress, network blip) keeps what we know.
      const found = lookupFailed ? null : (uRole || pRole || null);
      const isAdminRole = (r?: string | null) => r === 'admin' || r === 'super_admin';
      // If the user_roles table suddenly comes back empty while the profile says
      // "auditor", treat that as an incomplete read, not a demotion.
      const incompleteRead = !!found && uRoles.length === 0 && !isAdminRole(found);
      confirmed = !!found && !(incompleteRead && isAdminRole(readCachedRole(userId)));
      if (found) {
        setUserRole((prev) => {
          const next = incompleteRead && isAdminRole(prev ?? readCachedRole(userId)) ? (prev ?? readCachedRole(userId)) : found;
          if (next) writeCachedRole(userId, next);
          return next;
        });
      } else {
        // Unknown: keep what we have (or the cached role). Do NOT default to
        // "auditor" here, loadRole() retries first and only then falls back.
        setUserRole((prev) => prev ?? readCachedRole(userId));
      }
      if (!auditorProfileRes?.error && found) setIsProfileComplete(!!auditorProfileRes?.data);
    } catch (e: any) {
      console.error("Context fetch failed:", e.message);
      setUserRole((prev) => prev ?? readCachedRole(userId));
    } finally {
      isFetchingContext.current = false;
    }
    return confirmed;
  };

  // Reads the role and, if the answer was empty or failed, keeps trying in the
  // background (outside the auth callback, where requests carry the login token).
  // Before this, one bad read left a super admin stuck on the employee menu
  // until the page was refreshed.
  const loadRole = async (userId: string, userEmail?: string) => {
    clearRetries();
    const ok = await fetchUserContext(userId, userEmail);
    if (ok) { roleConfirmedFor.current = userId; return; }
    [1000, 3000, 6000, 12000, 30000].forEach((delay, i) => {
      const t = window.setTimeout(async () => {
        if (roleConfirmedFor.current === userId) return;
        if (activeSessionRef.current?.user?.id !== userId) return;
        const ok2 = await fetchUserContext(userId, userEmail);
        if (ok2) { roleConfirmedFor.current = userId; return; }
        // Still unknown after a few tries: show the employee view, but keep trying.
        if (i === 1) setUserRole((prev) => prev ?? 'auditor');
      }, delay);
      retryTimers.current.push(t);
    });
  };

  const markProfileComplete = () => setIsProfileComplete(true);

  useEffect(() => {
    let mounted = true;

    const handleVisibilityChange = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const sessionResult = await Promise.race([
          supabase.auth.getSession(),
          new Promise<any>((_, reject) => setTimeout(() => reject(new Error("Timeout")), 5000))
        ]);

        if (!mounted) return;
        if (sessionResult?.error) return;

        if (!sessionResult?.data?.session) {
          setUser(null); setSession(null); setUserRole(null); setIsProfileComplete(false);
          activeSessionRef.current = null;
          navigate('/auth', { replace: true });
        } else {
          setSession(sessionResult.data.session);
          setUser(sessionResult.data.session.user);
          activeSessionRef.current = sessionResult.data.session;
          const uid = sessionResult.data.session.user.id;
          if (roleConfirmedFor.current !== uid) loadRole(uid, sessionResult.data.session.user.email);
        }
      } catch (e) { }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    const { data: sub } = supabase.auth.onAuthStateChange(async (event, currentSession) => {
      if (!mounted) return;

      if (event === 'INITIAL_SESSION') {
        if (currentSession) {
          const isExpired = (currentSession.expires_at ?? 0) * 1000 < Date.now();
          if (isExpired) {
            Object.keys(localStorage).forEach((k) => { if (k.startsWith('sb-')) localStorage.removeItem(k); });
            setSession(null); setUser(null);
            activeSessionRef.current = null;
          } else {
            setSession(currentSession); setUser(currentSession.user);
            activeSessionRef.current = currentSession;
            const cachedRole = readCachedRole(currentSession.user.id);
            if (cachedRole) setUserRole((prev) => prev ?? cachedRole);
            await loadRole(currentSession.user.id, currentSession.user.email);
          }
        } else {
          setSession(null); setUser(null);
          activeSessionRef.current = null;
        }
        isInitialized.current = true;
        if (mounted) setLoading(false);
        return;
      }

      if (!isInitialized.current) return;

      if (event === 'SIGNED_IN') {
        const isBackgroundReconnect = !!activeSessionRef.current;

        if (!isBackgroundReconnect) setLoading(true);

        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        activeSessionRef.current = currentSession;

        // Do the database reads AFTER this callback returns. The login call (OTP, password)
        // waits for every listener to finish, so reading here made "Verify" hang for seconds
        // and turned any hiccup into a false "verification failed" error.
        const u = currentSession?.user;
        window.setTimeout(async () => {
          try {
            if (u) await loadRole(u.id, u.email);
          } catch (e) { console.error('Role load failed:', e); }
          if (mounted && !isBackgroundReconnect) setLoading(false);
        }, 0);

      } else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        activeSessionRef.current = currentSession;

        if (currentSession?.user && event === 'USER_UPDATED') {
          isFetchingContext.current = false;
          await loadRole(currentSession.user.id, currentSession.user.email);
        } else if (currentSession?.user && roleConfirmedFor.current !== currentSession.user.id) {
          // token refreshed but we never got a confirmed role: ask again
          setTimeout(() => loadRole(currentSession.user.id, currentSession.user.email), 0);
        }

      } else if (event === 'SIGNED_OUT') {
        queryClient.clear(); // never show one account's data to the next person who signs in
        clearRetries(); roleConfirmedFor.current = null;
        setSession(null); setUser(null); setUserRole(null); setIsProfileComplete(false);
        activeSessionRef.current = null;
        setLoading(false);
        if (mounted) navigate("/auth", { replace: true });
      }
    });

    return () => {
      mounted = false;
      clearRetries();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      sub.subscription.unsubscribe();
    };
  }, [navigate, queryClient]);

  const signOut = async () => {
    try {
      // 🔥 NEW FEATURE: Wipe the FCM token before signing out
      // This ensures notifications stop being sent to this device/browser immediately
      if (user) {
        const { error: tokenError } = await supabase
          .from('profiles')
          .update({ fcm_token: null })
          .eq('id', user.id);

        if (tokenError) {
          console.error("Failed to clear FCM token on logout:", tokenError);
        } else {
          console.log('✅ FCM Token wiped securely on logout.');
        }
      }

      // Stop pushes to this device for this account (best effort, never blocks sign out).
      try {
        const deviceToken = localStorage.getItem('sc360_push_token');
        if (deviceToken && user) {
          await Promise.race([
            (supabase as any).rpc('sc_unregister_push_token', { _token: deviceToken }),
            new Promise((resolve) => setTimeout(resolve, 1500)),
          ]);
          localStorage.removeItem('sc360_push_token');
        }
      } catch { /* ignore */ }

      queryClient.clear();
      clearRetries(); roleConfirmedFor.current = null;
      if (user) { try { localStorage.removeItem(roleCacheKey(user.id)); } catch { /* ignore */ } }
      setUser(null); setSession(null); setUserRole(null); setIsProfileComplete(false);
      activeSessionRef.current = null;

      await Promise.race([
        supabase.auth.signOut({ scope: 'local' }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("signOut timed out")), 3000)),
      ]);
    } catch (error) {
      console.error("Error during sign out:", error);
    } finally {
      Object.keys(localStorage).forEach((key) => { if (key.startsWith('sb-')) localStorage.removeItem(key); });
      navigate("/auth", { replace: true });
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, loading, userRole, isProfileComplete, markProfileComplete, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};