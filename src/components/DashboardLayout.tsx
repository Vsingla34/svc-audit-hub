import React, { Suspense, createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { isSuperAdminRole, isEmployerRole } from '@/lib/roles';
import { Button } from '@/components/ui/button';
import { NotificationBell } from '@/components/NotificationBell';
import { NotificationPrompt } from '@/components/NotificationPrompt';
import { AppDownloadBar } from '@/components/AppDownloadBar';
import { BRAND_LOGO } from '@/lib/brandLogo';
import {
  LayoutDashboard,
  Briefcase,
  FileText,
  Clock,
  ShieldCheck,
  MapPin,
  CreditCard,
  User,
  LogOut,
  Menu,
  X,
  BarChart,
  CheckSquare,
  Users,
  UserCog
} from 'lucide-react';

// --- NAVIGATION CONFIGURATIONS ---

export const adminNavItems = [
  { title: 'Overview', href: '/admin/overview', icon: LayoutDashboard, tabValue: 'overview' },
  { title: 'Assignments', href: '/admin/assignments', icon: Briefcase, tabValue: 'assignments' },
  { title: 'Applications & KYC', href: '/admin/applications', icon: CheckSquare, tabValue: 'applications' },
  { title: 'Deadlines', href: '/admin/deadlines', icon: Clock, tabValue: 'deadlines' },
  { title: 'Attendance', href: '/admin/attendance', icon: CheckSquare, tabValue: 'attendance' },
  { title: 'Live Reports', href: '/admin/reports', icon: FileText, tabValue: 'reports' },

  // UNIFIED DIRECTORY LINK
  { title: 'Auditor Directory', href: '/admin/users', icon: Users, tabValue: 'users' },

  { title: 'Finance & Payments', href: '/admin/finance', icon: CreditCard, tabValue: 'finance' },
  { title: 'Team & Roles', href: '/admin/roles', icon: UserCog, tabValue: 'roles' },
  { title: 'Map View', href: '/map', icon: MapPin, tabValue: 'map-view' },
];

// What an employer sees: the jobs he posted, the people who applied to them, and the public job list.
export const employerNavItems = [
  { title: 'Overview', href: '/admin/overview', icon: LayoutDashboard, tabValue: 'overview' },
  { title: 'My Assignments', href: '/admin/assignments', icon: Briefcase, tabValue: 'assignments' },
  { title: 'Applicants', href: '/admin/applications', icon: CheckSquare, tabValue: 'applications' },
  { title: 'Attendance', href: '/admin/attendance', icon: Clock, tabValue: 'attendance' },
  { title: 'Live Reports', href: '/admin/reports', icon: FileText, tabValue: 'reports' },
  { title: 'Public Jobs', href: '/auditor/available-jobs', icon: Users, tabValue: 'available-jobs' },
];

export const auditorNavItems = [
  { title: 'Home', href: '/auditor/available-jobs', icon: Briefcase, tabValue: 'available-jobs' },
  { title: 'My Assignments', href: '/auditor/assignments', icon: FileText, tabValue: 'my-jobs' },
  { title: 'My Applications', href: '/auditor/applications', icon: CheckSquare, tabValue: 'my-applications' },
  { title: 'Analytics', href: '/auditor/analytics', icon: BarChart, tabValue: 'analytics' },
  { title: 'My Profile', href: '/profile-edit', icon: User, tabValue: 'my-profile' },
  { title: 'Bank & KYC', href: '/bank-kyc', icon: ShieldCheck, tabValue: 'bank-kyc' },
  { title: 'My Earnings', href: '/payments', icon: CreditCard, tabValue: 'payments' },
];

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  tabValue: string;
}

interface DashboardLayoutProps {
  title: string;
  navItems: NavItem[];
  activeTab?: string;
  children: React.ReactNode;
}

type ShellMeta = { title: string; navItems: NavItem[]; activeTab: string };

const ShellContext = createContext<((m: ShellMeta) => void) | null>(null);

/**
 * Persistent app chrome. Mounted ONCE for all signed-in routes, so the sidebar,
 * header and background never remount or flash when navigating between pages.
 * Pages keep calling <DashboardLayout>; inside the shell it only publishes its
 * title / active tab and renders its content.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [meta, setMeta] = useState<ShellMeta>({ title: '', navItems: [], activeTab: '' });
  const scrollRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);

  const update = React.useCallback((m: ShellMeta) => {
    setMeta((prev) =>
      prev.title === m.title && prev.activeTab === m.activeTab && prev.navItems === m.navItems ? prev : m
    );
  }, []);

  return (
    <ShellContext.Provider value={update}>
      <Chrome meta={meta} scrollRef={scrollRef}>
        <Suspense fallback={<PageSkeleton />}>
          <PageErrorBoundary key={pathname}>
            <div className="animate-in fade-in duration-200">{children}</div>
          </PageErrorBoundary>
        </Suspense>
      </Chrome>
    </ShellContext.Provider>
  );
}

class PageErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-white/50 bg-white/40 p-6 text-center shadow-lg backdrop-blur-xl">
        <p className="text-lg font-semibold text-slate-900">This page couldn't load</p>
        <p className="mt-2 break-words text-sm text-slate-600">{String(this.state.error?.message || 'Unexpected error')}</p>
        <Button className="mt-4 bg-indigo-600 hover:bg-indigo-700" onClick={() => window.location.reload()}>Reload</Button>
      </div>
    );
  }
}

function PageSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="skeleton-shimmer h-11 rounded-xl bg-white/50" />
      <div className="skeleton-shimmer h-10 w-2/3 rounded-xl bg-white/40" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="skeleton-shimmer h-40 rounded-2xl bg-white/40" />)}
      </div>
    </div>
  );
}

export function DashboardLayout({ title, navItems, activeTab, children }: DashboardLayoutProps) {
  const publish = useContext(ShellContext);

  useLayoutEffect(() => {
    publish?.({ title, navItems, activeTab: activeTab ?? '' });
  }, [publish, title, navItems, activeTab]);

  // Inside the persistent shell: just render the page content.
  if (publish) return <>{children}</>;

  // Standalone fallback (e.g. a page rendered outside the shell).
  return (
    <Chrome meta={{ title, navItems, activeTab: activeTab ?? '' }}>
      {children}
    </Chrome>
  );
}

function Chrome({
  meta, children, scrollRef,
}: { meta: ShellMeta; children: React.ReactNode; scrollRef?: React.RefObject<HTMLDivElement> }) {
  const { title, navItems, activeTab } = meta;
  const { signOut, userRole } = useAuth();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Super admins get the full auditor workspace plus a separate "Only Admin Tabs" section.
  // Employers get their own short menu. Employees get the auditor portal.
  const isSuper = isSuperAdminRole(userRole);
  const isEmployer = isEmployerRole(userRole);
  const isAdmin = isSuper || isEmployer;
  const sections: { label: string; adminOnly?: boolean; items: NavItem[] }[] = !userRole
    ? []
    : isSuper
      ? [
        { label: 'My Workspace', items: auditorNavItems },
        { label: 'Only Admin Tabs', adminOnly: true, items: adminNavItems },
      ]
      : isEmployer
        ? [{ label: 'Employer Portal', items: employerNavItems }]
        : [{ label: 'Auditor Portal', items: navItems }];

  const handleLogout = async () => {
    await signOut();
  };

  return (
    <div className="h-app relative isolate flex overflow-hidden bg-gradient-to-br from-indigo-100 via-sky-50 to-violet-100">
      {/* soft colour blobs give the glass panels something to blur */}
      <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 -z-10 h-80 w-80 rounded-full bg-indigo-400/40 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-24 top-1/3 -z-10 h-96 w-96 rounded-full bg-fuchsia-300/40 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 -z-10 h-80 w-80 rounded-full bg-sky-300/40 blur-3xl" />

      {/* MOBILE OVERLAY */}
      <div
        aria-hidden
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 md:hidden ${mobileMenuOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        onClick={() => setMobileMenuOpen(false)}
      />

      {/* SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 border-r border-white/10 bg-gradient-to-b from-indigo-950/90 via-slate-900/90 to-slate-950/95 text-white shadow-[8px_0_32px_rgba(30,27,75,0.35)] backdrop-blur-2xl backdrop-saturate-150 transition-transform duration-300 ease-in-out md:relative md:translate-x-0 flex flex-col ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
      >
        <div className="flex items-center justify-between h-16 px-6 border-b border-white/10 bg-indigo-500/10">
          <span className="text-xl font-bold tracking-widest uppercase text-white">
            Audit Flow
          </span>
          <button className="md:hidden text-gray-300 hover:text-white" onClick={() => setMobileMenuOpen(false)}>
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          {sections.map((section, si) => (
            <div key={section.label} className={si > 0 ? 'mt-5 border-t border-white/10 pt-4' : ''}>
              <div className={`mb-2 px-3 text-xs font-semibold uppercase tracking-wider ${section.adminOnly ? 'text-amber-300' : 'text-indigo-300/80'}`}>
                {section.label}
              </div>
              <div className="space-y-1">
                {section.items.map((item) => {
                  const isActive = isAdmin
                    ? location.pathname === item.href || location.pathname.startsWith(item.href + '/')
                    : activeTab === item.tabValue || location.pathname.includes(item.href);
                  return (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 rounded-lg px-3 py-2.5 transition-all duration-200 ${isActive
                          ? section.adminOnly
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white font-medium shadow-lg shadow-amber-900/30 ring-1 ring-white/25'
                            : 'bg-gradient-to-r from-indigo-500 to-violet-500 text-white font-medium shadow-lg shadow-indigo-900/40 ring-1 ring-white/25'
                          : 'text-slate-200 hover:translate-x-1 hover:bg-white/10 hover:text-white'
                        }`}
                    >
                      <item.icon className={`h-5 w-5 ${isActive ? 'text-white' : section.adminOnly ? 'text-amber-200/70' : 'text-indigo-200/70'}`} />
                      {item.title}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="p-4 border-t border-white/10">
          <Button
            variant="ghost"
            className="w-full justify-start text-gray-200 hover:bg-white/10 hover:text-white"
            onClick={handleLogout}
          >
            <LogOut className="h-5 w-5 mr-3 text-gray-400" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <main className="h-app flex-1 flex flex-col overflow-hidden">
        {/* GET THE ANDROID APP */}
        <AppDownloadBar />

        {/* HEADER */}
        <header className="z-10 flex h-16 shrink-0 items-center justify-between border-b border-white/60 bg-white/50 px-4 shadow-sm backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
              className="shrink-0 md:hidden p-2 text-gray-600 hover:bg-gray-100 rounded-md"
              onClick={() => setMobileMenuOpen(true)}
            >
              <Menu className="h-6 w-6" />
            </button>
            <h1 title={title} className="min-w-0 line-clamp-2 break-words text-base font-bold leading-tight tracking-tight text-gray-800 sm:text-2xl sm:leading-tight">
              {title}
            </h1>
          </div>
          <div className="ml-3 flex shrink-0 items-center gap-3">
            <NotificationBell />
            <img
              src={BRAND_LOGO}
              alt="StockCheck360"
              className="h-7 w-auto max-w-[110px] shrink-0 select-none object-contain sm:h-9 sm:max-w-[150px]" draggable={false}
            />
          </div>
        </header>

        {/* PAGE CONTENT */}
        <div ref={scrollRef} className="scroll-smooth-area flex-1 overflow-y-auto p-4 sm:p-6">
          <div key={location.pathname} className="page-enter">
            {children}
          </div>
        </div>
      </main>

      <NotificationPrompt />
    </div>
  );
}