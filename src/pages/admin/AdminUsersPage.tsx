import { DashboardLayout, adminNavItems } from '@/components/DashboardLayout';
import { UserRoleManagement } from '@/components/UserRoleManagement';

export default function AdminUsersPage() {
  return (
    <DashboardLayout title="Auditor Directory" navItems={adminNavItems} activeTab="users">
      <div className="mx-auto w-full min-w-0 max-w-[1600px]">
        <UserRoleManagement />
      </div>
    </DashboardLayout>
  );
}