import React, { useEffect, useState, useMemo } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  getTodayDateKey,
  listAttendanceRecords,
  listEnrolledPeople,
  listRecognitionLogs,
} from '../services/dataService';
import { downloadCsvReport, downloadPdfReport } from '../services/exportService';
import type { AttendanceRecord, PersonRecord, RecognitionLogEntry } from '../types';

export const AnalyticsView: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [people, setPeople] = useState<PersonRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [logs, setLogs] = useState<RecognitionLogEntry[]>([]);

  const today = getTodayDateKey();
  const weekAgoDate = new Date();
  weekAgoDate.setDate(weekAgoDate.getDate() - 13);
  const [startDate, setStartDate] = useState(getTodayDateKey(weekAgoDate));
  const [endDate, setEndDate] = useState(today);

  useEffect(() => {
    Promise.all([
      listEnrolledPeople(),
      listAttendanceRecords(500),
      listRecognitionLogs(500),
    ])
      .then(([p, a, l]) => {
        setPeople(p);
        setAttendance(a);
        setLogs(l);
      })
      .finally(() => setLoading(false));
  }, []);

  const rangeAttendance = useMemo(
    () => attendance.filter((a) => a.dateKey >= startDate && a.dateKey <= endDate),
    [attendance, startDate, endDate],
  );

  const rangeLogs = useMemo(
    () =>
      logs.filter((l) => {
        const dk = l.recognizedAt.slice(0, 10);
        return dk >= startDate && dk <= endDate;
      }),
    [logs, startDate, endDate],
  );

  const dailyBuckets = useMemo(() => {
    const map = new Map<string, { present: number; late: number }>();
    for (const r of rangeAttendance) {
      const cur = map.get(r.dateKey) || { present: 0, late: 0 };
      if (r.status === 'late') cur.late += 1;
      else if (r.status !== 'absent') cur.present += 1;
      map.set(r.dateKey, cur);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dateKey, counts]) => ({ dateKey, ...counts }));
  }, [rangeAttendance]);

  const deptBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rangeAttendance) {
      const dept = r.department?.trim() || 'General';
      map.set(dept, (map.get(dept) || 0) + 1);
    }
    return Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
  }, [rangeAttendance]);

  const peakHours = useMemo(() => {
    const hours = new Array(24).fill(0) as number[];
    for (const r of rangeAttendance) {
      const h = new Date(r.checkInAt).getHours();
      if (h >= 0 && h < 24) hours[h] += 1;
    }
    return hours
      .map((count, hour) => ({ hour, label: `${String(hour).padStart(2, '0')}:00`, count }))
      .filter((x) => x.hour >= 6 && x.hour <= 21);
  }, [rangeAttendance]);

  const recognitionStats = useMemo(() => {
    const total = rangeLogs.length;
    const ok = rangeLogs.filter((l) => l.status === 'recognized').length;
    const rejected = total - ok;
    const rate = total > 0 ? Math.round((ok / total) * 100) : 0;
    return { total, ok, rejected, rate };
  }, [rangeLogs]);

  const enrollmentCoverage = useMemo(() => {
    const total = people.length;
    const multiAngle = people.filter((p) => {
      const c = p.descriptors
        ? Array.isArray(p.descriptors)
          ? p.descriptors.length
          : Object.keys(p.descriptors).length
        : p.descriptor
          ? 1
          : 0;
      return c >= 3;
    }).length;
    return { total, multiAngle, singleOrLegacy: total - multiAngle };
  }, [people]);

  const maxDaily = Math.max(1, ...dailyBuckets.map((b) => b.present + b.late));
  const maxPeak = Math.max(1, ...peakHours.map((p) => p.count));
  const maxDept = Math.max(1, ...deptBreakdown.map((d) => d[1]));

  const exportCsv = () => {
    downloadCsvReport(
      `analytics-${startDate}-to-${endDate}.csv`,
      ['Date', 'Present Count', 'Late Count', 'Total'],
      dailyBuckets.map((b) => [b.dateKey, b.present, b.late, b.present + b.late]),
    );
  };

  const exportPdf = () => {
    downloadPdfReport({
      filename: `analytics-${startDate}-to-${endDate}.pdf`,
      title: 'Face Recognition System 2.0 — Analytics Summary',
      subtitle: `Range: ${startDate} to ${endDate} · Recognition Success Rate: ${recognitionStats.rate}%`,
      headers: ['Date', 'Present', 'Late', 'Total Attendance'],
      rows: dailyBuckets.map((b) => [b.dateKey, b.present, b.late, b.present + b.late]),
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Analytics & Reporting</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Attendance trends, recognition success rates, department distribution, and peak arrival hours.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-800 dark:bg-[#0D1628]"
          />
          <span className="text-xs text-slate-400">to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-800 dark:bg-[#0D1628]"
          />
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-[#0D1628]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={exportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Range Attendance</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{rangeAttendance.length}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Recognition Success Rate</p>
          <p className="mt-2 font-mono text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
            {recognitionStats.rate}%
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">Rejected Attempts</p>
          <p className="mt-2 font-mono text-2xl font-bold text-amber-600 tabular-nums dark:text-amber-400">
            {recognitionStats.rejected}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
          <p className="text-xs text-slate-500 dark:text-slate-400">3-Angle Enrolled</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums">
            {enrollmentCoverage.multiAngle} / {enrollmentCoverage.total}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Daily Attendance Stacked Bar */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7 dark:border-slate-800 dark:bg-[#0D1628]">
          <h2 className="text-sm font-semibold">Daily Attendance & Late Arrivals</h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
            Blue: on-time check-ins · Amber: late arrivals
          </p>
          {loading ? (
            <div className="h-48 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
          ) : dailyBuckets.length === 0 ? (
            <p className="py-16 text-center text-xs text-slate-400">
              No attendance records in this date range.
            </p>
          ) : (
            <div className="flex h-48 items-end gap-2">
              {dailyBuckets.map((b) => {
                const totalH = Math.max(6, Math.round(((b.present + b.late) / maxDaily) * 100));
                const lateRatio = b.present + b.late > 0 ? Math.round((b.late / (b.present + b.late)) * 100) : 0;
                return (
                  <div
                    key={b.dateKey}
                    className="flex flex-1 flex-col items-center justify-end gap-1"
                    title={`${b.dateKey}: ${b.present} present, ${b.late} late`}
                  >
                    <div
                      className="flex w-full flex-col justify-end overflow-hidden rounded-t bg-blue-600/80 dark:bg-cyan-500/80"
                      style={{ height: `${totalH}%` }}
                    >
                      {lateRatio > 0 && (
                        <div className="w-full bg-amber-500" style={{ height: `${lateRatio}%` }} />
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {b.dateKey.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Department Breakdown */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-[#0D1628]">
          <h2 className="mb-4 text-sm font-semibold">Department / Course Attendance</h2>
          {deptBreakdown.length === 0 ? (
            <p className="py-16 text-center text-xs text-slate-400">
              No department attendance data available.
            </p>
          ) : (
            <div className="space-y-3">
              {deptBreakdown.map(([dept, count]) => (
                <div key={dept}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="truncate font-medium">{dept}</span>
                    <span className="font-mono text-slate-500 tabular-nums">{count}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-blue-600 dark:bg-cyan-500"
                      style={{ width: `${Math.round((count / maxDept) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Peak Arrival Hours */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
        <h2 className="mb-1 text-sm font-semibold">Peak Attendance Periods (06:00 – 21:00)</h2>
        <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
          Hourly distribution of biometric and manual check-ins.
        </p>
        <div className="flex h-36 items-end gap-1.5">
          {peakHours.map((h) => (
            <div
              key={h.hour}
              className="flex flex-1 flex-col items-center justify-end gap-1"
              title={`${h.label}: ${h.count} check-ins`}
            >
              <div
                className="w-full rounded-t bg-cyan-500/75"
                style={{ height: `${Math.max(4, Math.round((h.count / maxPeak) * 100))}%` }}
              />
              <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                {h.hour}h
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
