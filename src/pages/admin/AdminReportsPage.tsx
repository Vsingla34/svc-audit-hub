import { DashboardLayout, adminNavItems } from '@/components/DashboardLayout';
import { ReportsManagement } from '@/components/ReportsManagement';

export default function AdminReportsPage() {
  return (
    <DashboardLayout title="Live Reports" navItems={adminNavItems} activeTab="reports">
      <div className="mx-auto w-full min-w-0 max-w-[1600px]">
        <ReportsManagement />
      </div>
    </DashboardLayout>
  );
}