import React, { useEffect, useState, useMemo } from 'react';
import {
  Users,
  CalendarCheck2,
  UserCheck,
  UserX,
  ScanFace,
  CheckCircle2,
  XCircle,
  Activity,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  getTodayDateKey,
  listAttendanceRecords,
  listEnrolledPeople,
  listRecognitionLogs,
} from '../services/dataService';
import type { AttendanceRecord, PersonRecord, RecognitionLogEntry } from '../types';
import { useApp } from '../context/AppContext';

export const DashboardView: React.FC = () => {
  const { setRoute, sessions, pushToast } = useApp();
  const [loading, setLoading] = useState(true);
  const [people, setPeople] = useState<PersonRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [logs, setLogs] = useState<RecognitionLogEntry[]>([]);
  const [selectedDate, setSelectedDate] = useState(getTodayDateKey());
  const [selectedSession, setSelectedSession] = useState<string>('all');
  const [chartRange, setChartRange] = useState<'weekly' | 'monthly'>('weekly');

  const loadData = async () => {
    setLoading(true);
    try {
      const [p, a, l] = await Promise.all([
        listEnrolledPeople(),
        listAttendanceRecords(300),
        listRecognitionLogs(200),
      ]);
      setPeople(p);
      setAttendance(a);
      setLogs(l);
    } catch (err) {
      pushToast({
        title: 'Failed to load dashboard data',
        description: err instanceof Error ? err.message : 'Check Firestore connection.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const stats = useMemo(() => {
    const activePeople = people.filter((p) => p.active !== false);
    const totalRegistered = activePeople.length;

    const dateFilteredAttendance = attendance.filter(
      (a) =>
        a.dateKey === selectedDate &&
        (selectedSession === 'all' || a.sessionId === selectedSession),
    );
    const uniquePresentIds = new Set(
      dateFilteredAttendance
        .filter((a) => a.status !== 'absent')
        .map((a) => a.personUid),
    );
    const presentCount = uniquePresentIds.size;
    const absentCount = Math.max(0, totalRegistered - presentCount);

    const dateLogs = logs.filter((l) => l.recognizedAt.slice(0, 10) === selectedDate);
    const attempts = dateLogs.length;
    const successes = dateLogs.filter((l) => l.status === 'recognized').length;
    const failures = attempts - successes;
    const successRate = attempts > 0 ? Math.round((successes / attempts) * 100) : 0;

    return {
      totalRegistered,
      todayAttendance: dateFilteredAttendance.length,
      presentCount,
      absentCount,
      attempts,
      successes,
      failures,
      successRate,
    };
  }, [people, attendance, logs, selectedDate, selectedSession]);

  const trendSeries = useMemo(() => {
    const days = chartRange === 'weekly' ? 7 : 30;
    const buckets: Array<{ label: string; dateKey: string; count: number }> = [];
    const baseDate = new Date(`${selectedDate}T12:00:00`);
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(baseDate);
      d.setDate(d.getDate() - i);
      const dk = getTodayDateKey(d);
      const count = new Set(
        attendance
          .filter(
            (a) =>
              a.dateKey === dk &&
              a.status !== 'absent' &&
              (selectedSession === 'all' || a.sessionId === selectedSession),
          )
          .map((a) => a.personUid),
      ).size;
      buckets.push({
        label: chartRange === 'weekly' ? dk.slice(5) : dk.slice(8),
        dateKey: dk,
        count,
      });
    }
    return buckets;
  }, [attendance, chartRange, selectedDate, selectedSession]);

  const maxTrend = Math.max(1, ...trendSeries.map((b) => b.count));

  const latestPeople = useMemo(() => {
    return [...people]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 6);
  }, [people]);

  const kpiCards = [
    { label: 'Registered Users', value: stats.totalRegistered, icon: Users },
    { label: "Selected Date Attendance", value: stats.todayAttendance, icon: CalendarCheck2 },
    { label: 'Present', value: stats.presentCount, icon: UserCheck },
    { label: 'Absent', value: stats.absentCount, icon: UserX },
    { label: 'Recognition Attempts', value: stats.attempts, icon: ScanFace },
    { label: 'Successful Matches', value: stats.successes, icon: CheckCircle2 },
    { label: 'Rejected Attempts', value: stats.failures, icon: XCircle },
    { label: 'Success Rate', value: `${stats.successRate}%`, icon: Activity },
  ];

  return (
    <div className="space-y-6">
      {/* Header Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Executive Dashboard</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Live attendance and biometric recognition metrics computed from Firestore records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            aria-label="Filter date"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-800 dark:bg-[#0D1628]"
          />
          <select
            value={selectedSession}
            onChange={(e) => setSelectedSession(e.target.value)}
            aria-label="Filter attendance session"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-[#0D1628]"
          >
            <option value="all">All Sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setRoute('recognize')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <ScanFace className="h-3.5 w-3.5" />
            Launch Scanner
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{card.label}</span>
                <Icon className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
              </div>
              {loading ? (
                <div className="mt-3 h-7 w-16 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              ) : (
                <p className="mt-2 font-mono text-2xl font-bold tracking-tight tabular-nums">
                  {card.value}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Charts & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Attendance Trend Chart */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#0D1628]">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">Attendance Trend</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Unique verified check-ins ending {selectedDate}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#070D1A]">
              <button
                type="button"
                onClick={() => setChartRange('weekly')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  chartRange === 'weekly'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#13203B] dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                7 Days
              </button>
              <button
                type="button"
                onClick={() => setChartRange('monthly')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  chartRange === 'monthly'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#13203B] dark:text-white'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                30 Days
              </button>
            </div>
          </div>

          {loading ? (
            <div className="h-52 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
          ) : (
            <div className="flex h-52 items-end gap-1.5 pt-4">
              {trendSeries.map((b) => {
                const pct = Math.max(4, Math.round((b.count / maxTrend) * 100));
                return (
                  <div
                    key={b.dateKey}
                    className="group flex flex-1 flex-col items-center justify-end gap-1.5"
                    title={`${b.dateKey}: ${b.count} present`}
                  >
                    <span className="font-mono text-[10px] text-slate-400 opacity-0 transition group-hover:opacity-100 tabular-nums">
                      {b.count}
                    </span>
                    <div
                      className="w-full rounded-t bg-blue-600/80 transition-all group-hover:bg-cyan-500 dark:bg-cyan-500/70 dark:group-hover:bg-cyan-400"
                      style={{ height: `${pct}%` }}
                    />
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                      {chartRange === 'weekly' || Number(b.label) % 5 === 0 ? b.label : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Recent Activity */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-[#0D1628]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Recent Activity</h2>
            <button
              type="button"
              onClick={() => setRoute('attendance')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-cyan-400"
            >
              View all
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-11 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
              ))}
            </div>
          ) : attendance.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No attendance records yet
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Run the live biometric scanner to record the first check-in.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {attendance.slice(0, 6).map((rec) => (
                <div key={rec.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{rec.name}</p>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {rec.idNumber || 'No ID'} · {rec.sessionName}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`text-xs font-semibold ${
                        rec.status === 'late'
                          ? 'text-amber-600 dark:text-amber-400'
                          : rec.status === 'absent'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {rec.status.toUpperCase()}
                    </span>
                    <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {new Date(rec.checkInAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Latest Registered Users */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Latest Enrolled Users</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Most recent biometric templates registered in Firestore.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('register')}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Enroll New Person
          </button>
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/60" />
        ) : latestPeople.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No registered biometric profiles found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Name</th>
                  <th className="py-2.5 pr-4 font-medium">ID Number</th>
                  <th className="py-2.5 pr-4 font-medium">Department / Course</th>
                  <th className="py-2.5 pr-4 font-medium">Organization</th>
                  <th className="py-2.5 font-medium text-right">Samples</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {latestPeople.map((p) => {
                  const count = p.descriptors
                    ? Array.isArray(p.descriptors)
                      ? p.descriptors.length
                      : Object.keys(p.descriptors).length
                    : p.descriptor
                      ? 1
                      : 0;
                  return (
                    <tr key={p.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-4 font-medium">{p.name}</td>
                      <td className="py-2.5 pr-4 font-mono tabular-nums">{p.idNumber || '—'}</td>
                      <td className="py-2.5 pr-4">{p.course || '—'}</td>
                      <td className="py-2.5 pr-4">{p.college || '—'}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{count}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
