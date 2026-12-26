import {
  db,
  LEGACY_ADMIN_UID,
  OperationType,
  handleFirestoreError,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  Timestamp,
  type User,
} from './firebase';
import { apiRequest } from './apiClient';
import type {
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  AuditLogEntry,
  PersonRecord,
  RecognitionLogEntry,
  SystemSettings,
  UserProfile,
  UserRole,
} from '../types';

export const DEFAULT_SETTINGS: SystemSettings = {
  recognitionThreshold: 0.5,
  ambiguityMargin: 0.04,
  minQualityScore: 45,
  minSharpness: 10,
  minBrightness: 35,
  maxBrightness: 235,
  requireLivenessChallenge: false,
  stabilityFramesRequired: 2,
  defaultSessionId: 'morning-check-in',
  retentionDays: 365,
  apiBackendMode: 'auto',
  externalFastApiUrl: '',
};

export const DEFAULT_SESSIONS: AttendanceSession[] = [
  {
    id: 'morning-check-in',
    name: 'Morning Check-In',
    department: 'All Departments',
    startTime: '08:00',
    lateAfterTime: '09:15',
    endTime: '12:30',
    allowCheckOut: true,
    active: true,
  },
  {
    id: 'afternoon-session',
    name: 'Afternoon Session',
    department: 'All Departments',
    startTime: '13:00',
    lateAfterTime: '13:30',
    endTime: '18:00',
    allowCheckOut: true,
    active: true,
  },
];

export function formatTimestamp(value: unknown): string {
  if (!value) return new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

export function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function resolveUserRole(user: User): Promise<UserRole> {
  // 1. Check backend RBAC verification endpoint
  try {
    const res = await apiRequest<{ role: UserRole }>('/api/v1/auth/verify-role', {
      method: 'POST',
    });
    if (res?.role) {
      // Also check admins doc if user is 'user' on server in case Firestore has dynamic admin grant
      if (res.role !== 'user') return res.role;
    }
  } catch {
    // Fallback to Firestore check below if backend check fails offline
  }

  if (user.uid === LEGACY_ADMIN_UID) return 'admin';
  if ((user.email || '').toLowerCase() === 'ashutoshs123445@gmail.com') return 'super_admin';

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists()) {
      const data = adminSnap.data();
      if (data.active === true) {
        if (data.role === 'super_admin' || data.role === 'admin' || data.role === 'operator') {
          return data.role;
        }
      }
    }
  } catch {
    // Non-admin users may not have read access to admins/{uid}
  }

  try {
    const userSnap = await getDoc(doc(db, 'users', user.uid));
    if (userSnap.exists()) {
      const role = userSnap.data().role;
      if (role === 'super_admin' || role === 'admin' || role === 'operator') return role;
    }
  } catch {
    // ignore
  }

  return 'user';
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  return {
    uid: snap.id,
    name: String(d.name || ''),
    email: String(d.email || ''),
    idNumber: String(d.idNumber || ''),
    course: String(d.course || ''),
    college: String(d.college || ''),
    department: String(d.department || d.course || ''),
    phone: String(d.phone || ''),
    address: String(d.address || ''),
    role: (d.role as UserRole) || 'user',
    status: d.status === 'deactivated' ? 'deactivated' : 'active',
    biometricConsent: Boolean(d.biometricConsent),
    consentUpdatedAt: d.consentUpdatedAt ? formatTimestamp(d.consentUpdatedAt) : undefined,
    createdAt: d.createdAt ? formatTimestamp(d.createdAt) : undefined,
    updatedAt: d.updatedAt ? formatTimestamp(d.updatedAt) : undefined,
  };
}

export async function upsertUserProfile(
  uid: string,
  profile: Partial<UserProfile>,
): Promise<void> {
  if (profile.idNumber) {
    try {
      const existing = await getDocs(
        query(collection(db, 'users'), where('idNumber', '==', profile.idNumber), limit(5)),
      );
      if (existing.docs.some((d) => d.id !== uid)) {
        throw new Error('This Roll / Employee ID is already assigned to another account.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('already assigned')) {
        throw err;
      }
      // Standard users cannot list other users' PII; skip cross-user ID scan on client
    }
  }
  const cleanPayload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (profile.name !== undefined) cleanPayload.name = profile.name.slice(0, 120);
  if (profile.email !== undefined) cleanPayload.email = profile.email.slice(0, 160);
  if (profile.idNumber !== undefined) cleanPayload.idNumber = profile.idNumber.slice(0, 64);
  if (profile.course !== undefined) cleanPayload.course = profile.course.slice(0, 120);
  if (profile.department !== undefined) cleanPayload.department = profile.department.slice(0, 120);
  if (profile.college !== undefined) cleanPayload.college = profile.college.slice(0, 160);
  if (profile.phone !== undefined) cleanPayload.phone = profile.phone.slice(0, 32);
  if (profile.address !== undefined) cleanPayload.address = profile.address.slice(0, 300);
  if (profile.biometricConsent !== undefined) {
    cleanPayload.biometricConsent = profile.biometricConsent;
    cleanPayload.consentUpdatedAt = serverTimestamp();
  }

  try {
    await setDoc(doc(db, 'users', uid), cleanPayload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  // Sync matching fields to existing self-enrolled people/{uid} if present
  try {
    const pSnap = await getDoc(doc(db, 'people', uid));
    if (pSnap.exists()) {
      await setDoc(
        doc(db, 'people', uid),
        {
          ...(profile.name !== undefined ? { name: profile.name } : {}),
          ...(profile.idNumber !== undefined ? { idNumber: profile.idNumber } : {}),
          ...(profile.course !== undefined ? { course: profile.course } : {}),
          ...(profile.college !== undefined ? { college: profile.college } : {}),
          ...(profile.phone !== undefined ? { phone: profile.phone } : {}),
          ...(profile.address !== undefined ? { address: profile.address } : {}),
          ...(profile.status !== undefined ? { active: profile.status !== 'deactivated' } : {}),
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
  } catch {
    // ignore if permissions disallow
  }
}

export async function listAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(500)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: docSnap.id,
        name: String(d.name || 'Unnamed User'),
        email: String(d.email || ''),
        idNumber: String(d.idNumber || ''),
        course: String(d.course || ''),
        college: String(d.college || ''),
        department: String(d.department || d.course || ''),
        phone: String(d.phone || ''),
        address: String(d.address || ''),
        role: (d.role as UserRole) || 'user',
        status: d.status === 'deactivated' ? 'deactivated' : 'active',
        biometricConsent: Boolean(d.biometricConsent),
        consentUpdatedAt: d.consentUpdatedAt ? formatTimestamp(d.consentUpdatedAt) : undefined,
        createdAt: d.createdAt ? formatTimestamp(d.createdAt) : undefined,
        updatedAt: d.updatedAt ? formatTimestamp(d.updatedAt) : undefined,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function listEnrolledPeople(): Promise<PersonRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'people'), limit(500)));
    return snap.docs.map((docSnap) => {
    const d = docSnap.data();
    return {
      uid: docSnap.id,
      userUid: d.userUid ? String(d.userUid) : docSnap.id,
      name: String(d.name || 'Unknown'),
      idNumber: String(d.idNumber || ''),
      course: String(d.course || ''),
      college: String(d.college || ''),
      department: String(d.department || d.course || ''),
      phone: String(d.phone || ''),
      address: String(d.address || ''),
      descriptors: d.descriptors,
      descriptor: d.descriptor,
      embeddingModel: String(d.embeddingModel || 'face-api-resnet34-128d'),
      qualityScores: Array.isArray(d.qualityScores) ? d.qualityScores : undefined,
      enrolledBy: d.enrolledBy ? String(d.enrolledBy) : undefined,
      consentGranted: d.consentGranted !== false,
      active: d.active !== false,
      createdAt: d.createdAt ? formatTimestamp(d.createdAt) : undefined,
      updatedAt: d.updatedAt ? formatTimestamp(d.updatedAt) : undefined,
    };
  });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'people');
  }
}

export async function saveEnrolledPerson(params: {
  targetDocId?: string;
  userUid?: string;
  name: string;
  idNumber: string;
  course: string;
  college: string;
  phone: string;
  address: string;
  samples: number[][];
  qualityScores: number[];
  enrolledBy: string;
  consentGranted: boolean;
}): Promise<string> {
  if (!params.consentGranted) {
    throw new Error('Informed biometric consent must be recorded before saving face templates.');
  }
  if (!params.name.trim() || !params.idNumber.trim()) {
    throw new Error('Full name and Roll / Employee ID are required.');
  }
  if (params.samples.length !== 3 || !params.samples.every((s) => Array.isArray(s) && s.length === 128)) {
    throw new Error('Three valid 128-d face samples are required.');
  }

  try {
    const dupQuery = await getDocs(
      query(collection(db, 'people'), where('idNumber', '==', params.idNumber.trim()), limit(2)),
    );
    if (dupQuery.docs.some((d) => d.id !== params.targetDocId)) {
      throw new Error('This Roll / Employee ID already has a registered biometric template.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('already has a registered')) {
      throw err;
    }
    // Standard users self-enrolling cannot query other people's IDs
  }

  const payload = {
    name: params.name.trim(),
    idNumber: params.idNumber.trim(),
    course: params.course.trim(),
    college: params.college.trim(),
    department: params.course.trim(),
    phone: params.phone.trim(),
    address: params.address.trim(),
    userUid: params.userUid || params.targetDocId || null,
    descriptors: {
      sample1: Array.from(params.samples[0]),
      sample2: Array.from(params.samples[1]),
      sample3: Array.from(params.samples[2]),
    },
    embeddingModel: 'face-api-resnet34-128d',
    qualityScores: params.qualityScores,
    enrolledBy: params.enrolledBy,
    consentGranted: true,
    active: true,
    updatedAt: serverTimestamp(),
  };

  if (params.targetDocId) {
    await setDoc(doc(db, 'people', params.targetDocId), payload, { merge: true });
    return params.targetDocId;
  }

  const ref = await addDoc(collection(db, 'people'), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export async function deleteEnrolledBiometrics(personUid: string): Promise<void> {
  await deleteDoc(doc(db, 'people', personUid));
}

export async function updateUserRoleAndStatus(params: {
  uid: string;
  role?: UserRole;
  status?: 'active' | 'deactivated';
  actorEmail?: string;
}): Promise<void> {
  const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (params.role) updates.role = params.role;
  if (params.status) updates.status = params.status;

  await setDoc(doc(db, 'users', params.uid), updates, { merge: true });

  if (params.role) {
    if (params.role === 'user') {
      try {
        await deleteDoc(doc(db, 'admins', params.uid));
      } catch {
        // ignore if doc didn't exist
      }
    } else {
      await setDoc(
        doc(db, 'admins', params.uid),
        {
          role: params.role,
          active: params.status !== 'deactivated',
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
    try {
      await apiRequest('/api/v1/admin/roles', {
        method: 'POST',
        body: { targetUid: params.uid, role: params.role },
      });
    } catch {
      // ignore if user is admin rather than super_admin on backend env
    }
  }
}

export async function recordAttendanceWithIdempotency(params: {
  person: PersonRecord;
  session: AttendanceSession;
  action: 'check_in' | 'check_out';
  distance?: number;
  confidenceScore?: number;
  livenessVerified: boolean;
  livenessToken?: string;
  requireLiveness?: boolean;
  actorUid: string;
  source?: 'biometric' | 'manual' | 'correction';
  overrideStatus?: AttendanceStatus;
  correctionReason?: string;
}): Promise<{ record: AttendanceRecord; alreadyRecorded: boolean }> {
  const dateKey = getTodayDateKey();
  const docId = `${params.session.id}_${params.person.uid}_${dateKey}`;

  let serverDecision: {
    alreadyRecorded: boolean;
    status: AttendanceStatus;
    checkInAt: string;
    checkOutAt?: string;
  } | null = null;

  if (params.source !== 'manual' && params.source !== 'correction') {
    try {
      const apiRes = await apiRequest<{
        alreadyRecorded: boolean;
        status: AttendanceStatus;
        checkInAt: string;
        checkOutAt?: string;
      }>('/api/v1/attendance/record', {
        method: 'POST',
        body: {
          personUid: params.person.uid,
          sessionId: params.session.id,
          dateKey,
          action: params.action,
          lateAfterTime: params.session.lateAfterTime,
          livenessToken: params.livenessToken,
          requireLiveness: params.requireLiveness ?? false,
        },
      });
      serverDecision = apiRes;
    } catch (err) {
      // If server explicitly rejected liveness or validation, propagate error
      if (err instanceof Error && err.message.toLowerCase().includes('liveness')) {
        throw err;
      }
    }
  }

  // Firestore idempotent check on attendance/{docId}
  const attRef = doc(db, 'attendance', docId);
  let existingSnap = null;
  try {
    existingSnap = await getDoc(attRef);
  } catch {
    existingSnap = null;
  }

  const nowIso = new Date().toISOString();
  const hhmm = `${String(new Date().getHours()).padStart(2, '0')}:${String(new Date().getMinutes()).padStart(2, '0')}`;
  const computedStatus: AttendanceStatus =
    params.overrideStatus ||
    serverDecision?.status ||
    (params.action === 'check_out'
      ? 'checked_out'
      : hhmm > params.session.lateAfterTime
        ? 'late'
        : 'present');

  if (existingSnap && existingSnap.exists() && params.action === 'check_in' && params.source !== 'correction') {
    const d = existingSnap.data();
    return {
      alreadyRecorded: true,
      record: {
        id: existingSnap.id,
        idempotencyKey: docId,
        personUid: String(d.personUid || params.person.uid),
        userUid: d.userUid ? String(d.userUid) : params.person.userUid,
        name: String(d.name || params.person.name),
        idNumber: String(d.idNumber || params.person.idNumber),
        department: String(d.department || params.person.department || ''),
        sessionId: String(d.sessionId || params.session.id),
        sessionName: String(d.sessionName || params.session.name),
        dateKey: String(d.dateKey || dateKey),
        status: (d.status as AttendanceStatus) || 'present',
        checkInAt: formatTimestamp(d.checkInAt),
        checkOutAt: d.checkOutAt ? formatTimestamp(d.checkOutAt) : undefined,
        distance: typeof d.distance === 'number' ? d.distance : params.distance,
        confidenceScore: typeof d.confidenceScore === 'number' ? d.confidenceScore : params.confidenceScore,
        livenessVerified: Boolean(d.livenessVerified),
        source: (d.source as 'biometric' | 'manual' | 'correction') || 'biometric',
      },
    };
  }

  const recordPayload: Omit<AttendanceRecord, 'id'> = {
    idempotencyKey: docId,
    personUid: params.person.uid,
    userUid: params.person.userUid || params.person.uid,
    name: params.person.name,
    idNumber: params.person.idNumber,
    department: params.person.department || params.person.course || '',
    sessionId: params.session.id,
    sessionName: params.session.name,
    dateKey,
    status: computedStatus,
    checkInAt:
      existingSnap && existingSnap.exists()
        ? formatTimestamp(existingSnap.data().checkInAt)
        : serverDecision?.checkInAt || nowIso,
    ...(params.action === 'check_out' ? { checkOutAt: nowIso } : {}),
    ...(params.distance !== undefined ? { distance: Number(params.distance.toFixed(4)) } : {}),
    ...(params.confidenceScore !== undefined ? { confidenceScore: params.confidenceScore } : {}),
    livenessVerified: params.livenessVerified,
    source: params.source || 'biometric',
    modifiedBy: params.actorUid,
    ...(params.correctionReason ? { correctionReason: params.correctionReason } : {}),
  };

  let attendanceSaved = false;
  let lastWriteError: unknown = null;

  try {
    if (existingSnap && existingSnap.exists()) {
      await updateDoc(attRef, {
        status: computedStatus,
        ...(params.action === 'check_out' ? { checkOutAt: nowIso } : {}),
        ...(params.source === 'correction'
          ? {
              source: 'correction',
              ...(params.correctionReason ? { correctionReason: params.correctionReason } : {}),
            }
          : {}),
        modifiedBy: params.actorUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(attRef, {
        ...recordPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    attendanceSaved = true;
  } catch (err) {
    lastWriteError = err;
    console.warn('Attendance collection write blocked; attempting recognitionHistory fallback:', err);
  }

  // Mirror successful biometric check-in to recognitionHistory for compatibility
  let historySaved = false;
  if (params.source !== 'correction' && params.action === 'check_in') {
    try {
      await addDoc(collection(db, 'recognitionHistory'), {
        personUid: params.person.uid,
        name: params.person.name,
        idNumber: params.person.idNumber,
        distance: params.distance ?? 0,
        confidenceScore: params.confidenceScore ?? 100,
        sessionId: params.session.id,
        recognizedAt: serverTimestamp(),
      });
      historySaved = true;
    } catch (err) {
      if (!lastWriteError) lastWriteError = err;
      console.warn('Could not mirror to recognitionHistory:', err);
    }
  }

  if (!attendanceSaved && !historySaved) {
    const rawMsg =
      lastWriteError instanceof Error ? lastWriteError.message : 'Database write denied.';
    throw new Error(
      rawMsg.toLowerCase().includes('permission')
        ? 'Attendance could not be saved. Make sure you are signed in with a verified Operator/Admin account.'
        : `Could not save attendance: ${rawMsg}`,
    );
  }

  return {
    alreadyRecorded: Boolean(serverDecision?.alreadyRecorded),
    record: {
      id: docId,
      ...recordPayload,
    },
  };
}

export async function listAttendanceRecords(limitCount = 250): Promise<AttendanceRecord[]> {
  const results: AttendanceRecord[] = [];
  const seenKeys = new Set<string>();

  try {
    const snap = await getDocs(
      query(collection(db, 'attendance'), orderBy('checkInAt', 'desc'), limit(limitCount)),
    );
    for (const d of snap.docs) {
      const x = d.data();
      seenKeys.add(d.id);
      results.push({
        id: d.id,
        idempotencyKey: String(x.idempotencyKey || d.id),
        personUid: String(x.personUid || ''),
        userUid: x.userUid ? String(x.userUid) : undefined,
        name: String(x.name || 'Unknown'),
        idNumber: String(x.idNumber || ''),
        department: String(x.department || ''),
        sessionId: String(x.sessionId || 'morning-check-in'),
        sessionName: String(x.sessionName || 'Default Session'),
        dateKey: String(x.dateKey || formatTimestamp(x.checkInAt).slice(0, 10)),
        status: (x.status as AttendanceStatus) || 'present',
        checkInAt: formatTimestamp(x.checkInAt),
        checkOutAt: x.checkOutAt ? formatTimestamp(x.checkOutAt) : undefined,
        distance: typeof x.distance === 'number' ? x.distance : undefined,
        confidenceScore: typeof x.confidenceScore === 'number' ? x.confidenceScore : undefined,
        livenessVerified: Boolean(x.livenessVerified),
        source: (x.source as 'biometric' | 'manual' | 'correction') || 'biometric',
        modifiedBy: x.modifiedBy ? String(x.modifiedBy) : undefined,
        correctionReason: x.correctionReason ? String(x.correctionReason) : undefined,
      });
    }
  } catch {
    // fallback if index or collection not yet initialized
  }

  // Merge legacy recognitionHistory entries that don't yet exist in `attendance`
  try {
    const histSnap = await getDocs(
      query(collection(db, 'recognitionHistory'), orderBy('recognizedAt', 'desc'), limit(limitCount)),
    );
    for (const d of histSnap.docs) {
      const x = d.data();
      const iso = formatTimestamp(x.recognizedAt);
      const dateKey = iso.slice(0, 10);
      const sessionId = String(x.sessionId || 'morning-check-in');
      const syntheticKey = `${sessionId}_${x.personUid}_${dateKey}`;
      if (seenKeys.has(syntheticKey)) continue;
      seenKeys.add(syntheticKey);
      results.push({
        id: d.id,
        idempotencyKey: syntheticKey,
        personUid: String(x.personUid || ''),
        name: String(x.name || 'Unknown'),
        idNumber: String(x.idNumber || ''),
        sessionId,
        sessionName: 'Legacy Recognition',
        dateKey,
        status: 'present',
        checkInAt: iso,
        distance: typeof x.distance === 'number' ? x.distance : undefined,
        confidenceScore:
          typeof x.confidenceScore === 'number'
            ? x.confidenceScore
            : typeof x.distance === 'number'
              ? Math.max(0, Math.min(100, Math.round((1 - x.distance / 0.8) * 100)))
              : undefined,
        source: 'biometric',
      });
    }
  } catch {
    // ignore
  }

  return results.sort((a, b) => b.checkInAt.localeCompare(a.checkInAt));
}

export async function listUserAttendance(personUid: string): Promise<AttendanceRecord[]> {
  const results: AttendanceRecord[] = [];
  const seen = new Set<string>();
  try {
    const snap = await getDocs(
      query(
        collection(db, 'attendance'),
        where('personUid', '==', personUid),
        limit(100),
      ),
    );
    for (const d of snap.docs) {
      const x = d.data();
      seen.add(d.id);
      results.push({
        id: d.id,
        idempotencyKey: String(x.idempotencyKey || d.id),
        personUid: String(x.personUid || personUid),
        userUid: x.userUid ? String(x.userUid) : undefined,
        name: String(x.name || ''),
        idNumber: String(x.idNumber || ''),
        department: String(x.department || ''),
        sessionId: String(x.sessionId || 'morning-check-in'),
        sessionName: String(x.sessionName || 'Session'),
        dateKey: String(x.dateKey || formatTimestamp(x.checkInAt).slice(0, 10)),
        status: (x.status as AttendanceStatus) || 'present',
        checkInAt: formatTimestamp(x.checkInAt),
        checkOutAt: x.checkOutAt ? formatTimestamp(x.checkOutAt) : undefined,
        source: (x.source as 'biometric' | 'manual' | 'correction') || 'biometric',
      });
    }
  } catch {
    // ignore if rules disallow
  }

  try {
    const histSnap = await getDocs(
      query(
        collection(db, 'recognitionHistory'),
        where('personUid', '==', personUid),
        limit(50),
      ),
    );
    for (const d of histSnap.docs) {
      const x = d.data();
      const iso = formatTimestamp(x.recognizedAt);
      const dk = iso.slice(0, 10);
      const sid = String(x.sessionId || 'morning-check-in');
      const key = `${sid}_${personUid}_${dk}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push({
        id: d.id,
        idempotencyKey: key,
        personUid,
        name: String(x.name || ''),
        idNumber: String(x.idNumber || ''),
        sessionId: sid,
        sessionName: 'Recognition Log',
        dateKey: dk,
        status: 'present',
        checkInAt: iso,
        source: 'biometric',
      });
    }
  } catch {
    // ignore
  }

  return results.sort((a, b) => b.checkInAt.localeCompare(a.checkInAt));
}

export async function logRecognitionEvent(entry: Omit<RecognitionLogEntry, 'id' | 'recognizedAt'>): Promise<void> {
  try {
    const sanitized = Object.fromEntries(
      Object.entries(entry).filter(([, value]) => value !== undefined),
    );
    await addDoc(collection(db, 'recognition_logs'), {
      ...sanitized,
      recognizedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal if log write is blocked
  }
}

export async function listRecognitionLogs(limitCount = 150): Promise<RecognitionLogEntry[]> {
  const items: RecognitionLogEntry[] = [];
  try {
    const snap = await getDocs(
      query(collection(db, 'recognition_logs'), orderBy('recognizedAt', 'desc'), limit(limitCount)),
    );
    for (const d of snap.docs) {
      const x = d.data();
      items.push({
        id: d.id,
        personUid: x.personUid ? String(x.personUid) : undefined,
        name: String(x.name || 'Unknown'),
        idNumber: x.idNumber ? String(x.idNumber) : undefined,
        status: x.status || 'recognized',
        distance: typeof x.distance === 'number' ? x.distance : undefined,
        confidenceScore: typeof x.confidenceScore === 'number' ? x.confidenceScore : undefined,
        qualityScore: typeof x.qualityScore === 'number' ? x.qualityScore : undefined,
        livenessPassed: typeof x.livenessPassed === 'boolean' ? x.livenessPassed : undefined,
        sessionId: x.sessionId ? String(x.sessionId) : undefined,
        recognizedAt: formatTimestamp(x.recognizedAt),
        operatorUid: x.operatorUid ? String(x.operatorUid) : undefined,
      });
    }
  } catch {
    // fallback to recognitionHistory
  }

  if (items.length === 0) {
    try {
      const snap = await getDocs(
        query(collection(db, 'recognitionHistory'), orderBy('recognizedAt', 'desc'), limit(limitCount)),
      );
      for (const d of snap.docs) {
        const x = d.data();
        items.push({
          id: d.id,
          personUid: x.personUid ? String(x.personUid) : undefined,
          name: String(x.name || 'Unknown'),
          idNumber: x.idNumber ? String(x.idNumber) : undefined,
          status: 'recognized',
          distance: typeof x.distance === 'number' ? x.distance : undefined,
          confidenceScore: typeof x.confidenceScore === 'number' ? x.confidenceScore : undefined,
          recognizedAt: formatTimestamp(x.recognizedAt),
        });
      }
    } catch {
      // ignore
    }
  }

  return items;
}

export async function writeAuditLog(entry: Omit<AuditLogEntry, 'id' | 'timestamp'>): Promise<void> {
  try {
    const sanitized = Object.fromEntries(
      Object.entries(entry).filter(([, value]) => value !== undefined),
    );
    await addDoc(collection(db, 'audit_logs'), {
      ...sanitized,
      timestamp: serverTimestamp(),
    });
  } catch {
    // ignore if rules block
  }
}

export async function listAuditLogs(limitCount = 150): Promise<AuditLogEntry[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'audit_logs'), orderBy('timestamp', 'desc'), limit(limitCount)),
    );
    return snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        action: String(x.action || ''),
        category: x.category || 'security',
        actorUid: String(x.actorUid || ''),
        actorEmail: String(x.actorEmail || ''),
        actorRole: (x.actorRole as UserRole) || 'user',
        targetId: x.targetId ? String(x.targetId) : undefined,
        targetLabel: x.targetLabel ? String(x.targetLabel) : undefined,
        details: String(x.details || ''),
        severity: x.severity || 'info',
        timestamp: formatTimestamp(x.timestamp),
      };
    });
  } catch {
    return [];
  }
}

export async function getSystemSettings(): Promise<SystemSettings> {
  try {
    const snap = await getDoc(doc(db, 'system_settings', 'global'));
    if (snap.exists()) {
      const merged = { ...DEFAULT_SETTINGS, ...snap.data() };
      try {
        localStorage.setItem('frs_external_api_url', merged.externalFastApiUrl || '');
      } catch {
        // ignore
      }
      return merged;
    }
  } catch {
    // ignore
  }
  try {
    const local = localStorage.getItem('frs_system_settings');
    if (local) return { ...DEFAULT_SETTINGS, ...JSON.parse(local) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export async function saveSystemSettings(settings: SystemSettings): Promise<void> {
  try {
    localStorage.setItem('frs_system_settings', JSON.stringify(settings));
    localStorage.setItem('frs_external_api_url', settings.externalFastApiUrl || '');
  } catch {
    // ignore
  }
  await setDoc(
    doc(db, 'system_settings', 'global'),
    { ...settings, updatedAt: serverTimestamp() },
    { merge: true },
  );
}

export async function listAttendanceSessions(): Promise<AttendanceSession[]> {
  try {
    const snap = await getDocs(collection(db, 'attendance_sessions'));
    if (!snap.empty) {
      return snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AttendanceSession, 'id'>),
      }));
    }
  } catch {
    // ignore
  }
  return DEFAULT_SESSIONS;
}

export async function saveAttendanceSession(session: AttendanceSession): Promise<void> {
  await setDoc(
    doc(db, 'attendance_sessions', session.id),
    {
      name: session.name,
      department: session.department,
      startTime: session.startTime,
      lateAfterTime: session.lateAfterTime,
      endTime: session.endTime,
      allowCheckOut: session.allowCheckOut,
      active: session.active,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export async function correctAttendanceRecord(
  recordId: string,
  newStatus: AttendanceStatus,
  reason: string,
  actorUid: string,
): Promise<void> {
  await updateDoc(doc(db, 'attendance', recordId), {
    status: newStatus,
    source: 'correction',
    correctionReason: reason,
    modifiedBy: actorUid,
    updatedAt: serverTimestamp(),
  });
}
