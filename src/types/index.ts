export type UserRole = 'super_admin' | 'admin' | 'operator' | 'user';

export type AccountStatus = 'active' | 'deactivated';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  idNumber: string;
  course: string;
  college: string;
  department?: string;
  phone: string;
  address: string;
  role: UserRole;
  status: AccountStatus;
  biometricConsent?: boolean;
  consentUpdatedAt?: string;
  enrolledSamplesCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PersonRecord {
  uid: string;
  userUid?: string;
  name: string;
  idNumber: string;
  course: string;
  college: string;
  department?: string;
  phone: string;
  address: string;
  descriptors?: {
    sample1?: number[];
    sample2?: number[];
    sample3?: number[];
  } | number[][];
  descriptor?: number[];
  embeddingModel?: string;
  qualityScores?: number[];
  enrolledBy?: string;
  consentGranted?: boolean;
  active?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BiometricQualityReport {
  faceCount: number;
  singleFaceOk: boolean;
  brightness: number; // 0 - 255
  brightnessOk: boolean;
  contrast: number;
  sharpness: number; // Laplacian variance
  sharpnessOk: boolean;
  faceAreaRatio: number;
  framingOk: boolean;
  yawAngle: number; // approx -1 (left) to +1 (right)
  rollDegrees: number;
  leftEar: number;
  rightEar: number;
  eyesOpen: boolean;
  overallScore: number; // 0 - 100
  passed: boolean;
  issues: string[];
}

export type LivenessStepType = 'blink' | 'turn_left' | 'turn_right' | 'center';

export interface LivenessChallenge {
  challengeId: string;
  nonce: string;
  steps: LivenessStepType[];
  issuedAt: number;
  expiresAt: number;
}

export interface LivenessProgress {
  challengeId: string;
  currentStepIndex: number;
  completedSteps: LivenessStepType[];
  blinkDetected: boolean;
  motionVariance: number;
  passed: boolean;
  token?: string;
  limitationNote: string;
}

export interface RecognitionMatchResult {
  matched: boolean;
  person: PersonRecord | null;
  distance: number;
  cosineSimilarity: number;
  confidenceScore: number; // calibrated 0-100 display score
  secondBestDistance: number;
  margin: number;
  reason: 'verified' | 'ambiguous' | 'below_threshold' | 'no_enrolled_people' | 'multi_face' | 'low_quality' | 'liveness_failed';
}

export type AttendanceStatus = 'present' | 'late' | 'absent' | 'excused' | 'checked_out';

export interface AttendanceSession {
  id: string;
  name: string;
  department: string;
  startTime: string; // HH:mm
  lateAfterTime: string; // HH:mm
  endTime: string; // HH:mm
  allowCheckOut: boolean;
  active: boolean;
}

export interface AttendanceRecord {
  id: string;
  idempotencyKey?: string;
  personUid: string;
  userUid?: string;
  name: string;
  idNumber: string;
  department?: string;
  sessionId: string;
  sessionName: string;
  dateKey: string; // YYYY-MM-DD
  status: AttendanceStatus;
  checkInAt: string;
  checkOutAt?: string;
  distance?: number;
  confidenceScore?: number;
  livenessVerified?: boolean;
  source: 'biometric' | 'manual' | 'correction';
  modifiedBy?: string;
  correctionReason?: string;
  createdAt?: unknown;
}

export interface RecognitionLogEntry {
  id: string;
  personUid?: string;
  name: string;
  idNumber?: string;
  status: 'recognized' | 'rejected_unknown' | 'rejected_ambiguous' | 'rejected_quality' | 'rejected_multiface' | 'rejected_liveness';
  distance?: number;
  confidenceScore?: number;
  qualityScore?: number;
  livenessPassed?: boolean;
  sessionId?: string;
  recognizedAt: string;
  operatorUid?: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  category: 'auth' | 'enrollment' | 'recognition' | 'attendance' | 'user_management' | 'security' | 'settings';
  actorUid: string;
  actorEmail: string;
  actorRole: UserRole;
  targetId?: string;
  targetLabel?: string;
  details: string;
  severity: 'info' | 'warning' | 'critical';
  timestamp: string;
}

export interface SystemSettings {
  recognitionThreshold: number; // default 0.46 (Euclidean distance)
  ambiguityMargin: number; // default 0.04
  minQualityScore: number; // default 60
  minSharpness: number; // default 18
  minBrightness: number; // default 45
  maxBrightness: number; // default 220
  requireLivenessChallenge: boolean;
  stabilityFramesRequired: number;
  defaultSessionId: string;
  retentionDays: number;
  apiBackendMode: 'auto' | 'browser_only' | 'external_fastapi';
  externalFastApiUrl: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'warning' | 'error' | 'info';
}

export type AppRoute =
  | 'dashboard'
  | 'register'
  | 'recognize'
  | 'attendance'
  | 'users'
  | 'profile'
  | 'analytics'
  | 'settings'
  | 'security'
  | 'audit';
