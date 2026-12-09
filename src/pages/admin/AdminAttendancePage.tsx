import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout, adminNavItems } from '@/components/DashboardLayout';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import { AlertTriangle, Check, X, MapPin } from 'lucide-react';

// Untyped handle for the new tables until `supabase gen types` is re-run.
const db = supabase as unknown as SupabaseClient;

type Row = {
    id: string;
    assignment_id: string;
    auditor_id: string;
    attendance_date: string;
    check_in_time: string | null;
    check_out_time: string | null;
    check_in_distance_m: number | null;
    geofence_breach: boolean;
    hours_worked: number | null;
    manday_value: number;
    status: string;
    rejection_reason: string | null;
    assignment?: { client_name: string; branch_name: string } | null;
    auditor?: { full_name: string | null } | null;
};

export default function AdminAttendancePage() {
    const qc = useQueryClient();
    const [filter, setFilter] = useState<'pending_approval' | 'breach' | 'all'>('pending_approval');
    const [rejecting, setRejecting] = useState<Row | null>(null);
    const [reason, setReason] = useState('');

    const { data: rows = [], isLoading } = useQuery({
        queryKey: ['admin-attendance', filter],
        queryFn: async () => {
            let q = db
                .from('assignment_attendance')
                .select(`
          id, assignment_id, auditor_id, attendance_date, check_in_time, check_out_time,
          check_in_distance_m, geofence_breach, hours_worked, manday_value, status, rejection_reason,
          assignment:assignments(client_name, branch_name),
          auditor:profiles(full_name)
        `)
                .order('attendance_date', { ascending: false })
                .limit(300);
            if (filter === 'pending_approval') q = q.eq('status', 'pending_approval');
            if (filter === 'breach') q = q.eq('geofence_breach', true).eq('status', 'pending_approval');
            const { data, error } = await q;
            if (error) throw error;
            return (data || []) as unknown as Row[];
        },
    });

    const refresh = () => qc.invalidateQueries({ queryKey: ['admin-attendance'] });

    const approve = async (row: Row, mandayValue: number) => {
        const { error } = await db
            .from('assignment_attendance')
            .update({ status: 'approved', manday_value: mandayValue, rejection_reason: null })
            .eq('id', row.id);
        if (error) return toast.error(error.message);
        toast.success(`Approved ${mandayValue} manday${mandayValue === 1 ? '' : 's'}`);
        refresh();
    };

    const confirmReject = async () => {
        if (!rejecting) return;
        const { error } = await db
            .from('assignment_attendance')
            .update({ status: 'rejected', manday_value: 0, rejection_reason: reason || 'Rejected by admin' })
            .eq('id', rejecting.id);
        if (error) return toast.error(error.message);
        toast.success('Attendance rejected');
        setRejecting(null);
        setReason('');
        refresh();
    };

    const statusBadge = (s: string) => {
        if (s === 'approved') return <Badge className="bg-green-600">Approved</Badge>;
        if (s === 'rejected') return <Badge variant="destructive">Rejected</Badge>;
        return <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200">Pending</Badge>;
    };

    return (
        <DashboardLayout title="Attendance & Mandays" navItems={adminNavItems} activeTab="attendance">
            <Card>
                <CardHeader>
                    <CardTitle>Attendance review</CardTitle>
                    <CardDescription>
                        Approved mandays decide day-rate fees. Check-ins outside the site radius are flagged, not blocked.
                    </CardDescription>
                    <div className="flex flex-wrap gap-2 pt-2">
                        <Button size="sm" variant={filter === 'pending_approval' ? 'default' : 'outline'} onClick={() => setFilter('pending_approval')}>Pending</Button>
                        <Button size="sm" variant={filter === 'breach' ? 'default' : 'outline'} onClick={() => setFilter('breach')}>
                            <AlertTriangle className="h-4 w-4 mr-1" /> Out of range
                        </Button>
                        <Button size="sm" variant={filter === 'all' ? 'default' : 'outline'} onClick={() => setFilter('all')}>Recent</Button>
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="rounded-md border overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Date</TableHead>
                                    <TableHead>Auditor</TableHead>
                                    <TableHead>Assignment</TableHead>
                                    <TableHead>In / Out</TableHead>
                                    <TableHead>Distance</TableHead>
                                    <TableHead>Status</TableHead>
                                    <TableHead className="text-right">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoading && (
                                    <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">Loading…</TableCell></TableRow>
                                )}
                                {!isLoading && rows.length === 0 && (
                                    <TableRow><TableCell colSpan={7} className="text-center py-6 text-muted-foreground">Nothing to review.</TableCell></TableRow>
                                )}
                                {rows.map((r) => (
                                    <TableRow key={r.id}>
                                        <TableCell className="whitespace-nowrap">{new Date(r.attendance_date).toLocaleDateString('en-IN')}</TableCell>
                                        <TableCell>{r.auditor?.full_name || '—'}</TableCell>
                                        <TableCell>
                                            <div className="font-medium">{r.assignment?.client_name}</div>
                                            <div className="text-xs text-muted-foreground">{r.assignment?.branch_name}</div>
                                        </TableCell>
                                        <TableCell className="text-sm whitespace-nowrap">
                                            {r.check_in_time ? new Date(r.check_in_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                                            {' → '}
                                            {r.check_out_time ? new Date(r.check_out_time).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'open'}
                                            {r.hours_worked != null && <div className="text-xs text-muted-foreground">{Number(r.hours_worked).toFixed(1)} h</div>}
                                        </TableCell>
                                        <TableCell>
                                            <span className={`inline-flex items-center gap-1 text-sm ${r.geofence_breach ? 'text-red-600 font-medium' : ''}`}>
                                                <MapPin className="h-3 w-3" />
                                                {r.check_in_distance_m != null ? `${Math.round(Number(r.check_in_distance_m))} m` : '—'}
                                                {r.geofence_breach && <AlertTriangle className="h-3 w-3" />}
                                            </span>
                                        </TableCell>
                                        <TableCell>
                                            {statusBadge(r.status)}
                                            {r.rejection_reason && <div className="text-xs text-muted-foreground mt-1">{r.rejection_reason}</div>}
                                        </TableCell>
                                        <TableCell className="text-right whitespace-nowrap">
                                            {r.status !== 'approved' && (
                                                <>
                                                    <Button size="sm" variant="outline" className="mr-1" onClick={() => approve(r, 0.5)}>½ day</Button>
                                                    <Button size="sm" className="mr-1 bg-green-600 hover:bg-green-700" onClick={() => approve(r, 1)}>
                                                        <Check className="h-4 w-4 mr-1" /> 1 day
                                                    </Button>
                                                </>
                                            )}
                                            {r.status === 'pending_approval' && (
                                                <Button size="sm" variant="destructive" onClick={() => setRejecting(r)}>
                                                    <X className="h-4 w-4" />
                                                </Button>
                                            )}
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </CardContent>
            </Card>

            <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Reject attendance</DialogTitle>
                        <DialogDescription>This day will not count towards the auditor's fee.</DialogDescription>
                    </DialogHeader>
                    <Input placeholder="Reason (shown to the auditor)" value={reason} onChange={(e) => setReason(e.target.value)} />
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setRejecting(null)}>Cancel</Button>
                        <Button variant="destructive" onClick={confirmReject}>Reject</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </DashboardLayout>
    );
}