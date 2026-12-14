import { useState } from 'react';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { TermsCheckbox } from '@/components/TermsDialog';
import { TERMS_VERSION } from '@/lib/terms';

/**
 * Blocks the app until the signed-in person has accepted the Terms & Conditions.
 * This catches everyone who did not tick the box on the sign-up form: people who joined
 * with Google, and accounts that were created before the terms existed.
 */
export function TermsGate() {
    const { user, signOut } = useAuth();
    const [agreed, setAgreed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [accepted, setAccepted] = useState(false);

    const already = !!(user as any)?.user_metadata?.terms_accepted_at;
    if (!user || already || accepted) return null;

    const accept = async () => {
        if (!agreed || saving) return;
        setSaving(true);
        try {
            const { error } = await supabase.auth.updateUser({
                data: { terms_accepted_at: new Date().toISOString(), terms_version: TERMS_VERSION },
            });
            if (error) throw error;
            setAccepted(true);
        } catch (e: any) {
            toast.error(e?.message || 'Could not save your acceptance. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div role="dialog" aria-modal="true" aria-labelledby="terms-gate-title"
            className="fixed inset-0 z-[70] flex items-end justify-center overflow-y-auto bg-gradient-to-br from-indigo-950 via-indigo-900 to-violet-900 p-4 sm:items-center">
            <div className="step-fwd my-auto w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
                <p className="text-xs font-semibold uppercase tracking-[0.25em] text-indigo-600">One last step</p>
                <h2 id="terms-gate-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-900">Accept our Terms to continue</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    Please read and accept the Terms &amp; Conditions before you use Audit Flow. You only need to do this once.
                </p>

                <TermsCheckbox id="terms-gate" checked={agreed} onChange={setAgreed} className="mt-5" />

                <button type="button" onClick={accept} disabled={!agreed || saving}
                    className="mt-5 flex min-h-[3.25rem] w-full items-center justify-center rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-base font-semibold text-white shadow-lg shadow-indigo-600/25 transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:pointer-events-none disabled:opacity-50">
                    {saving ? 'Saving...' : 'Accept & continue'}
                </button>
                <button type="button" onClick={() => signOut()} className="mt-3 w-full text-center text-sm font-medium text-slate-500 hover:text-slate-800">
                    I do not agree. Sign out
                </button>
            </div>
        </div>
    );
}