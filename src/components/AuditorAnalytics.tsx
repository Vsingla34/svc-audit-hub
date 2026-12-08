import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line } from 'recharts';
import { TrendingUp, IndianRupee, CheckCircle, Clock, Star } from 'lucide-react';

interface AuditorAnalyticsProps {
  userId: string;
}

export function AuditorAnalytics({ userId }: AuditorAnalyticsProps) {
  const [stats, setStats] = useState({
    totalAssignments: 0,
    completedAssignments: 0,
    pendingAssignments: 0,
    totalEarnings: 0,
    averageRating: 0,
    completionRate: 0,
  });
  const [monthlyData, setMonthlyData] = useState<any[]>([]);
  const [statusDistribution, setStatusDistribution] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAnalytics();
  }, [userId]);

  const fetchAnalytics = async () => {
    try {
      // Fetch all assignments for this auditor
      const { data: assignments, error } = await supabase
        .from('assignments')
        .select('*')
        .eq('allotted_to', userId);

      if (error) throw error;

      // Calculate stats
      const completed = assignments?.filter(a => a.status === 'completed') || [];
      const pending = assignments?.filter(a => a.status === 'allotted' || a.status === 'in_progress') || [];
      const totalEarnings = completed.reduce((sum, a) => sum + (a.fees || 0) + (a.ope || 0), 0);

      // Get auditor rating
      const { data: profile } = await supabase
        .from('auditor_profiles')
        .select('rating')
        .eq('user_id', userId)
        .single();

      setStats({
        totalAssignments: assignments?.length || 0,
        completedAssignments: completed.length,
        pendingAssignments: pending.length,
        totalEarnings,
        averageRating: profile?.rating || 0,
        completionRate: assignments?.length ? (completed.length / assignments.length) * 100 : 0,
      });

      // Monthly data, keyed by YYYY-MM so months sort chronologically
      const monthlyMap = new Map<string, { count: number; earnings: number }>();
      assignments?.forEach(a => {
        const d = new Date(a.audit_date);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const current = monthlyMap.get(key) || { count: 0, earnings: 0 };
        monthlyMap.set(key, {
          count: current.count + 1,
          earnings: current.earnings + (a.status === 'completed' ? (a.fees || 0) + (a.ope || 0) : 0),
        });
      });

      setMonthlyData(Array.from(monthlyMap.entries())
        .sort(([x], [y]) => x.localeCompare(y))
        .slice(-6)
        .map(([key, data]) => ({
          month: new Date(`${key}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          assignments: data.count,
          earnings: data.earnings,
        })));

      // Status distribution
      const statusCount = {
        Completed: completed.length,
        'In Progress': assignments?.filter(a => a.status === 'in_progress').length || 0,
        Allotted: assignments?.filter(a => a.status === 'allotted').length || 0,
      };

      setStatusDistribution(Object.entries(statusCount).map(([name, value]) => ({ name, value })));

    } catch (error) {
      console.error('Error fetching analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  const COLORS = ['#4338CA', '#0EA5E9', '#8B5CF6'];
  const glass = 'rounded-2xl border border-white/60 bg-white/55 shadow-[0_8px_32px_rgba(67,56,202,0.12)] backdrop-blur-xl backdrop-saturate-150';
  const tooltipStyle = { borderRadius: 12, border: '1px solid rgba(255,255,255,0.7)', background: 'rgba(255,255,255,0.85)', backdropFilter: 'blur(8px)' };

  if (loading) {
    return <div className="text-center py-8 text-muted-foreground animate-pulse">Loading analytics...</div>;
  }

  const tiles = [
    { label: 'Completed', value: String(stats.completedAssignments), icon: CheckCircle, grad: 'from-indigo-500 to-indigo-700' },
    { label: 'In pipeline', value: String(stats.pendingAssignments), icon: Clock, grad: 'from-sky-500 to-cyan-600' },
    { label: 'Earnings', value: `₹${stats.totalEarnings.toLocaleString('en-IN')}`, icon: IndianRupee, grad: 'from-emerald-500 to-teal-600' },
    { label: 'Completion rate', value: `${stats.completionRate.toFixed(0)}%`, icon: TrendingUp, grad: 'from-violet-500 to-purple-700' },
    { label: 'Rating', value: stats.averageRating.toFixed(1), icon: Star, grad: 'from-amber-400 to-orange-500' },
  ];
  const empty = (msg: string) => <div className="flex h-[250px] items-center justify-center text-sm text-muted-foreground">{msg}</div>;

  return (
    <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {tiles.map(({ label, value, icon: Icon, grad }, i) => (
          <div key={label} className={`${glass} relative overflow-hidden p-4 ${i === 2 ? 'col-span-2 md:col-span-1' : ''}`}>
            <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${grad}`} />
            <div className="flex items-center gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${grad} text-white shadow-md`}>
                <Icon className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</span>
            </div>
            <p className="mt-3 break-words text-2xl font-bold text-slate-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className={glass}>
          <CardHeader>
            <CardTitle className="text-lg">Monthly assignments</CardTitle>
            <CardDescription>Your last six active months</CardDescription>
          </CardHeader>
          <CardContent>
            {monthlyData.length === 0 ? empty('No assignments yet') : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(100,116,139,0.2)" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="assignments" fill="#4338CA" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className={glass}>
          <CardHeader>
            <CardTitle className="text-lg">Assignment status</CardTitle>
            <CardDescription>Distribution by status</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.totalAssignments === 0 ? empty('No assignments yet') : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie data={statusDistribution} cx="50%" cy="50%" innerRadius={60} outerRadius={85} paddingAngle={4} dataKey="value" label={({ name, value }) => `${name}: ${value}`}>
                    {statusDistribution.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className={`${glass} md:col-span-2`}>
          <CardHeader>
            <CardTitle className="text-lg">Earnings trend</CardTitle>
            <CardDescription>Monthly earnings from completed assignments</CardDescription>
          </CardHeader>
          <CardContent>
            {monthlyData.length === 0 ? empty('No earnings yet') : (
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(100,116,139,0.2)" />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value: number) => [`₹${value.toLocaleString('en-IN')}`, 'Earnings']} />
                  <Line type="monotone" dataKey="earnings" stroke="#4338CA" strokeWidth={3} dot={{ fill: '#4338CA', r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}