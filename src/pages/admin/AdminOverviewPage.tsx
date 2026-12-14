import { useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { DashboardLayout, adminNavItems } from '@/components/DashboardLayout';
import { DashboardAnalytics } from '@/components/DashboardAnalytics';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth';
import { isSuperAdminRole } from '@/lib/roles';
import { adminAssignmentsKey, fetchAdminAssignments } from '@/lib/adminQueries';

export default function AdminOverviewPage() {
  const { user, userRole } = useAuth();
  const isSuper = isSuperAdminRole(userRole);
  const scope = isSuper ? null : user?.id ?? null;

  // 1. React Query caches the data automatically
  const { data: assignments = [], isLoading } = useQuery({
    queryKey: [...adminAssignmentsKey(scope)],
    enabled: isSuper || !!user?.id,
    queryFn: async () => {
      try {
        return await fetchAdminAssignments(scope);
      } catch (error) {
        toast.error("Error loading dashboard data");
        throw error;
      }
    },
    // Data stays fresh for 5 minutes before fetching in background again
    staleTime: 1000 * 60 * 5,
  });

  // 2. useMemo ensures we only calculate these stats when 'assignments' actually changes
  const stats = useMemo(() => ({
    total: assignments.length,
    open: assignments.filter(a => a.status === 'open').length,
    allotted: assignments.filter(a => a.status === 'allotted' || a.status === 'in_progress').length,
    completed: assignments.filter(a => a.status === 'completed' || a.status === 'paid').length
  }), [assignments]);

  if (isLoading) {
    return (
      <DashboardLayout title={isSuper ? "Admin Dashboard Overview" : "Employer Overview"} navItems={adminNavItems} activeTab="overview">
        <div className="flex items-center justify-center h-64 text-muted-foreground animate-pulse">
          Loading overview data...
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout title={isSuper ? "Admin Dashboard Overview" : "Employer Overview"} navItems={adminNavItems} activeTab="overview">
      <div className="mx-auto w-full min-w-0 max-w-[1600px] space-y-4 sm:space-y-6">

        {/* Stats Grid: 2x2 on phones, 4 across on desktop */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {[
            { label: 'Total Assignments', value: stats.total, color: 'text-foreground' },
            { label: 'Open Assignments', value: stats.open, color: 'text-blue-600' },
            { label: 'In Progress', value: stats.allotted, color: 'text-amber-600' },
            { label: 'Completed', value: stats.completed, color: 'text-green-600' },
          ].map((c) => (
            <Card key={c.label} className="min-w-0">
              <CardHeader className="space-y-1 p-3.5 sm:space-y-1.5 sm:p-5 sm:pb-2">
                <CardTitle className={`truncate text-2xl sm:text-3xl ${c.color}`}>{c.value}</CardTitle>
                <CardDescription className="truncate text-xs sm:text-sm">{c.label}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>

        {/* Analytics Component */}
        <DashboardAnalytics assignments={assignments} />

      </div>
    </DashboardLayout>
  );
}