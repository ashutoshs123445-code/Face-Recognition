import React, { useState } from 'react';
import { Save, Plus, Sliders } from 'lucide-react';
import {
  saveAttendanceSession,
  saveSystemSettings,
  writeAuditLog,
} from '../services/dataService';
import type { AttendanceSession, SystemSettings } from '../types';
import { useApp } from '../context/AppContext';

export const SettingsView: React.FC = () => {
  const { user, role, settings, setSettingsState, sessions, refreshSessions, pushToast } = useApp();
  const [form, setForm] = useState<SystemSettings>(settings);
  const [saving, setSaving] = useState(false);

  // New session state
  const [sessName, setSessName] = useState('');
  const [sessDept, setSessDept] = useState('All Departments');
  const [sessStart, setSessStart] = useState('09:00');
  const [sessLate, setSessLate] = useState('09:15');
  const [sessEnd, setSessEnd] = useState('17:00');

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await saveSystemSettings(form);
      setSettingsState(form);
      await writeAuditLog({
        action: 'SETTINGS_UPDATED',
        category: 'settings',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        details: `Threshold=${form.recognitionThreshold}, Margin=${form.ambiguityMargin}, Liveness=${form.requireLivenessChallenge}`,
        severity: 'warning',
      });
      pushToast({ title: 'Platform settings saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Check admin permissions.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !sessName.trim()) return;
    const id = sessName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const newSession: AttendanceSession = {
      id: id || `session-${Date.now()}`,
      name: sessName.trim(),
      department: sessDept.trim() || 'All Departments',
      startTime: sessStart,
      lateAfterTime: sessLate,
      endTime: sessEnd,
      allowCheckOut: true,
      active: true,
    };
    try {
      await saveAttendanceSession(newSession);
      await refreshSessions();
      await writeAuditLog({
        action: 'SESSION_CREATED',
        category: 'settings',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        targetId: newSession.id,
        targetLabel: newSession.name,
        details: `Window ${sessStart}–${sessEnd}, late after ${sessLate}`,
        severity: 'info',
      });
      setSessName('');
      pushToast({ title: 'Attendance session added', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not add session',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Platform Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Configure calibrated recognition thresholds, quality gates, liveness enforcement, and
          attendance sessions.
        </p>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]"
      >
        <div className="mb-4 flex items-center gap-2">
          <Sliders className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          <h2 className="text-sm font-semibold">Biometric Engine & Thresholds</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Max Euclidean Distance Threshold
            </label>
            <input
              type="number"
              step="0.01"
              min="0.3"
              max="0.65"
              value={form.recognitionThreshold}
              onChange={(e) => setForm({ ...form, recognitionThreshold: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Ambiguity Margin (2nd-best gap)
            </label>
            <input
              type="number"
              step="0.005"
              min="0.01"
              max="0.15"
              value={form.ambiguityMargin}
              onChange={(e) => setForm({ ...form, ambiguityMargin: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Minimum Quality Score (0–100)
            </label>
            <input
              type="number"
              min="20"
              max="95"
              value={form.minQualityScore}
              onChange={(e) => setForm({ ...form, minQualityScore: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Minimum Sharpness (Laplacian)
            </label>
            <input
              type="number"
              min="5"
              max="60"
              value={form.minSharpness}
              onChange={(e) => setForm({ ...form, minSharpness: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Stability Frames Required
            </label>
            <input
              type="number"
              min="1"
              max="5"
              value={form.stabilityFramesRequired}
              onChange={(e) => setForm({ ...form, stabilityFramesRequired: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Data Retention Policy (Days)
            </label>
            <input
              type="number"
              min="30"
              max="3650"
              value={form.retentionDays}
              onChange={(e) => setForm({ ...form, retentionDays: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Optional External FastAPI Backend URL (Cloud Run / Render)
            </label>
            <input
              type="url"
              value={form.externalFastApiUrl}
              onChange={(e) => setForm({ ...form, externalFastApiUrl: e.target.value })}
              placeholder="https://your-fastapi-service.run.app"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>

          <label className="flex items-center gap-3 self-end rounded-lg border border-slate-200 px-3 py-2.5 text-xs dark:border-slate-800">
            <input
              type="checkbox"
              checked={form.requireLivenessChallenge}
              onChange={(e) => setForm({ ...form, requireLivenessChallenge: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>Enforce challenge-response liveness check on scanner</span>
          </label>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Save className="h-3.5 w-3.5" />
            Save Configuration
          </button>
        </div>
      </form>

      {/* Attendance Sessions */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
        <h2 className="mb-3 text-sm font-semibold">Configured Attendance Sessions</h2>
        <div className="mb-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <p className="font-semibold">{s.name}</p>
                <p className="text-slate-500 dark:text-slate-400">{s.department}</p>
              </div>
              <div className="font-mono text-slate-600 tabular-nums dark:text-slate-300">
                {s.startTime} – {s.endTime} · Late after {s.lateAfterTime}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateSession} className="grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-4 sm:grid-cols-6 dark:border-slate-800">
          <input
            value={sessName}
            onChange={(e) => setSessName(e.target.value)}
            placeholder="New session name"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            type="time"
            value={sessStart}
            onChange={(e) => setSessStart(e.target.value)}
            aria-label="Start time"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            type="time"
            value={sessLate}
            onChange={(e) => setSessLate(e.target.value)}
            aria-label="Late cutoff time"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            type="time"
            value={sessEnd}
            onChange={(e) => setSessEnd(e.target.value)}
            aria-label="End time"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Session
          </button>
        </form>
      </div>
    </div>
  );
};
