import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AssignmentCard, assignmentCode, assignmentDays, preloadAssignmentDetail } from '@/components/AssignmentCard';
import { Badge } from '@/components/ui/badge';
import { Briefcase, AlertTriangle, Search, SlidersHorizontal, ArrowDownWideNarrow } from 'lucide-react';
import { DashboardLayout, auditorNavItems } from '@/components/DashboardLayout';

/* eslint-disable @typescript-eslint/no-explicit-any */
// Field Verification = field/verification-style work; the rest is split by length of stay.
const isFieldWork = (a: any) => /field|mystery|contact point|kyc|vendor/i.test(a.audit_type || '');
const bucketOf = (a: any): 'short' | 'long' | 'field' =>
  isFieldWork(a) ? 'field' : (assignmentDays(a) ?? 1) >= 30 ? 'long' : 'short';

export default function AuditorAvailableJobsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  // Filters
  const [filterCity, setFilterCity] = useState<string>('all');
  const [filterState, setFilterState] = useState<string>('all');
  const [filterAuditType, setFilterAuditType] = useState<string>('all');
  const [tab, setTab] = useState<'short' | 'long' | 'field'>('short');
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'pay' | 'new'>('date');

  const { data: profile, isLoading: isProfileLoading } = useQuery({
    queryKey: ['auditor-profile', user?.id],
    queryFn: async () => {
      const { data } = await supabase.from('auditor_profiles').select('base_state, preferred_states, profile_status').eq('user_id', user?.id).maybeSingle();
      return data;
    },
    enabled: !!user?.id,
  });

  const { data: bankKyc, isLoading: isBankLoading } = useQuery({
    queryKey: ['bank-kyc', user?.id],
    queryFn: async () => {
      const { data } = await supabase.from('bank_kyc_details').select('*').eq('user_id', user?.id).maybeSingle();
      return data || null;
    },
    enabled: !!user?.id,
  });

  // Warm the details page code while the person is looking at the list.
  useEffect(() => { const t = setTimeout(preloadAssignmentDetail, 800); return () => clearTimeout(t); }, []);

  const isApproved = profile?.profile_status === 'approved';

  // Everyone sees the job list; client names and addresses stay hidden until the auditor is verified.
  // Jobs that have reached the application limit are already left out by the database.
  const allowedStates = useMemo(
    () => (isApproved ? [profile?.base_state, ...(profile?.preferred_states || [])].filter(Boolean) as string[] : []),
    [isApproved, profile]
  );
  const { data: openAssignments = [], isLoading: isJobsLoading } = useQuery({
    queryKey: ['job-previews', user?.id, allowedStates.join(',')],
    queryFn: async () => {
      const { data, error } = await (supabase as unknown as SupabaseClient).rpc('list_job_previews', {
        _states: allowedStates.length ? allowedStates : null,
      });
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!user?.id && !isProfileLoading,
    staleTime: 1000 * 60 * 2,
  });

  const isLoading = isProfileLoading || isBankLoading || isJobsLoading;
  const openJob = (job: any) => navigate(`/assignment/${job.id}`, { state: { preview: job } });

  const baseFiltered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return openAssignments.filter((a: any) => {
      if (filterState !== 'all' && a.state !== filterState) return false;
      if (filterCity !== 'all' && a.city !== filterCity) return false;
      if (filterAuditType !== 'all' && a.audit_type !== filterAuditType) return false;
      if (q) {
        const hay = [a.city, a.state, a.industry, a.audit_type, a.qualification_required, assignmentCode(a)]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [openAssignments, filterState, filterCity, filterAuditType, query]);

  const counts = useMemo(() => {
    const c = { short: 0, long: 0, field: 0 };
    baseFiltered.forEach((a: any) => { c[bucketOf(a)]++; });
    return c;
  }, [baseFiltered]);

  const visible = useMemo(() => {
    const list = baseFiltered.filter((a: any) => bucketOf(a) === tab);
    const pay = (a: any) => Number(a.budget_max ?? a.rate_amount ?? a.fees ?? 0);
    if (sortBy === 'pay') return [...list].sort((x: any, y: any) => pay(y) - pay(x));
    if (sortBy === 'new') return [...list].sort((x: any, y: any) => String(y.created_at).localeCompare(String(x.created_at)));
    return [...list].sort((x: any, y: any) => String(x.audit_date).localeCompare(String(y.audit_date)));
  }, [baseFiltered, tab, sortBy]);

  const uniqueStates = useMemo(() => [...new Set(openAssignments.map(a => a.state))].filter(Boolean).sort(), [openAssignments]);
  const uniqueCities = useMemo(() => [...new Set(openAssignments.map(a => a.city))].filter(Boolean).sort(), [openAssignments]);
  const uniqueAuditTypes = useMemo(() => [...new Set(openAssignments.map(a => a.audit_type))].filter(Boolean).sort(), [openAssignments]);

  const tabLabel = tab === 'short' ? 'Short-term' : tab === 'long' ? 'Long-term' : 'Field verification';
  const activeFilters = [filterState, filterCity, filterAuditType].filter(v => v !== 'all').length;

  return (
    <DashboardLayout title={`${tabLabel} jobs`} navItems={auditorNavItems} activeTab="available-jobs">
      <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-4 py-1">

        {/* Search + filter + sort in one bar */}
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              placeholder="Search city, audit type, industry or code"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-11 rounded-xl border-white/70 bg-white/55 pl-9 shadow-sm backdrop-blur-xl placeholder:text-slate-500"
            />
          </div>
          <Button variant="outline" className="h-11 rounded-xl border-white/70 bg-white/55 px-3 shadow-sm backdrop-blur-xl hover:bg-white/80" onClick={() => setFilterOpen(true)}>
            <SlidersHorizontal className="h-4 w-4 sm:mr-2" />
            <span className="hidden sm:inline">Filters</span>
            {activeFilters > 0 && <Badge className="ml-2 h-5 bg-indigo-600 px-1.5">{activeFilters}</Badge>}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="h-11 rounded-xl border-white/70 bg-white/55 px-3 shadow-sm backdrop-blur-xl hover:bg-white/80">
                <ArrowDownWideNarrow className="h-4 w-4 sm:mr-2" />
                <span className="hidden sm:inline">{sortBy === 'pay' ? 'Highest pay' : sortBy === 'new' ? 'Newest' : 'Soonest'}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => setSortBy('date')}>Soonest start {sortBy === 'date' && '✓'}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSortBy('pay')}>Highest pay {sortBy === 'pay' && '✓'}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSortBy('new')}>Newest posted {sortBy === 'new' && '✓'}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Category tabs (underline style) */}
        <div className="flex gap-2 overflow-x-auto rounded-2xl border border-white/70 bg-white/45 p-1.5 shadow-sm backdrop-blur-xl">
          {([['short', 'Short term'], ['long', 'Long term'], ['field', 'Field verification']] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all sm:text-base ${tab === key ? 'bg-white/80 text-indigo-700 shadow-md ring-1 ring-white' : 'text-slate-600 hover:bg-white/40'
                }`}
            >
              {label}
              <span className={`rounded-full px-2 py-0.5 text-xs ${tab === key ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'}`}>
                {counts[key]}
              </span>
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12 text-muted-foreground animate-pulse">Loading available jobs...</div>
        ) : visible.length === 0 ? (
          <Card className="border-dashed border-2 bg-muted/10">
            <CardContent className="py-16 text-center text-muted-foreground flex flex-col items-center gap-3">
              <Briefcase className="h-12 w-12 opacity-20" />
              <p className="text-lg font-medium text-foreground">No matching assignments found.</p>
              <p className="text-sm max-w-sm">Assignments are hidden once they reach their application limit. Check the other tabs or clear your filters.</p>
              {(activeFilters > 0 || query) && (
                <Button variant="outline" className="mt-4" onClick={() => { setFilterState('all'); setFilterCity('all'); setFilterAuditType('all'); setQuery(''); }}>
                  Clear all filters
                </Button>
              )}
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(340px,1fr))]">
            {visible.map(a => (
              <AssignmentCard key={a.id} a={a} onOpen={openJob} />
            ))}
          </div>
        )}
      </div>

      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="bottom" className="rounded-t-3xl border-white/60 bg-white/70 backdrop-blur-2xl">
          <SheetHeader><SheetTitle>Filter assignments</SheetTitle></SheetHeader>
          <div className="space-y-4 py-4">
            {([
              ['State', filterState, setFilterState, uniqueStates, 'All States'],
              ['City', filterCity, setFilterCity, uniqueCities, 'All Cities'],
              ['Audit Type', filterAuditType, setFilterAuditType, uniqueAuditTypes, 'All Types'],
            ] as const).map(([label, value, setValue, options, allLabel]) => (
              <div key={label} className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</Label>
                <Select value={value} onValueChange={setValue}>
                  <SelectTrigger><SelectValue placeholder={allLabel} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{allLabel}</SelectItem>
                    {(options as string[]).map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}
            <div className="flex gap-3 pt-2">
              <Button variant="outline" className="flex-1" onClick={() => { setFilterState('all'); setFilterCity('all'); setFilterAuditType('all'); }}>Reset</Button>
              <Button className="flex-1 bg-indigo-600 hover:bg-indigo-700" onClick={() => setFilterOpen(false)}>Show {visible.length}</Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </DashboardLayout>
  );
}