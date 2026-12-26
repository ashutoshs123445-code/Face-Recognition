import React, { useEffect, useState, useMemo } from 'react';
import { ShieldAlert, Lock, AlertTriangle } from 'lucide-react';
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

  const statusLabel = (status: string) => {
    if (status === 'rejected_unknown') return 'Unrecognized Face';
    if (status === 'rejected_ambiguous') return 'Close Match Skipped';
    if (status === 'rejected_multiface') return 'Multiple Faces';
    if (status === 'rejected_liveness') return 'Blink / Turn Incomplete';
    return status.replace('rejected_', '');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Safety & Access</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          See skipped camera scans and who has permission to use each feature.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Unrecognized Faces</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{counts.unknown}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Close Matches Skipped</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{counts.ambiguous}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Multiple Faces Seen</p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {counts.multiface}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Failed Liveness Checks</p>
          <p className="mt-2 font-mono text-2xl font-bold text-red-600 tabular-nums dark:text-red-400">
            {counts.liveness}
          </p>
        </div>
      </div>

      {/* Role Permissions */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="mb-3 flex items-center gap-2">
          <Lock className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          <h2 className="text-sm font-semibold">Who Can Do What</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-3 pr-4 font-medium">Permission</th>
                <th className="py-3 pr-4 font-medium">Member</th>
                <th className="py-3 pr-4 font-medium">Operator</th>
                <th className="py-3 pr-4 font-medium">Admin</th>
                <th className="py-3 font-medium">Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {[
                ['View own profile & attendance', 'Yes', 'Yes', 'Yes', 'Yes'],
                ['Scan attendance & add members', 'No', 'Yes', 'Yes', 'Yes'],
                ['Mark manual attendance & edits', 'No', 'No', 'Yes', 'Yes'],
                ['Remove saved face data', 'Own only', 'No', 'Yes', 'Yes'],
                ['Change settings & view activity log', 'No', 'No', 'Yes', 'Yes'],
                ['Assign Admin / Operator access', 'No', 'No', 'No', 'Yes'],
              ].map(([cap, u, op, ad, sa]) => (
                <tr key={cap}>
                  <td className="py-3 pr-4 font-medium">{cap}</td>
                  <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">{u}</td>
                  <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">{op}</td>
                  <td className="py-3 pr-4 text-slate-500 dark:text-slate-400">{ad}</td>
                  <td className="py-3 font-semibold text-cyan-600 dark:text-cyan-400">{sa}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Security Event Feed */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="mb-3 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-500" />
          <h2 className="text-sm font-semibold">Recent Skipped Scans</h2>
        </div>

        {loading ? (
          <div className="h-24 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
        ) : securityEvents.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No skipped scans recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {securityEvents.slice(0, 30).map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    {statusLabel(ev.status)}
                  </span>
                  {ev.qualityScore !== undefined && (
                    <span className="text-slate-500 dark:text-slate-400">
                      · Photo score {ev.qualityScore}%
                    </span>
                  )}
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
