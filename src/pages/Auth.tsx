import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { z } from 'zod';
import { Loader2, MessageCircle, ArrowLeft, Eye, EyeOff } from 'lucide-react';

// --- Validation Schemas ---
const emailSchema = z.string().trim().email('Please enter a valid email address').max(255);
const passwordSchema = z.string().min(8, 'Password must be at least 8 characters');
const fullNameSchema = z.string().trim().min(2, 'Name must be at least 2 characters');
const phoneSchema = z.string().trim().min(10, 'Phone number must be at least 10 digits');
const otpSchema = z.string().trim().length(6, 'OTP must be 6 digits');

const signInSchema = z.object({ email: emailSchema, password: z.string().min(1) });
const signUpSchema = z.object({ email: emailSchema, password: passwordSchema, fullName: fullNameSchema, phone: phoneSchema });

// Optional: set VITE_SUPPORT_WHATSAPP to the support number with country code and no "+" (e.g. 919876543210).
// When it is empty the support box is hidden.
const SUPPORT_WHATSAPP = (import.meta.env.VITE_SUPPORT_WHATSAPP as string | undefined)?.replace(/\D/g, '') || '';

const inputClass =
  'h-11 rounded-xl border border-slate-200 bg-white px-4 text-base placeholder:text-gray-500 focus-visible:ring-2 focus-visible:ring-indigo-500/60 focus-visible:ring-offset-0';
/** Password field with a show/hide toggle. */
function PasswordInput({ className = '', ...props }: React.ComponentProps<typeof Input>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={show ? 'text' : 'password'} className={`${className} pr-12`} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        tabIndex={-1}
        className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
      >
        {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
      </button>
    </div>
  );
}

const labelClass = 'text-sm font-medium text-gray-900';

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" className="h-6 w-6" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.1 5.5c4.2-3.9 7.2-9.6 7.2-16.9z" />
    <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
    <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.1-5.5c-2 1.4-4.6 2.3-8.8 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
  </svg>
);

type Mode = 'auth' | 'forgot' | 'reset';

export default function Auth() {
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('signin');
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

  const [errors, setErrors] = useState<Record<string, string>>({});

  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    if (user && !authLoading && mode !== 'reset') {
      navigate('/dashboard');
    }
  }, [user, authLoading, mode, navigate]);

  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setMode('reset');
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const validate = (schema: z.ZodObject<any>, data: any) => {
    const result = schema.safeParse(data);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      result.error.errors.forEach((err) => { fieldErrors[err.path[0] as string] = err.message; });
      setErrors(fieldErrors);
      return false;
    }
    setErrors({});
    return true;
  };

  const handleGoogle = async () => {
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

    setLoading(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password: password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone.trim(),
          },
        },
      });

      if (error) throw error;

      if (data.session) {
        toast.success('Account created! Logging you in...');
        navigate('/dashboard');
        return;
      }

      if (data.user && data.user.identities && data.user.identities.length === 0) {
        toast.error('This email is already registered. Please sign in.');
        return;
      }

      toast.success(`Verification code sent to ${email}`);
      setIsOtpSent(true);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || 'Failed to sign up');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate(z.object({ otp: otpSchema }), { otp })) return;

    setLoading(true);

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: otp.trim(),
        type: 'signup',
      });

      if (verifyError) throw verifyError;

      toast.success('Account verified and created successfully!');

      // Explicitly navigate as soon as the token is verified
      if (data?.session) {
        navigate('/dashboard');
      }
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || 'Invalid OTP or Verification Failed');
    } finally {
      setLoading(false);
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

  const onTabChange = (v: string) => {
    setActiveTab(v);
    setErrors({});
    setIsOtpSent(false);
    setOtp('');
  };

  const busy = loading || authLoading;
  const primaryBtn = 'h-12 w-full rounded-xl bg-slate-900 text-base font-medium text-white shadow-sm hover:bg-slate-800';
  const spinner = <Loader2 className="mr-2 h-5 w-5 animate-spin" />;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-white">
      <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-5 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="m-auto w-full max-w-md">
          {/* --- BRANDING --- */}
          <div className="flex flex-col items-center gap-1 mb-4 animate-in fade-in duration-500">
            <img src="/logo.png" alt="StockCheck360 Audit Flow" className="h-12 w-auto object-contain sm:h-16" />
            <span className="text-xs font-bold text-[#4338CA] uppercase tracking-[0.3em]">Audit Flow</span>
          </div>

          {mode === 'forgot' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <button
                type="button"
                onClick={() => { setMode('auth'); setErrors({}); }}
                className="mb-4 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-black"
              >
                <ArrowLeft className="h-4 w-4" /> Back to sign in
              </button>
              <h2 className="text-xl font-semibold mb-1">Reset your password</h2>
              <p className="text-sm text-gray-600 mb-5">We will email you a link to choose a new one.</p>
              <form onSubmit={handleForgot} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="forgot-email" className={labelClass}>Email</Label>
                  <Input id="forgot-email" type="email" placeholder="Enter your email" className={inputClass}
                    value={email} onChange={(e) => setEmail(e.target.value)} required />
                  {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
                </div>
                <Button type="submit" className={primaryBtn} disabled={busy}>
                  {busy ? spinner : 'Send reset link'}
                </Button>
              </form>
            </div>
          )}

          {mode === 'reset' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <h2 className="text-xl font-semibold mb-1">Choose a new password</h2>
              <p className="text-sm text-gray-600 mb-5">At least 8 characters.</p>
              <form onSubmit={handleReset} className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="new-password" className={labelClass}>New password</Label>
                  <PasswordInput id="new-password" placeholder="Enter a new password" className={inputClass}
                    value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
                  {errors.newPassword && <p className="text-xs text-destructive">{errors.newPassword}</p>}
                </div>
                <Button type="submit" className={primaryBtn} disabled={busy}>
                  {busy ? spinner : 'Update password'}
                </Button>
              </form>
            </div>
          )}

          {mode === 'auth' && (
            <>
              {/* --- GOOGLE --- */}
              <Button
                type="button"
                variant="outline"
                onClick={handleGoogle}
                disabled={googleLoading}
                className="h-12 w-full rounded-xl border-slate-200 bg-white text-base font-normal text-gray-900 shadow-sm hover:bg-slate-50"
              >
                {googleLoading ? spinner : <span className="mr-4"><GoogleIcon /></span>}
                Continue with Google
              </Button>

              <div className="flex items-center gap-4 my-4">
                <div className="h-px flex-1 bg-gray-300/70" />
                <span className="text-base font-medium text-gray-900">OR</span>
                <div className="h-px flex-1 bg-gray-300/70" />
              </div>

              <Tabs value={activeTab} onValueChange={onTabChange} className="w-full">
                <TabsList className="grid w-full grid-cols-2 h-12 rounded-xl border border-slate-200 bg-slate-100 p-1 mb-3">
                  <TabsTrigger value="signin"
                    className="h-full rounded-lg text-base font-normal data-[state=active]:bg-white data-[state=active]:shadow-sm">
                    Sign In
                  </TabsTrigger>
                  <TabsTrigger value="signup"
                    className="h-full rounded-lg text-base font-normal data-[state=active]:bg-white data-[state=active]:shadow-sm">
                    Sign Up
                  </TabsTrigger>
                </TabsList>

                <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <TabsContent value="signin" className="mt-0">
                    <form onSubmit={handleSignIn} className="space-y-3">
                      <div className="space-y-1">
                        <Label htmlFor="signin-email" className={labelClass}>Email</Label>
                        <Input id="signin-email" type="email" autoComplete="email" placeholder="Enter your email"
                          className={`${inputClass} ${errors.email ? 'border-destructive' : ''}`}
                          value={email} onChange={(e) => setEmail(e.target.value)} required />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="signin-password" className={labelClass}>Password</Label>
                        <PasswordInput id="signin-password" autoComplete="current-password" placeholder="Enter your password"
                          className={inputClass}
                          value={password} onChange={(e) => setPassword(e.target.value)} required />
                      </div>
                      <div className="flex justify-end">
                        <button type="button" onClick={() => { setMode('forgot'); setErrors({}); }}
                          className="text-sm text-gray-900 hover:underline">
                          Forgot Password?
                        </button>
                      </div>
                      <Button type="submit" className={primaryBtn} disabled={busy}>
                        {busy ? spinner : 'Sign In'}
                      </Button>
                    </form>
                  </TabsContent>

                  <TabsContent value="signup" className="mt-0">
                    <form onSubmit={isOtpSent ? handleSignUpStep2 : handleSignUpStep1} className="space-y-3">
                      {/* Step 1: Details */}
                      <div className={isOtpSent ? 'hidden' : 'space-y-3'}>
                        <div className="space-y-1">
                          <Label htmlFor="signup-name" className={labelClass}>Full Name</Label>
                          <Input id="signup-name" value={fullName} onChange={(e) => setFullName(e.target.value)}
                            className={`${inputClass} ${errors.fullName ? 'border-destructive' : ''}`} placeholder="Enter your full name" />
                          {errors.fullName && <p className="text-xs text-destructive">{errors.fullName}</p>}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="signup-phone" className={labelClass}>Mobile Number</Label>
                          <Input id="signup-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
                            className={`${inputClass} ${errors.phone ? 'border-destructive' : ''}`} placeholder="Enter your mobile number" />
                          {errors.phone && <p className="text-xs text-destructive">{errors.phone}</p>}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="signup-email" className={labelClass}>Email</Label>
                          <Input id="signup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                            className={`${inputClass} ${errors.email ? 'border-destructive' : ''}`} placeholder="Enter your email" />
                          {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="signup-password" className={labelClass}>Password</Label>
                          <PasswordInput id="signup-password" autoComplete="new-password" value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className={`${inputClass} ${errors.password ? 'border-destructive' : ''}`} placeholder="Create a password" />
                          {errors.password && <p className="text-xs text-destructive">{errors.password}</p>}
                        </div>
                      </div>

                      {/* Step 2: OTP */}
                      {isOtpSent && (
                        <div className="space-y-4 animate-in fade-in slide-in-from-right-4">
                          <div className="text-center space-y-1">
                            <p className="text-sm font-medium">Enter the 6-digit code sent to {email}</p>
                            <Button variant="link" size="sm" className="h-auto p-0 text-xs text-gray-700"
                              onClick={() => setIsOtpSent(false)} type="button">Change Email</Button>
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="otp" className={labelClass}>One-Time Password</Label>
                            <Input id="otp" inputMode="numeric" value={otp}
                              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              className={`${inputClass} text-center tracking-widest text-xl ${errors.otp ? 'border-destructive' : ''}`}
                              placeholder="000000" maxLength={6} />
                            {errors.otp && <p className="text-xs text-destructive">{errors.otp}</p>}
                          </div>
                        </div>
                      )}

                      <Button type="submit" className={primaryBtn} disabled={busy}>
                        {busy
                          ? (<>{spinner}{isOtpSent ? 'Verifying...' : 'Sending...'}</>)
                          : (isOtpSent ? 'Verify & Create Account' : 'Send OTP & Sign Up')}
                      </Button>
                    </form>
                  </TabsContent>
                </div>
              </Tabs>
            </>
          )}
        </div>
      </main>

      {/* --- SUPPORT --- */}
      {SUPPORT_WHATSAPP && (
        <footer className="border-t border-slate-200 bg-white px-5 py-2.5">
          <a
            href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent('Hi, I need help with the StockCheck360 Audit Flow app.')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mx-auto flex max-w-md items-center gap-3 rounded-xl border border-green-500/60 bg-white px-3 py-2.5"
          >
            <MessageCircle className="h-6 w-6 shrink-0 text-green-500" />
            <div>
              <div className="text-base font-medium text-green-600">Immediate WhatsApp Support</div>
              <div className="text-xs text-gray-600">Our team will help resolve app issues quickly.</div>
            </div>
          </a>
        </footer>
      )}
    </div>
  );
}