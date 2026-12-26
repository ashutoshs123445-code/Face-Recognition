import React, { useEffect, useState, useMemo } from 'react';
import { FileSpreadsheet, RefreshCw } from 'lucide-react';
import { listAuditLogs } from '../services/dataService';
import { downloadCsvReport } from '../services/exportService';
import type { AuditLogEntry } from '../types';

export const AuditView: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string>('all');
  const [search, setSearch] = useState('');

  const loadLogs = async () => {
    setLoading(true);
    try {
      const items = await listAuditLogs(200);
      setLogs(items);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (category !== 'all' && l.category !== category) return false;
      if (
        q &&
        !l.action.toLowerCase().includes(q) &&
        !l.actorEmail.toLowerCase().includes(q) &&
        !l.details.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, category, search]);

  const exportCsv = () => {
    downloadCsvReport(
      'activity-log.csv',
      ['Time', 'Type', 'Event', 'Done By', 'Role', 'Target', 'Details', 'Level'],
      filtered.map((l) => [
        l.timestamp,
        l.category,
        l.action,
        l.actorEmail,
        l.actorRole,
        l.targetLabel || l.targetId || '',
        l.details,
        l.severity,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Activity Log</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            History of added members, manual attendance edits, and settings updates.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadLogs}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium dark:border-slate-800 dark:bg-[#0D1628]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium dark:border-slate-800 dark:bg-[#0D1628]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Download CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search event, email, or details..."
          className="min-w-[220px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
        >
          <option value="all">All Activity</option>
          <option value="enrollment">Members</option>
          <option value="attendance">Attendance</option>
          <option value="user_management">Access & Status</option>
          <option value="security">Safety Alerts</option>
          <option value="settings">Settings</option>
          <option value="auth">Sign In / Out</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1628]">
        {loading ? (
          <div className="space-y-2.5 p-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No activity recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3.5 font-medium">Time</th>
                  <th className="px-5 py-3.5 font-medium">Event</th>
                  <th className="px-5 py-3.5 font-medium">Done By</th>
                  <th className="px-5 py-3.5 font-medium">Details</th>
                  <th className="px-5 py-3.5 text-right font-medium">Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {new Date(l.timestamp).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 font-mono font-semibold">
                      {l.action.replace(/_/g, ' ')}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium">{l.actorEmail || l.actorUid}</p>
                      <p className="text-[11px] capitalize text-slate-400">{l.actorRole.replace('_', ' ')}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">{l.details}</td>
                    <td className="px-5 py-3.5 text-right">
                      <span
                        className={`font-semibold uppercase ${
                          l.severity === 'critical'
                            ? 'text-red-600 dark:text-red-400'
                            : l.severity === 'warning'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {l.severity}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
