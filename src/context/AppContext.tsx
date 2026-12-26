import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  auth,
  onAuthStateChanged,
  signOut,
  type User,
} from '../services/firebase';
import {
  DEFAULT_SESSIONS,
  DEFAULT_SETTINGS,
  getSystemSettings,
  getUserProfile,
  listAttendanceSessions,
  resolveUserRole,
  writeAuditLog,
} from '../services/dataService';
import type {
  AppRoute,
  AttendanceSession,
  SystemSettings,
  ToastMessage,
  UserProfile,
  UserRole,
} from '../types';

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  timestamp: string;
  read: boolean;
  level: 'info' | 'warning' | 'error';
}

interface ConfirmOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface AppContextValue {
  user: User | null;
  authLoading: boolean;
  role: UserRole;
  profile: UserProfile | null;
  refreshProfile: () => Promise<void>;
  route: AppRoute;
  setRoute: (r: AppRoute) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  settings: SystemSettings;
  setSettingsState: (s: SystemSettings) => void;
  sessions: AttendanceSession[];
  refreshSessions: () => Promise<void>;
  toasts: ToastMessage[];
  pushToast: (t: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  notifications: NotificationItem[];
  pushNotification: (n: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>) => void;
  markAllNotificationsRead: () => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  logoutUser: () => Promise<void>;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  holdAuthTransition: boolean;
  setHoldAuthTransition: (hold: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [role, setRole] = useState<UserRole>('user');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const stored = localStorage.getItem('frs_theme');
      if (stored === 'light' || stored === 'dark') return stored;
    } catch {
      // ignore
    }
    return 'dark';
  });
  const [settings, setSettingsState] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [sessions, setSessions] = useState<AttendanceSession[]>(DEFAULT_SESSIONS);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [globalSearch, setGlobalSearch] = useState('');
  const [holdAuthTransition, setHoldAuthTransition] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    opts: ConfirmOptions;
    resolve: (ok: boolean) => void;
  } | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('frs_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (t: Omit<ToastMessage, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { ...t, id }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast],
  );

  const pushNotification = useCallback(
    (n: Omit<NotificationItem, 'id' | 'timestamp' | 'read'>) => {
      setNotifications((prev) => [
        {
          ...n,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleTimeString(),
          read: false,
        },
        ...prev.slice(0, 29),
      ]);
    },
    [],
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ opts, resolve });
    });
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) {
      setProfile(null);
      return;
    }
    try {
      const p = await getUserProfile(auth.currentUser.uid);
      setProfile(p);
    } catch {
      setProfile(null);
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    const s = await listAttendanceSessions();
    setSessions(s);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setRole('user');
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      try {
        let [resolvedRole, loadedProfile, loadedSettings, loadedSessions] = await Promise.all([
          resolveUserRole(firebaseUser),
          getUserProfile(firebaseUser.uid).catch(() => null),
          getSystemSettings().catch(() => DEFAULT_SETTINGS),
          listAttendanceSessions().catch(() => DEFAULT_SESSIONS),
        ]);
        if (!loadedProfile) {
          try {
            const { doc, setDoc, serverTimestamp, db } = await import('../services/firebase');
            let pending: Record<string, unknown> = {};
            try {
              const raw = localStorage.getItem(`frs_pending_profile_${firebaseUser.uid}`);
              if (raw) pending = JSON.parse(raw) as Record<string, unknown>;
            } catch {
              // ignore
            }
            const defaultName =
              (typeof pending.name === 'string' && pending.name) ||
              firebaseUser.displayName ||
              firebaseUser.email?.split('@')[0] ||
              'User';
            await setDoc(
              doc(db, 'users', firebaseUser.uid),
              {
                name: defaultName,
                email: firebaseUser.email || '',
                idNumber: typeof pending.idNumber === 'string' ? pending.idNumber : '',
                course: typeof pending.course === 'string' ? pending.course : '',
                department: typeof pending.department === 'string' ? pending.department : '',
                college: typeof pending.college === 'string' ? pending.college : '',
                phone: (typeof pending.phone === 'string' && pending.phone) || firebaseUser.phoneNumber || '',
                address: typeof pending.address === 'string' ? pending.address : '',
                role: 'user',
                status: 'active',
                biometricConsent: Boolean(pending.biometricConsent),
                ...(pending.biometricConsent ? { consentUpdatedAt: serverTimestamp() } : {}),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
            try {
              localStorage.removeItem(`frs_pending_profile_${firebaseUser.uid}`);
            } catch {
              // ignore
            }
            loadedProfile = await getUserProfile(firebaseUser.uid).catch(() => null);
          } catch {
            // non-fatal if unverified email
          }
        }
        setRole(resolvedRole);
        setProfile(loadedProfile);
        setSettingsState(loadedSettings);
        setSessions(loadedSessions);
        setRoute(resolvedRole === 'user' ? 'profile' : 'dashboard');
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsub();
  }, []);

  const logoutUser = useCallback(async () => {
    if (user) {
      await writeAuditLog({
        action: 'USER_LOGOUT',
        category: 'auth',
        actorUid: user.uid,
        actorEmail: user.email || user.phoneNumber || 'user',
        actorRole: role,
        details: 'User signed out of session',
        severity: 'info',
      });
    }
    await signOut(auth);
  }, [user, role]);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        role,
        profile,
        refreshProfile,
        route,
        setRoute,
        theme,
        toggleTheme,
        settings,
        setSettingsState,
        sessions,
        refreshSessions,
        toasts,
        pushToast,
        dismissToast,
        notifications,
        pushNotification,
        markAllNotificationsRead,
        confirm,
        logoutUser,
        globalSearch,
        setGlobalSearch,
        holdAuthTransition,
        setHoldAuthTransition,
      }}
    >
      {children}

      {/* Accessible Confirmation Dialog */}
      {confirmState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0D1628]">
            <h3
              id="confirm-dialog-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              {confirmState.opts.title}
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {confirmState.opts.description}
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  confirmState.resolve(false);
                  setConfirmState(null);
                }}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  confirmState.resolve(true);
                  setConfirmState(null);
                }}
                className={`rounded-lg px-4 py-2 text-sm font-semibold text-white transition ${
                  confirmState.opts.danger
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                {confirmState.opts.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      <div
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const borderClass =
            t.variant === 'success'
              ? 'border-emerald-500/40 bg-white dark:bg-[#0D1628]'
              : t.variant === 'error'
                ? 'border-red-500/40 bg-white dark:bg-[#0D1628]'
                : t.variant === 'warning'
                  ? 'border-amber-500/40 bg-white dark:bg-[#0D1628]'
                  : 'border-cyan-500/40 bg-white dark:bg-[#0D1628]';
          const badgeColor =
            t.variant === 'success'
              ? 'text-emerald-600 dark:text-emerald-400'
              : t.variant === 'error'
                ? 'text-red-600 dark:text-red-400'
                : t.variant === 'warning'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-cyan-600 dark:text-cyan-400';

          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start justify-between gap-3 rounded-xl border p-3.5 shadow-lg ${borderClass}`}
            >
              <div>
                <p className={`text-sm font-semibold ${badgeColor}`}>{t.title}</p>
                {t.description && (
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                    {t.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="rounded px-1.5 py-0.5 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label="Dismiss notification"
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
