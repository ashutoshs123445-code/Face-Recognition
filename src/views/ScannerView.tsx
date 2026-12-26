import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  LayoutDashboard,
  Clock,
  UserPlus,
} from 'lucide-react';
import { BiometricCamera } from '../components/BiometricCamera';
import { matchDescriptorAgainstPeople } from '../services/faceEngine';
import {
  DEFAULT_SESSIONS,
  listEnrolledPeople,
  logRecognitionEvent,
  recordAttendanceWithIdempotency,
  writeAuditLog,
} from '../services/dataService';
import type {
  AttendanceRecord,
  BiometricQualityReport,
  PersonRecord,
} from '../types';
import { useApp } from '../context/AppContext';

export const ScannerView: React.FC = () => {
  const { user, role, settings, sessions, pushToast, pushNotification, setRoute } = useApp();

  const [people, setPeople] = useState<PersonRecord[]>([]);
  const [loadingPeople, setLoadingPeople] = useState(true);
  const [selectedSessionId, setSelectedSessionId] = useState(
    sessions[0]?.id || settings.defaultSessionId || DEFAULT_SESSIONS[0].id,
  );
  const [actionMode, setActionMode] = useState<'check_in' | 'check_out'>('check_in');
  const [scannerStatus, setScannerStatus] = useState<string>('Start the camera to check in.');
  const [confirmedRecord, setConfirmedRecord] = useState<{
    record: AttendanceRecord;
    person: PersonRecord;
    alreadyRecorded: boolean;
  } | null>(null);

  const stabilityRef = useRef<{ uid: string | null; count: number }>({ uid: null, count: 0 });
  const processingMatchRef = useRef(false);
  const lastRejectLogRef = useRef(0);

  useEffect(() => {
    setLoadingPeople(true);
    listEnrolledPeople()
      .then((list) => {
        setPeople(list);
        if (list.length === 0) {
          setScannerStatus('No members have added their face yet.');
        } else {
          setScannerStatus('Ready. Look at the camera to mark attendance.');
        }
      })
      .catch((err) => {
        pushToast({
          title: 'Could not load members',
          description: err instanceof Error ? err.message : 'Please check your connection.',
          variant: 'error',
        });
      })
      .finally(() => setLoadingPeople(false));
  }, [pushToast]);

  const activeSession =
    sessions.find((s) => s.id === selectedSessionId) || sessions[0] || DEFAULT_SESSIONS[0];

  const handleQualifiedFrame = useCallback(
    async ({
      descriptor,
      quality,
      livenessVerified,
      livenessToken,
    }: {
      descriptor: number[];
      quality: BiometricQualityReport;
      livenessVerified: boolean;
      livenessToken?: string;
    }) => {
      if (processingMatchRef.current || confirmedRecord || !user) return;
      if (quality.overallScore < settings.minQualityScore) {
        setScannerStatus('Hold still in clear light so we can see your face clearly.');
        return;
      }

      const match = matchDescriptorAgainstPeople(
        descriptor,
        people,
        settings.recognitionThreshold,
        settings.ambiguityMargin,
      );

      if (!match.matched || !match.person) {
        stabilityRef.current = { uid: null, count: 0 };
        setScannerStatus(
          match.reason === 'ambiguous'
            ? 'Two saved faces look very close. Please face the camera squarely.'
            : match.reason === 'no_enrolled_people'
              ? 'No faces saved yet. Add a member first.'
              : 'Face not recognized. Make sure this person has been added first.',
        );

        if (Date.now() - lastRejectLogRef.current > 6000) {
          lastRejectLogRef.current = Date.now();
          await logRecognitionEvent({
            name: 'Unrecognized Face',
            status: match.reason === 'ambiguous' ? 'rejected_ambiguous' : 'rejected_unknown',
            distance: isFinite(match.distance) ? Number(match.distance.toFixed(4)) : undefined,
            confidenceScore: match.confidenceScore,
            qualityScore: quality.overallScore,
            livenessPassed: livenessVerified,
            sessionId: activeSession?.id,
            operatorUid: user.uid,
          });
        }
        return;
      }

      if (stabilityRef.current.uid === match.person.uid) {
        stabilityRef.current.count += 1;
      } else {
        stabilityRef.current = { uid: match.person.uid, count: 1 };
      }

      const reqFrames = Math.max(1, settings.stabilityFramesRequired || 2);
      setScannerStatus(
        `Matched ${match.person.name} — confirming (${stabilityRef.current.count}/${reqFrames})...`,
      );

      if (stabilityRef.current.count < reqFrames) return;

      processingMatchRef.current = true;
      setScannerStatus(`Saving attendance for ${match.person.name}...`);
      try {
        const result = await recordAttendanceWithIdempotency({
          person: match.person,
          session: activeSession,
          action: actionMode,
          distance: match.distance,
          confidenceScore: match.confidenceScore,
          livenessVerified,
          livenessToken,
          requireLiveness: false,
          actorUid: user.uid,
          source: 'biometric',
        });

        await logRecognitionEvent({
          personUid: match.person.uid,
          name: match.person.name,
          idNumber: match.person.idNumber,
          status: 'recognized',
          distance: Number(match.distance.toFixed(4)),
          confidenceScore: match.confidenceScore,
          qualityScore: quality.overallScore,
          livenessPassed: livenessVerified,
          sessionId: activeSession.id,
          operatorUid: user.uid,
        });

        pushNotification({
          title: result.alreadyRecorded ? 'Already Checked In' : 'Attendance Marked',
          detail: `${match.person.name} (${match.person.idNumber || 'No ID'}) — ${result.record.status.toUpperCase()}`,
          level: result.alreadyRecorded ? 'warning' : 'info',
        });

        setConfirmedRecord({
          record: result.record,
          person: match.person,
          alreadyRecorded: result.alreadyRecorded,
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Could not save attendance.';
        setScannerStatus(errMsg);
        pushToast({
          title: 'Attendance could not be marked',
          description: errMsg,
          variant: 'error',
        });
      } finally {
        processingMatchRef.current = false;
        stabilityRef.current = { uid: null, count: 0 };
      }
    },
    [
      confirmedRecord,
      user,
      settings,
      people,
      activeSession,
      actionMode,
      pushNotification,
      pushToast,
    ],
  );

  const handleSecurityAlert = useCallback(
    async (type: 'multiface' | 'liveness_failed' | 'low_quality', detail: string) => {
      if (!user) return;
      pushNotification({
        title: type === 'multiface' ? 'Multiple Faces in View' : 'Camera Alert',
        detail,
        level: 'error',
      });
      await logRecognitionEvent({
        name: 'Camera Check Rejected',
        status: type === 'multiface' ? 'rejected_multiface' : 'rejected_liveness',
        sessionId: activeSession?.id,
        operatorUid: user.uid,
      });
      await writeAuditLog({
        action: `SCANNER_${type.toUpperCase()}`,
        category: 'security',
        actorUid: user.uid,
        actorEmail: user.email || 'operator',
        actorRole: role,
        details: detail,
        severity: 'warning',
      });
    },
    [user, role, activeSession, pushNotification],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Scan Attendance</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Point the camera at a member to mark check-in or check-out automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedSessionId}
            onChange={(e) => setSelectedSessionId(e.target.value)}
            aria-label="Select attendance session"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-800 dark:bg-[#0D1628]"
          >
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.startTime}–{s.endTime})
              </option>
            ))}
          </select>

          <div className="flex rounded-lg bg-slate-100 p-1 dark:bg-[#0D1628]">
            <button
              type="button"
              onClick={() => setActionMode('check_in')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                actionMode === 'check_in'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Check In
            </button>
            <button
              type="button"
              onClick={() => setActionMode('check_out')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                actionMode === 'check_out'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Check Out
            </button>
          </div>
        </div>
      </div>

      {!loadingPeople && people.length === 0 && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
              No members are enrolled yet
            </p>
            <p className="mt-0.5 text-xs text-amber-800/90 dark:text-amber-300/90">
              Add at least one person with their face photos before scanning attendance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRoute('register')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Add First Member
          </button>
        </div>
      )}

      {!confirmedRecord ? (
        <>
          <BiometricCamera
            mode="recognize"
            active={!confirmedRecord}
            onQualifiedFrameForRecognition={handleQualifiedFrame}
            onSecurityAlert={handleSecurityAlert}
          />
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#0D1628]">
            <span className="font-medium text-slate-700 dark:text-slate-200">{scannerStatus}</span>
            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
              Saved faces: {people.length}
            </span>
          </div>
        </>
      ) : (
        <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8 dark:border-slate-800 dark:bg-[#0D1628]">
          <div className="text-center">
            <div
              className={`mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full ${
                confirmedRecord.alreadyRecorded
                  ? 'bg-amber-500/15 text-amber-500'
                  : 'bg-emerald-500/15 text-emerald-500'
              }`}
            >
              {confirmedRecord.alreadyRecorded ? (
                <AlertTriangle className="h-7 w-7" />
              ) : (
                <CheckCircle2 className="h-7 w-7" />
              )}
            </div>
            <h2 className="text-xl font-bold">
              {confirmedRecord.alreadyRecorded
                ? 'Already Checked In Today'
                : actionMode === 'check_out'
                  ? 'Check-Out Saved'
                  : 'Attendance Marked'}
            </h2>
            <p className="mt-1 flex items-center justify-center gap-1.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              <Clock className="h-3.5 w-3.5" />
              {new Date(confirmedRecord.record.checkInAt).toLocaleString()}
            </p>
          </div>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-[#070D1A]">
            <div className="flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-600 text-lg font-bold text-white">
                {confirmedRecord.person.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <p className="text-base font-bold">{confirmedRecord.person.name}</p>
                <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  ID: {confirmedRecord.person.idNumber || '—'} · Match:{' '}
                  {confirmedRecord.record.confidenceScore ?? '--'}%
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Session</span>
                <p className="font-medium">{confirmedRecord.record.sessionName}</p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Status</span>
                <p className="font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                  {confirmedRecord.record.status.replace('_', ' ')}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Department</span>
                <p className="font-medium">{confirmedRecord.person.course || '—'}</p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Organization</span>
                <p className="font-medium">{confirmedRecord.person.college || '—'}</p>
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setConfirmedRecord(null)}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <RotateCcw className="h-4 w-4" />
              Scan Next Person
            </button>
            <button
              type="button"
              onClick={() => setRoute('dashboard')}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <LayoutDashboard className="h-4 w-4" />
              Back to Overview
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
