import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Printer } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';

// Typed client is stale until `supabase gen types` is re-run; use an untyped handle for new views.
const db = supabase as unknown as SupabaseClient;

const money = (n: unknown) =>
    `₹${Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fdate = (d?: string | null) =>
    d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

/**
 * The invoice as a document: one A4 page, ready to print or save as a PDF
 * from the browser. The auditor reaches it from the app, and so does the
 * admin from the payments screen.
 */
export default function InvoicePage() {
    const { id } = useParams();

    const q = useQuery({
        queryKey: ['invoice-document', id],
        enabled: !!id,
        queryFn: async () => {
            const { data, error } = await db.from('invoice_document').select('*').eq('id', id).maybeSingle();
            if (error) throw error;
            return data as Record<string, any> | null;
        },
    });

    if (q.isLoading) {
        return <div className="p-10 text-center text-slate-500">Loading the invoice…</div>;
    }

    if (q.error || !q.data) {
        return (
            <div className="mx-auto max-w-md p-10 text-center">
                <h1 className="text-lg font-semibold text-slate-800">This invoice is not available</h1>
                <p className="mt-2 text-sm text-slate-500">
                    It may have been removed, or you may be signed in as someone who cannot see it. Sign in as the
                    auditor it belongs to, or as an admin, and open it again.
                </p>
            </div>
        );
    }

    const v = q.data;
    const gst = Number(v.gst_amount || 0);
    const ope = Number(v.ope_amount || 0);
    const perDay = v.rate_type === 'per_day';

    return (
        <div className="min-h-screen bg-slate-100 py-6 print:bg-white print:py-0">
            {/* Hidden on paper: the only thing the reader does here is print. */}
            <div className="mx-auto mb-4 flex max-w-[820px] items-center justify-between px-4 print:hidden">
                <p className="text-sm text-slate-500">Use your browser's print dialog to save this as a PDF.</p>
                <Button onClick={() => window.print()}>
                    <Printer className="mr-2 h-4 w-4" />
                    Print / Save as PDF
                </Button>
            </div>

            <article className="mx-auto max-w-[820px] bg-white p-10 shadow-sm print:max-w-none print:p-0 print:shadow-none">
                <header className="flex items-start justify-between gap-8 border-b border-slate-200 pb-6">
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Invoice</h1>
                        <p className="mt-1 font-mono text-sm text-slate-600">{v.invoice_number}</p>
                        <p className="text-sm text-slate-500">Dated {fdate(v.invoice_date)}</p>
                    </div>
                    <div className="text-right">
                        <p className="text-lg font-bold text-indigo-700">StockCheck360</p>
                        <p className="text-sm text-slate-500">Audit Flow</p>
                        {v.assignment_number && <p className="mt-1 text-xs text-slate-400">Assignment {v.assignment_number}</p>}
                    </div>
                </header>

                <section className="grid grid-cols-2 gap-8 py-6">
                    <div>
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">From</h2>
                        <p className="mt-2 font-semibold text-slate-900">{v.auditor_name}</p>
                        {v.auditor_email && <p className="text-sm text-slate-600">{v.auditor_email}</p>}
                        {v.auditor_phone && <p className="text-sm text-slate-600">{v.auditor_phone}</p>}
                        {v.auditor_pan && <p className="mt-1 text-sm text-slate-600">PAN: {v.auditor_pan}</p>}
                        {v.auditor_gstin && <p className="text-sm text-slate-600">GSTIN: {v.auditor_gstin}</p>}
                    </div>
                    <div>
                        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Work done for</h2>
                        <p className="mt-2 font-semibold text-slate-900">{v.client_name}</p>
                        {v.branch_name && <p className="text-sm text-slate-600">{v.branch_name}</p>}
                        <p className="text-sm text-slate-600">{[v.city, v.state].filter(Boolean).join(', ')}</p>
                        {v.audit_type && <p className="mt-1 text-sm text-slate-600">{v.audit_type}</p>}
                        {v.audit_date && <p className="text-sm text-slate-500">Audit date {fdate(v.audit_date)}</p>}
                    </div>
                </section>

                <table className="w-full border-collapse text-sm">
                    <thead>
                        <tr className="border-y border-slate-200 text-left text-xs uppercase tracking-wider text-slate-400">
                            <th className="py-2 font-semibold">Description</th>
                            <th className="py-2 text-right font-semibold">Amount</th>
                        </tr>
                    </thead>
                    <tbody className="text-slate-700">
                        <tr className="border-b border-slate-100">
                            <td className="py-3">
                                Professional fee — audit of {v.client_name}
                                {perDay && v.mandays_approved != null && (
                                    <span className="block text-xs text-slate-500">
                                        {Number(v.mandays_approved)} approved mandays × {money(v.rate_amount)}
                                    </span>
                                )}
                            </td>
                            <td className="py-3 text-right tabular-nums">{money(v.base_amount)}</td>
                        </tr>

                        {gst > 0 && (
                            <tr className="border-b border-slate-100">
                                <td className="py-3">GST @ {Number(v.gst_rate)}%</td>
                                <td className="py-3 text-right tabular-nums">{money(gst)}</td>
                            </tr>
                        )}

                        {ope > 0 && (
                            <tr className="border-b border-slate-100">
                                <td className="py-3">
                                    Out-of-pocket expenses
                                    <span className="block text-xs text-slate-500">Reimbursement, not taxable</span>
                                </td>
                                <td className="py-3 text-right tabular-nums">{money(ope)}</td>
                            </tr>
                        )}

                        <tr className="border-b border-slate-200 font-semibold text-slate-900">
                            <td className="py-3">Total</td>
                            <td className="py-3 text-right tabular-nums">{money(v.total_amount)}</td>
                        </tr>

                        <tr className="border-b border-slate-100 text-red-600">
                            <td className="py-3">
                                Less: TDS @ {Number(v.tds_rate)}%
                                <span className="block text-xs text-red-400">Deducted on the fee, before GST</span>
                            </td>
                            <td className="py-3 text-right tabular-nums">−{money(v.tds_amount)}</td>
                        </tr>

                        <tr className="text-base font-bold text-indigo-700">
                            <td className="py-4">Net payable</td>
                            <td className="py-4 text-right tabular-nums">{money(v.net_payable)}</td>
                        </tr>
                    </tbody>
                </table>

                <section className="mt-6 border-t border-slate-200 pt-4 text-sm text-slate-600">
                    <p>
                        <span className="font-semibold text-slate-800">Status: </span>
                        {v.payment_status === 'paid'
                            ? `Paid on ${fdate(v.payment_date)}${v.payment_reference ? ` · ${v.payment_reference}` : ''}`
                            : v.payment_status === 'rejected'
                                ? 'Rejected'
                                : `${String(v.payment_status).replace(/^./, (m: string) => m.toUpperCase())}${v.expected_payment_date ? ` · expected ${fdate(v.expected_payment_date)}` : ''
                                }`}
                    </p>
                </section>

                <footer className="mt-10 border-t border-slate-200 pt-4 text-xs leading-relaxed text-slate-400">
                    <p>
                        This invoice is produced from the assignment and attendance records held in Audit Flow. Amounts are
                        calculated from approved mandays and the fee agreed for the assignment.
                    </p>
                    {!v.auditor_gstin && <p className="mt-1">No GSTIN on record for this auditor, so no GST has been charged.</p>}
                    <p className="mt-1">Computer generated — no signature required.</p>
                </footer>
            </article>
        </div>
    );
}