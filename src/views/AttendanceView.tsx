import React, { useEffect, useState, useMemo } from 'react';
import {
  Download,
  FileSpreadsheet,
  Plus,
  Edit3,
  RefreshCw,
} from 'lucide-react';
import {
  correctAttendanceRecord,
  getTodayDateKey,
  listAttendanceRecords,
  listEnrolledPeople,
  recordAttendanceWithIdempotency,
  writeAuditLog,
} from '../services/dataService';
import { downloadCsvReport, downloadPdfReport } from '../services/exportService';
import type { AttendanceRecord, AttendanceStatus, PersonRecord } from '../types';
import { useApp } from '../context/AppContext';

export const AttendanceView: React.FC = () => {
  const { user, role, sessions, globalSearch, pushToast } = useApp();
  const [loading, setLoading] = useState(true);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [people, setPeople] = useState<PersonRecord[]>([]);

  const [viewMode, setViewMode] = useState<'daily' | 'monthly' | 'absent'>('daily');
  const [dateFilter, setDateFilter] = useState(getTodayDateKey());
  const [monthFilter, setMonthFilter] = useState(getTodayDateKey().slice(0, 7));
  const [sessionFilter, setSessionFilter] = useState('all');

  const [manualOpen, setManualOpen] = useState(false);
  const [manualPersonUid, setManualPersonUid] = useState('');
  const [manualSessionId, setManualSessionId] = useState(sessions[0]?.id || 'morning-check-in');
  const [manualStatus, setManualStatus] = useState<AttendanceStatus>('present');
  const [manualReason, setManualReason] = useState('');

  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<AttendanceStatus>('present');
  const [correctionReason, setCorrectionReason] = useState('');

  const canCorrect = role === 'super_admin' || role === 'admin';

  const loadAll = async () => {
    setLoading(true);
    try {
      const [att, ppl] = await Promise.all([
        listAttendanceRecords(400),
        listEnrolledPeople(),
      ]);
      setRecords(att);
      setPeople(ppl);
      if (ppl.length > 0 && !manualPersonUid) {
        setManualPersonUid(ppl[0].uid);
      }
    } catch (err) {
      pushToast({
        title: 'Could not load attendance',
        description: err instanceof Error ? err.message : 'Please try refreshing the page.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const filteredRecords = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return records.filter((r) => {
      if (viewMode === 'daily' && r.dateKey !== dateFilter) return false;
      if (viewMode === 'monthly' && !r.dateKey.startsWith(monthFilter)) return false;
      if (sessionFilter !== 'all' && r.sessionId !== sessionFilter) return false;
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.idNumber.toLowerCase().includes(q) &&
        !(r.department || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [records, viewMode, dateFilter, monthFilter, sessionFilter, globalSearch]);

  const absentPeople = useMemo(() => {
    const presentIds = new Set(
      records
        .filter(
          (r) =>
            r.dateKey === dateFilter &&
            r.status !== 'absent' &&
            (sessionFilter === 'all' || r.sessionId === sessionFilter),
        )
        .map((r) => r.personUid),
    );
    const q = globalSearch.trim().toLowerCase();
    return people.filter((p) => {
      if (p.active === false) return false;
      if (presentIds.has(p.uid)) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.idNumber.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [people, records, dateFilter, sessionFilter, globalSearch]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !canCorrect) return;
    const person = people.find((p) => p.uid === manualPersonUid);
    const session = sessions.find((s) => s.id === manualSessionId) || sessions[0];
    if (!person || !manualReason.trim()) {
      pushToast({
        title: 'Add a short note',
        description: 'Pick a member and write why you are marking this manually.',
        variant: 'warning',
      });
      return;
    }

    try {
      await recordAttendanceWithIdempotency({
        person,
        session,
        action: 'check_in',
        livenessVerified: false,
        actorUid: user.uid,
        source: 'manual',
        overrideStatus: manualStatus,
        correctionReason: manualReason.trim(),
      });
      await writeAuditLog({
        action: 'MANUAL_ATTENDANCE_RECORDED',
        category: 'attendance',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        targetId: person.uid,
        targetLabel: `${person.name} (${person.idNumber})`,
        details: `Manual ${manualStatus} in ${session.name}. Note: ${manualReason.trim()}`,
        severity: 'warning',
      });
      setManualOpen(false);
      setManualReason('');
      await loadAll();
      pushToast({ title: 'Attendance saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not save attendance',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleCorrectionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !editingRecord || !canCorrect) return;
    if (!correctionReason.trim()) {
      pushToast({ title: 'Please write a short reason for changing this record', variant: 'warning' });
      return;
    }
    try {
      await correctAttendanceRecord(
        editingRecord.id,
        correctionStatus,
        correctionReason.trim(),
        user.uid,
      );
      await writeAuditLog({
        action: 'ATTENDANCE_CORRECTED',
        category: 'attendance',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        targetId: editingRecord.id,
        targetLabel: editingRecord.name,
        details: `Changed status from ${editingRecord.status} to ${correctionStatus}. Note: ${correctionReason.trim()}`,
        severity: 'warning',
      });
      setEditingRecord(null);
      setCorrectionReason('');
      await loadAll();
      pushToast({ title: 'Attendance updated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not update record',
        description: err instanceof Error ? err.message : 'Check your admin access.',
        variant: 'error',
      });
    }
  };

  const handleCsvExport = () => {
    if (viewMode === 'absent') {
      downloadCsvReport(
        `absent-report-${dateFilter}.csv`,
        ['Name', 'ID Number', 'Department', 'Organization', 'Date', 'Status'],
        absentPeople.map((p) => [p.name, p.idNumber, p.course, p.college, dateFilter, 'ABSENT']),
      );
      return;
    }
    downloadCsvReport(
      `attendance-${viewMode}-${viewMode === 'daily' ? dateFilter : monthFilter}.csv`,
      ['Date', 'Name', 'ID Number', 'Department', 'Session', 'Status', 'Check-In', 'Check-Out', 'Method'],
      filteredRecords.map((r) => [
        r.dateKey,
        r.name,
        r.idNumber,
        r.department || '',
        r.sessionName,
        r.status,
        new Date(r.checkInAt).toLocaleString(),
        r.checkOutAt ? new Date(r.checkOutAt).toLocaleString() : '',
        r.source,
      ]),
    );
  };

  const handlePdfExport = () => {
    if (viewMode === 'absent') {
      downloadPdfReport({
        filename: `absent-report-${dateFilter}.pdf`,
        title: 'PARAKH — Absent Report',
        subtitle: `Date: ${dateFilter} · Total Absent: ${absentPeople.length}`,
        headers: ['Name', 'ID Number', 'Department', 'Organization', 'Status'],
        rows: absentPeople.map((p) => [p.name, p.idNumber, p.course || '—', p.college || '—', 'ABSENT']),
      });
      return;
    }
    downloadPdfReport({
      filename: `attendance-${viewMode}-${viewMode === 'daily' ? dateFilter : monthFilter}.pdf`,
      title: 'PARAKH — Attendance Report',
      subtitle: `Period: ${viewMode === 'daily' ? dateFilter : monthFilter} · Total: ${filteredRecords.length}`,
      headers: ['Date', 'Name', 'ID', 'Session', 'Status', 'Check-In', 'Method'],
      rows: filteredRecords.map((r) => [
        r.dateKey,
        r.name,
        r.idNumber || '—',
        r.sessionName,
        r.status.toUpperCase(),
        new Date(r.checkInAt).toLocaleTimeString(),
        r.source,
      ]),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Attendance</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            View daily check-ins, monthly records, absent members, and manual updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCsvExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={handlePdfExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </button>
          {canCorrect && (
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Mark Manually
            </button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#070D1A]">
          {(['daily', 'monthly', 'absent'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                viewMode === m
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-[#13203B] dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {m === 'daily' ? 'Daily' : m === 'monthly' ? 'Monthly' : 'Absent'}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {viewMode === 'monthly' ? (
            <input
              type="month"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070D1A]"
            />
          ) : (
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070D1A]"
            />
          )}

          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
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
            onClick={loadAll}
            className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Refresh attendance"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1628]">
        {loading ? (
          <div className="space-y-2.5 p-5">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
            ))}
          </div>
        ) : viewMode === 'absent' ? (
          absentPeople.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Everyone on the active list has attendance marked for {dateFilter}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="px-5 py-3.5 font-medium">Name</th>
                    <th className="px-5 py-3.5 font-medium">ID Number</th>
                    <th className="px-5 py-3.5 font-medium">Department</th>
                    <th className="px-5 py-3.5 font-medium">Organization</th>
                    <th className="px-5 py-3.5 text-right font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {absentPeople.map((p) => (
                    <tr key={p.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5 font-medium">{p.name}</td>
                      <td className="px-5 py-3.5 font-mono tabular-nums">{p.idNumber || '—'}</td>
                      <td className="px-5 py-3.5">{p.course || '—'}</td>
                      <td className="px-5 py-3.5">{p.college || '—'}</td>
                      <td className="px-5 py-3.5 text-right font-semibold text-red-600 dark:text-red-400">
                        ABSENT
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredRecords.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No attendance found for this date or filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3.5 font-medium">Date</th>
                  <th className="px-5 py-3.5 font-medium">Member</th>
                  <th className="px-5 py-3.5 font-medium">ID</th>
                  <th className="px-5 py-3.5 font-medium">Session</th>
                  <th className="px-5 py-3.5 font-medium">Check-In</th>
                  <th className="px-5 py-3.5 font-medium">Check-Out</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 font-medium">Method</th>
                  {canCorrect && <th className="px-5 py-3.5 text-right font-medium">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5 font-mono tabular-nums">{r.dateKey}</td>
                    <td className="px-5 py-3.5 font-medium">{r.name}</td>
                    <td className="px-5 py-3.5 font-mono tabular-nums">{r.idNumber || '—'}</td>
                    <td className="px-5 py-3.5">{r.sessionName}</td>
                    <td className="px-5 py-3.5 font-mono tabular-nums">
                      {new Date(r.checkInAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-5 py-3.5 font-mono tabular-nums">
                      {r.checkOutAt
                        ? new Date(r.checkOutAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`font-semibold uppercase ${
                          r.status === 'late'
                            ? 'text-amber-600 dark:text-amber-400'
                            : r.status === 'absent'
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {r.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 capitalize text-slate-500 dark:text-slate-400">
                      {r.source === 'biometric' ? 'Face Scan' : r.source}
                    </td>
                    {canCorrect && (
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingRecord(r);
                            setCorrectionStatus(r.status);
                            setCorrectionReason(r.correctionReason || '');
                          }}
                          className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-cyan-400 dark:hover:bg-slate-800"
                        >
                          <Edit3 className="h-3 w-3" />
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manual Entry Modal */}
      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleManualSubmit}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0D1628]"
          >
            <h3 className="text-lg font-semibold">Mark Attendance Manually</h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Use this if someone could not scan their face at the camera.
            </p>
            <div className="mt-4 space-y-3">
              {people.length === 0 ? (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  No members added yet. Add a member first before marking manual attendance.
                </p>
              ) : (
                <select
                  value={manualPersonUid}
                  onChange={(e) => setManualPersonUid(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
                >
                  {people.map((p) => (
                    <option key={p.uid} value={p.uid}>
                      {p.name} ({p.idNumber})
                    </option>
                  ))}
                </select>
              )}
              <select
                value={manualSessionId}
                onChange={(e) => setManualSessionId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <select
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
              >
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="excused">Excused</option>
                <option value="absent">Absent</option>
              </select>
              <textarea
                value={manualReason}
                onChange={(e) => setManualReason(e.target.value)}
                rows={3}
                placeholder="Reason (e.g. Camera was busy or lighting issue) *"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={people.length === 0}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-40"
              >
                Save Attendance
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Correction Modal */}
      {editingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCorrectionSubmit}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0D1628]"
          >
            <h3 className="text-lg font-semibold">Edit Attendance — {editingRecord.name}</h3>
            <p className="mt-1 font-mono text-xs text-slate-500 dark:text-slate-400">
              {editingRecord.dateKey} · {editingRecord.sessionName}
            </p>
            <div className="mt-4 space-y-3">
              <select
                value={correctionStatus}
                onChange={(e) => setCorrectionStatus(e.target.value as AttendanceStatus)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
              >
                <option value="present">Present</option>
                <option value="late">Late</option>
                <option value="excused">Excused</option>
                <option value="absent">Absent</option>
                <option value="checked_out">Checked Out</option>
              </select>
              <textarea
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                rows={3}
                placeholder="Reason for change *"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
