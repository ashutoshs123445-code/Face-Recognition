import React, { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from 'framer-motion';
import {
  Eye,
  EyeOff,
  ScanFace,
  Mail,
  Lock,
  ArrowLeft,
  Sun,
  Moon,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  RefreshCw,
  Clock,
  Sparkles,
  UserCheck,
  Shield,
} from 'lucide-react';
import {
  auth,
  db,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  updateProfile,
  doc,
  setDoc,
  serverTimestamp,
} from '../services/firebase';
import { useApp } from '../context/AppContext';
import {
  mapEmailOtpApiError,
  mapFirebaseAuthError,
  type AuthMode,
  type StructuredAuthError,
} from '../utils/authErrors';
import { OtpInputGrid } from './OtpInputGrid';
import type { EmailOtpPurpose } from '../services/emailOtpService';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '';

const GoogleMark: React.FC = () => (
  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.25 0-6-2.19-6.98-5.14H1.01v3.14C3.03 21.19 7.21 24 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.02 14.03c-.25-.74-.39-1.54-.39-2.36 0-.82.14-1.62.39-2.36V6.17H1.01C.37 7.45 0 8.88 0 10.37c0 1.49.37 2.92 1.01 4.2l4.01-3.14z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.03 2.81 1.01 6.86l4.01 3.14C6 6.94 8.75 4.75 12 4.75z"
    />
  </svg>
);

const AnimatedSuccessCheckmark: React.FC<{ reducedMotion: boolean | null }> = ({ reducedMotion }) => (
  <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
    <motion.div
      initial={reducedMotion ? undefined : { scale: 0.7, opacity: 0 }}
      animate={{ scale: [0.85, 1.12, 1], opacity: 1 }}
      transition={{ duration: 0.55, ease: 'easeOut' }}
      className="absolute inset-0 rounded-full bg-emerald-400/25 blur-lg"
    />
    <svg viewBox="0 0 80 80" className="relative h-20 w-20">
      <defs>
        <linearGradient id="successRing" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#34d399" />
          <stop offset="55%" stopColor="#06b6d4" />
          <stop offset="100%" stopColor="#3b82f6" />
        </linearGradient>
      </defs>
      <motion.circle
        cx="40"
        cy="40"
        r="34"
        fill="rgba(16, 185, 129, 0.12)"
        stroke="url(#successRing)"
        strokeWidth="3.5"
        strokeLinecap="round"
        initial={reducedMotion ? undefined : { pathLength: 0, rotate: -90 }}
        animate={{ pathLength: 1, rotate: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
      />
      <motion.path
        d="M25 41.5 L35.5 51.5 L55.5 29.5"
        fill="none"
        stroke="#34d399"
        strokeWidth="4.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reducedMotion ? undefined : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.38, delay: 0.25, ease: 'easeOut' }}
      />
    </svg>
  </div>
);

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function maskEmailAddress(email: string): string {
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 1) return trimmed;
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, Math.min(5, local.length - visible.length)))}${domain}`;
}

interface OtpSessionState {
  email: string;
  userName?: string;
  purpose: EmailOtpPurpose;
  expiresAt: number;
  resendAvailableAt: number;
}

const cardMotion = {
  initial: { opacity: 0, y: 18, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -14, scale: 0.985 },
  transition: { type: 'spring' as const, stiffness: 310, damping: 28, mass: 0.85 },
};

const FLOATING_MOTES = [
  { id: 1, left: '12%', top: '18%', size: 6, delay: 0, dur: 7 },
  { id: 2, left: '84%', top: '22%', size: 8, delay: 1.2, dur: 9 },
  { id: 3, left: '22%', top: '76%', size: 5, delay: 0.6, dur: 8 },
  { id: 4, left: '76%', top: '78%', size: 7, delay: 1.8, dur: 10 },
  { id: 5, left: '52%', top: '12%', size: 4, delay: 0.9, dur: 6.5 },
];

export const AuthViews: React.FC = () => {
  const { theme, toggleTheme, pushToast, setHoldAuthTransition } = useApp();
  const prefersReduced = useReducedMotion();

  const [mode, setMode] = useState<AuthMode>('login');
  const [busy, setBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ text: string; type: 'info' | 'success' } | null>(null);
  const [authError, setAuthError] = useState<StructuredAuthError | null>(null);
  const [activeField, setActiveField] = useState<'none' | 'email' | 'password' | 'otp'>('none');

  // Login fields
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPw, setShowLoginPw] = useState(false);

  // Signup fields
  const [suName, setSuName] = useState('');
  const [suEmail, setSuEmail] = useState('');
  const [suPassword, setSuPassword] = useState('');
  const [suConfirm, setSuConfirm] = useState('');
  const [showSuPw, setShowSuPw] = useState(false);
  const [suId, setSuId] = useState('');
  const [suCourse, setSuCourse] = useState('');
  const [suCollege, setSuCollege] = useState('');
  const [suPhone, setSuPhone] = useState('');
  const [suAddress, setSuAddress] = useState('');
  const [suConsent, setSuConsent] = useState(false);

  // Forgot password field
  const [forgotEmail, setForgotEmail] = useState('');

  // Email OTP state
  const [otpSession, setOtpSession] = useState<OtpSessionState | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpVerifiedWave, setOtpVerifiedWave] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Success screen details
  const [successCopy, setSuccessCopy] = useState<{
    title: string;
    subtitle: string;
    showReturnButton?: boolean;
  }>({
    title: 'Email Verified & Authenticated',
    subtitle: 'Preparing your biometric attendance workspace...',
  });

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      setAuthError(mapFirebaseAuthError(err, 'login'));
    });
  }, []);

  // Countdown tick while on OTP step
  useEffect(() => {
    if (mode !== 'otp') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [mode]);

  const switchMode = (next: AuthMode) => {
    setStatusNotice(null);
    setAuthError(null);
    setActiveField('none');
    if (next === 'forgot' && loginEmail.trim() && !forgotEmail.trim()) {
      setForgotEmail(loginEmail.trim());
    }
    setMode(next);
  };

  const requestEmailOtp = useCallback(
    async (params: { email: string; userName?: string; purpose: EmailOtpPurpose }): Promise<boolean> => {
      setAuthError(null);
      setStatusNotice({ text: 'Sending 6-digit verification code to your email...', type: 'info' });
      try {
        const resp = await fetch(`${API_BASE}/api/v1/auth/email-otp/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          sent?: boolean;
          code?: string;
          error?: string;
          expiresAt?: number;
          resendAvailableAt?: number;
          retryAfterSeconds?: number;
        };

        if (!resp.ok || !data.sent) {
          setStatusNotice(null);
          setAuthError(mapEmailOtpApiError(data));
          return false;
        }

        const now = Date.now();
        setOtpSession({
          email: params.email.trim().toLowerCase(),
          userName: params.userName?.trim(),
          purpose: params.purpose,
          expiresAt: data.expiresAt || now + 5 * 60 * 1000,
          resendAvailableAt: data.resendAvailableAt || now + 60 * 1000,
        });
        setOtpCode('');
        setOtpVerifiedWave(false);
        setNowMs(now);
        setStatusNotice({
          text: `Verification code sent to ${params.email.trim()}. Valid for 5 minutes.`,
          type: 'success',
        });
        setMode('otp');
        return true;
      } catch {
        setStatusNotice(null);
        setAuthError({
          code: 'network/otp-send',
          title: 'Connection error',
          message: 'Unable to reach verification server. Check your connection and try again.',
        });
        return false;
      }
    },
    [],
  );

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const email = loginEmail.trim();
    if (!email || !loginPassword) {
      setAuthError({
        code: 'validation/missing-fields',
        title: 'Missing credentials',
        message: 'Enter both your email address and password to continue.',
      });
      return;
    }
    setBusy(true);
    await requestEmailOtp({ email, purpose: 'login' });
    setBusy(false);
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!suName.trim() || !suEmail.trim() || !suPassword) {
      setAuthError({
        code: 'validation/missing-fields',
        title: 'Required fields missing',
        message: 'Full name, email address, and password are required.',
      });
      return;
    }
    if (suPassword.length < 6) {
      setAuthError({
        code: 'validation/weak-password',
        title: 'Password too short',
        message: 'Password must be at least 6 characters long.',
      });
      return;
    }
    if (suPassword !== suConfirm) {
      setAuthError({
        code: 'validation/password-mismatch',
        title: 'Passwords do not match',
        message: 'Make sure both password fields match.',
      });
      return;
    }
    if (!suConsent) {
      setAuthError({
        code: 'validation/consent-required',
        title: 'Biometric consent required',
        message: 'Please review and acknowledge the biometric privacy and consent notice.',
      });
      return;
    }

    setBusy(true);
    await requestEmailOtp({
      email: suEmail.trim(),
      userName: suName.trim(),
      purpose: 'signup',
    });
    setBusy(false);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const email = forgotEmail.trim();
    if (!email) {
      setAuthError({
        code: 'validation/missing-email',
        title: 'Email required',
        message: 'Enter the email address associated with your account.',
      });
      return;
    }
    setBusy(true);
    await requestEmailOtp({ email, purpose: 'reset' });
    setBusy(false);
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    if (!otpSession || busy || otpVerifiedWave) return;
    const candidate = (codeOverride ?? otpCode).trim();
    if (!/^\d{6}$/.test(candidate)) {
      setAuthError({
        code: 'invalid_otp_format',
        title: '6-digit OTP required',
        message: 'Enter all 6 digits from the verification email.',
      });
      return;
    }

    setBusy(true);
    setAuthError(null);
    setStatusNotice({ text: 'Verifying your 6-digit code...', type: 'info' });

    try {
      const resp = await fetch(`${API_BASE}/api/v1/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: otpSession.email,
          otp: candidate,
          purpose: otpSession.purpose,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        verified?: boolean;
        code?: string;
        error?: string;
        verificationToken?: string;
      };

      if (!resp.ok || !data.verified) {
        setStatusNotice(null);
        setAuthError(mapEmailOtpApiError(data));
        setBusy(false);
        return;
      }

      setOtpVerifiedWave(true);
      setStatusNotice(null);

      if (otpSession.purpose === 'reset') {
        await sendPasswordResetEmail(auth, otpSession.email);
        setSuccessCopy({
          title: 'Email Verified & Reset Sent',
          subtitle: `A secure password reset link has been sent to ${otpSession.email}.`,
          showReturnButton: true,
        });
        setMode('success');
        setBusy(false);
        return;
      }

      // Hold WorkspaceRouter transition so user experiences the animated checkmark celebration
      setHoldAuthTransition(true);
      try {
        if (otpSession.purpose === 'login') {
          await signInWithEmailAndPassword(auth, otpSession.email, loginPassword);
          setSuccessCopy({
            title: 'Email Verified & Signed In',
            subtitle: 'Entering your Face Recognition System 2.0 workspace...',
          });
        } else {
          const cred = await createUserWithEmailAndPassword(auth, otpSession.email, suPassword);
          try {
            await updateProfile(cred.user, { displayName: suName.trim() });
          } catch {
            // non-blocking
          }
          const profilePayload = {
            name: suName.trim(),
            email: otpSession.email,
            idNumber: suId.trim(),
            course: suCourse.trim(),
            department: suCourse.trim(),
            college: suCollege.trim(),
            phone: suPhone.trim(),
            address: suAddress.trim(),
            biometricConsent: true,
            emailOtpVerified: true,
          };
          try {
            await setDoc(
              doc(db, 'users', cred.user.uid),
              {
                ...profilePayload,
                role: 'user',
                status: 'active',
                consentUpdatedAt: serverTimestamp(),
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
              { merge: true },
            );
          } catch {
            try {
              localStorage.setItem(
                `frs_pending_profile_${cred.user.uid}`,
                JSON.stringify(profilePayload),
              );
            } catch {
              // ignore storage quota
            }
          }
          pushToast({
            title: 'Account verified & created',
            description: `Welcome, ${suName.trim()}.`,
            variant: 'success',
          });
          setSuccessCopy({
            title: 'Account Created & Verified',
            subtitle: `Welcome aboard, ${suName.trim()}. Launching your profile...`,
          });
        }

        setMode('success');
        window.setTimeout(() => {
          setHoldAuthTransition(false);
        }, prefersReduced ? 300 : 1200);
      } catch (firebaseErr) {
        setHoldAuthTransition(false);
        setOtpVerifiedWave(false);
        setMode(otpSession.purpose === 'signup' ? 'signup' : 'login');
        setAuthError(
          mapFirebaseAuthError(firebaseErr, otpSession.purpose === 'signup' ? 'signup' : 'login'),
        );
      }
    } catch {
      setHoldAuthTransition(false);
      setOtpVerifiedWave(false);
      setStatusNotice(null);
      setAuthError({
        code: 'network/otp-verify',
        title: 'Verification request failed',
        message: 'Check your internet connection and try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpSession || busy) return;
    setBusy(true);
    await requestEmailOtp({
      email: otpSession.email,
      userName: otpSession.userName,
      purpose: otpSession.purpose,
    });
    setBusy(false);
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setAuthError(null);
    setStatusNotice({ text: 'Opening Google authentication...', type: 'info' });
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      setHoldAuthTransition(true);
      await signInWithPopup(auth, provider);
      setStatusNotice(null);
      setSuccessCopy({
        title: 'Google Sign-In Verified',
        subtitle: 'Entering your Face Recognition System 2.0 workspace...',
      });
      setMode('success');
      window.setTimeout(() => {
        setHoldAuthTransition(false);
      }, prefersReduced ? 250 : 950);
    } catch (err) {
      setHoldAuthTransition(false);
      setStatusNotice(null);
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, provider);
          return;
        } catch (redirErr) {
          setAuthError(mapFirebaseAuthError(redirErr, 'login'));
        }
      } else {
        setAuthError(mapFirebaseAuthError(err, 'login'));
      }
    } finally {
      setBusy(false);
    }
  };

  const expiresRemainingSec = otpSession ? Math.max(0, Math.ceil((otpSession.expiresAt - nowMs) / 1000)) : 0;
  const cooldownRemainingSec = otpSession
    ? Math.max(0, Math.ceil((otpSession.resendAvailableAt - nowMs) / 1000))
    : 0;
  const otpExpired = mode === 'otp' && expiresRemainingSec === 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-br from-sky-50 via-indigo-50/70 to-slate-100 text-slate-900 dark:from-[#040814] dark:via-[#070E22] dark:to-[#0B1026] dark:text-slate-100 lg:grid lg:grid-cols-12">
        {/* Ambient Floating Blurred Orbs & Refraction Lights */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <div className="animate-orb-a absolute -top-28 -left-24 h-80 w-80 rounded-full bg-blue-500/25 blur-3xl dark:bg-blue-600/25 sm:h-[26rem] sm:w-[26rem]" />
          <div className="animate-orb-b absolute top-1/3 -right-24 h-72 w-72 rounded-full bg-violet-500/22 blur-3xl dark:bg-violet-600/22 sm:h-[24rem] sm:w-[24rem]" />
          <div className="animate-orb-a absolute -bottom-28 left-1/3 h-72 w-72 rounded-full bg-cyan-400/22 blur-3xl dark:bg-cyan-500/18 sm:h-[22rem] sm:w-[22rem]" />

          {/* Subtle drifting specular particles */}
          {!prefersReduced &&
            FLOATING_MOTES.map((mote) => (
              <motion.span
                key={mote.id}
                className="absolute rounded-full bg-white/60 shadow-[0_0_12px_rgba(56,189,248,0.65)] dark:bg-cyan-300/40"
                style={{
                  left: mote.left,
                  top: mote.top,
                  width: mote.size,
                  height: mote.size,
                }}
                animate={{
                  y: [0, -18, 0],
                  opacity: [0.25, 0.75, 0.25],
                }}
                transition={{
                  duration: mote.dur,
                  delay: mote.delay,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
              />
            ))}
        </div>

        {/* Left Desktop Glass Brand Showcase */}
        <div className="relative z-10 hidden flex-col justify-between border-r border-white/40 bg-slate-900/90 p-12 text-slate-100 backdrop-blur-xl lg:col-span-5 lg:flex dark:border-white/10 dark:bg-[#060B19]/75">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-400/35 bg-gradient-to-br from-blue-500/25 to-violet-500/25 text-cyan-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]">
              <ScanFace className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-bold tracking-tight text-white">
                Face Recognition System 2.0
              </span>
              <span className="block text-xs text-cyan-300/80">
                Biometric Access & Smart Attendance
              </span>
            </div>
          </div>

          <div className="my-auto max-w-md space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-medium text-cyan-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
              <span>Email OTP + Liveness Verified Authentication</span>
            </div>

            <h1 className="text-balance text-3xl leading-tight font-bold tracking-tight text-white">
              Biometric attendance built for accuracy, privacy, and auditability.
            </h1>

            <p className="text-sm leading-relaxed text-slate-300">
              Multi-sample facial enrollment with quality gates, 6-digit Email OTP identity checks,
              idempotent attendance recording, and role-based access control.
            </p>

            <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.04] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <p className="text-xs leading-relaxed text-slate-300">
                  Cryptographic 6-digit Email OTP verification with 5-minute expiration and rate limiting.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <p className="text-xs leading-relaxed text-slate-300">
                  Single-face lock with brightness, sharpness, and pose validation prior to matching.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
                <p className="text-xs leading-relaxed text-slate-300">
                  Consent-first enrollment with full CSV, PDF, and security audit reporting.
                </p>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400">
            Encrypted transport · Protected biometric descriptors · Role-based access control
          </p>
        </div>

        {/* Right Interactive Liquid Glass Column */}
        <div className="relative z-10 flex min-h-screen flex-col justify-between px-3.5 py-5 sm:px-8 lg:col-span-7 lg:px-14">
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/60 bg-white/70 text-blue-600 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-white/10 dark:text-cyan-400">
                <ScanFace className="h-4 w-4" />
              </div>
              <span className="text-sm font-bold tracking-tight whitespace-nowrap">
                Face Recognition System 2.0
              </span>
            </div>

            <div className="ml-auto">
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { scale: 1.03 }}
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                onClick={toggleTheme}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/60 bg-white/70 px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur-md transition hover:bg-white/90 whitespace-nowrap dark:border-white/15 dark:bg-white/10 dark:text-slate-100 dark:hover:bg-white/15"
                aria-label="Toggle color theme"
              >
                {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-indigo-600" />}
                <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
              </motion.button>
            </div>
          </div>

          {/* Center Floating Glass Card */}
          <div className="mx-auto my-6 w-full max-w-[448px]">
            <motion.div
              animate={
                prefersReduced || activeField !== 'none'
                  ? { y: 0 }
                  : { y: [0, -4, 0] }
              }
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            >
              <div className="liquid-glass-card overflow-hidden rounded-[28px] p-5 sm:p-8">
                {/* Subtle internal specular light arc */}
                <div
                  className="pointer-events-none absolute -top-24 left-1/2 h-44 w-72 -translate-x-1/2 rounded-full bg-gradient-to-b from-white/50 to-transparent blur-2xl dark:from-cyan-400/15"
                  aria-hidden="true"
                />

                <AnimatePresence mode="wait">
                  {mode === 'login' && (
                    <motion.div
                      key="view-login"
                      {...cardMotion}
                      className="relative space-y-5"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <div className="space-y-1">
                          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl dark:text-white">
                            Welcome back
                          </h2>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            Sign in with Google or verify via 6-digit Email OTP.
                          </p>
                        </div>
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/60 bg-gradient-to-br from-blue-500/15 to-violet-500/15 text-blue-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-white/15 dark:text-cyan-300">
                          <ScanFace className="h-5 w-5" />
                        </div>
                      </div>

                      <motion.button
                        type="button"
                        disabled={busy}
                        whileHover={prefersReduced ? undefined : { y: -1.5, scale: 1.01 }}
                        whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                        onClick={handleGoogleSignIn}
                        className="liquid-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:outline-none disabled:opacity-55 whitespace-nowrap"
                      >
                        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-white shadow-xs">
                          <GoogleMark />
                        </span>
                        <span>{busy ? 'Connecting...' : 'Continue with Google'}</span>
                      </motion.button>

                      <div className="flex items-center gap-3 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <span className="h-px flex-1 bg-slate-300/60 dark:bg-white/15" />
                        <span className="whitespace-nowrap">Or sign in with Email OTP</span>
                        <span className="h-px flex-1 bg-slate-300/60 dark:bg-white/15" />
                      </div>

                      <form onSubmit={handleLoginSubmit} className="space-y-4">
                        <div>
                          <label
                            htmlFor="loginEmail"
                            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            Email address
                          </label>
                          <div className="relative">
                            <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                              id="loginEmail"
                              type="email"
                              value={loginEmail}
                              onFocus={() => setActiveField('email')}
                              onBlur={() => setActiveField('none')}
                              onChange={(e) => setLoginEmail(e.target.value)}
                              placeholder="name@organization.edu"
                              autoComplete="email"
                              className="liquid-glass-input min-h-[44px] w-full rounded-xl py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <label
                              htmlFor="loginPassword"
                              className="text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              Password
                            </label>
                            <button
                              type="button"
                              onClick={() => switchMode('forgot')}
                              className="text-xs font-semibold text-blue-600 transition hover:text-blue-700 hover:underline dark:text-cyan-400 dark:hover:text-cyan-300"
                            >
                              Forgot password?
                            </button>
                          </div>
                          <div className="relative">
                            <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                              id="loginPassword"
                              type={showLoginPw ? 'text' : 'password'}
                              value={loginPassword}
                              onFocus={() => setActiveField('password')}
                              onBlur={() => setActiveField('none')}
                              onChange={(e) => setLoginPassword(e.target.value)}
                              placeholder="Enter your password"
                              autoComplete="current-password"
                              className="liquid-glass-input min-h-[44px] w-full rounded-xl py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowLoginPw((v) => !v)}
                              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
                              aria-label={showLoginPw ? 'Hide password' : 'Show password'}
                            >
                              {showLoginPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                        </div>

                        <motion.button
                          type="submit"
                          disabled={busy}
                          whileHover={prefersReduced ? undefined : { y: -1, scale: 1.01 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-900/10 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-slate-800 disabled:opacity-55 dark:border-white/20 dark:bg-white/15 dark:hover:bg-white/20"
                        >
                          <Shield className="h-4 w-4 text-cyan-300" />
                          <span>{busy ? 'Sending Email OTP...' : 'Continue & Verify Email OTP'}</span>
                        </motion.button>
                      </form>

                      <p className="pt-1 text-center text-xs text-slate-600 dark:text-slate-300">
                        New to this organization?{' '}
                        <button
                          type="button"
                          onClick={() => switchMode('signup')}
                          className="font-bold text-blue-600 hover:underline dark:text-cyan-400"
                        >
                          Create an account
                        </button>
                      </p>
                    </motion.div>
                  )}

                  {mode === 'signup' && (
                    <motion.div
                      key="view-signup"
                      {...cardMotion}
                      className="relative space-y-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => switchMode('login')}
                            className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Sign In
                          </button>
                          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                            Create Account
                          </h2>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            Verify your email via OTP before activating biometric access.
                          </p>
                        </div>
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/60 bg-gradient-to-br from-blue-500/15 to-violet-500/15 text-blue-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-white/15 dark:text-cyan-300">
                          <UserCheck className="h-5 w-5" />
                        </div>
                      </div>

                      <form onSubmit={handleSignupSubmit} className="space-y-3">
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            value={suName}
                            onFocus={() => setActiveField('email')}
                            onBlur={() => setActiveField('none')}
                            onChange={(e) => setSuName(e.target.value)}
                            placeholder="Full name *"
                            className="liquid-glass-input min-h-[42px] rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                          <input
                            value={suId}
                            onChange={(e) => setSuId(e.target.value)}
                            placeholder="Roll / Employee ID"
                            className="liquid-glass-input min-h-[42px] rounded-xl px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                        </div>

                        <input
                          type="email"
                          value={suEmail}
                          onFocus={() => setActiveField('email')}
                          onBlur={() => setActiveField('none')}
                          onChange={(e) => setSuEmail(e.target.value)}
                          placeholder="Email address *"
                          autoComplete="email"
                          className="liquid-glass-input min-h-[42px] w-full rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                        />

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <div className="relative">
                            <input
                              type={showSuPw ? 'text' : 'password'}
                              value={suPassword}
                              onFocus={() => setActiveField('password')}
                              onBlur={() => setActiveField('none')}
                              onChange={(e) => setSuPassword(e.target.value)}
                              placeholder="Password (min 6) *"
                              autoComplete="new-password"
                              className="liquid-glass-input min-h-[42px] w-full rounded-xl py-2 pr-9 pl-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                            />
                            <button
                              type="button"
                              onClick={() => setShowSuPw((v) => !v)}
                              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              aria-label="Toggle password visibility"
                            >
                              {showSuPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          <input
                            type={showSuPw ? 'text' : 'password'}
                            value={suConfirm}
                            onFocus={() => setActiveField('password')}
                            onBlur={() => setActiveField('none')}
                            onChange={(e) => setSuConfirm(e.target.value)}
                            placeholder="Confirm password *"
                            autoComplete="new-password"
                            className="liquid-glass-input min-h-[42px] rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            value={suCourse}
                            onChange={(e) => setSuCourse(e.target.value)}
                            placeholder="Department / Course"
                            className="liquid-glass-input min-h-[42px] rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                          <input
                            value={suCollege}
                            onChange={(e) => setSuCollege(e.target.value)}
                            placeholder="Organization / College"
                            className="liquid-glass-input min-h-[42px] rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                        </div>

                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                          <input
                            type="tel"
                            value={suPhone}
                            onChange={(e) => setSuPhone(e.target.value)}
                            placeholder="Contact number (optional)"
                            className="liquid-glass-input min-h-[42px] rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                          <input
                            value={suAddress}
                            onChange={(e) => setSuAddress(e.target.value)}
                            placeholder="Address (optional)"
                            className="liquid-glass-input min-h-[42px] rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                          />
                        </div>

                        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-300/60 bg-white/55 p-3 text-xs leading-relaxed text-slate-700 dark:border-white/10 dark:bg-slate-950/45 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={suConsent}
                            onChange={(e) => setSuConsent(e.target.checked)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                          />
                          <span>
                            I consent to processing facial geometry descriptors solely for attendance
                            verification. Raw photos are not retained after template generation.
                          </span>
                        </label>

                        <motion.button
                          type="submit"
                          disabled={busy}
                          whileHover={prefersReduced ? undefined : { y: -1, scale: 1.01 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          className="liquid-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-55"
                        >
                          <UserCheck className="h-4 w-4" />
                          <span>{busy ? 'Sending Email OTP...' : 'Verify Email & Create Account'}</span>
                        </motion.button>
                      </form>
                    </motion.div>
                  )}

                  {mode === 'forgot' && (
                    <motion.div
                      key="view-forgot"
                      {...cardMotion}
                      className="relative space-y-5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() => switchMode('login')}
                            className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Back to Sign In
                          </button>
                          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                            Reset Password
                          </h2>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            Verify your email with a 6-digit OTP to receive a reset link.
                          </p>
                        </div>
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/60 bg-gradient-to-br from-blue-500/15 to-violet-500/15 text-blue-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-white/15 dark:text-cyan-300">
                          <KeyRound className="h-5 w-5" />
                        </div>
                      </div>

                      <form onSubmit={handleForgotSubmit} className="space-y-4">
                        <div>
                          <label
                            htmlFor="forgotEmail"
                            className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200"
                          >
                            Account email address
                          </label>
                          <div className="relative">
                            <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                            <input
                              id="forgotEmail"
                              type="email"
                              value={forgotEmail}
                              onFocus={() => setActiveField('email')}
                              onBlur={() => setActiveField('none')}
                              onChange={(e) => setForgotEmail(e.target.value)}
                              placeholder="name@organization.edu"
                              autoComplete="email"
                              className="liquid-glass-input min-h-[44px] w-full rounded-xl py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <motion.button
                          type="submit"
                          disabled={busy}
                          whileHover={prefersReduced ? undefined : { y: -1, scale: 1.01 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          className="liquid-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-55"
                        >
                          <KeyRound className="h-4 w-4" />
                          <span>{busy ? 'Sending Code...' : 'Send 6-Digit Email OTP'}</span>
                        </motion.button>
                      </form>
                    </motion.div>
                  )}

                  {mode === 'otp' && otpSession && (
                    <motion.div
                      key="view-otp"
                      {...cardMotion}
                      className="relative space-y-5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              switchMode(
                                otpSession.purpose === 'signup'
                                  ? 'signup'
                                  : otpSession.purpose === 'reset'
                                    ? 'forgot'
                                    : 'login',
                              )
                            }
                            className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                            Change email
                          </button>
                          <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                            Verify Your Email
                          </h2>
                          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                            Enter the 6-digit code sent to{' '}
                            <span className="font-semibold text-slate-900 dark:text-cyan-300">
                              {maskEmailAddress(otpSession.email)}
                            </span>
                          </p>
                        </div>
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-white/60 bg-gradient-to-br from-blue-500/15 to-violet-500/15 text-blue-600 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] dark:border-white/15 dark:text-cyan-300">
                          <Mail className="h-5 w-5" />
                        </div>
                      </div>

                      <div
                        className="space-y-4"
                        onFocus={() => setActiveField('otp')}
                        onBlur={() => setActiveField('none')}
                      >
                        <OtpInputGrid
                          value={otpCode}
                          onChange={(next) => {
                            setOtpCode(next);
                            if (authError) setAuthError(null);
                          }}
                          onComplete={(fullCode) => {
                            if (!otpExpired) {
                              void handleVerifyOtp(fullCode);
                            }
                          }}
                          disabled={busy || otpExpired}
                          hasError={Boolean(authError)}
                          isSuccess={otpVerifiedWave}
                        />

                        {/* Live Expiry & Cooldown Status Strip */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-300/50 bg-white/55 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-slate-950/45">
                          <div className="flex items-center gap-1.5 font-medium">
                            <Clock
                              className={`h-3.5 w-3.5 ${
                                otpExpired
                                  ? 'text-rose-500'
                                  : expiresRemainingSec <= 60
                                    ? 'text-amber-500'
                                    : 'text-blue-600 dark:text-cyan-400'
                              }`}
                            />
                            <span
                              className={`tabular-nums ${
                                otpExpired
                                  ? 'font-semibold text-rose-600 dark:text-rose-400'
                                  : 'text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {otpExpired
                                ? 'Code expired'
                                : `Expires in ${formatClock(expiresRemainingSec)}`}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={busy || cooldownRemainingSec > 0}
                            onClick={handleResendOtp}
                            className="inline-flex items-center gap-1.5 font-semibold text-blue-600 transition hover:text-blue-700 disabled:cursor-not-allowed disabled:text-slate-400 dark:text-cyan-400 dark:hover:text-cyan-300 dark:disabled:text-slate-500"
                          >
                            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                            <span className="tabular-nums">
                              {cooldownRemainingSec > 0
                                ? `Resend in ${cooldownRemainingSec}s`
                                : 'Resend OTP'}
                            </span>
                          </button>
                        </div>

                        <motion.button
                          type="button"
                          disabled={busy || otpExpired || otpCode.length !== 6}
                          whileHover={prefersReduced ? undefined : { y: -1, scale: 1.01 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          onClick={() => void handleVerifyOtp()}
                          className="liquid-btn-primary inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white transition disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                          <span>
                            {busy
                              ? 'Verifying Code...'
                              : otpSession.purpose === 'signup'
                                ? 'Verify & Create Account'
                                : otpSession.purpose === 'reset'
                                  ? 'Verify & Send Reset Link'
                                  : 'Verify & Sign In'}
                          </span>
                        </motion.button>
                      </div>
                    </motion.div>
                  )}

                  {mode === 'success' && (
                    <motion.div
                      key="view-success"
                      {...cardMotion}
                      className="relative space-y-5 py-4 text-center"
                    >
                      <AnimatedSuccessCheckmark reducedMotion={prefersReduced} />
                      <div className="space-y-1.5">
                        <h2 className="text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                          {successCopy.title}
                        </h2>
                        <p className="mx-auto max-w-xs text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {successCopy.subtitle}
                        </p>
                      </div>

                      {successCopy.showReturnButton && (
                        <motion.button
                          type="button"
                          whileHover={prefersReduced ? undefined : { y: -1, scale: 1.01 }}
                          whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                          onClick={() => switchMode('login')}
                          className="liquid-btn-primary inline-flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
                        >
                          Return to Sign In
                        </motion.button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Status Notice Banner */}
                <AnimatePresence>
                  {statusNotice && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      role="status"
                      className={`mt-4 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs backdrop-blur-md ${
                        statusNotice.type === 'success'
                          ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                          : 'border-cyan-500/35 bg-cyan-500/12 text-cyan-900 dark:text-cyan-100'
                      }`}
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="leading-relaxed">{statusNotice.text}</span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Structured Error Banner */}
                <AnimatePresence>
                  {authError && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      role="alert"
                      className="mt-4 rounded-xl border border-rose-500/35 bg-rose-500/12 p-3.5 text-xs text-rose-900 backdrop-blur-md dark:text-rose-100"
                    >
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="font-bold">{authError.title}</p>
                          <p className="leading-relaxed opacity-90">{authError.message}</p>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>

          {/* Footer */}
          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            Face Recognition System 2.0 · Biometric Access & Smart Attendance
          </p>
        </div>
      </div>
    </MotionConfig>
  );
};
