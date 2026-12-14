import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { useIsMobile } from '@/hooks/use-mobile';
import type { ReactNode } from 'react';

interface DashboardAnalyticsProps {
  assignments: any[];
}

/** Shared look for every chart card; the chart area is shorter on phones. */
function ChartCard({ title, description, children, tall }: { title: string; description: string; children: ReactNode; tall?: boolean }) {
  return (
    <Card className="min-w-0 overflow-hidden">
      <CardHeader className="space-y-1 p-4 pb-2 sm:space-y-1.5 sm:p-5 sm:pb-2">
        <CardTitle className="text-base sm:text-lg">{title}</CardTitle>
        <CardDescription className="text-xs sm:text-sm">{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-1.5 pb-3 sm:px-5 sm:pb-5">
        <div className={tall ? 'h-[250px] sm:h-[320px]' : 'h-[210px] sm:h-[300px]'}>{children}</div>
      </CardContent>
    </Card>
  );
}

const tick = { fontSize: 11 };
const tooltipStyle = { fontSize: 12, borderRadius: 8 };

export function DashboardAnalytics({ assignments }: DashboardAnalyticsProps) {
  const isMobile = useIsMobile();
  // Status distribution for pie chart
  const statusData = [
    { name: 'Open', value: assignments.filter(a => a.status === 'open').length, color: 'hsl(var(--warning))' },
    { name: 'Allotted', value: assignments.filter(a => a.status === 'allotted').length, color: 'hsl(var(--primary))' },
    { name: 'In Progress', value: assignments.filter(a => a.status === 'in_progress').length, color: 'hsl(var(--chart-2))' },
    { name: 'Completed', value: assignments.filter(a => a.status === 'completed').length, color: 'hsl(var(--accent-foreground))' },
    { name: 'Paid', value: assignments.filter(a => a.status === 'paid').length, color: 'hsl(var(--chart-4))' },
  ].filter(item => item.value > 0);

  // State-wise distribution for bar chart
  const stateData = Object.entries(
    assignments.reduce((acc, a) => {
      acc[a.state] = (acc[a.state] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)
  ).map(([state, count]) => ({ state, count: Number(count) }))
    .sort((a, b) => Number(b.count) - Number(a.count))
    .slice(0, 10);

  // Audit type distribution
  const auditTypeData = Object.entries(
    assignments.reduce((acc, a) => {
      acc[a.audit_type] = (acc[a.audit_type] || 0) + 1;
      return acc;
    }, {} as Record<string, number>)
  ).map(([type, count]) => ({ type, count }));

  // Monthly trend (last 6 months)
  const monthlyData = Array.from({ length: 6 }, (_, i) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - i));
    const monthYear = date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const month = date.getMonth();
    const year = date.getFullYear();

    const count = assignments.filter(a => {
      const assignmentDate = new Date(a.created_at);
      return assignmentDate.getMonth() === month && assignmentDate.getFullYear() === year;
    }).length;

    return { month: monthYear, assignments: count };
  });

  // Completion rate over time
  const completionRateData = Array.from({ length: 6 }, (_, i) => {
    const date = new Date();
    date.setMonth(date.getMonth() - (5 - i));
    const monthYear = date.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const month = date.getMonth();
    const year = date.getFullYear();

    const monthAssignments = assignments.filter(a => {
      const assignmentDate = new Date(a.created_at);
      return assignmentDate.getMonth() === month && assignmentDate.getFullYear() === year;
    });

    const completed = monthAssignments.filter(a => a.status === 'completed' || a.status === 'paid').length;
    const total = monthAssignments.length;
    const rate = total > 0 ? (completed / total) * 100 : 0;

    return { month: monthYear, rate: Number(rate.toFixed(1)), completed, total };
  });

  // Average fees by audit type
  const feesByTypeData = Object.entries(
    assignments.reduce((acc, a) => {
      if (!acc[a.audit_type]) {
        acc[a.audit_type] = { total: 0, count: 0 };
      }
      acc[a.audit_type].total += Number(a.fees);
      acc[a.audit_type].count += 1;
      return acc;
    }, {} as Record<string, { total: number; count: number }>)
  ).map(([type, data]: [string, { total: number; count: number }]) => ({
    type,
    avgFees: Number((data.total / data.count).toFixed(0))
  }));

  // Performance metrics
  const totalAssignments = assignments.length;
  const completedAssignments = assignments.filter(a => a.status === 'completed' || a.status === 'paid').length;
  const overallCompletionRate = totalAssignments > 0 ? ((completedAssignments / totalAssignments) * 100).toFixed(1) : '0';
  const totalRevenue = assignments.reduce((sum, a) => sum + Number(a.fees), 0);
  const avgFees = totalAssignments > 0 ? (totalRevenue / totalAssignments).toFixed(0) : '0';
  const avgRating = assignments.filter(a => a.auditor_rating).length > 0
    ? (assignments.reduce((sum, a) => sum + (Number(a.auditor_rating) || 0), 0) / assignments.filter(a => a.auditor_rating).length).toFixed(1)
    : 'N/A';

  const metrics = [
    { label: 'Completion Rate', value: `${overallCompletionRate}%`, note: `${completedAssignments} of ${totalAssignments} completed` },
    { label: 'Total Revenue', value: `₹${totalRevenue.toLocaleString('en-IN')}`, note: 'Across all assignments' },
    { label: 'Average Fees', value: `₹${Number(avgFees).toLocaleString('en-IN')}`, note: 'Per assignment' },
    { label: 'Avg Auditor Rating', value: String(avgRating), note: 'Out of 5 stars' },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <h2 className="text-lg font-bold sm:text-2xl">Analytics &amp; Insights</h2>

      {/* Performance metrics: 2x2 until the screen is wide enough for 4 across */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {metrics.map((m) => (
          <Card key={m.label} className="min-w-0">
            <CardHeader className="space-y-1 p-3.5 pb-1 sm:space-y-1.5 sm:p-5 sm:pb-2">
              <CardDescription className="truncate text-xs sm:text-sm">{m.label}</CardDescription>
              <CardTitle className="truncate text-xl sm:text-2xl xl:text-3xl">{m.value}</CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 pt-0 sm:p-5 sm:pt-0">
              <p className="truncate text-[11px] text-muted-foreground sm:text-xs">{m.note}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        <ChartCard title="Assignment Status Distribution" description="Current status breakdown of all assignments">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={statusData}
                cx="50%"
                cy={isMobile ? '45%' : '50%'}
                labelLine={false}
                label={isMobile ? false : ({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                outerRadius={isMobile ? '62%' : 80}
                fill="#8884d8"
                dataKey="value"
              >
                {statusData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
              {/* labels sit outside the pie on desktop; phones get a legend instead */}
              {isMobile && <Legend iconSize={9} wrapperStyle={{ fontSize: 11 }} />}
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Assignment Trend (6 Months)" description="New assignments created over time">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={monthlyData} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" tick={tick} />
              <YAxis tick={tick} width={isMobile ? 28 : 40} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              {!isMobile && <Legend />}
              <Line type="monotone" dataKey="assignments" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: isMobile ? 2 : 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Top 10 States by Assignments" description="States with most audit assignments" tall>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={stateData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="state" tick={{ fontSize: isMobile ? 10 : 12 }} angle={-45} textAnchor="end" height={isMobile ? 76 : 80} interval={0} />
              <YAxis tick={tick} width={isMobile ? 28 : 40} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Audit Type Distribution" description="Breakdown by type of audit" tall>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={auditTypeData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="type" tick={{ fontSize: isMobile ? 10 : 12 }} angle={isMobile ? -45 : 0} textAnchor={isMobile ? 'end' : 'middle'} height={isMobile ? 76 : 30} interval={0} />
              <YAxis tick={tick} width={isMobile ? 28 : 40} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" fill="hsl(var(--chart-2))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Completion Rate Trend" description="Percentage of assignments completed over time">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={completionRateData} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" tick={tick} />
              <YAxis tick={tick} width={isMobile ? 42 : 48} domain={[0, 100]} unit="%" />
              <Tooltip contentStyle={tooltipStyle} />
              {!isMobile && <Legend />}
              <Line type="monotone" dataKey="rate" stroke="hsl(var(--accent-foreground))" strokeWidth={2} name="Completion %" dot={{ r: isMobile ? 2 : 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Average Fees by Audit Type" description="Comparison of average fees across audit types" tall>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={feesByTypeData} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="type" tick={{ fontSize: isMobile ? 10 : 12 }} angle={-45} textAnchor="end" height={isMobile ? 76 : 80} interval={0} />
              <YAxis tick={tick} width={isMobile ? 40 : 56} tickFormatter={(v) => (Number(v) >= 1000 ? `${(Number(v) / 1000).toFixed(Number(v) % 1000 ? 1 : 0)}k` : String(v))} />
              <Tooltip contentStyle={tooltipStyle} formatter={(value) => `₹${Number(value).toLocaleString('en-IN')}`} />
              <Bar dataKey="avgFees" fill="hsl(var(--chart-4))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}