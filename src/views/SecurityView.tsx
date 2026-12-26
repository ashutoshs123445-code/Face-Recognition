import React, { useEffect, useState, useMemo } from 'react';
import { ShieldAlert, Lock, Users, AlertTriangle } from 'lucide-react';
import { listRecognitionLogs } from '../services/dataService';
import type { RecognitionLogEntry } from '../types';

export const SecurityView: React.FC = () => {
  const [logs, setLogs] = useState<RecognitionLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    listRecognitionLogs(200)
      .then(setLogs)
      .finally(() => setLoading(false));
  }, []);

  const securityEvents = useMemo(
    () => logs.filter((l) => l.status !== 'recognized'),
    [logs],
  );

  const counts = useMemo(() => {
    let unknown = 0;
    let ambiguous = 0;
    let multiface = 0;
    let liveness = 0;
    for (const e of securityEvents) {
      if (e.status === 'rejected_unknown') unknown++;
      if (e.status === 'rejected_ambiguous') ambiguous++;
      if (e.status === 'rejected_multiface') multiface++;
      if (e.status === 'rejected_liveness') liveness++;
    }
    return { unknown, ambiguous, multiface, liveness };
  }, [securityEvents]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Security & RBAC Monitoring</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Presentation-attack rejections, multi-face violations, ambiguous rejections, and role
          permission boundaries.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Unknown Face Rejections</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{counts.unknown}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Ambiguous Margin Blocks</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{counts.ambiguous}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Multi-Face Alerts</p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {counts.multiface}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Liveness / Spoof Blocks</p>
          <p className="mt-2 font-mono text-2xl font-bold text-red-600 tabular-nums dark:text-red-400">
            {counts.liveness}
          </p>
        </div>
      </div>

      {/* RBAC Matrix */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="mb-3 flex items-center gap-2">
          <Lock className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          <h2 className="text-sm font-semibold">Role-Based Access Control Matrix</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-4 font-medium">Capability</th>
                <th className="py-2 pr-4 font-medium">User</th>
                <th className="py-2 pr-4 font-medium">Operator</th>
                <th className="py-2 pr-4 font-medium">Admin</th>
                <th className="py-2 font-medium">Super Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {[
                ['Self profile & own attendance', 'Yes', 'Yes', 'Yes', 'Yes'],
                ['Live biometric scanner & enrollment', 'No', 'Yes', 'Yes', 'Yes'],
                ['Manual attendance & corrections', 'No', 'No', 'Yes', 'Yes'],
                ['Delete biometric enrollments', 'Own only', 'No', 'Yes', 'Yes'],
                ['Security settings & audit logs', 'No', 'No', 'Yes', 'Yes'],
                ['Assign Admin / Operator roles', 'No', 'No', 'No', 'Yes'],
              ].map(([cap, u, op, ad, sa]) => (
                <tr key={cap}>
                  <td className="py-2.5 pr-4 font-medium">{cap}</td>
                  <td className="py-2.5 pr-4 text-slate-500 dark:text-slate-400">{u}</td>
                  <td className="py-2.5 pr-4 text-slate-500 dark:text-slate-400">{op}</td>
                  <td className="py-2.5 pr-4 text-slate-500 dark:text-slate-400">{ad}</td>
                  <td className="py-2.5 font-semibold text-cyan-600 dark:text-cyan-400">{sa}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security Event Feed */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="mb-3 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
          <h2 className="text-sm font-semibold">Recent Biometric Rejections & Alerts</h2>
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
        ) : securityEvents.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No rejected attempts or security alerts recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {securityEvents.slice(0, 30).map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  <span className="font-semibold uppercase text-amber-700 dark:text-amber-400">
                    {ev.status.replace('rejected_', '')}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {ev.distance !== undefined ? `Dist ${ev.distance}` : ''}
                    {ev.qualityScore !== undefined ? ` · Q:${ev.qualityScore}` : ''}
                  </span>
                </div>
                <span className="font-mono text-slate-400 tabular-nums">
                  {new Date(ev.recognizedAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
