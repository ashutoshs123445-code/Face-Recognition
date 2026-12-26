import React, { useEffect, useState } from 'react';
import { Save, Plus, Sliders, RotateCcw, Wifi, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  saveAttendanceSession,
  saveSystemSettings,
  writeAuditLog,
} from '../services/dataService';
import { getApiBaseUrl } from '../services/apiClient';
import type { AttendanceSession, SystemSettings } from '../types';
import { useApp } from '../context/AppContext';

export const SettingsView: React.FC = () => {
  const { user, role, settings, setSettingsState, sessions, refreshSessions, pushToast } = useApp();
  const [form, setForm] = useState<SystemSettings>(settings);
  const [saving, setSaving] = useState(false);

  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{ ok: boolean; text: string } | null>(null);

  // New session state
  const [sessName, setSessName] = useState('');
  const [sessDept, setSessDept] = useState('All Departments');
  const [sessStart, setSessStart] = useState('09:00');
  const [sessLate, setSessLate] = useState('09:15');
  const [sessEnd, setSessEnd] = useState('17:00');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      const cleanedForm: SystemSettings = {
        ...form,
        externalFastApiUrl: (form.externalFastApiUrl || '').trim().replace(/\/+$/, ''),
      };
      await saveSystemSettings(cleanedForm);
      setForm(cleanedForm);
      setSettingsState(cleanedForm);
      await writeAuditLog({
        action: 'SETTINGS_UPDATED',
        category: 'settings',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        details: `Threshold=${cleanedForm.recognitionThreshold}, Liveness=${cleanedForm.requireLivenessChallenge}`,
        severity: 'warning',
      });
      pushToast({ title: 'Settings saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not save settings',
        description: err instanceof Error ? err.message : 'Check your admin access.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!user) return;
    setSaving(true);
    try {
      await saveSystemSettings(DEFAULT_SETTINGS);
      setForm(DEFAULT_SETTINGS);
      setSettingsState(DEFAULT_SETTINGS);
      setConnResult(null);
      pushToast({
        title: 'Easy defaults restored',
        description: 'Camera scan sensitivity and built-in server mode are now active.',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Could not reset settings',
        description: err instanceof Error ? err.message : 'Check your admin access.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTestingConn(true);
    setConnResult(null);
    const custom = (form.externalFastApiUrl || '').trim().replace(/\/+$/, '');
    const defaultBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
    const targetBase = custom || getApiBaseUrl() || defaultBase;
    const url = `${targetBase}/api/v1/health`;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 12000);
    try {
      const resp = await fetch(url, { signal: controller.signal });
      if (!resp.ok) {
        throw new Error(`Server returned status ${resp.status}`);
      }
      const data = (await resp.json()) as { status?: string; runtime?: string };
      setConnResult({
        ok: true,
        text: custom
          ? `Connected to custom server (${data.status || 'ok'}).`
          : `Connected to built-in PARAKH server (${data.status || 'ok'}).`,
      });
    } catch (err) {
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? 'Timed out while waiting for the server.'
          : err instanceof Error
            ? err.message
            : 'Server did not reply.';
      setConnResult({
        ok: false,
        text: custom
          ? `Custom server unreachable (${message}). Leave the Custom Server URL blank to use the built-in server automatically.`
          : `Built-in server check: ${message}. Note: Face matching & attendance still save straight to your database even while the backend is waking up.`,
      });
    } finally {
      window.clearTimeout(timer);
      setTestingConn(false);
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
        details: `Time ${sessStart}–${sessEnd}, late after ${sessLate}`,
        severity: 'info',
      });
      setSessName('');
      pushToast({ title: 'Session added', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not add session',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Adjust how the face camera scans attendance and manage your daily session timings.
        </p>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1628]"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <h2 className="text-sm font-semibold">Camera & Match Settings</h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset to Easy Defaults
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Face Match Strictness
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
            <p className="mt-1 text-[11px] text-slate-400">
              0.50 works best for most cameras (higher = easier match).
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Lookalike Safety Gap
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
            <p className="mt-1 text-[11px] text-slate-400">
              Avoids mixing up two members who look similar. Default 0.04.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Minimum Photo Score (0–100)
            </label>
            <input
              type="number"
              min="20"
              max="95"
              value={form.minQualityScore}
              onChange={(e) => setForm({ ...form, minQualityScore: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Default 45 works smoothly in normal room lighting.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Minimum Focus / Clarity
            </label>
            <input
              type="number"
              min="5"
              max="60"
              value={form.minSharpness}
              onChange={(e) => setForm({ ...form, minSharpness: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Default 10 works for laptop and phone cameras.
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Quick Checks Before Marking
            </label>
            <input
              type="number"
              min="1"
              max="5"
              value={form.stabilityFramesRequired}
              onChange={(e) => setForm({ ...form, stabilityFramesRequired: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              How many quick confirmations before saving (default 2).
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Keep Records (Days)
            </label>
            <input
              type="number"
              min="30"
              max="3650"
              value={form.retentionDays}
              onChange={(e) => setForm({ ...form, retentionDays: Number(e.target.value) })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Number of days to keep attendance logs.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2 dark:border-slate-800">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
              Optional Custom Server URL (leave blank to use built-in server)
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={form.externalFastApiUrl}
                onChange={(e) => setForm({ ...form, externalFastApiUrl: e.target.value })}
                placeholder="Leave blank (recommended)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#070D1A]"
              />
              <button
                type="button"
                disabled={testingConn}
                onClick={handleTestConnection}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Wifi className="h-3.5 w-3.5" />
                {testingConn ? 'Testing...' : 'Test'}
              </button>
            </div>
            {connResult && (
              <p
                className={`mt-2 flex items-start gap-1.5 text-xs ${
                  connResult.ok
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {connResult.ok ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                )}
                <span>{connResult.text}</span>
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center gap-3 self-start rounded-lg border border-slate-200 px-3.5 py-3 text-xs sm:mt-5 dark:border-slate-800">
            <input
              type="checkbox"
              checked={form.requireLivenessChallenge}
              onChange={(e) => setForm({ ...form, requireLivenessChallenge: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <span>Ask member to blink & turn their head before marking attendance</span>
          </label>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Attendance Sessions */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1628]">
        <h2 className="mb-3 text-sm font-semibold">Attendance Sessions</h2>
        <div className="mb-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
          {sessions.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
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

        <form onSubmit={handleCreateSession} className="grid grid-cols-1 gap-3 border-t border-slate-200 pt-4 sm:grid-cols-6 dark:border-slate-800">
          <input
            value={sessName}
            onChange={(e) => setSessName(e.target.value)}
            placeholder="Session name (e.g. Evening Shift)"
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
            aria-label="Late after time"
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
