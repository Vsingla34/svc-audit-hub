import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ADMIN_KEYS, fetchDeadlinesData } from '@/lib/adminQueries';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { AlertTriangle, Clock, Send, RefreshCw } from 'lucide-react';
import { format, differenceInDays, isPast, isToday } from 'date-fns';

interface Assignment {
  id: string;
  assignment_number: string;
  client_name: string;
  branch_name: string;
  city: string;
  state: string;
  deadline_date: string;
  status: string;
  allotted_to: string | null;
  auditor?: {
    full_name: string;
    email: string;
  };
}

export function DeadlineReminders() {
  const qc = useQueryClient();
  const cached = qc.getQueryData<any>(ADMIN_KEYS.deadlines);
  const [overdueAssignments, setOverdueAssignments] = useState<Assignment[]>(cached?.overdue ?? []);
  const [upcomingDeadlines, setUpcomingDeadlines] = useState<Assignment[]>(cached?.upcoming ?? []);
  const [loading, setLoading] = useState(!cached);
  const [sendingReminders, setSendingReminders] = useState(false);

  useEffect(() => {
    fetchDeadlines();
  }, []);

  const fetchDeadlines = async () => {
    try {
      const data = await fetchDeadlinesData();
      qc.setQueryData(ADMIN_KEYS.deadlines, data);
      setOverdueAssignments(data.overdue as Assignment[]);
      setUpcomingDeadlines(data.upcoming as Assignment[]);
    } catch (error: any) {
      toast.error('Failed to fetch deadlines');
    } finally {
      setLoading(false);
    }
  };

  /** Reaches the auditors' phones, and the rest of their team, for every job overdue or due within 7 days. */
  const sendDeadlineReminders = async () => {
    setSendingReminders(true);
    try {
      const { data, error } = await supabase.rpc('sc_send_deadline_reminders' as any);

      if (error) {
        if (error.code === 'PGRST202' || /sc_send_deadline_reminders/.test(error.message || '')) {
          throw new Error('Reminders are not set up on the database yet. Run WORK_NOTIFICATIONS.sql in the Supabase SQL editor.');
        }
        throw error;
      }

      const result = data as any;
      if (result?.sent) toast.success(result.message);
      else toast.info(result?.message || 'Nothing to send.');
      fetchDeadlines();
    } catch (error: any) {
      toast.error(error.message || 'Failed to send reminders');
    } finally {
      setSendingReminders(false);
    }
  };

  const getDeadlineStatus = (deadlineDate: string) => {
    const deadline = new Date(deadlineDate);
    const daysUntil = differenceInDays(deadline, new Date());

    if (isPast(deadline) && !isToday(deadline)) {
      return { label: 'Overdue', variant: 'destructive' as const, daysText: `${Math.abs(daysUntil)} days overdue` };
    }
    if (isToday(deadline)) {
      return { label: 'Due Today', variant: 'destructive' as const, daysText: 'Due today!' };
    }
    if (daysUntil <= 3) {
      return { label: 'Critical', variant: 'destructive' as const, daysText: `${daysUntil} days left` };
    }
    return { label: 'Upcoming', variant: 'secondary' as const, daysText: `${daysUntil} days left` };
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold sm:text-2xl">Deadline Management</h2>
          <p className="text-muted-foreground">Monitor and manage assignment deadlines</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={fetchDeadlines} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button onClick={sendDeadlineReminders} disabled={sendingReminders}>
            <Send className="h-4 w-4 mr-2" />
            {sendingReminders ? 'Sending...' : 'Send All Reminders'}
          </Button>
        </div>
      </div>

      {/* Overdue Section */}
      <Card className="border-destructive/50 bg-destructive/5">
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            <CardTitle className="text-destructive">Overdue Assignments</CardTitle>
          </div>
          <CardDescription>
            Assignments that have passed their submission deadline
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading && overdueAssignments.length === 0 ? (
            <div className="py-4 text-center text-muted-foreground">Loading...</div>
          ) : overdueAssignments.length === 0 ? (
            <p className="text-muted-foreground text-center py-4">No overdue assignments</p>
          ) : (
            <div className="space-y-3">
              {overdueAssignments.map((assignment) => {
                const status = getDeadlineStatus(assignment.deadline_date);
                return (
                  <div
                    key={assignment.id}
                    className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-white/50 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{assignment.client_name}</span>
                        <Badge variant="outline" className="text-xs">
                          #{assignment.assignment_number?.substring(0, 8)}
                        </Badge>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {assignment.branch_name} • {assignment.city}, {assignment.state}
                      </div>
                      <div className="text-sm">
                        Auditor: <span className="font-medium">{assignment.auditor?.full_name || 'N/A'}</span>
                      </div>
                    </div>
                    <div className="space-y-1 sm:text-right">
                      <Badge variant={status.variant}>{status.label}</Badge>
                      <div className="text-sm text-destructive font-medium">
                        {status.daysText}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Deadline: {format(new Date(assignment.deadline_date), 'dd MMM yyyy')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Upcoming Deadlines */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-warning" />
            <CardTitle>Upcoming Deadlines (Next 7 Days)</CardTitle>
          </div>
          <CardDescription>
            Assignments expiring in one week
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading && upcomingDeadlines.length === 0 ? (
            <div className="py-4 text-center text-muted-foreground">Loading...</div>
          ) : upcomingDeadlines.length === 0 ? (
            <p className="text-muted-foreground text-center py-4">No upcoming deadlines</p>
          ) : (
            <div className="space-y-3">
              {upcomingDeadlines.map((assignment) => {
                const status = getDeadlineStatus(assignment.deadline_date);
                return (
                  <div
                    key={assignment.id}
                    className="flex flex-col gap-3 rounded-xl border border-white/60 bg-white/50 p-4 transition-colors hover:bg-white/70 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{assignment.client_name}</span>
                        <Badge variant="outline" className="text-xs">
                          #{assignment.assignment_number?.substring(0, 8)}
                        </Badge>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {assignment.branch_name} • {assignment.city}, {assignment.state}
                      </div>
                      <div className="text-sm">
                        Auditor: <span className="font-medium">{assignment.auditor?.full_name || 'N/A'}</span>
                      </div>
                    </div>
                    <div className="space-y-1 sm:text-right">
                      <Badge variant={status.variant}>{status.label}</Badge>
                      <div className="text-sm font-medium">
                        {status.daysText}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Deadline: {format(new Date(assignment.deadline_date), 'dd MMM yyyy')}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}