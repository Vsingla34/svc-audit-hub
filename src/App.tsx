import React, { Suspense, lazy, useEffect } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, Outlet } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import { AppShell } from "./components/DashboardLayout";
import { TermsGate } from "./components/TermsGate";
import SharedJobLink from "./components/SharedJobLink";
import { prefetchAuditorData, prefetchAdminData } from "./lib/prefetch";

// 🔥 Added the import for the Push Notifications hook
import { usePushNotifications } from "./hooks/usePushNotifications";

// 1. Eagerly loaded components
import Auth from "./pages/Auth";
import Dashboard from "./pages/Dashboard";

// Lazy page loader that names the file when a module has no default export
// (usually a page file that was saved incompletely) instead of crashing opaquely.
function lazyPage(name: string, load: () => Promise<any>) {
  return lazy(() =>
    load().then((m) => {
      if (!m || typeof m.default !== "function" && typeof m.default !== "object") {
        throw new Error(`Page "${name}" has no default export. Re-copy src/pages/${name}.tsx and save it fully.`);
      }
      return m;
    })
  );
}

// 2. Lazy loaded Admin Pages
const AdminOverviewPage = lazyPage("admin/AdminOverviewPage", () => import("./pages/admin/AdminOverviewPage"));
const AdminAssignmentsPage = lazyPage("admin/AdminAssignmentsPage", () => import("./pages/admin/AdminAssignmentsPage"));
const AdminApplicationsPage = lazyPage("admin/AdminApplicationsPage", () => import("./pages/admin/AdminApplicationsPage"));
const AdminDeadlinesPage = lazyPage("admin/AdminDeadlinesPage", () => import("./pages/admin/AdminDeadlinesPage"));
const AdminReportsPage = lazyPage("admin/AdminReportsPage", () => import("./pages/admin/AdminReportsPage"));
const AdminAttendancePage = lazyPage("admin/AdminAttendancePage", () => import("./pages/admin/AdminAttendancePage"));

// NEW UNIFIED USERS PAGE
const AdminUsersPage = lazyPage("admin/AdminUsersPage", () => import("./pages/admin/AdminUsersPage"));
const AdminRolesPage = lazyPage("admin/AdminRolesPage", () => import("./pages/admin/AdminRolesPage"));

// 3. Lazy loaded Auditor Pages
const AuditorAvailableJobsPage = lazyPage("auditor/AuditorAvailableJobsPage", () => import("./pages/auditor/AuditorAvailableJobsPage"));
const AuditorMyApplicationsPage = lazyPage("auditor/AuditorMyApplicationsPage", () => import("./pages/auditor/AuditorMyApplicationsPage"));
const AuditorMyAssignmentsPage = lazyPage("auditor/AuditorMyAssignmentsPage", () => import("./pages/auditor/AuditorMyAssignmentsPage"));
const AuditorAnalyticsPage = lazyPage("auditor/AuditorAnalyticsPage", () => import("./pages/auditor/AuditorAnalyticsPage"));

// 4. Lazy loaded Shared Pages
const AuditorProfileSetup = lazyPage("AuditorProfileSetup", () => import("./pages/AuditorProfileSetup"));
const ProfileEdit = lazyPage("ProfileEdit", () => import("./pages/ProfileEdit"));
const BankKycDetails = lazyPage("BankKycDetails", () => import("./pages/BankKycDetails"));
const PaymentsDashboard = lazyPage("PaymentsDashboard", () => import("./pages/PaymentsDashboard"));
const InvoicePage = lazyPage("InvoicePage", () => import("./pages/InvoicePage"));
const MapView = lazyPage("MapView", () => import("./pages/MapView"));
const AssignmentDetail = lazyPage("AssignmentDetail", () => import("./pages/AssignmentDetail"));
const NotFound = lazyPage("NotFound", () => import("./pages/NotFound"));

const routeLoaders = [
  () => import("./pages/admin/AdminOverviewPage"),
  () => import("./pages/admin/AdminAssignmentsPage"),
  () => import("./pages/admin/AdminApplicationsPage"),
  () => import("./pages/admin/AdminDeadlinesPage"),
  () => import("./pages/admin/AdminReportsPage"),
  () => import("./pages/admin/AdminAttendancePage"),
  () => import("./pages/admin/AdminUsersPage"),
  () => import("./pages/admin/AdminRolesPage"),
  () => import("./pages/auditor/AuditorAvailableJobsPage"),
  () => import("./pages/auditor/AuditorMyApplicationsPage"),
  () => import("./pages/auditor/AuditorMyAssignmentsPage"),
  () => import("./pages/auditor/AuditorAnalyticsPage"),
  () => import("./pages/AuditorProfileSetup"),
  () => import("./pages/ProfileEdit"),
  () => import("./pages/BankKycDetails"),
  () => import("./pages/PaymentsDashboard"),
  () => import("./pages/MapView"),
  () => import("./pages/AssignmentDetail"),
  () => import("./pages/NotFound"),
];

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30,
      gcTime: 1000 * 60 * 30,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const GlobalLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-white">
    <div className="flex flex-col items-center gap-3">
      <div className="h-8 w-8 rounded-full border-4 border-[#4338CA] border-t-transparent animate-spin" />
      <p className="text-sm text-muted-foreground">Loading...</p>
    </div>
  </div>
);

const ProtectedRoute = ({
  children,
  requiredRole,
  allowEmployer,
  blockEmployer,
}: {
  children: React.ReactNode;
  requiredRole?: "admin" | "super_admin" | "auditor" | "client";
  /** Let employers in too (used for the public job list and job details). */
  allowEmployer?: boolean;
  /** Keep employers out of this page (auditor directory, map). */
  blockEmployer?: boolean;
}) => {
  const { user, loading, userRole, isProfileComplete } = useAuth();
  const location = useLocation();

  if (loading) return null;
  if (!user) return <Navigate to="/auth" state={{ from: location }} replace />;
  // Wait for the role to resolve; guessing "auditor" here bounced admins away.
  if (!userRole) return null;

  const currentRole = (userRole || "auditor").toLowerCase();

  if (blockEmployer && currentRole === "admin") return <Navigate to="/dashboard" replace />;

  if (requiredRole) {
    const reqRole = requiredRole.toLowerCase();
    const isSuper = currentRole === "super_admin";
    const isEmployer = currentRole === "admin";

    // super_admin pages: super admins only.
    if (reqRole === "super_admin" && !isSuper) return <Navigate to="/dashboard" replace />;
    // admin pages: employers and super admins.
    if (reqRole === "admin" && !(isSuper || isEmployer)) return <Navigate to="/dashboard" replace />;
    // employee pages: employees and super admins (employers only where allowed).
    if (reqRole !== "admin" && reqRole !== "super_admin" && !isSuper && currentRole !== reqRole) {
      if (!(isEmployer && allowEmployer)) return <Navigate to="/dashboard" replace />;
    }
  }

  if (
    currentRole === "auditor" &&
    !isProfileComplete &&
    location.pathname !== "/profile-setup"
  ) {
    return <Navigate to="/profile-setup" replace />;
  }

  return <>{children}</>;
};

const ProtectedShell = () => {
  const { user, loading, userRole } = useAuth();
  const location = useLocation();
  const queryClient = useQueryClient();

  // 🔥 TRIGGER THE HOOK HERE
  // This silently checks permission and saves the token to Supabase
  usePushNotifications();

  // Warm every page chunk in the background once signed in, so clicking a
  // menu item never waits on a network round-trip for code.
  useEffect(() => {
    if (!user) return;
    const warm = () => routeLoaders.forEach((load) => { load().catch(() => { }); });
    const w = window as any;
    const id = w.requestIdleCallback ? w.requestIdleCallback(warm, { timeout: 2500 }) : setTimeout(warm, 800);
    return () => { w.cancelIdleCallback ? w.cancelIdleCallback(id) : clearTimeout(id); };
  }, [user]);

  // Pre-load every auditor page's data as soon as we know who is signed in.
  useEffect(() => {
    if (!user || !userRole) return;
    const role = userRole.toLowerCase();
    // Employers never open the employee pages, so only warm what they use.
    if (role !== 'admin') prefetchAuditorData(queryClient, user.id);
    if (role === 'admin' || role === 'super_admin') prefetchAdminData(queryClient, user.id, role === 'super_admin');
  }, [user?.id, userRole, queryClient]);

  if (loading) return <GlobalLoader />;
  if (!user) return <Navigate to="/auth" state={{ from: location }} replace />;

  return (
    <>
      <AppShell>
        <Outlet />
      </AppShell>
      <TermsGate />
    </>
  );
};

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AuthProvider>
            <SharedJobLink />
            <Suspense fallback={<GlobalLoader />}>
              <Routes>
                <Route path="/" element={<Navigate to="/auth" replace />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/invoice/:id" element={<ProtectedRoute><InvoicePage /></ProtectedRoute>} />

                <Route element={<ProtectedShell />}>
                  <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                  <Route path="/admin/overview" element={<ProtectedRoute requiredRole="admin"><AdminOverviewPage /></ProtectedRoute>} />
                  <Route path="/admin/assignments" element={<ProtectedRoute requiredRole="admin"><AdminAssignmentsPage /></ProtectedRoute>} />
                  <Route path="/admin/applications" element={<ProtectedRoute requiredRole="admin"><AdminApplicationsPage /></ProtectedRoute>} />
                  <Route path="/admin/deadlines" element={<ProtectedRoute requiredRole="super_admin"><AdminDeadlinesPage /></ProtectedRoute>} />
                  <Route path="/admin/attendance" element={<ProtectedRoute requiredRole="admin"><AdminAttendancePage /></ProtectedRoute>} />
                  <Route path="/admin/reports" element={<ProtectedRoute requiredRole="admin"><AdminReportsPage /></ProtectedRoute>} />

                  <Route path="/admin/roles" element={<ProtectedRoute requiredRole="super_admin"><AdminRolesPage /></ProtectedRoute>} />

                  {/* CONSOLIDATED USERS ROUTE */}
                  <Route path="/admin/users" element={<ProtectedRoute requiredRole="super_admin"><AdminUsersPage /></ProtectedRoute>} />

                  <Route path="/auditor/overview" element={<Navigate to="/auditor/available-jobs" replace />} />
                  <Route path="/auditor/available-jobs" element={<ProtectedRoute requiredRole="auditor" allowEmployer><AuditorAvailableJobsPage /></ProtectedRoute>} />
                  <Route path="/auditor/assignments" element={<ProtectedRoute requiredRole="auditor"><AuditorMyAssignmentsPage /></ProtectedRoute>} />
                  <Route path="/auditor/applications" element={<ProtectedRoute requiredRole="auditor"><AuditorMyApplicationsPage /></ProtectedRoute>} />
                  <Route path="/auditor/analytics" element={<ProtectedRoute requiredRole="auditor"><AuditorAnalyticsPage /></ProtectedRoute>} />

                  <Route path="/profile-setup" element={<ProtectedRoute><AuditorProfileSetup /></ProtectedRoute>} />
                  <Route path="/profile-edit" element={<ProtectedRoute requiredRole="auditor"><ProfileEdit /></ProtectedRoute>} />
                  <Route path="/bank-kyc" element={<ProtectedRoute requiredRole="auditor"><BankKycDetails /></ProtectedRoute>} />
                  <Route path="/payments" element={<ProtectedRoute requiredRole="auditor"><PaymentsDashboard mode="auditor" /></ProtectedRoute>} />
                  <Route path="/admin/finance" element={<ProtectedRoute requiredRole="super_admin"><PaymentsDashboard mode="admin" /></ProtectedRoute>} />
                  <Route path="/map" element={<ProtectedRoute blockEmployer><MapView /></ProtectedRoute>} />
                  <Route path="/assignment/:id" element={<ProtectedRoute><AssignmentDetail /></ProtectedRoute>} />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AuthProvider>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;