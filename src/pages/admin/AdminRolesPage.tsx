import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Search, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth';
import { normRole, roleLabel, type AppRole } from '@/lib/roles';
import { DashboardLayout, adminNavItems } from '@/components/DashboardLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { GlassTabs } from '@/components/ListControls';

const db = supabase as unknown as SupabaseClient;

type Person = { id: string; full_name: string | null; email: string | null; phone: string | null; role: AppRole };
type Filter = 'all' | 'auditor' | 'admin' | 'super_admin';

const RANK: Record<string, number> = { super_admin: 3, admin: 2, auditor: 1 };

async function fetchPeople(): Promise<Person[]> {
    const [profilesRes, rolesRes] = await Promise.all([
        db.from('profiles').select('id, full_name, email, phone, role'),
        db.from('user_roles').select('user_id, role'),
    ]);
    if (profilesRes.error) throw profilesRes.error;

    // An account can have several role rows; the highest one counts.
    const best = new Map<string, string>();
    (rolesRes.data || []).forEach((r: any) => {
        const role = normRole(r.role);
        const cur = best.get(r.user_id);
        if (!cur || (RANK[role] ?? 0) > (RANK[cur] ?? 0)) best.set(r.user_id, role);
    });

    return (profilesRes.data || []).map((p: any) => {
        const role = (best.get(p.id) || normRole(p.role) || 'auditor') as AppRole;
        return { id: p.id, full_name: p.full_name, email: p.email, phone: p.phone, role: RANK[role] ? role : 'auditor' };
    });
}

const TONE: Record<string, string> = {
    super_admin: 'border-transparent bg-violet-100 text-violet-700',
    admin: 'border-transparent bg-amber-100 text-amber-700',
    auditor: 'border-transparent bg-slate-100 text-slate-600',
};

export default function AdminRolesPage() {
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('all');
    const [visibleCount, setVisibleCount] = useState(50);
    const [pending, setPending] = useState<{ person: Person; role: AppRole } | null>(null);

    const { data: people = [], isLoading } = useQuery({
        queryKey: ['admin-team-roles'],
        queryFn: fetchPeople,
        staleTime: 1000 * 30,
    });

    const counts = useMemo(() => ({
        all: people.length,
        auditor: people.filter((p) => p.role === 'auditor').length,
        admin: people.filter((p) => p.role === 'admin').length,
        super_admin: people.filter((p) => p.role === 'super_admin').length,
    }), [people]);

    const shown = useMemo(() => {
        const q = query.trim().toLowerCase();
        return people
            .filter((p) => filter === 'all' || p.role === filter)
            .filter((p) => !q || [p.full_name, p.email, p.phone].some((v) => v?.toLowerCase().includes(q)))
            .sort((a, b) => (RANK[b.role] - RANK[a.role]) || String(a.full_name).localeCompare(String(b.full_name)));
    }, [people, query, filter]);

    const changeRole = useMutation({
        mutationFn: async ({ id, role }: { id: string; role: AppRole }) => {
            const { error } = await db.rpc('sc_set_user_role', { _target: id, _new_role: role });
            if (error) throw error;
        },
        onSuccess: (_d, vars) => {
            toast.success(`Role updated to ${roleLabel(vars.role)}`);
            queryClient.invalidateQueries({ queryKey: ['admin-team-roles'] });
            queryClient.invalidateQueries({ queryKey: ['admin-users-directory'] });
            setPending(null);
        },
        onError: (e: any) => {
            toast.error(e?.message?.includes('sc_set_user_role')
                ? 'The role SQL has not been run yet. Run ROLE_EMPLOYER.sql in Supabase first.'
                : (e?.message || 'Could not change the role'));
        },
    });

    const explain = (role: AppRole) =>
        role === 'admin'
            ? 'An employer can post assignments, see them and the people who applied to them, and review attendance and live reports for their own jobs. They cannot see other employers’ jobs, bank or KYC details, finance, or manage users.'
            : role === 'super_admin'
                ? 'A super admin sees and manages everything: all assignments, every applicant, KYC and bank approvals, finance and roles.'
                : 'An employee can browse public jobs, apply, and work on assignments allotted to them.';

    return (
        <DashboardLayout title="Team & Roles" navItems={adminNavItems} activeTab="roles">
            <div className="mx-auto w-full min-w-0 max-w-[1100px] space-y-5">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                        value={query}
                        onChange={(e) => { setQuery(e.target.value); setVisibleCount(50); }}
                        placeholder="Search by name, email or phone"
                        className="h-11 pl-9 text-base sm:text-sm"
                    />
                </div>

                <GlassTabs
                    value={filter}
                    onChange={(v) => { setFilter(v as Filter); setVisibleCount(50); }}
                    tabs={[
                        { key: 'all', label: 'All', count: counts.all },
                        { key: 'auditor', label: 'Employees', count: counts.auditor },
                        { key: 'admin', label: 'Employers', count: counts.admin },
                        { key: 'super_admin', label: 'Super admins', count: counts.super_admin },
                    ]}
                />

                <Card>
                    <CardContent className="p-0">
                        {isLoading ? (
                            <div className="flex h-40 items-center justify-center text-muted-foreground">
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading people...
                            </div>
                        ) : shown.length === 0 ? (
                            <div className="p-10 text-center text-muted-foreground">No one matches.</div>
                        ) : (
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Name</TableHead>
                                        <TableHead>Email</TableHead>
                                        <TableHead>Role</TableHead>
                                        <TableHead className="w-[210px]">Change role</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {shown.slice(0, visibleCount).map((p) => {
                                        const isMe = p.id === user?.id;
                                        return (
                                            <TableRow key={p.id}>
                                                <TableCell className="font-medium">{p.full_name || 'Unnamed'}{isMe && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}</TableCell>
                                                <TableCell className="break-all">{p.email || '—'}</TableCell>
                                                <TableCell><Badge className={TONE[p.role]}>{roleLabel(p.role)}</Badge></TableCell>
                                                <TableCell>
                                                    <Select
                                                        value={p.role}
                                                        disabled={isMe || changeRole.isPending}
                                                        onValueChange={(v) => v !== p.role && setPending({ person: p, role: v as AppRole })}
                                                    >
                                                        <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="auditor">Employee</SelectItem>
                                                            <SelectItem value="admin">Employer</SelectItem>
                                                            <SelectItem value="super_admin">Super Admin</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                </TableBody>
                            </Table>
                        )}
                    </CardContent>
                </Card>

                {shown.length > visibleCount && (
                    <div className="flex justify-center">
                        <Button variant="outline" onClick={() => setVisibleCount((c) => c + 50)}>Show more ({shown.length - visibleCount} left)</Button>
                    </div>
                )}
            </div>

            <Dialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
                <DialogContent className="max-w-md">
                    <DialogHeader>
                        <DialogTitle>Make {pending?.person.full_name || 'this person'} {pending ? (pending.role === 'admin' ? 'an Employer' : pending.role === 'super_admin' ? 'a Super Admin' : 'an Employee') : ''}?</DialogTitle>
                        <DialogDescription>{pending ? explain(pending.role) : ''}</DialogDescription>
                    </DialogHeader>
                    <DialogFooter className="flex-col gap-2 sm:flex-row">
                        <Button variant="outline" className="w-full sm:w-auto" onClick={() => setPending(null)}>Cancel</Button>
                        <Button
                            className="w-full sm:w-auto"
                            disabled={changeRole.isPending}
                            onClick={() => pending && changeRole.mutate({ id: pending.person.id, role: pending.role })}
                        >
                            {changeRole.isPending ? 'Saving...' : 'Confirm'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </DashboardLayout>
    );
}