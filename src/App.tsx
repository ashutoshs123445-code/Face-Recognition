import React from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { AuthViews } from './components/AuthViews';
import { AppShell } from './components/AppShell';
import { DashboardView } from './views/DashboardView';
import { EnrollmentView } from './views/EnrollmentView';
import { ScannerView } from './views/ScannerView';
import { AttendanceView } from './views/AttendanceView';
import { UsersView } from './views/UsersView';
import { ProfileView } from './views/ProfileView';
import { AnalyticsView } from './views/AnalyticsView';
import { SettingsView } from './views/SettingsView';
import { SecurityView } from './views/SecurityView';
import { AuditView } from './views/AuditView';

const WorkspaceRouter: React.FC = () => {
  const { user, authLoading, role, route, holdAuthTransition } = useApp();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-[#070D1A]">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Initializing biometric session...
          </p>
        </div>
      </div>
    );
  }

  if (!user || holdAuthTransition) {
    return <AuthViews />;
  }

  const renderView = () => {
    if (role === 'user') {
      return <ProfileView />;
    }

    switch (route) {
      case 'dashboard':
        return <DashboardView />;
      case 'register':
        return <EnrollmentView />;
      case 'recognize':
        return <ScannerView />;
      case 'attendance':
        return <AttendanceView />;
      case 'users':
        return <UsersView />;
      case 'analytics':
        return <AnalyticsView />;
      case 'settings':
        return role === 'admin' || role === 'super_admin' ? <SettingsView /> : <DashboardView />;
      case 'security':
        return role === 'admin' || role === 'super_admin' ? <SecurityView /> : <DashboardView />;
      case 'audit':
        return role === 'admin' || role === 'super_admin' ? <AuditView /> : <DashboardView />;
      case 'profile':
      default:
        return <ProfileView />;
    }
  };

  return <AppShell>{renderView()}</AppShell>;
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-[#070D1A]">
          <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-white p-6 shadow-lg dark:bg-[#0D1628]">
            <h2 className="text-lg font-bold text-red-600 dark:text-red-400">
              Application Recovery
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <AppProvider>
        <WorkspaceRouter />
      </AppProvider>
    </AppErrorBoundary>
  );
}
