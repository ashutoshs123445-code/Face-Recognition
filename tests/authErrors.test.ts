import { describe, expect, it } from 'vitest';
import { mapEmailOtpApiError, mapFirebaseAuthError } from '../src/utils/authErrors';

describe('Auth Error Messages', () => {
  it('maps auth/operation-not-allowed in login mode cleanly', () => {
    const info = mapFirebaseAuthError({ code: 'auth/operation-not-allowed' }, 'login');
    expect(info.title).toContain('Email / Password');
    expect(info.message).toContain('Google');
  });

  it('maps auth/email-already-in-use cleanly in signup mode', () => {
    const info = mapFirebaseAuthError({ code: 'auth/email-already-in-use' }, 'signup');
    expect(info.title).toBe('Account already exists');
  });

  it('maps Email OTP provider_not_configured without exposing secrets', () => {
    const info = mapEmailOtpApiError({ code: 'provider_not_configured' });
    expect(info.title).toBe('Email delivery not yet active');
    expect(info.message).toContain('Brevo');
  });

  it('maps Email OTP cooldown_active and otp_expired clearly', () => {
    const cooldown = mapEmailOtpApiError({ code: 'cooldown_active', retryAfterSeconds: 42 });
    expect(cooldown.title).toBe('Please wait before resending');
    expect(cooldown.message).toContain('42');

    const expired = mapEmailOtpApiError({ code: 'otp_expired' });
    expect(expired.title).toBe('Verification code expired');
    expect(expired.message).toContain('5 minutes');
  });
});
