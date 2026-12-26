import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import type { Server } from 'http';
import {
  EmailOtpService,
  OTP_EXPIRY_MS,
  OTP_RESEND_COOLDOWN_MS,
  generateSecureOtp,
  renderOtpEmailHtml,
  sendEmailViaConfiguredProvider,
} from '../src/services/emailOtpService';
import { createApiApp } from '../server';

describe('Email OTP System & Template', () => {
  beforeEach(() => {
    delete process.env.BREVO_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_WEBHOOK_URL;
    delete process.env.EMAIL_WEBHOOK_SECRET;
    delete process.env.EMAIL_FROM;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.BREVO_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_WEBHOOK_URL;
    delete process.env.EMAIL_WEBHOOK_SECRET;
    delete process.env.EMAIL_FROM;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
  });

  it('generates cryptographically random 6-digit numeric OTP codes', () => {
    for (let i = 0; i < 25; i++) {
      const code = generateSecureOtp();
      expect(code).toMatch(/^\d{6}$/);
      expect(Number(code)).toBeGreaterThanOrEqual(100000);
      expect(Number(code)).toBeLessThanOrEqual(999999);
    }
  });

  it('renders the branded dark-navy gradient HTML email template and escapes HTML', () => {
    const rendered = renderOtpEmailHtml({
      userName: '<script>alert(1)</script>Ashutosh',
      otp: '482913',
      appName: 'PARAKH',
      expiresMinutes: 5,
    });

    expect(rendered.subject).toBe('Your Verification Code – PARAKH');
    expect(rendered.html).toContain('Verify Your Email Address');
    expect(rendered.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;Ashutosh');
    expect(rendered.html).not.toContain('<script>alert(1)</script>');
    expect(rendered.html).toContain('482913');
    expect(rendered.html).toContain('This code expires in 5 minutes.');
    expect(rendered.html).toContain('Never share this code with anyone.');
    expect(rendered.html).toContain('Our team will never ask you for your OTP.');
    expect(rendered.html).toContain("If you didn't request this verification, simply ignore this email.");
    expect(rendered.html).toContain('2026 PARAKH. All rights reserved.');
    expect(rendered.html).toContain('Secure Authentication System.');
    expect(rendered.html).toContain('#050814');
    expect(rendered.html).toContain('linear-gradient');
  });

  it('never fakes email delivery when no email provider env secrets are configured', async () => {
    const result = await sendEmailViaConfiguredProvider({
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>123456</p>',
      text: '123456',
    });

    expect(result.delivered).toBe(false);
    expect(result.code).toBe('provider_not_configured');
  });

  it('reports delivery honestly based on Brevo REST API confirmation', async () => {
    process.env.BREVO_API_KEY = 'test-brevo-key';
    process.env.EMAIL_FROM = 'noreply@example.com';

    const okFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messageId: '<msg-123>' }), { status: 201 }),
    );
    const okRes = await sendEmailViaConfiguredProvider({
      to: 'user@example.com',
      subject: 'Your Verification Code – PARAKH',
      html: '<p>998877</p>',
      text: '998877',
    });
    expect(okFetch).toHaveBeenCalledOnce();
    expect(okRes.delivered).toBe(true);
    expect(okRes.provider).toBe('brevo');
    expect(okRes.messageId).toBe('<msg-123>');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Unauthorized' }), { status: 401 }),
    );
    const failRes = await sendEmailViaConfiguredProvider({
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>998877</p>',
      text: '998877',
    });
    expect(failRes.delivered).toBe(false);
    expect(failRes.code).toBe('delivery_failed');
    expect(failRes.error).toContain('Unauthorized');

    process.env.BREVO_API_KEY = '"xkeysib-quoted-key"';
    const quotedFetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ messageId: '<msg-q>' }), { status: 201 }),
    );
    const quotedRes = await sendEmailViaConfiguredProvider({
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>998877</p>',
      text: '998877',
    });
    expect(quotedRes.delivered).toBe(true);
    expect((quotedFetch.mock.lastCall?.[1]?.headers as Record<string, string>)['api-key']).toBe('xkeysib-quoted-key');

    process.env.BREVO_API_KEY = 'xsmtpsib-wrong-key-type';
    const smtpKeyRes = await sendEmailViaConfiguredProvider({
      to: 'user@example.com',
      subject: 'Test',
      html: '<p>998877</p>',
      text: '998877',
    });
    expect(smtpKeyRes.delivered).toBe(false);
    expect(smtpKeyRes.error).toContain('xkeysib-');
  });

  it('supports Resend REST API and HTTPS Email Webhook delivery over Port 443', async () => {
    process.env.RESEND_API_KEY = 're_test_key';
    process.env.EMAIL_FROM = 'noreply@example.com';

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 're_msg_1' }), { status: 200 }),
    );
    const resendRes = await sendEmailViaConfiguredProvider({
      to: 'user@example.com',
      subject: 'Your Verification Code – PARAKH',
      html: '<p>112233</p>',
      text: '112233',
    });
    expect(resendRes.delivered).toBe(true);
    expect(resendRes.provider).toBe('resend');
    expect(resendRes.messageId).toBe('re_msg_1');

    delete process.env.RESEND_API_KEY;
    process.env.EMAIL_WEBHOOK_URL = 'https://script.google.com/macros/s/demo/exec';
    process.env.EMAIL_WEBHOOK_SECRET = 'sec_123';

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, messageId: 'gas_1' }), { status: 200 }),
    );
    const webhookRes = await sendEmailViaConfiguredProvider({
      to: 'user@example.com',
      subject: 'Your Verification Code – PARAKH',
      html: '<p>445566</p>',
      text: '445566',
    });
    expect(webhookRes.delivered).toBe(true);
    expect(webhookRes.provider).toBe('webhook');
    expect(webhookRes.messageId).toBe('gas_1');
  });

  it('enforces 60s cooldown, 5m expiration, 5-attempt lockout, purpose isolation, and single-use verification via API routes', async () => {
    let clock = 1_700_000_000_000;
    let lastDeliveredOtp = '';
    const mockSender = vi.fn(async (payload: { to: string; text: string }) => {
      const m = payload.text.match(/Verification Code:\s*(\d{6})/);
      if (m) lastDeliveredOtp = m[1];
      return { delivered: true, provider: 'brevo' as const, messageId: 'test-msg' };
    });

    const otpService = new EmailOtpService({
      secret: 'unit-test-hmac-secret',
      sender: mockSender,
      nowFn: () => clock,
    });

    const app = createApiApp({ emailOtpService: otpService });
    let server!: Server;
    let baseUrl = '';

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    try {
      // 1. Send OTP for signup
      const sendRes = await fetch(`${baseUrl}/api/v1/auth/email-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', userName: 'Aarav', purpose: 'signup' }),
      });
      expect(sendRes.status).toBe(200);
      const sendJson = (await sendRes.json()) as {
        sent: boolean;
        cooldownSeconds: number;
        otp?: string;
      };
      expect(sendJson.sent).toBe(true);
      expect(sendJson.cooldownSeconds).toBe(60);
      // Never leak OTP in API response
      expect(sendJson.otp).toBeUndefined();
      expect(lastDeliveredOtp).toMatch(/^\d{6}$/);

      // 2. Immediate resend blocked by 60s cooldown
      const cooldownRes = await fetch(`${baseUrl}/api/v1/auth/email-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', purpose: 'signup' }),
      });
      expect(cooldownRes.status).toBe(429);
      const cooldownJson = (await cooldownRes.json()) as { code: string; retryAfterSeconds: number };
      expect(cooldownJson.code).toBe('cooldown_active');
      expect(cooldownJson.retryAfterSeconds).toBe(60);

      // 3. Purpose mismatch rejected (signup OTP cannot verify login)
      const mismatchRes = await fetch(`${baseUrl}/api/v1/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', otp: lastDeliveredOtp, purpose: 'login' }),
      });
      expect(mismatchRes.status).toBe(400);

      // 4. Wrong OTP decrements remaining attempts and invalidates on 5th try
      const wrongOtp = lastDeliveredOtp === '000000' ? '111111' : '000000';
      for (let attempt = 1; attempt <= 4; attempt++) {
        const badRes = await fetch(`${baseUrl}/api/v1/auth/email-otp/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'student@campus.edu', otp: wrongOtp, purpose: 'signup' }),
        });
        expect(badRes.status).toBe(400);
        const badJson = (await badRes.json()) as { attemptsRemaining: number; code: string };
        expect(badJson.code).toBe('invalid_otp');
        expect(badJson.attemptsRemaining).toBe(5 - attempt);
      }

      const fifthBadRes = await fetch(`${baseUrl}/api/v1/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', otp: wrongOtp, purpose: 'signup' }),
      });
      expect(fifthBadRes.status).toBe(429);
      const fifthJson = (await fifthBadRes.json()) as { code: string };
      expect(fifthJson.code).toBe('too_many_attempts');

      // 5. Advance past 60s cooldown -> resend -> expire after 5m -> reject as expired
      clock += OTP_RESEND_COOLDOWN_MS + 1000;
      const resendRes = await fetch(`${baseUrl}/api/v1/auth/email-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', purpose: 'login' }),
      });
      expect(resendRes.status).toBe(200);
      const expiredOtp = lastDeliveredOtp;

      clock += OTP_EXPIRY_MS + 1000;
      const expiredRes = await fetch(`${baseUrl}/api/v1/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', otp: expiredOtp, purpose: 'login' }),
      });
      expect(expiredRes.status).toBe(410);
      const expiredJson = (await expiredRes.json()) as { code: string };
      expect(expiredJson.code).toBe('otp_expired');

      // 6. Fresh OTP -> verify succeeds once, second replay fails
      clock += OTP_RESEND_COOLDOWN_MS + 1000;
      const freshSend = await fetch(`${baseUrl}/api/v1/auth/email-otp/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', purpose: 'login' }),
      });
      expect(freshSend.status).toBe(200);
      const validOtp = lastDeliveredOtp;

      const okVerify = await fetch(`${baseUrl}/api/v1/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', otp: validOtp, purpose: 'login' }),
      });
      expect(okVerify.status).toBe(200);
      const okJson = (await okVerify.json()) as { verified: boolean; verificationToken?: string };
      expect(okJson.verified).toBe(true);
      expect(okJson.verificationToken).toBeTruthy();

      const replayVerify = await fetch(`${baseUrl}/api/v1/auth/email-otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'student@campus.edu', otp: validOtp, purpose: 'login' }),
      });
      expect(replayVerify.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
