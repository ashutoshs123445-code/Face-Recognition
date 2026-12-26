import React, { useState } from 'react';
import { ShieldCheck, CheckCircle2, UserPlus } from 'lucide-react';
import { BiometricCamera, type CapturedSample } from '../components/BiometricCamera';
import { saveEnrolledPerson, writeAuditLog } from '../services/dataService';
import { useApp } from '../context/AppContext';

export const EnrollmentView: React.FC = () => {
  const { user, role, pushToast, pushNotification, setRoute } = useApp();
  const [samples, setSamples] = useState<CapturedSample[]>([]);
  const [consentGranted, setConsentGranted] = useState(false);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [course, setCourse] = useState('');
  const [college, setCollege] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!consentGranted) {
      pushToast({
        title: 'Consent required',
        description: 'Confirm informed biometric consent before enrolling templates.',
        variant: 'warning',
      });
      return;
    }
    if (samples.length !== 3) {
      pushToast({
        title: 'Capture 3 samples first',
        description: 'Complete Straight, Slight Left, and Slight Right samples.',
        variant: 'warning',
      });
      return;
    }
    if (!name.trim() || !idNumber.trim()) {
      pushToast({
        title: 'Missing details',
        description: 'Full name and Roll / Employee ID are required.',
        variant: 'warning',
      });
      return;
    }

    setSaving(true);
    try {
      const docId = await saveEnrolledPerson({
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
        action: 'BIOMETRIC_ENROLLED',
        category: 'enrollment',
        actorUid: user.uid,
        actorEmail: user.email || 'operator',
        actorRole: role,
        targetId: docId,
        targetLabel: `${name.trim()} (${idNumber.trim()})`,
        details: `Enrolled 3 facial descriptors (quality scores: ${samples.map((s) => s.qualityScore).join(', ')})`,
        severity: 'info',
      });

      pushToast({
        title: 'Biometric enrollment saved',
        description: `${name.trim()} is ready for attendance verification.`,
        variant: 'success',
      });
      pushNotification({
        title: 'New Biometric Enrollment',
        detail: `${name.trim()} (${idNumber.trim()}) enrolled with 3 angle samples.`,
        level: 'info',
      });
      setSamples([]);
      setName('');
      setIdNumber('');
      setCourse('');
      setCollege('');
      setPhone('');
      setAddress('');
      setConsentGranted(false);
      setRoute('dashboard');
    } catch (err) {
      pushToast({
        title: 'Enrollment failed',
        description: err instanceof Error ? err.message : 'Could not save enrollment.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Face Enrollment</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Capture three quality-gated facial angles to generate protected biometric descriptors.
        </p>
      </div>

      {/* Consent Banner */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={consentGranted}
            onChange={(e) => setConsentGranted(e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600"
          />
          <div className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
              Informed Biometric Consent Required
            </span>
            <p className="mt-1">
              The person being enrolled understands and consents that numerical 128-d facial
              embeddings will be stored strictly for attendance verification. Raw camera frames are
              processed in memory and never saved to disk or cloud storage.
            </p>
          </div>
        </label>
      </div>

      <BiometricCamera mode="enroll" active={true} onSamplesReady={setSamples} />

      {/* Details Form */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1628]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Person Metadata</h2>
          {samples.length === 3 && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              3/3 Samples Ready
            </span>
          )}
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
            placeholder="Unique Roll / Employee ID *"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-mono dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            placeholder="Department / Course"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
          />
          <input
            value={college}
            onChange={(e) => setCollege(e.target.value)}
            placeholder="College / Organization"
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

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving || samples.length !== 3 || !consentGranted}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
          >
            <UserPlus className="h-4 w-4" />
            {saving ? 'Saving Template...' : 'Save Biometric Profile'}
          </button>
        </div>
      </form>
    </div>
  );
};
