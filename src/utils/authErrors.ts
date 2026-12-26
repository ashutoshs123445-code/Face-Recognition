export type AuthMode = 'login' | 'signup' | 'otp' | 'forgot' | 'success';

export interface StructuredAuthError {
  code: string;
  title: string;
  message: string;
}

export function mapEmailOtpApiError(payload: {
  code?: string;
  error?: string;
  retryAfterSeconds?: number;
}): StructuredAuthError {
  const code = payload.code || 'otp/error';

  switch (code) {
    case 'provider_not_configured':
      return {
        code,
        title: 'Email delivery not yet active',
        message:
          payload.error ||
          'Server email credentials are not configured yet. Please sign in with Google or configure Brevo / Gmail SMTP in environment secrets.',
      };
    case 'cooldown_active':
      return {
        code,
        title: 'Please wait before resending',
        message:
          payload.error ||
          `You can request a fresh verification code in ${payload.retryAfterSeconds ?? 60} seconds.`,
      };
    case 'abuse_limit':
    case 'ip_rate_limited':
      return {
        code,
        title: 'Too many OTP requests',
        message:
          payload.error ||
          'Too many verification emails requested recently. Please wait a few minutes before retrying.',
      };
    case 'otp_expired':
      return {
        code,
        title: 'Verification code expired',
        message: 'Your 6-digit OTP expired after 5 minutes. Click Resend OTP to receive a new code.',
      };
    case 'too_many_attempts':
      return {
        code,
        title: 'Code invalidated',
        message: 'Too many incorrect attempts. Request a new 6-digit OTP to continue.',
      };
    case 'invalid_otp':
    case 'invalid_otp_format':
      return {
        code,
        title: 'Incorrect verification code',
        message: payload.error || 'Double-check the 6-digit OTP sent to your email and try again.',
      };
    case 'delivery_failed':
      return {
        code,
        title: 'Unable to deliver verification email',
        message:
          payload.error ||
          'The email provider rejected delivery. Verify the email address and try again.',
      };
    default:
      return {
        code,
        title: 'Verification error',
        message: payload.error || 'Could not complete email verification. Please try again.',
      };
  }
}

export function mapFirebaseAuthError(err: unknown, mode: AuthMode): StructuredAuthError {
  const e = err as { code?: string; message?: string } | null;
  const code = e?.code || 'auth/unknown';
  const contextLabel = mode === 'signup' ? 'Account signup' : 'Email / Password';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        code,
        title: `${contextLabel} is currently unavailable`,
        message: 'Please sign in with Google or try another enabled sign-in method.',
      };
    case 'auth/unauthorized-domain':
      return {
        code,
        title: 'Domain authorization required',
        message: 'Sign-in from this domain is currently blocked by project security settings.',
      };
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return {
        code,
        title: 'Too many attempts',
        message: 'Authentication rate limit reached temporarily. Wait a few minutes or sign in with Google.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        title: 'Popup blocked',
        message: 'Your browser blocked the sign-in popup. Switching to redirect sign-in...',
      };
    case 'auth/cancelled-popup-request':
    case 'auth/popup-closed-by-user':
      return {
        code,
        title: 'Sign-in cancelled',
        message: 'The sign-in window was closed before completing authentication. Please try again.',
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return {
        code,
        title: 'Invalid credentials',
        message: 'The email address or password you entered is incorrect.',
      };
    case 'auth/email-already-in-use':
      return {
        code,
        title: 'Account already exists',
        message: 'An account with this email is already registered. Sign in or continue with Google.',
      };
    case 'auth/invalid-email':
      return {
        code,
        title: 'Invalid email address',
        message: 'Please enter a properly formatted email address.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        title: 'Network error',
        message: 'Unable to connect. Check your internet connection and try again.',
      };
    default:
      return {
        code,
        title: 'Sign-in error',
        message: e?.message || 'Authentication failed. Please try again.',
      };
  }
}
