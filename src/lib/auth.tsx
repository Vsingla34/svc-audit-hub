import { createContext, useContext, useEffect, useState, ReactNode, useRef } from "react";
import { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useNavigate } from "react-router-dom";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  loading: boolean;
  userRole: string | null;
  isProfileComplete: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null, session: null, loading: true, userRole: null, isProfileComplete: false, signOut: async () => { },
});

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [isProfileComplete, setIsProfileComplete] = useState(false);
  const navigate = useNavigate();

  const isFetchingContext = useRef(false);
  const isInitialized = useRef(false);

  // FIX: A reference outside of the closure to track the active session.
  // This prevents the mobile file picker from tricking the app into unmounting!
  const activeSessionRef = useRef<Session | null>(null);

  const fetchUserContext = async (userId: string, userEmail?: string) => {
    if (isFetchingContext.current) return;
    isFetchingContext.current = true;

    try {
      const fetchPromise = Promise.all([
        supabase.from("profiles").select("role").eq("id", userId).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", userId).maybeSingle(),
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
      const pRole = profileRoleRes?.data?.role?.toLowerCase().trim();
      const uRole = userRoleRes?.data?.role?.toLowerCase().trim();

      let finalRole = 'auditor';
      if (uRole) {
        finalRole = uRole;
      } else if (pRole) {
        finalRole = pRole;
      }

      setUserRole(finalRole);
      setIsProfileComplete(!!auditorProfileRes?.data);
    } catch (e: any) {
      console.error("Context fetch failed:", e.message);
      setUserRole('auditor');
    } finally {
      isFetchingContext.current = false;
    }
  };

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
            await fetchUserContext(currentSession.user.id, currentSession.user.email);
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

        if (currentSession?.user) {
          await fetchUserContext(currentSession.user.id, currentSession.user.email);
        }

        if (mounted && !isBackgroundReconnect) setLoading(false);

      } else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        activeSessionRef.current = currentSession;

        if (currentSession?.user && event === 'USER_UPDATED') {
          isFetchingContext.current = false;
          await fetchUserContext(currentSession.user.id, currentSession.user.email);
        }

      } else if (event === 'SIGNED_OUT') {
        setSession(null); setUser(null); setUserRole(null); setIsProfileComplete(false);
        activeSessionRef.current = null;
        setLoading(false);
        if (mounted) navigate("/auth", { replace: true });
      }
    });

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      sub.subscription.unsubscribe();
    };
  }, [navigate]);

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
    <AuthContext.Provider value={{ user, session, loading, userRole, isProfileComplete, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};