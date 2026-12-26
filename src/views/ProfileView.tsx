import React, { useEffect, useState } from 'react';
import { Trash2, Save, CheckCircle2, ShieldCheck } from 'lucide-react';
import { BiometricCamera, type CapturedSample } from '../components/BiometricCamera';
import {
  deleteEnrolledBiometrics,
  listUserAttendance,
  saveEnrolledPerson,
  upsertUserProfile,
  writeAuditLog,
} from '../services/dataService';
import { doc, getDoc, db } from '../services/firebase';
import type { AttendanceRecord } from '../types';
import { useApp } from '../context/AppContext';

export const ProfileView: React.FC = () => {
  const { user, role, profile, refreshProfile, confirm, pushToast } = useApp();

  const [name, setName] = useState(profile?.name || user?.displayName || '');
  const [idNumber, setIdNumber] = useState(profile?.idNumber || '');
  const [course, setCourse] = useState(profile?.course || '');
  const [college, setCollege] = useState(profile?.college || '');
  const [phone, setPhone] = useState(profile?.phone || user?.phoneNumber || '');
  const [address, setAddress] = useState(profile?.address || '');
  const [consent, setConsent] = useState(profile?.biometricConsent ?? false);

  const [enrolledCount, setEnrolledCount] = useState(0);
  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setName(profile.name || user?.displayName || '');
    setIdNumber(profile.idNumber || '');
    setCourse(profile.course || '');
    setCollege(profile.college || '');
    setPhone(profile.phone || user?.phoneNumber || '');
    setAddress(profile.address || '');
    setConsent(Boolean(profile.biometricConsent));
  }, [profile, user]);

  const loadPersonalData = async () => {
    if (!user) return;
    try {
      const pDoc = await getDoc(doc(db, 'people', user.uid));
      if (pDoc.exists()) {
        const d = pDoc.data();
        const count = d.descriptors ? Object.keys(d.descriptors).length : d.descriptor ? 1 : 0;
        setEnrolledCount(count);
      } else {
        setEnrolledCount(0);
      }
      const att = await listUserAttendance(user.uid);
      setAttendance(att);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadPersonalData();
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) {
      pushToast({ title: 'Name is required', variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      await upsertUserProfile(user.uid, {
        name: name.trim(),
        idNumber: idNumber.trim(),
        course: course.trim(),
        department: course.trim(),
        college: college.trim(),
        phone: phone.trim(),
        address: address.trim(),
        email: user.email || '',
        biometricConsent: consent,
      });
      await refreshProfile();
      pushToast({ title: 'Profile updated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Unable to save profile.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSelfEnroll = async () => {
    if (!user) return;
    if (!consent) {
      pushToast({
        title: 'Biometric consent required',
        description: 'Check the biometric consent box before saving facial descriptors.',
        variant: 'warning',
      });
      return;
    }
    if (!name.trim() || !idNumber.trim()) {
      pushToast({
        title: 'Profile incomplete',
        description: 'Fill in and save your Name and Roll / Employee ID first.',
        variant: 'warning',
      });
      return;
    }
    if (samples.length !== 3) {
      pushToast({ title: 'Capture 3 samples first', variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      await saveEnrolledPerson({
        targetDocId: user.uid,
        userUid: user.uid,
        name,
        idNumber,
        course,
        college,
        phone,
        address,
        samples: samples.map((s) => s.descriptor),
        qualityScores: samples.map((s) => s.qualityScore),
        enrolledBy: user.uid,
        consentGranted: true,
      });
      await writeAuditLog({
        action: 'SELF_BIOMETRIC_ENROLLED',
        category: 'enrollment',
        actorUid: user.uid,
        actorEmail: user.email || 'user',
        actorRole: role,
        targetId: user.uid,
        targetLabel: name,
        details: 'User completed self-service 3-angle face enrollment',
        severity: 'info',
      });
      setSamples([]);
      await loadPersonalData();
      pushToast({ title: 'Face template saved', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Self-enrollment failed',
        description: err instanceof Error ? err.message : 'Unable to save template.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBiometrics = async () => {
    if (!user) return;
    const ok = await confirm({
      title: 'Delete My Biometric Data',
      description:
        'This permanently deletes your stored facial descriptors from Firestore. Your account and past attendance records remain intact.',
      confirmLabel: 'Delete Biometrics',
      danger: true,
    });
    if (!ok) return;

    try {
      await deleteEnrolledBiometrics(user.uid);
      await writeAuditLog({
        action: 'SELF_BIOMETRIC_DELETED',
        category: 'enrollment',
        actorUid: user.uid,
        actorEmail: user.email || 'user',
        actorRole: role,
        targetId: user.uid,
        details: 'User deleted their own facial biometric descriptors',
        severity: 'warning',
      });
      setEnrolledCount(0);
      pushToast({ title: 'Biometric template deleted', variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Deletion failed',
        description: err instanceof Error ? err.message : 'Unable to delete biometric template.',
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Profile & Biometric Enrollment</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Manage your personal details, biometric consent, facial enrollment, and attendance history.
        </p>
      </div>

      {/* Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Account Details</h2>
          <span className="font-mono text-xs text-slate-400">UID: {user?.uid}</span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Full name *"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            value={idNumber}
            onChange={(e) => setIdNumber(e.target.value)}
            placeholder="Roll / Employee ID *"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-mono dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            placeholder="Course / Department"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            value={college}
            onChange={(e) => setCollege(e.target.value)}
            placeholder="College / Institution"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="Phone number"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Address"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
          />
        </div>

        <label className="mt-4 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#070D1A] dark:text-slate-300">
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
          />
          <span>
            I grant informed consent for storing my facial biometric descriptors for attendance
            verification.
          </span>
        </label>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {enrolledCount > 0 ? (
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                Enrolled ({enrolledCount} samples)
              </span>
              <button
                type="button"
                onClick={handleDeleteBiometrics}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete My Biometrics
              </button>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4" />
              Face not enrolled yet
            </span>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            Save Profile
          </button>
        </div>
      </form>

      {/* Self Enrollment */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Self-Service Face Enrollment</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Capture 3 angles (Straight, Slight Left, Slight Right) and save your template.
            </p>
          </div>
          {samples.length === 3 && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSelfEnroll}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              Confirm & Save My Face
            </button>
          )}
        </div>
        <BiometricCamera mode="enroll" active={true} onSamplesReady={setSamples} />
      </div>

      {/* Personal Attendance History */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]">
        <h2 className="mb-3 text-sm font-semibold">My Attendance History</h2>
        {attendance.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No attendance records logged for your account yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Session</th>
                  <th className="py-2 pr-4 font-medium">Check-In</th>
                  <th className="py-2 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {attendance.map((a) => (
                  <tr key={a.id}>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">{a.dateKey}</td>
                    <td className="py-2.5 pr-4">{a.sessionName}</td>
                    <td className="py-2.5 pr-4 font-mono tabular-nums">
                      {new Date(a.checkInAt).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 text-right font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                      {a.status}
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
