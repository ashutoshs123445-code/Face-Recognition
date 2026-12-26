import React, { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  UserPlus,
  ScanFace,
  CalendarCheck2,
  Users,
  UserCircle2,
  BarChart3,
  Settings,
  ShieldAlert,
  ScrollText,
  Search,
  Bell,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { AppRoute, UserRole } from '../types';

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  minRole: UserRole;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, minRole: 'operator' },
  { id: 'recognize', label: 'Live Scanner', icon: ScanFace, minRole: 'operator' },
  { id: 'register', label: 'Face Enrollment', icon: UserPlus, minRole: 'operator' },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck2, minRole: 'operator' },
  { id: 'users', label: 'Users', icon: Users, minRole: 'operator' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, minRole: 'operator' },
  { id: 'security', label: 'Security', icon: ShieldAlert, minRole: 'admin' },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText, minRole: 'admin' },
  { id: 'settings', label: 'Settings', icon: Settings, minRole: 'admin' },
  { id: 'profile', label: 'My Profile', icon: UserCircle2, minRole: 'user' },
];

const ROLE_WEIGHT: Record<UserRole, number> = {
  user: 1,
  operator: 2,
  admin: 3,
  super_admin: 4,
};

const ROUTE_TITLES: Record<AppRoute, string> = {
  dashboard: 'Executive Dashboard',
  recognize: 'Live Biometric Scanner',
  register: 'Face Enrollment',
  attendance: 'Attendance Management',
  users: 'User Directory',
  profile: 'My Biometric Profile',
  analytics: 'Analytics & Reporting',
  settings: 'Platform Settings',
  security: 'Security & RBAC Monitoring',
  audit: 'System Audit Log',
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    role,
    profile,
    route,
    setRoute,
    theme,
    toggleTheme,
    notifications,
    markAllNotificationsRead,
    logoutUser,
    globalSearch,
    setGlobalSearch,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const visibleNav = NAV_ITEMS.filter((item) => ROLE_WEIGHT[role] >= ROLE_WEIGHT[item.minRole]);
  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setNotifOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    setMobileMenuOpen(false);
  };

  const roleDisplay =
    role === 'super_admin'
      ? 'Super Admin'
      : role === 'admin'
        ? 'Administrator'
        : role === 'operator'
          ? 'Operator'
          : 'Standard User';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#070D1A] dark:text-slate-100">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 lg:flex dark:border-slate-800/90 dark:bg-[#0B1324] ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4 dark:border-slate-800/90">
          {!collapsed && (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                <ScanFace className="h-4 w-4" />
              </div>
              <span className="truncate text-sm font-bold tracking-tight">FRS 2.0</span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Main navigation">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                title={collapsed ? item.label : undefined}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/10 text-blue-700 dark:bg-cyan-500/15 dark:text-cyan-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800/90">
          {!collapsed && (
            <div className="mb-2 rounded-lg bg-slate-100 px-3 py-2 dark:bg-[#070D1A]">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {profile?.name || user?.displayName || user?.email || 'Authenticated User'}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{roleDisplay}</p>
            </div>
          )}
          <button
            type="button"
            onClick={logoutUser}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white p-4 shadow-xl dark:bg-[#0B1324]">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ScanFace className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
                <span className="text-sm font-bold">Face Recognition System 2.0</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium ${
                      active
                        ? 'bg-blue-600/10 text-blue-700 dark:bg-cyan-500/15 dark:text-cyan-300'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={logoutUser}
              className="mt-4 flex w-full items-center gap-3 rounded-lg border border-red-200 px-3 py-2.5 text-sm font-medium text-red-600 dark:border-red-900/40 dark:text-red-400"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign out</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/85 px-4 backdrop-blur-md sm:h-16 sm:px-6 dark:border-slate-800/90 dark:bg-[#070D1A]/85">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 lg:hidden dark:border-slate-800 dark:text-slate-200"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span>Platform</span>
                <span aria-hidden="true">/</span>
                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                  {ROUTE_TITLES[route]}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {ROLE_WEIGHT[role] >= ROLE_WEIGHT.operator && (
              <div className="relative hidden sm:block">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Search people or IDs (⌘K)"
                  className="w-56 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none md:w-64 dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-100"
                />
              </div>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifOpen((o) => !o);
                  if (!notifOpen) markAllNotificationsRead();
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Open notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-800 dark:bg-[#0D1628]">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                    <span className="text-xs font-semibold">Activity Feed</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    >
                      Close
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                      No recent alerts in this session.
                    </p>
                  ) : (
                    <div className="max-h-64 space-y-2 overflow-y-auto">
                      {notifications.map((n) => (
                        <div
                          key={n.id}
                          className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs dark:border-slate-800/80 dark:bg-[#070D1A]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800 dark:text-slate-100">
                              {n.title}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {n.timestamp}
                            </span>
                          </div>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{n.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle dark or light theme"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1380px] flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
};
