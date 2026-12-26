import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  ShieldAlert,
  Clock,
} from 'lucide-react';
import { BiometricCamera } from '../components/BiometricCamera';
import { matchDescriptorAgainstPeople } from '../services/faceEngine';
import {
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
  const [selectedSessionId, setSelectedSessionId] = useState(
    sessions[0]?.id || settings.defaultSessionId,
  );
  const [actionMode, setActionMode] = useState<'check_in' | 'check_out'>('check_in');
  const [scannerStatus, setScannerStatus] = useState<string>('Ready to verify identity.');
  const [confirmedRecord, setConfirmedRecord] = useState<{
    record: AttendanceRecord;
    person: PersonRecord;
    alreadyRecorded: boolean;
  } | null>(null);

  const stabilityRef = useRef<{ uid: string | null; count: number }>({ uid: null, count: 0 });
  const processingMatchRef = useRef(false);
  const lastRejectLogRef = useRef(0);

  useEffect(() => {
    listEnrolledPeople()
      .then(setPeople)
      .catch((err) => {
        pushToast({
          title: 'Failed to load biometric directory',
          description: err instanceof Error ? err.message : 'Check permissions.',
          variant: 'error',
        });
      });
  }, [pushToast]);

  const activeSession =
    sessions.find((s) => s.id === selectedSessionId) || sessions[0];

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
        setScannerStatus(`Frame quality ${quality.overallScore}/100 below minimum ${settings.minQualityScore}.`);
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
            ? 'Ambiguous similarity between two profiles — rejected without guessing.'
            : match.reason === 'no_enrolled_people'
              ? 'No enrolled biometric profiles found.'
              : `Unknown or unverified face (best dist ${isFinite(match.distance) ? match.distance.toFixed(3) : '--'}).`,
        );

        if (Date.now() - lastRejectLogRef.current > 6000) {
          lastRejectLogRef.current = Date.now();
          await logRecognitionEvent({
            name: 'Unknown / Unverified',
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
        `Candidate ${match.person.name} (${match.confidenceScore}%) — stability ${stabilityRef.current.count}/${reqFrames}`,
      );

      if (stabilityRef.current.count < reqFrames) return;

      processingMatchRef.current = true;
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
          title: result.alreadyRecorded ? 'Duplicate Check-In Prevented' : 'Attendance Recorded',
          detail: `${match.person.name} (${match.person.idNumber}) — ${result.record.status.toUpperCase()}`,
          level: result.alreadyRecorded ? 'warning' : 'info',
        });

        setConfirmedRecord({
          record: result.record,
          person: match.person,
          alreadyRecorded: result.alreadyRecorded,
        });
      } catch (err) {
        pushToast({
          title: 'Attendance verification error',
          description: err instanceof Error ? err.message : 'Failed to record attendance.',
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
        title: type === 'multiface' ? 'Multiple Faces Alert' : 'Biometric Security Alert',
        detail,
        level: 'error',
      });
      await logRecognitionEvent({
        name: 'Security Gate Rejection',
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
          <h1 className="text-2xl font-bold tracking-tight">Live Recognition Scanner</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Calibrated matching with multi-face rejection, liveness checks, and server-side
            idempotent attendance.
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
              Check-In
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
              Check-Out
            </button>
          </div>
        </div>
      </div>

      {!confirmedRecord ? (
        <>
          <BiometricCamera
            mode="recognize"
            active={!confirmedRecord}
            onQualifiedFrameForRecognition={handleQualifiedFrame}
            onSecurityAlert={handleSecurityAlert}
          />
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-[#0D1628]">
            <span className="font-medium text-slate-700 dark:text-slate-200">{scannerStatus}</span>
            <span className="font-mono text-slate-500 tabular-nums dark:text-slate-400">
              Enrolled directory: {people.length}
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
                ? 'Already Checked In For This Session'
                : actionMode === 'check_out'
                  ? 'Check-Out Recorded'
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
                  ID: {confirmedRecord.person.idNumber || '—'} · Confidence:{' '}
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
                  {confirmedRecord.record.status}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Department / Course</span>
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
              <ShieldAlert className="h-4 w-4" />
              Return to Dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
