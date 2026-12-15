import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { z } from 'zod';
import { Loader2, MessageCircle, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { TermsCheckbox, TermsLink } from '@/components/TermsDialog';
import { TERMS_VERSION } from '@/lib/terms';
import { cn } from '@/lib/utils';
import { BRAND_LOGO } from '@/lib/brandLogo';

// --- Validation Schemas ---
const emailSchema = z.string().trim().email('Please enter a valid email address').max(255);
const passwordSchema = z.string().min(8, 'Password must be at least 8 characters');
const fullNameSchema = z.string().trim().min(2, 'Name must be at least 2 characters');
const phoneSchema = z.string().trim().min(10, 'Phone number must be at least 10 digits');
const otpSchema = z.string().trim().length(6, 'Enter the 6-digit code');

const signInSchema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password') });
const signUpSchema = z.object({ email: emailSchema, password: passwordSchema, fullName: fullNameSchema, phone: phoneSchema });

// Optional: set VITE_SUPPORT_WHATSAPP to the support number with country code and no "+" (e.g. 919876543210).
// When it is empty the support box is hidden.
const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined)?.replace(/\D/g, '') || '';

const AU_CSS = `
@keyframes au-aurora { 0%,100% { transform: translate3d(0,0,0) scale(1); } 50% { transform: translate3d(7%,-5%,0) scale(1.18); } }
@keyframes au-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
@keyframes au-word { from { opacity: 0; transform: translateY(60%); } to { opacity: 1; transform: none; } }
@keyframes au-card { from { opacity: 0; transform: translateY(-20px) scale(0.95); } to { opacity: 1; transform: none; } }
@keyframes au-float { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
@keyframes au-pop { 0% { transform: translateY(-50%) scale(0.4); opacity: 0; } 100% { transform: translateY(-50%) scale(1); opacity: 1; } }
@keyframes au-ping { 0% { transform: scale(1); opacity: 0.7; } 100% { transform: scale(2.6); opacity: 0; } }
.au-aurora { animation: au-aurora 16s ease-in-out infinite; will-change: transform; }
.au-in { animation: au-in 0.4s cubic-bezier(0.22,1,0.36,1) both; }
.au-word { animation: au-word 0.45s cubic-bezier(0.22,1,0.36,1) both; }
.au-card { animation: au-card 0.55s cubic-bezier(0.22,1,0.36,1) both; }
.au-float { animation: au-float 6s ease-in-out infinite; }
.au-pop { animation: au-pop 0.25s ease-out both; }
.au-ping { animation: au-ping 1.8s ease-out infinite; }
.au-stagger > * { animation: au-in 0.45s cubic-bezier(0.22,1,0.36,1) both; }
.au-stagger > *:nth-child(2) { animation-delay: 0.05s; }
.au-stagger > *:nth-child(3) { animation-delay: 0.1s; }
.au-stagger > *:nth-child(4) { animation-delay: 0.15s; }
.au-stagger > *:nth-child(5) { animation-delay: 0.2s; }
.au-stagger > *:nth-child(6) { animation-delay: 0.25s; }
@media (max-width: 639px) and (max-height: 700px) {
  .au-sheet { padding-top: 0.75rem !important; padding-bottom: 0.75rem !important; }
  .au-sheet .au-stagger > * + * { margin-top: 0.375rem !important; }
  .au-sheet [role=tablist] { margin-bottom: 0.5rem !important; }
  .au-sheet .au-or { margin-top: 0.5rem !important; margin-bottom: 0.5rem !important; }
  .au-sheet .au-btn { min-height: 2.75rem !important; }
  .au-fi { height: 2.75rem !important; padding-top: 1rem !important; padding-bottom: 0.125rem !important; }
  .au-fi:focus + .au-fl, .au-fi:not(:placeholder-shown) + .au-fl, .au-fi:-webkit-autofill + .au-fl { top: 0.25rem !important; }
}
`;

/** Text field whose label floats up when you focus it or type. Shows a tick when the value is valid. */
function FloatInput({ id, label, error, valid, right, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & {
  id: string; label: string; error?: string; valid?: boolean; right?: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <div className="group relative">
        <input
          id={id}
          placeholder=" "
          {...props}
          className={cn(
            'au-fi peer h-12 w-full rounded-xl border bg-white px-4 pb-1 pt-[18px] text-base sm:h-14 sm:pb-1.5 sm:pt-5 text-slate-900 outline-none transition-all duration-200',
            error
              ? 'border-red-400 focus:border-red-500 focus:ring-4 focus:ring-red-500/10'
              : 'border-slate-300 hover:border-slate-400 focus:border-indigo-600 focus:ring-4 focus:ring-indigo-600/10',
            (right || valid) && 'pr-12',
            className,
          )}
        />
        <label
          htmlFor={id}
          className={cn(
            'au-fl pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-base text-slate-500 transition-all duration-200',
            'peer-focus:top-1.5 peer-focus:translate-y-0 peer-focus:text-xs peer-focus:font-medium peer-focus:text-indigo-700 sm:peer-focus:top-2.5',
            'peer-[:not(:placeholder-shown)]:top-1.5 sm:peer-[:not(:placeholder-shown)]:top-2.5 peer-[:not(:placeholder-shown)]:translate-y-0 peer-[:not(:placeholder-shown)]:text-xs peer-[:not(:placeholder-shown)]:font-medium',
            'peer-[:-webkit-autofill]:top-1.5 sm:peer-[:-webkit-autofill]:top-2.5 peer-[:-webkit-autofill]:translate-y-0 peer-[:-webkit-autofill]:text-xs peer-[:-webkit-autofill]:font-medium',
            error && 'peer-focus:text-red-600',
          )}
        >
          {label}
        </label>
        {valid && !error && !right && (
          <span aria-hidden className="au-pop absolute right-4 top-1/2 flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-white">✓</span>
        )}
        {right}
      </div>
      {error && <p role="alert" className="au-in text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

/** Password version with a show/hide toggle. */
function PasswordField({ id, label, error, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; error?: string }) {
  const [show, setShow] = useState(false);
  return (
    <FloatInput
      id={id} label={label} error={error} {...props} type={show ? 'text' : 'password'}
      right={
        <button
          type="button" onClick={() => setShow((v) => !v)} tabIndex={-1}
          aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
          className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
        >
          {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      }
    />
  );
}

function PrimaryButton({ busy, children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: boolean }) {
  // "locked" = disabled by the caller (e.g. T&C not ticked), as opposed to busy (spinner)
  const locked = !!props.disabled && !busy;
  return (
    <button
      {...props}
      disabled={busy || props.disabled}
      aria-disabled={busy || props.disabled}
      className={cn(
        'au-btn group relative flex min-h-12 w-full items-center justify-center overflow-hidden rounded-xl text-base font-semibold transition-all duration-200 disabled:pointer-events-none sm:min-h-[3.25rem]',
        locked
          ? 'cursor-not-allowed bg-slate-200 text-slate-500 shadow-none'
          : 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/25 hover:-translate-y-0.5 hover:shadow-xl hover:shadow-indigo-600/35 active:translate-y-0 active:scale-[0.99] disabled:opacity-80',
        className,
      )}
    >
      {!locked && <span aria-hidden className="absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" />}
      <span className="relative flex items-center">
        {busy ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : null}
        {children}
        {!busy && !locked && <span aria-hidden className="ml-2 inline-block transition-transform duration-200 group-hover:translate-x-1">→</span>}
      </span>
    </button>
  );
}

const WORDS = ['stock audit', 'bank audit', 'tax audit', 'concurrent audit', 'internal audit'];
function RotatingWord({ inline }: { inline?: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setI((v) => (v + 1) % WORDS.length), 2400);
    return () => window.clearInterval(t);
  }, []);
  return (
    <span className={cn('h-[1.2em] overflow-hidden', inline ? 'inline-block' : 'block')}>
      <span key={i} className="au-word inline-block bg-gradient-to-r from-sky-300 via-indigo-200 to-fuchsia-300 bg-clip-text text-transparent">{WORDS[i]}</span>
    </span>
  );
}

const FEED = [
  { tag: 'New assignment', title: 'Stock audit · Pune', meta: '3 days · apply now', dot: 'bg-indigo-400' },
  { tag: 'Application accepted', title: 'Bank audit · Jaipur', meta: 'You have been allotted', dot: 'bg-emerald-400' },
  { tag: 'Payment update', title: 'Invoice marked paid', meta: 'Credited to your account', dot: 'bg-violet-400' },
  { tag: 'New assignment', title: 'Concurrent audit · Hyderabad', meta: '5 days · apply now', dot: 'bg-indigo-400' },
  { tag: 'Profile approved', title: 'You can apply to jobs', meta: 'Welcome aboard', dot: 'bg-emerald-400' },
];
/** A stack of sample alerts that keeps updating, like the phone notifications users will get. */
function AlertStack({ count = 3 }: { count?: number }) {
  const [n, setN] = useState(2);
  useEffect(() => {
    const t = window.setInterval(() => setN((v) => v + 1), 3200);
    return () => window.clearInterval(t);
  }, []);
  const shown = [0, 1, 2].slice(0, count).map((k) => ({ k, id: n - k, item: FEED[(((n - k) % FEED.length) + FEED.length) % FEED.length] }));
  return (
    <div className="space-y-3">
      {shown.map(({ k, id, item }) => (
        <div
          key={id}
          className={cn(
            'flex items-center gap-3.5 rounded-2xl border border-white/15 bg-white/10 p-4 shadow-xl shadow-black/10 backdrop-blur-md transition-all duration-700',
            k === 0 && 'au-card',
          )}
          style={{ opacity: 1 - k * 0.28, transform: `scale(${1 - k * 0.03})` }}
        >
          <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', item.dot)} />
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-indigo-200/80">{item.tag}</span>
            <span className="block truncate text-sm font-semibold text-white">{item.title}</span>
            <span className="block truncate text-xs text-indigo-100/70">{item.meta}</span>
          </span>
          <span className="ml-auto shrink-0 text-[11px] text-indigo-200/60">{k === 0 ? 'now' : `${k * 3}s`}</span>
        </div>
      ))}
    </div>
  );
}

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.1 5.5c4.2-3.9 7.2-9.6 7.2-16.9z" />
    <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.1-5.5c-2 1.4-4.6 2.3-8.8 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

/** 0 to 4 */
const passwordScore = (p: string) => {
  let s = 0;
  if (p.length >= 8) s++;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p) || p.length >= 12) s++;
  return s;
};
const STRENGTH = [
  { label: 'Too short', bar: 'bg-red-400', text: 'text-red-600' },
  { label: 'Weak', bar: 'bg-red-400', text: 'text-red-600' },
  { label: 'Okay', bar: 'bg-amber-400', text: 'text-amber-600' },
  { label: 'Good', bar: 'bg-lime-500', text: 'text-lime-700' },
  { label: 'Strong', bar: 'bg-emerald-500', text: 'text-emerald-700' },
];

type Mode = 'auth' | 'forgot' | 'reset';
type Tab = 'signin' | 'signup';

export default function Auth() {
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('signin');
  // Opened from a password-reset email? Then show the "new password" form instead of redirecting.
  const [mode, setMode] = useState<Mode>(() =>
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery') ? 'reset' : 'auth'
  );

  // Form States
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [errors, setErrors] = useState<Record<string, string>>({});

  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  // A brand-new account has no profile yet, so it goes straight to the profile form
  // (everyone else goes to their dashboard).
  const justSignedUp = useRef(false);
  const verifying = useRef(false);

  useEffect(() => {
    if (user && !authLoading && mode !== 'reset') {
      navigate(justSignedUp.current ? '/profile-setup' : '/dashboard', { replace: true });
    }
  }, [user, authLoading, mode, navigate]);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setMode('reset');
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // countdown for "Resend code"
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  const validate = (schema: z.ZodObject<any>, data: any) => {
    const result = schema.safeParse(data);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach((err) => { if (!fieldErrors[err.path[0] as string]) fieldErrors[err.path[0] as string] = err.message; });
      setErrors(fieldErrors);
      return false;
    }
    setErrors({});
    return true;
  };

  const handleGoogle = async () => {
    // on the "Create account" tab the box must be ticked first; on "Sign in" the app asks after login if needed
    if (activeTab === 'signup' && !agreed) {
      setErrors({ terms: 'Please accept the Terms & Conditions to continue' });
      toast.error('Please accept the Terms & Conditions first');
      return;
    }
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/dashboard` },
      });
      if (error) throw error;
    } catch (error: any) {
      toast.error(error.message || 'Google sign-in failed');
      setGoogleLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate(z.object({ email: emailSchema }), { email })) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) throw error;
      toast.success('If that email has an account, a reset link is on its way.');
      setMode('auth');
    } catch (error: any) {
      toast.error(error.message || 'Could not send reset email');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate(z.object({ newPassword: passwordSchema }), { newPassword })) return;
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast.success('Password updated');
      window.history.replaceState(null, '', window.location.pathname);
      setMode('auth');
      navigate('/dashboard');
    } catch (error: any) {
      toast.error(error.message || 'Could not update password');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate(signUpSchema, { email, password, fullName, phone })) return;
    if (!agreed) { setErrors({ terms: 'Please accept the Terms & Conditions to continue' }); return; }

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password: password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
            terms_accepted_at: new Date().toISOString(),
            terms_version: TERMS_VERSION,
          },
        },
      });

      if (error) throw error;

      if (data.session) {
        toast.success('Account created! Logging you in...');
        justSignedUp.current = true;
        navigate('/profile-setup', { replace: true });
        return;
      }

      if (data.user && data.user.identities && data.user.identities.length === 0) {
        toast.error('This email is already registered. Please sign in.');
        return;
      }

      toast.success(`Verification code sent to ${email}`);
      setIsOtpSent(true);
      setCooldown(30);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || 'Failed to sign up');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifying.current) return; // a code can only be used once, so never send it twice
    if (!validate(z.object({ otp: otpSchema }), { otp })) return;

    verifying.current = true;
    setLoading(true);

    try {
      let signedIn = false;
      try {
        const { data, error: verifyError } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: otp.trim(),
          type: 'signup',
        });
        if (verifyError) throw verifyError;
        signedIn = !!data?.session;
      } catch (err) {
        // The code may have worked even though something after it complained (the account
        // is created and signed in). Only show an error if there is really no session.
        const { data: s } = await supabase.auth.getSession();
        if (!s?.session) throw err;
        signedIn = true;
      }

      if (signedIn) {
        justSignedUp.current = true;
        toast.success('Email verified. Now complete your profile.');
        navigate('/profile-setup', { replace: true });
      }
    } catch (error: any) {
      console.error(error);
      const msg = String(error?.message || '');
      toast.error(/expired|invalid/i.test(msg) ? 'That code is not right or has expired. Check it, or tap Resend code.' : (msg || 'Verification failed. Please try again.'));
    } finally {
      verifying.current = false;
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    try {
      const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
      if (error) throw error;
      toast.success('A new code is on its way');
      setCooldown(30);
    } catch (error: any) {
      toast.error(error.message || 'Could not resend the code');
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate(signInSchema, { email, password })) return;
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) throw error;
      toast.success('Signed in successfully!');
    } catch (error: any) {
      toast.error(error.message || 'Invalid login credentials');
    } finally {
      setLoading(false);
    }
  };

  const onTabChange = (v: Tab) => {
    setActiveTab(v);
    setErrors({});
    setIsOtpSent(false);
    setOtp('');
  };

  const busy = loading || authLoading;
  const spinner = <Loader2 className="mr-2 h-5 w-5 animate-spin" />;
  const score = passwordScore(password);
  const strength = STRENGTH[password ? Math.max(score, password.length < 8 ? 0 : 1) : 0];
  const rules = [
    { ok: password.length >= 8, t: '8+ characters' },
    { ok: /[a-z]/.test(password) && /[A-Z]/.test(password), t: 'Aa' },
    { ok: /\d/.test(password), t: '123' },
    { ok: /[^A-Za-z0-9]/.test(password), t: '#?!' },
  ];

  const heading =
    mode === 'forgot' ? { t: 'Reset your password', s: 'We will email you a link to choose a new one.' }
      : mode === 'reset' ? { t: 'Choose a new password', s: 'At least 8 characters.' }
        : activeTab === 'signin' ? { t: 'Welcome back', s: 'Sign in to see your assignments.' }
          : isOtpSent ? { t: 'Check your email', s: `We sent a 6-digit code to ${email}` }
            : { t: 'Create your account', s: 'It takes under a minute.' };

  // brand panel: spotlight that follows the cursor + gentle parallax
  const onPanelMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
    el.style.setProperty('--px', String(((e.clientX - r.left) / r.width - 0.5) * 2));
    el.style.setProperty('--py', String(((e.clientY - r.top) / r.height - 0.5) * 2));
  };

  const emailOk = emailSchema.safeParse(email).success;

  return (
    <div className="min-h-[100dvh] bg-white lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <style>{AU_CSS}</style>

      {/* ---------- brand panel (desktop) ---------- */}
      <aside
        onMouseMove={onPanelMove}
        className="relative hidden overflow-hidden bg-[#0f0c29] text-white lg:sticky lg:top-0 lg:flex lg:h-[100dvh] lg:flex-col lg:justify-between lg:self-start lg:p-14"
      >
        <div aria-hidden className="au-aurora absolute -left-1/4 -top-1/4 h-[70%] w-[80%] rounded-full bg-indigo-600/50 blur-[110px]" />
        <div aria-hidden className="au-aurora absolute -bottom-1/4 -right-1/4 h-[70%] w-[80%] rounded-full bg-violet-600/45 blur-[110px] [animation-delay:-6s]" />
        <div aria-hidden className="au-aurora absolute left-1/3 top-1/3 h-[40%] w-[50%] rounded-full bg-sky-500/25 blur-[100px] [animation-delay:-11s]" />
        <div aria-hidden className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:44px_44px]" />
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(520px circle at var(--mx, 30%) var(--my, 25%), rgba(255,255,255,0.13), transparent 60%)' }} />

        <span className="relative text-xs font-semibold uppercase tracking-[0.3em] text-indigo-200">StockCheck360 &middot; Audit Flow</span>

        <div className="relative">
          <h1 className="text-4xl font-bold leading-[1.15] tracking-tight xl:text-5xl">
            Find your next
            <RotatingWord />
            assignment.
          </h1>
          <p className="mt-5 max-w-md text-lg leading-relaxed text-indigo-100/80">
            Verified audit work near you. Apply in seconds, and get an alert on your phone the moment something changes.
          </p>

          <div
            className="mt-10 max-w-sm transition-transform duration-300 ease-out"
            style={{ transform: 'translate3d(calc(var(--px, 0) * 14px), calc(var(--py, 0) * 10px), 0)' }}
          >
            <p className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-indigo-200/80">
              <span className="relative flex h-2 w-2">
                <span className="au-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              Instant alerts, straight to your phone
            </p>
            <AlertStack />
          </div>
        </div>

        <p className="relative text-sm text-indigo-200/60">&copy; {new Date().getFullYear()} StockCheck360. All rights reserved.</p>
      </aside>

      {/* ---------- form side ---------- */}
      <main className="flex min-h-[100dvh] flex-col max-sm:h-[100dvh] lg:min-h-0 lg:justify-center">
        {/* brand zone (phones): about 25% of the screen height; the form below gets the rest */}
        <div className="relative flex flex-col justify-between overflow-hidden bg-[#0f0c29] px-7 pb-9 pt-4 text-white max-sm:min-h-[5.5rem] max-sm:shrink max-sm:grow-0 max-sm:basis-[calc(25dvh+1.5rem)] sm:pb-12 sm:pt-6 lg:hidden [@media(max-height:480px)]:hidden">
          <div aria-hidden className="au-aurora absolute -left-10 -top-16 h-52 w-80 rounded-full bg-indigo-600/60 blur-[70px]" />
          <div aria-hidden className="au-aurora absolute -bottom-16 -right-10 h-52 w-80 rounded-full bg-violet-600/55 blur-[70px] [animation-delay:-7s]" />
          <div aria-hidden className="absolute inset-0 opacity-[0.06] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:32px_32px]" />

          <img src={BRAND_LOGO} alt="StockCheck360 Audit Flow" className="relative hidden h-7 w-auto self-start object-contain brightness-0 invert [@media(min-height:600px)]:block" />

          <p className="relative text-base font-bold leading-tight tracking-tight min-[360px]:text-xl sm:text-3xl [@media(min-height:700px)]:text-[26px] [@media(min-height:700px)]:leading-[1.15]">
            Find your next
            <RotatingWord />
            assignment.
          </p>
        </div>

        <div className="au-sheet relative -mt-6 flex flex-col rounded-t-3xl bg-white px-7 pb-4 pt-5 max-sm:grow max-sm:shrink-0 max-sm:basis-auto max-sm:justify-center [@media(max-height:480px)]:mt-0 sm:flex-1 sm:justify-center sm:px-6 sm:pb-8 sm:pt-7 lg:mt-0 lg:block lg:flex-none lg:rounded-none lg:px-16 lg:py-10">
          <div className="mx-auto w-full max-w-md">
            <img src={BRAND_LOGO} alt="StockCheck360 Audit Flow" className="mb-7 hidden h-11 w-auto object-contain object-left sm:block" />

            <div key={`${mode}-${activeTab}-${isOtpSent}`} className={cn('au-in mb-4 sm:mb-5', mode === 'auth' && !isOtpSent && (activeTab === 'signin' ? 'max-sm:[@media(max-height:620px)]:hidden' : 'max-sm:[@media(max-height:799px)]:hidden'))}>
              <h2 className="text-[26px] font-bold leading-tight tracking-tight text-slate-900 sm:text-2xl">{heading.t}</h2>
              <p className="mt-1.5 text-[15px] text-slate-600 sm:text-sm">{heading.s}</p>
            </div>

            {mode === 'forgot' && (
              <div className="au-in">
                <button type="button" onClick={() => { setMode('auth'); setErrors({}); }}
                  className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-slate-600 transition-colors hover:text-indigo-700">
                  <ArrowLeft className="h-4 w-4" /> Back to sign in
                </button>
                <form onSubmit={handleForgot} className="au-stagger space-y-2.5 sm:space-y-4" noValidate>
                  <FloatInput id="forgot-email" type="email" autoComplete="email" label="Email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} valid={emailOk} />
                  <PrimaryButton type="submit" busy={busy}>Send reset link</PrimaryButton>
                </form>
              </div>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleReset} className="au-stagger space-y-2.5 sm:space-y-4" noValidate>
                <PasswordField id="new-password" autoComplete="new-password" label="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} error={errors.newPassword} />
                <PrimaryButton type="submit" busy={busy}>Update password</PrimaryButton>
              </form>
            )}

            {mode === 'auth' && (
              <>
                {!isOtpSent && (
                  <div role="tablist" aria-label="Sign in or create an account" className="relative mb-3 flex border-b border-slate-200 sm:mb-6">
                    <span aria-hidden className={cn('absolute -bottom-px left-0 h-0.5 w-1/2 rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 transition-transform duration-300 ease-out', activeTab === 'signup' && 'translate-x-full')} />
                    {(['signin', 'signup'] as Tab[]).map((t) => (
                      <button key={t} type="button" role="tab" aria-selected={activeTab === t} onClick={() => onTabChange(t)}
                        className={cn('flex-1 pb-2.5 text-sm font-semibold sm:pb-3 transition-colors', activeTab === t ? 'text-indigo-700' : 'text-slate-500 hover:text-slate-800')}>
                        {t === 'signin' ? 'Sign in' : 'Create account'}
                      </button>
                    ))}
                  </div>
                )}

                {activeTab === 'signin' && (
                  <form onSubmit={handleSignIn} className="au-stagger space-y-2.5 sm:space-y-4" noValidate>
                    <FloatInput id="signin-email" type="email" autoComplete="email" label="Email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} valid={emailOk} />
                    <div className="space-y-1.5">
                      <PasswordField id="signin-password" autoComplete="current-password" label="Password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
                      <div className="flex justify-end">
                        <button type="button" onClick={() => { setMode('forgot'); setErrors({}); }} className="text-sm font-medium text-indigo-700 hover:underline">
                          Forgot password?
                        </button>
                      </div>
                    </div>
                    <PrimaryButton type="submit" busy={busy}>Sign in</PrimaryButton>
                  </form>
                )}

                {activeTab === 'signup' && !isOtpSent && (
                  <form onSubmit={handleSignUpStep1} className="au-stagger space-y-2.5 sm:space-y-4" noValidate>
                    <FloatInput id="signup-name" autoComplete="name" label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.fullName} valid={fullName.trim().length >= 2} />
                    <FloatInput id="signup-phone" type="tel" inputMode="tel" autoComplete="tel" label="Mobile number" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} valid={phone.replace(/\D/g, '').length >= 10} />
                    <FloatInput id="signup-email" type="email" autoComplete="email" label="Email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} valid={emailOk} />
                    <div className="space-y-2">
                      <PasswordField id="signup-password" autoComplete="new-password" label="Password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
                      {password && (
                        <div className="au-in space-y-2" aria-live="polite">
                          <div className="flex items-center gap-2">
                            <div className="flex flex-1 gap-1">
                              {[1, 2, 3, 4].map((i) => (
                                <span key={i} className={cn('h-1 flex-1 rounded-full transition-colors duration-300', i <= Math.max(score, password.length >= 8 ? 1 : 0) ? strength.bar : 'bg-slate-200')} />
                              ))}
                            </div>
                            <span className={cn('text-right text-xs font-semibold', strength.text)}>{strength.label}</span>
                          </div>
                          {rules.slice(0, 3).some((r) => !r.ok) && (
                            <p className="text-[11px] text-slate-500 sm:hidden [@media(min-height:700px)]:hidden">
                              Needs: {rules.slice(0, 3).filter((r) => !r.ok).map((r) => ({ '8+ characters': '8+ characters', Aa: 'upper & lower case', '123': 'a number' } as Record<string, string>)[r.t]).join(', ')}
                            </p>
                          )}
                          <div className="hidden flex-wrap gap-1.5 sm:flex [@media(min-height:700px)]:flex">
                            {rules.map((r) => (
                              <span key={r.t} className={cn('rounded-full border px-2.5 py-0.5 text-xs font-medium transition-all duration-300', r.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500')}>
                                {r.ok && '✓ '}{r.t}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <TermsCheckbox id="terms-signup" checked={agreed} onChange={(v) => { setAgreed(v); if (v) setErrors((e) => { const { terms, ...rest } = e; return rest; }); }} error={!!errors.terms} />

                    <PrimaryButton type="submit" busy={busy} disabled={!agreed}>Send code &amp; create account</PrimaryButton>
                  </form>
                )}

                {activeTab === 'signup' && isOtpSent && (
                  <form onSubmit={handleSignUpStep2} className="au-stagger space-y-5" noValidate>
                    <div className="space-y-2">
                      <label htmlFor="otp" className="block text-center text-sm font-medium text-slate-700">Verification code</label>
                      <div className="flex justify-center">
                        <InputOTP id="otp" maxLength={6} value={otp} onChange={(v) => setOtp(v.replace(/\D/g, ''))}
                          inputMode="numeric" autoComplete="one-time-code" autoFocus>
                          <InputOTPGroup className="gap-2">
                            {[0, 1, 2, 3, 4, 5].map((i) => (
                              <InputOTPSlot key={i} index={i}
                                className={cn('h-14 rounded-xl border border-slate-300 bg-white text-xl font-semibold transition-all first:rounded-xl first:border last:rounded-xl w-9 min-[340px]:w-10 sm:w-12', errors.otp && 'border-red-500')} />
                            ))}
                          </InputOTPGroup>
                        </InputOTP>
                      </div>
                      {errors.otp && <p className="text-center text-xs font-medium text-red-600">{errors.otp}</p>}
                    </div>
                    <PrimaryButton type="submit" busy={busy}>Verify &amp; create account</PrimaryButton>
                    <div className="flex items-center justify-between text-sm">
                      <button type="button" onClick={() => { setIsOtpSent(false); setOtp(''); }} className="font-medium text-slate-600 hover:text-indigo-700">Change email</button>
                      <button type="button" onClick={handleResend} disabled={cooldown > 0}
                        className="font-semibold text-indigo-700 hover:underline disabled:text-slate-400 disabled:no-underline">
                        {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                      </button>
                    </div>
                  </form>
                )}

                {!isOtpSent && (
                  <>
                    <div className="au-or my-3 flex items-center gap-3 sm:my-6">
                      <div className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-medium uppercase tracking-wider text-slate-400">or</span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>
                    <button type="button" onClick={handleGoogle} disabled={googleLoading || (activeTab === 'signup' && !agreed)}
                      className="au-btn flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 sm:min-h-[3.25rem] bg-white text-base font-medium text-slate-800 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-400 hover:shadow-md active:translate-y-0 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-sm">
                      {googleLoading ? spinner : <span className="mr-3"><GoogleIcon /></span>}
                      Continue with Google
                    </button>
                    <p className="mt-3 hidden text-center text-xs leading-relaxed text-slate-500 sm:block">
                      By continuing with Google you agree to our <TermsLink>Terms &amp; Conditions</TermsLink>.
                    </p>
                  </>
                )}
              </>
            )}

            {SUPPORT_WHATSAPP && (
              <a
                href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent('Hi, I need help with the StockCheck360 Audit Flow app.')}`}
                target="_blank" rel="noopener noreferrer"
                className="mt-8 flex items-center gap-3 border-t border-slate-200 pt-5 text-sm text-slate-600 transition-colors hover:text-slate-900"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-500 text-white"><MessageCircle className="h-4 w-4" /></span>
                <span><span className="font-semibold text-slate-900">Need help?</span> Chat with support on WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}