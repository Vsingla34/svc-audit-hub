import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { KYC_SECTIONS, TERMS_SECTIONS, TERMS_UPDATED } from '@/lib/terms';

export type TermsKind = 'terms' | 'kyc';

const COPY: Record<TermsKind, { link: string; lead: string; title: string; intro: string }> = {
    terms: {
        link: 'Terms & Conditions',
        lead: 'I have read and agree to the',
        title: 'Terms & Conditions',
        intro: 'The short version of how Audit Flow works, what we expect from you, and what you can expect from us.',
    },
    kyc: {
        link: 'KYC & data consent',
        lead: 'I have read and agree to the',
        title: 'KYC & data consent',
        intro: 'How we use the bank and identity details you give us, and who can see them.',
    },
};

/** The pop-up with the full details. */
export function TermsDialog({ open, onOpenChange, kind = 'terms', onAgree }: {
    open: boolean; onOpenChange: (v: boolean) => void; kind?: TermsKind; onAgree?: () => void;
}) {
    const sections = kind === 'kyc' ? KYC_SECTIONS : TERMS_SECTIONS;
    const c = COPY[kind];
    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex max-h-[88dvh] flex-col gap-0 p-0 sm:max-w-xl">
                <DialogHeader className="border-b border-white/60 px-5 pb-3 pt-5 text-left sm:px-6">
                    <DialogTitle className="text-lg font-semibold text-slate-900">{c.title}</DialogTitle>
                    <DialogDescription className="text-sm text-slate-600">{c.intro}</DialogDescription>
                    <p className="text-xs text-slate-500">Last updated {TERMS_UPDATED}</p>
                </DialogHeader>

                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 sm:px-6">
                    <ol className="space-y-4">
                        {sections.map((s, i) => (
                            <li key={s.title} className="flex gap-3">
                                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">{i + 1}</span>
                                <div className="min-w-0">
                                    <h4 className="text-sm font-semibold text-slate-900">{s.title}</h4>
                                    <p className="mt-0.5 text-sm leading-relaxed text-slate-600">{s.body}</p>
                                </div>
                            </li>
                        ))}
                    </ol>
                </div>

                <div className="flex gap-3 border-t border-white/60 px-5 py-3 sm:px-6">
                    <Button type="button" variant="outline" className="h-11 flex-1 rounded-xl border-white/70 bg-white/60" onClick={() => onOpenChange(false)}>
                        Close
                    </Button>
                    {onAgree && (
                        <Button
                            type="button"
                            className="h-11 flex-1 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 font-semibold shadow-md hover:from-indigo-700 hover:to-violet-700"
                            onClick={() => { onAgree(); onOpenChange(false); }}
                        >
                            I agree
                        </Button>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

/** Tick box with a link that opens the details. Tapping the link never ticks the box. */
export function TermsCheckbox({ id, checked, onChange, kind = 'terms', error, disabled, className }: {
    id: string; checked: boolean; onChange: (v: boolean) => void; kind?: TermsKind;
    error?: boolean; disabled?: boolean; className?: string;
}) {
    const [open, setOpen] = useState(false);
    const c = COPY[kind];
    return (
        <div className={className}>
            <div
                className={cn(
                    'flex items-start gap-3 rounded-xl border p-2.5 transition-colors sm:p-3.5',
                    checked ? 'border-emerald-300 bg-emerald-50' : error ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-slate-50',
                )}
            >
                <Checkbox
                    id={id}
                    checked={checked}
                    disabled={disabled}
                    onCheckedChange={(v) => onChange(!!v)}
                    className="mt-0.5 h-5 w-5 shrink-0 rounded-md"
                />
                <div className="min-w-0 text-[13px] leading-snug text-slate-700 sm:text-sm">
                    <label htmlFor={id} className="cursor-pointer">{c.lead} </label>
                    <button
                        type="button"
                        onClick={() => setOpen(true)}
                        className="font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
                    >
                        {c.link}
                    </button>
                    <span className="hidden pt-1 text-xs text-slate-500 sm:block">Tap the link to read the full details.</span>
                </div>
            </div>
            {error && !checked && <p role="alert" className="mt-1.5 text-xs font-medium text-red-600">Please accept to continue.</p>}
            <TermsDialog open={open} onOpenChange={setOpen} kind={kind} onAgree={() => onChange(true)} />
        </div>
    );
}

/** Plain text link that only opens the pop-up (used under the Google button). */
export function TermsLink({ kind = 'terms', children }: { kind?: TermsKind; children: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className="font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900">
                {children}
            </button>
            <TermsDialog open={open} onOpenChange={setOpen} kind={kind} />
        </>
    );
}