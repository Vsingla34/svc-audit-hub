import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import { Clock, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { DashboardLayout, auditorNavItems } from '@/components/DashboardLayout';
import { AssignmentCard } from '@/components/AssignmentCard';
import { ListToolbar, GlassTabs, FilterSheet, type SortKey } from '@/components/ListControls';

type TabKey = 'all' | 'pending' | 'accepted' | 'rejected';

const STATUS: Record<string, { label: string; tone: 'indigo' | 'green' | 'amber' | 'slate' }> = {
  pending: { label: 'Pending review', tone: 'amber' },
  accepted: { label: 'Accepted', tone: 'green' },
  rejected: { label: 'Not selected', tone: 'slate' },
};

export default function AuditorMyApplicationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabKey>('all');
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('new');
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterState, setFilterState] = useState('all');
  const [filterAuditType, setFilterAuditType] = useState('all');

  const { data: myApplications = [], isLoading } = useQuery({
    queryKey: ['auditor-applications', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('applications')
        .select('*, assignment:assignments(*)')
        .eq('auditor_id', user?.id)
        .order('applied_at', { ascending: false });
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!user?.id,
    staleTime: 1000 * 60 * 5,
  });

  const handleWithdrawApplication = async (applicationId: string) => {
    if (!confirm('Are you sure you want to withdraw this application?')) return;
    try {
      const { error } = await supabase.from('applications').delete().eq('id', applicationId);
      if (error) throw error;
      toast.success('Application withdrawn successfully.');
      queryClient.invalidateQueries({ queryKey: ['auditor-applications', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['assignment'] });
    } catch (error: any) {
      toast.error(error.message || 'Failed to withdraw application');
    }
  };

  const openJob = (job: any) => navigate(`/assignment/${job.id}`, { state: { preview: job } });

  // Only applications whose assignment is still readable can be shown as cards.
  const rows = myApplications.filter((app) => app.assignment);
  const matches = (app: any) => {
    const a = app.assignment;
    if (filterState !== 'all' && a.state !== filterState) return false;
    if (filterAuditType !== 'all' && a.audit_type !== filterAuditType) return false;
    const q = query.trim().toLowerCase();
    if (q) {
      const hay = [a.city, a.state, a.industry, a.audit_type, a.assignment_code].filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };
  const pay = (a: any) => Number(a.budget_max ?? a.rate_amount ?? a.fees ?? 0);
  const sorter = (x: any, y: any) =>
    sortBy === 'pay' ? pay(y.assignment) - pay(x.assignment)
      : sortBy === 'date' ? String(x.assignment.audit_date).localeCompare(String(y.assignment.audit_date))
        : String(y.applied_at).localeCompare(String(x.applied_at));

  const filtered = rows.filter(matches).sort(sorter);
  const count = (s: string) => filtered.filter((a) => a.status === s).length;
  const visible = tab === 'all' ? filtered : filtered.filter((a) => a.status === tab);

  const uniq = (key: string) => [...new Set(rows.map((r) => r.assignment[key]))].filter(Boolean).sort() as string[];
  const activeFilters = [filterState, filterAuditType].filter((v) => v !== 'all').length;
  const resetFilters = () => { setFilterState('all'); setFilterAuditType('all'); setQuery(''); };

  return (
    <DashboardLayout title="My Applications" navItems={auditorNavItems} activeTab="my-applications">
      <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-4 py-1">
        <ListToolbar
          query={query} onQuery={setQuery} placeholder="Search city, audit type or code"
          activeFilters={activeFilters} onOpenFilters={() => setFilterOpen(true)}
          sortBy={sortBy} onSort={setSortBy}
        />

        <GlassTabs<TabKey>
          value={tab} onChange={setTab}
          tabs={[
            { key: 'all', label: 'All', count: filtered.length },
            { key: 'pending', label: 'Pending', count: count('pending') },
            { key: 'accepted', label: 'Accepted', count: count('accepted') },
            { key: 'rejected', label: 'Not selected', count: count('rejected') },
          ]}
        />

        {isLoading ? (
          <div className="flex justify-center py-16 text-muted-foreground animate-pulse">Loading applications...</div>
        ) : visible.length === 0 ? (
          <Card className="border-2 border-dashed bg-white/40 backdrop-blur-xl">
            <CardContent className="flex flex-col items-center gap-3 py-16 text-center text-muted-foreground">
              <Clock className="h-12 w-12 opacity-20" />
              <p className="text-lg font-medium text-foreground">
                {rows.length === 0 ? "You haven't applied to any assignments yet." : 'No applications match.'}
              </p>
              {rows.length === 0 ? (
                <Button className="bg-indigo-600 hover:bg-indigo-700" onClick={() => navigate('/auditor/available-jobs')}>Browse jobs on Home</Button>
              ) : (
                <Button variant="outline" onClick={() => { resetFilters(); setTab('all'); }}>Clear filters</Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div key={tab} className="stagger-children grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(340px,1fr))]">
            {visible.map((app) => {
              const s = STATUS[app.status] ?? { label: app.status, tone: 'slate' as const };
              return (
                <AssignmentCard
                  key={app.id}
                  a={app.assignment}
                  onOpen={openJob}
                  statusLabel={s.label}
                  statusTone={s.tone}
                  showClient={app.status === 'accepted'}
                  footer={
                    <div className="mt-2 flex items-center justify-between border-t border-white/60 pt-2 text-xs text-slate-500">
                      <span>Applied {format(new Date(app.applied_at), 'dd MMM yyyy')}</span>
                      {app.status === 'pending' && (
                        <Button
                          size="sm" variant="ghost"
                          className="h-7 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => handleWithdrawApplication(app.id)}
                        >
                          <XCircle className="mr-1 h-3.5 w-3.5" /> Withdraw
                        </Button>
                      )}
                    </div>
                  }
                />
              );
            })}
          </div>
        )}
      </div>

      <FilterSheet
        open={filterOpen} onOpenChange={setFilterOpen} resultCount={visible.length} onReset={resetFilters}
        fields={[
          { label: 'State', value: filterState, setValue: setFilterState, options: uniq('state'), allLabel: 'All States' },
          { label: 'Audit Type', value: filterAuditType, setValue: setFilterAuditType, options: uniq('audit_type'), allLabel: 'All Types' },
        ]}
      />
    </DashboardLayout>
  );
}