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
        title: 'Permission needed',
        description: 'Please tick the permission checkbox before saving.',
        variant: 'warning',
      });
      return;
    }
    if (samples.length !== 3) {
      pushToast({
        title: 'Take 3 face photos first',
        description: 'Capture front, left, and right angles using the camera above.',
        variant: 'warning',
      });
      return;
    }
    if (!name.trim() || !idNumber.trim()) {
      pushToast({
        title: 'Missing name or ID',
        description: 'Please enter both Full Name and Roll / Employee ID.',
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
        action: 'MEMBER_ENROLLED',
        category: 'enrollment',
        actorUid: user.uid,
        actorEmail: user.email || 'operator',
        actorRole: role,
        targetId: docId,
        targetLabel: `${name.trim()} (${idNumber.trim()})`,
        details: `Added member with 3 face photos`,
        severity: 'info',
      });

      pushToast({
        title: 'Member saved',
        description: `${name.trim()} can now mark attendance using the camera.`,
        variant: 'success',
      });
      pushNotification({
        title: 'New Member Added',
        detail: `${name.trim()} (${idNumber.trim()}) is ready for attendance.`,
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
        title: 'Could not save member',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Add Member</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Take 3 quick face photos (front, slightly left, slightly right) and save their details.
        </p>
      </div>

      {/* Consent Box */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-[#0D1628]">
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
              Face Scan Permission
            </span>
            <p className="mt-1">
              The member agrees to save their face match code only for marking attendance. Camera
              photos are not stored anywhere.
            </p>
          </div>
        </label>
      </div>

      <BiometricCamera mode="enroll" active={true} onSamplesReady={setSamples} />

      {/* Details Form */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1628]"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Member Details</h2>
          {samples.length === 3 && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              3/3 Photos Ready
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Full Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Roll / Employee ID *
            </label>
            <input
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
              placeholder="e.g. CS-104"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-mono text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Department / Course
            </label>
            <input
              value={course}
              onChange={(e) => setCourse(e.target.value)}
              placeholder="e.g. Computer Science"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              College / Organization
            </label>
            <input
              value={college}
              onChange={(e) => setCollege(e.target.value)}
              placeholder="Organization name"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Phone Number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Address
            </label>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Optional"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#070D1A]"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving || samples.length !== 3 || !consentGranted}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-40"
          >
            <UserPlus className="h-4 w-4" />
            {saving ? 'Saving Member...' : 'Save Member'}
          </button>
        </div>
      </form>
    </div>
  );
};
