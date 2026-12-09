import { DashboardLayout, adminNavItems } from '@/components/DashboardLayout';
import { DeadlineReminders } from '@/components/DeadlineReminders';

export default function AdminDeadlinesPage() {
  return (
    <DashboardLayout title="Deadlines & Reminders" navItems={adminNavItems} activeTab="deadlines">
      <div className="mx-auto w-full min-w-0 max-w-[1600px]">
        <DeadlineReminders />
      </div>
    </DashboardLayout>
  );
}