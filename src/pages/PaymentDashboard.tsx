import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
// FIX: Added DialogDescription to the imports below
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/StatusBadge';
import { FileText, DollarSign, Clock, CheckCircle, Wallet, Receipt, AlertCircle, IndianRupee } from 'lucide-react';
import { DashboardLayout, adminNavItems, auditorNavItems } from '@/components/DashboardLayout';
import type { SupabaseClient } from '@supabase/supabase-js';

// Typed client is stale until `supabase gen types` is re-run; use an untyped handle for new tables/views.
const db = supabase as unknown as SupabaseClient;

const GLASS = 'rounded-2xl border border-white/50 bg-white/30 shadow-lg shadow-indigo-900/10 backdrop-blur-xl';

/**
 * mode="auditor": the signed-in person's own invoices and earnings (admins too).
 * mode="admin":   platform-wide finance, admin only (route /admin/finance).
 */
export default function PaymentsDashboard({ mode }: { mode?: 'admin' | 'auditor' }) {
    const { user, userRole } = useAuth();
    const roleIsAdmin = ['admin', 'super_admin'].includes(String(userRole).toLowerCase());
    const view: 'admin' | 'auditor' = mode ?? (roleIsAdmin ? 'admin' : 'auditor');
    // Dialog States
    const [paymentDialog, setPaymentDialog] = useState<{ open: boolean; invoice: any }>({ open: false, invoice: null });
    const [paymentStatus, setPaymentStatus] = useState<string>('');
    const [paymentRef, setPaymentRef] = useState('');
    const [paymentRemarks, setPaymentRemarks] = useState('');

    const invoiceQuery = useQuery({
        queryKey: ['payments', user?.id, view],
        queryFn: async () => {
            let invoicesQuery = supabase
                .from('invoices')
                .select(`
          *,
          assignment:assignments(client_name, branch_name, fees, ope),
          auditor:profiles(full_name, email)
        `)
                .order('created_at', { ascending: false });

            if (view === 'auditor') {
                invoicesQuery = invoicesQuery.eq('auditor_id', user?.id);
            }

            const { data: invoicesData, error: invoicesError } = await invoicesQuery;
            if (invoicesError) throw invoicesError;

            const total = invoicesData?.length || 0;
            const pending = invoicesData?.filter(i => i.payment_status === 'pending' || i.payment_status === 'processing').length || 0;
            const paid = invoicesData?.filter(i => i.payment_status === 'paid').length || 0;
            const totalAmount = invoicesData?.reduce((sum, i) => sum + Number(i.net_payable), 0) || 0;
            const stats = { total, pending, paid, totalAmount };
            let assignments: any[] = [];

            if (view === 'auditor') {
                // Every confirmed/completed seat this auditor holds, on completed assignments.
                const { data: seats, error: seatsError } = await db
                    .from('assignment_resources')
                    .select(`
            id, assignment_id, role, status,
            assignment:assignments(
              id, client_name, branch_name, status, resources_required,
              ope, reimbursement_food, reimbursement_courier, reimbursement_conveyance
            )
          `)
                    .eq('auditor_id', user?.id)
                    .in('status', ['confirmed', 'completed']);
                if (seatsError) throw seatsError;

                // Server-computed fee per seat (fixed fee, approved mandays x day rate, or pro-rated month).
                const { data: earnings, error: earningsError } = await db
                    .from('auditor_earnings')
                    .select('resource_id, gross_fee, rate_type, rate_amount, mandays_approved')
                    .eq('auditor_id', user?.id);
                if (earningsError) throw earningsError;
                const earningsByResource = new Map<string, any>((earnings || []).map((e: any) => [e.resource_id, e]));

                const invoicedIds = new Set((invoicesData || []).map(i => i.assignment_id));
                assignments = (seats || [])
                    .filter((r: any) => r.assignment?.status === 'completed' && !invoicedIds.has(r.assignment_id))
                    .map((r: any) => {
                        const a = r.assignment;
                        const e = earningsByResource.get(r.id);
                        // Reimbursements are paid to the team lead (or the sole auditor) only.
                        const ope =
                            r.role === 'team_lead' || (a.resources_required ?? 1) <= 1
                                ? Number(a.ope || 0) + Number(a.reimbursement_food || 0) +
                                Number(a.reimbursement_courier || 0) + Number(a.reimbursement_conveyance || 0)
                                : 0;
                        return {
                            id: r.assignment_id,
                            resource_id: r.id,
                            client_name: a.client_name,
                            branch_name: a.branch_name,
                            fees: Number(e?.gross_fee || 0),
                            ope,
                            rate_type: e?.rate_type,
                            rate_amount: e?.rate_amount,
                            mandays_approved: Number(e?.mandays_approved || 0),
                        };
                    });

            }
            return { invoices: invoicesData || [], assignments, stats };
        },
        enabled: !!user?.id && !!userRole,
    });
    const invoices: any[] = invoiceQuery.data?.invoices ?? [];
    const assignments: any[] = invoiceQuery.data?.assignments ?? [];
    const stats = invoiceQuery.data?.stats ?? { total: 0, pending: 0, paid: 0, totalAmount: 0 };
    const loading = invoiceQuery.isLoading;
    const fetchData = () => invoiceQuery.refetch();

    const generateInvoiceNumber = () => {
        const timestamp = Date.now();
        return `INV-${timestamp}`;
    };

    const calculateTDS = (amount: number, tdsRate: number) => {
        return (amount * tdsRate) / 100;
    };

    const handleCreateInvoice = async (assignment: any) => {
        try {
            const baseAmount = Number(assignment.fees);
            if (!(baseAmount > 0)) {
                toast.error('No approved earnings on this assignment yet. Ask the admin to approve your attendance.');
                return;
            }
            const opeAmount = Number(assignment.ope || 0);
            const tdsRate = 10;
            // TDS applies to the professional fee only, not to reimbursed expenses.
            const tdsAmount = calculateTDS(baseAmount, tdsRate);

            // The database recomputes fee, OPE cap, TDS and net on insert; these values are display-only hints.
            const { error } = await supabase.from('invoices').insert({
                assignment_id: assignment.id,
                auditor_id: user?.id,
                invoice_number: generateInvoiceNumber(),
                base_amount: baseAmount,
                ope_amount: opeAmount,
                total_amount: baseAmount + opeAmount,
                tds_rate: tdsRate,
                tds_amount: tdsAmount,
                net_payable: baseAmount + opeAmount - tdsAmount,
            });

            if (error) throw error;

            toast.success('Invoice generated successfully!');
            fetchData();
        } catch (error: any) {
            toast.error(error.message);
        }
    };

    const handleUpdatePayment = async () => {
        if (!paymentDialog.invoice?.id || !paymentStatus) return;

        try {
            const updateData: any = {
                payment_status: paymentStatus,
                payment_reference: paymentRef || null,
                payment_remarks: paymentRemarks || null
            };

            if (paymentStatus === 'paid') {
                updateData.payment_date = new Date().toISOString().split('T')[0];
            }

            const { error } = await supabase
                .from('invoices')
                .update(updateData)
                .eq('id', paymentDialog.invoice.id);

            if (error) throw error;

            // Only attempt to invoke function if the edge function exists
            try {
                await supabase.functions.invoke('send-payment-notification', {
                    body: {
                        to: paymentDialog.invoice.auditor?.email,
                        auditorName: paymentDialog.invoice.auditor?.full_name,
                        invoiceNumber: paymentDialog.invoice.invoice_number,
                        amount: paymentDialog.invoice.net_payable,
                        status: paymentStatus,
                        paymentDate: updateData.payment_date,
                    },
                });
            } catch (funcError) {
                console.warn('Notification function bypassed.', funcError);
            }

            toast.success(`Payment status updated to ${paymentStatus}`);
            setPaymentDialog({ open: false, invoice: null });
            setPaymentStatus('');
            setPaymentRef('');
            setPaymentRemarks('');
            fetchData();
        } catch (error: any) {
            toast.error(error.message);
        }
    };

    const navItems = view === 'admin' ? adminNavItems : auditorNavItems;

    if (loading) {
        return (
            <DashboardLayout title="Payments & Invoices" navItems={navItems} activeTab="payments">
                <div className="flex items-center justify-center h-[50vh]">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
            </DashboardLayout>
        );
    }

    // ==========================================
    // AUDITOR VIEW
    // ==========================================
    if (view === 'auditor') {
        const inr = (n: number) => `₹ ${Number(n || 0).toLocaleString('en-IN')}`;
        const fdate = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN') : '—');
        const tiles = [
            { label: 'Total billed', value: inr(stats.totalAmount), span: 'col-span-2 md:col-span-1' },
            { label: 'Pending clearance', value: `${stats.pending} invoice${stats.pending === 1 ? '' : 's'}`, span: '' },
            { label: 'Paid', value: `${stats.paid} invoice${stats.paid === 1 ? '' : 's'}`, span: '' },
        ];
        return (
            <DashboardLayout title="My Earnings" navItems={navItems} activeTab="payments">
                <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-6">

                    {/* Stats */}
                    <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                        {tiles.map((t) => (
                            <div key={t.label} className={`${GLASS} flex h-full min-w-0 flex-col justify-center p-5 ${t.span}`}>
                                <p className="text-sm text-slate-600">{t.label}</p>
                                <p className="mt-1 break-words text-2xl font-semibold text-slate-900">{t.value}</p>
                            </div>
                        ))}
                    </div>

                    {/* Available for invoicing */}
                    <div className="space-y-4">
                        <div>
                            <h2 className="text-lg font-semibold text-slate-900">Available for invoicing</h2>
                            <p className="text-sm text-slate-600">Completed assignments that are ready to be billed.</p>
                        </div>

                        {assignments.length > 0 ? (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(320px,1fr))]">
                                {assignments.map((assignment) => {
                                    const total = Number(assignment.fees) + Number(assignment.ope || 0);
                                    const net = total - calculateTDS(Number(assignment.fees), 10);
                                    return (
                                        <article key={assignment.id} className={`${GLASS} min-w-0 p-4`}>
                                            <h3 className="break-words text-base font-semibold text-slate-900">{assignment.client_name}</h3>
                                            <p className="break-words text-sm text-slate-600">{assignment.branch_name}</p>
                                            <div className="mt-3 space-y-1.5 text-sm">
                                                <div className="flex justify-between gap-3">
                                                    <span className="min-w-0 text-slate-600">
                                                        {assignment.rate_type === 'per_day'
                                                            ? `Fee (${assignment.mandays_approved} approved mandays × ₹${Number(assignment.rate_amount || 0).toLocaleString('en-IN')})`
                                                            : 'Base fee'}
                                                    </span>
                                                    <span className="shrink-0 font-medium">{inr(assignment.fees)}</span>
                                                </div>
                                                {assignment.ope > 0 && (
                                                    <div className="flex justify-between gap-3">
                                                        <span className="text-slate-600">OPE</span>
                                                        <span className="shrink-0 font-medium">{inr(assignment.ope)}</span>
                                                    </div>
                                                )}
                                                <div className="flex justify-between gap-3 border-t border-white/60 pt-2 font-semibold text-indigo-700">
                                                    <span>Est. net payable</span>
                                                    <span>{inr(net)}</span>
                                                </div>
                                            </div>
                                            <Button className="mt-4 h-11 w-full rounded-xl bg-indigo-600 font-medium hover:bg-indigo-700" onClick={() => handleCreateInvoice(assignment)}>
                                                Generate invoice
                                            </Button>
                                        </article>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className={`${GLASS} border-dashed px-6 py-10 text-center`}>
                                <h3 className="text-lg font-medium text-slate-900">All caught up!</h3>
                                <p className="mx-auto mt-1 max-w-sm text-sm text-slate-600">
                                    You have no pending assignments to invoice. Complete more audits to generate new invoices.
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Invoice history */}
                    <div className="space-y-4">
                        <h2 className="text-lg font-semibold text-slate-900">Invoice history</h2>

                        {invoices.length === 0 ? (
                            <div className={`${GLASS} px-6 py-10 text-center text-sm text-slate-600`}>No invoices generated yet.</div>
                        ) : (
                            <>
                                {/* Phones: one card per invoice */}
                                <div className="grid gap-4 md:hidden">
                                    {invoices.map((invoice) => (
                                        <article key={invoice.id} className={`${GLASS} min-w-0 p-4`}>
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="break-words font-semibold text-slate-900">{invoice.assignment?.client_name}</p>
                                                    <p className="break-words text-xs text-slate-600">{invoice.assignment?.branch_name}</p>
                                                </div>
                                                <StatusBadge status={invoice.payment_status} />
                                            </div>
                                            <p className="mt-2 break-all font-mono text-[11px] text-slate-500">{invoice.invoice_number}</p>
                                            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                                                <div><dt className="text-xs text-slate-500">Date</dt><dd>{fdate(invoice.invoice_date)}</dd></div>
                                                <div><dt className="text-xs text-slate-500">Expected payout</dt><dd>{invoice.payment_status === 'paid' ? 'Paid' : fdate(invoice.expected_payment_date)}</dd></div>
                                                <div><dt className="text-xs text-slate-500">Fee</dt><dd>{inr(invoice.base_amount)}</dd></div>
                                                {Number(invoice.gst_amount || 0) > 0 && (
                                                    <div><dt className="text-xs text-slate-500">GST ({Number(invoice.gst_rate)}%)</dt><dd>{inr(invoice.gst_amount)}</dd></div>
                                                )}
                                                {Number(invoice.ope_amount || 0) > 0 && (
                                                    <div><dt className="text-xs text-slate-500">Expenses</dt><dd>{inr(invoice.ope_amount)}</dd></div>
                                                )}
                                                <div><dt className="text-xs text-slate-500">TDS ({Number(invoice.tds_rate ?? 10)}%)</dt><dd className="text-red-600">-{inr(invoice.tds_amount)}</dd></div>
                                            </dl>
                                            <div className="mt-3 flex items-center justify-between border-t border-white/60 pt-2">
                                                <span className="text-sm text-slate-600">Net</span>
                                                <span className="text-lg font-bold text-indigo-700">{inr(invoice.net_payable)}</span>
                                            </div>
                                            <a href={`/invoice/${invoice.id}`} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-indigo-700 hover:underline">
                                                <Receipt className="h-3.5 w-3.5" /> View / print invoice
                                            </a>
                                        </article>
                                    ))}
                                </div>

                                {/* Tablet and up: frosted table */}
                                <div className={`${GLASS} hidden overflow-hidden md:block`}>
                                    <Table>
                                        <TableHeader>
                                            <TableRow className="border-white/50">
                                                <TableHead>Invoice #</TableHead>
                                                <TableHead>Assignment</TableHead>
                                                <TableHead>Date</TableHead>
                                                <TableHead className="text-right">Amount</TableHead>
                                                <TableHead className="text-right">TDS (10%)</TableHead>
                                                <TableHead className="text-right font-bold">Net</TableHead>
                                                <TableHead>Expected payout</TableHead>
                                                <TableHead className="text-center">Status</TableHead>
                                                <TableHead className="text-center">Document</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {invoices.map((invoice) => (
                                                <TableRow key={invoice.id} className="border-white/40 hover:bg-white/30">
                                                    <TableCell className="font-mono text-xs">{invoice.invoice_number}</TableCell>
                                                    <TableCell>
                                                        <div className="max-w-[200px] truncate font-medium">{invoice.assignment?.client_name}</div>
                                                        <div className="max-w-[200px] truncate text-xs text-muted-foreground">{invoice.assignment?.branch_name}</div>
                                                    </TableCell>
                                                    <TableCell className="text-sm">{fdate(invoice.invoice_date)}</TableCell>
                                                    <TableCell className="text-right text-sm">
                                                        {inr(invoice.total_amount)}
                                                        {Number(invoice.gst_amount || 0) > 0 && (
                                                            <span className="block text-xs text-slate-500">incl. GST {inr(invoice.gst_amount)}</span>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-right text-sm text-red-600">-{inr(invoice.tds_amount)}</TableCell>
                                                    <TableCell className="text-right font-bold text-indigo-700">{inr(invoice.net_payable)}</TableCell>
                                                    <TableCell className="text-sm">{invoice.payment_status === 'paid' ? 'Paid' : fdate(invoice.expected_payment_date)}</TableCell>
                                                    <TableCell className="text-center"><StatusBadge status={invoice.payment_status} /></TableCell>
                                                    <TableCell className="text-center">
                                                        <a href={`/invoice/${invoice.id}`} className="text-sm font-medium text-indigo-700 hover:underline">Invoice</a>
                                                    </TableCell>
                                                </TableRow>
                                            ))}
                                        </TableBody>
                                    </Table>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </DashboardLayout>
        );
    }

    // ==========================================
    // ADMIN VIEW
    // ==========================================
    return (
        <DashboardLayout title="Platform Finance" navItems={navItems} activeTab="payments">
            <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-6">

                {/* Stats: 2 per row on phones, 4 across on desktop */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                    {[
                        { label: 'Total invoices', value: String(stats.total) },
                        { label: 'Pending payouts', value: String(stats.pending) },
                        { label: 'Settled payouts', value: String(stats.paid) },
                        { label: 'Total value (net)', value: `₹ ${Number(stats.totalAmount).toLocaleString('en-IN')}`, accent: true },
                    ].map((t) => (
                        <div key={t.label} className={`flex h-full min-w-0 flex-col justify-center p-5 ${t.accent ? 'rounded-2xl border border-indigo-300/50 bg-indigo-600/85 text-white shadow-lg shadow-indigo-900/20 backdrop-blur-xl' : GLASS}`}>
                            <p className={`text-sm ${t.accent ? 'text-indigo-100' : 'text-slate-600'}`}>{t.label}</p>
                            <p className="mt-1 break-words text-xl font-semibold sm:text-2xl">{t.value}</p>
                        </div>
                    ))}
                </div>

                <div className="space-y-4">
                    <div>
                        <h2 className="text-lg font-semibold text-slate-900">Invoice management</h2>
                        <p className="text-sm text-slate-600">Review and process payments for completed assignments.</p>
                    </div>

                    {invoices.length === 0 ? (
                        <div className={`${GLASS} px-6 py-10 text-center text-sm text-slate-600`}>No invoices found.</div>
                    ) : (
                        <>
                            {/* Phones and small tablets: cards */}
                            <div className="grid gap-4 lg:hidden">
                                {invoices.map((invoice) => (
                                    <article key={invoice.id} className={`${GLASS} min-w-0 p-4`}>
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="break-words font-semibold text-slate-900">{invoice.auditor?.full_name || 'Unknown'}</p>
                                                <p className="break-all text-xs text-slate-600">{invoice.auditor?.email}</p>
                                            </div>
                                            <StatusBadge status={invoice.payment_status} />
                                        </div>
                                        <p className="mt-2 break-words text-sm text-slate-800">
                                            {invoice.assignment?.client_name}
                                            {invoice.assignment?.branch_name ? <span className="text-slate-600"> · {invoice.assignment.branch_name}</span> : null}
                                        </p>
                                        <p className="mt-1 break-all font-mono text-[11px] text-slate-500">
                                            {invoice.invoice_number} · {invoice.invoice_date ? new Date(invoice.invoice_date).toLocaleDateString('en-IN') : 'N/A'}
                                        </p>
                                        <div className="mt-3 flex items-end justify-between gap-3 border-t border-white/60 pt-3">
                                            <div>
                                                <p className="text-xs text-slate-500">Net payable</p>
                                                <p className="text-lg font-semibold text-indigo-700">₹ {Number(invoice.net_payable).toLocaleString('en-IN')}</p>
                                                <p className="text-[11px] text-slate-500">TDS ₹ {Number(invoice.tds_amount).toLocaleString('en-IN')}</p>
                                            </div>
                                            {invoice.payment_status !== 'paid' ? (
                                                <Button size="sm" className="h-10 rounded-xl bg-indigo-600 px-5 hover:bg-indigo-700" onClick={() => {
                                                    setPaymentStatus(invoice.payment_status);
                                                    setPaymentDialog({ open: true, invoice });
                                                }}>Update</Button>
                                            ) : (
                                                <Button size="sm" variant="outline" className="h-10 rounded-xl" disabled>Settled</Button>
                                            )}
                                        </div>
                                    </article>
                                ))}
                            </div>

                            {/* Desktop: frosted table */}
                            <div className={`${GLASS} hidden overflow-hidden lg:block`}>
                                <Table>
                                    <TableHeader>
                                        <TableRow className="border-white/50">
                                            <TableHead>Invoice / Date</TableHead>
                                            <TableHead>Auditor</TableHead>
                                            <TableHead>Assignment</TableHead>
                                            <TableHead className="text-right">Net payable</TableHead>
                                            <TableHead className="text-center">Status</TableHead>
                                            <TableHead className="text-right">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {invoices.map((invoice) => (
                                            <TableRow key={invoice.id} className="border-white/40 hover:bg-white/30">
                                                <TableCell>
                                                    <div className="font-mono text-xs font-medium">{invoice.invoice_number}</div>
                                                    <div className="mt-1 text-xs text-muted-foreground">{invoice.invoice_date ? new Date(invoice.invoice_date).toLocaleDateString('en-IN') : 'N/A'}</div>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="font-medium">{invoice.auditor?.full_name || 'Unknown'}</div>
                                                    <div className="text-xs text-muted-foreground">{invoice.auditor?.email}</div>
                                                </TableCell>
                                                <TableCell>
                                                    <div className="max-w-[200px] truncate font-medium">{invoice.assignment?.client_name}</div>
                                                    <div className="max-w-[200px] truncate text-xs text-muted-foreground">{invoice.assignment?.branch_name}</div>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <div className="font-semibold text-indigo-700">₹ {Number(invoice.net_payable).toLocaleString('en-IN')}</div>
                                                    <div className="text-[10px] text-muted-foreground">TDS: ₹ {Number(invoice.tds_amount).toLocaleString('en-IN')}</div>
                                                </TableCell>
                                                <TableCell className="text-center"><StatusBadge status={invoice.payment_status} /></TableCell>
                                                <TableCell className="text-right">
                                                    {invoice.payment_status !== 'paid' ? (
                                                        <Button size="sm" className="bg-indigo-600 hover:bg-indigo-700" onClick={() => {
                                                            setPaymentStatus(invoice.payment_status);
                                                            setPaymentDialog({ open: true, invoice });
                                                        }}>Update</Button>
                                                    ) : (
                                                        <Button size="sm" variant="outline" disabled>Settled</Button>
                                                    )}
                                                </TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </div>
                        </>
                    )}
                </div>

                {/* Advanced Payment Update Dialog */}
                <Dialog open={paymentDialog.open} onOpenChange={(open) => {
                    if (!open) {
                        setPaymentDialog({ open: false, invoice: null });
                        setPaymentStatus('');
                        setPaymentRef('');
                        setPaymentRemarks('');
                    }
                }}>
                    <DialogContent className="sm:max-w-[425px]">
                        <DialogHeader>
                            <DialogTitle>Update Payment Status</DialogTitle>
                            <DialogDescription>
                                Process payment for {paymentDialog.invoice?.auditor?.full_name}
                            </DialogDescription>
                        </DialogHeader>

                        <div className="grid gap-4 py-4">
                            <div className="bg-muted/50 p-3 rounded-md flex justify-between items-center border">
                                <div>
                                    <p className="text-xs text-muted-foreground">Invoice Number</p>
                                    <p className="font-mono text-sm">{paymentDialog.invoice?.invoice_number}</p>
                                </div>
                                <div className="text-right">
                                    <p className="text-xs text-muted-foreground">Net Payable</p>
                                    <p className="font-bold text-lg text-primary">
                                        ₹ {Number(paymentDialog.invoice?.net_payable || 0).toLocaleString('en-IN')}
                                    </p>
                                </div>
                            </div>

                            <div className="grid gap-2">
                                <Label htmlFor="status">Status</Label>
                                <Select value={paymentStatus} onValueChange={setPaymentStatus}>
                                    <SelectTrigger id="status">
                                        <SelectValue placeholder="Select status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="pending">Pending</SelectItem>
                                        <SelectItem value="processing">Processing</SelectItem>
                                        <SelectItem value="paid">Mark as Paid</SelectItem>
                                        <SelectItem value="rejected">Rejected</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            {paymentStatus === 'paid' && (
                                <div className="grid gap-2 animate-in fade-in zoom-in duration-200">
                                    <Label htmlFor="ref">Transaction Reference (UTR)</Label>
                                    <Input
                                        id="ref"
                                        placeholder="e.g., UPI/2390192039..."
                                        value={paymentRef}
                                        onChange={(e) => setPaymentRef(e.target.value)}
                                    />
                                </div>
                            )}

                            <div className="grid gap-2">
                                <Label htmlFor="remarks">Remarks (Optional)</Label>
                                <Textarea
                                    id="remarks"
                                    placeholder="Add any internal notes or message to auditor..."
                                    value={paymentRemarks}
                                    onChange={(e) => setPaymentRemarks(e.target.value)}
                                    className="resize-none"
                                />
                            </div>
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setPaymentDialog({ open: false, invoice: null })}>
                                Cancel
                            </Button>
                            <Button onClick={handleUpdatePayment} disabled={!paymentStatus}>
                                Save Changes
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </DashboardLayout>
    );
}