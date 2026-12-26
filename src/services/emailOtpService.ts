import crypto from 'crypto';
import nodemailer from 'nodemailer';

export type EmailOtpPurpose = 'login' | 'signup' | 'reset';

export const OTP_EXPIRY_MS = 5 * 60 * 1000; // 5 minutes
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_SEND_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
export const OTP_MAX_SENDS_PER_EMAIL_WINDOW = 5;
export const OTP_MAX_SENDS_PER_IP_WINDOW = 15;

export const APP_DISPLAY_NAME = 'PARAKH';

interface OtpRecord {
  email: string;
  purpose: EmailOtpPurpose;
  digest: string;
  createdAt: number;
  expiresAt: number;
  resendAvailableAt: number;
  attemptsRemaining: number;
}

export interface EmailSendResult {
  delivered: boolean;
  provider?: 'brevo' | 'resend' | 'webhook' | 'smtp';
  messageId?: string;
  code?: 'provider_not_configured' | 'delivery_failed';
  error?: string;
}

export interface IssueOtpOutcome {
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  expiresAt?: number;
  resendAvailableAt?: number;
  cooldownSeconds?: number;
  retryAfterSeconds?: number;
  provider?: 'brevo' | 'resend' | 'webhook' | 'smtp';
}

export interface VerifyOtpOutcome {
  verified: boolean;
  status: number;
  code?: string;
  error?: string;
  attemptsRemaining?: number;
  verificationToken?: string;
  email?: string;
  purpose?: EmailOtpPurpose;
}

export type EmailSenderFn = (params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) => Promise<EmailSendResult>;

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  if (normalized.length < 5 || normalized.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized);
}

export function generateSecureOtp(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function renderOtpEmailHtml(params: {
  userName?: string;
  otp: string;
  appName?: string;
  expiresMinutes?: number;
}): { subject: string; html: string; text: string } {
  const appName = (params.appName || APP_DISPLAY_NAME).trim() || APP_DISPLAY_NAME;
  const rawUserName = (params.userName || '').trim() || 'there';
  const safeAppName = escapeHtml(appName);
  const safeUserName = escapeHtml(rawUserName);
  const safeOtp = escapeHtml(params.otp.trim());
  const expiresMinutes = params.expiresMinutes ?? 5;

  const subject = `Your Verification Code – ${appName}`;

  const text = [
    `Verify Your Email Address`,
    ``,
    `Hello ${rawUserName},`,
    ``,
    `Welcome! We're glad to have you here.`,
    `Use the verification code below to securely verify your email address.`,
    ``,
    `Verification Code: ${params.otp.trim()}`,
    `This code expires in ${expiresMinutes} minutes.`,
    ``,
    `Security notice:`,
    `- Never share this code with anyone.`,
    `- Our team will never ask you for your OTP.`,
    `- If you didn't request this verification, simply ignore this email.`,
    ``,
    `© 2026 ${appName}. All rights reserved.`,
    `Secure Authentication System.`,
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#050814;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Plus Jakarta Sans',Helvetica,Arial,sans-serif;color:#e2e8f0;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:radial-gradient(circle at top,#111c3a 0%,#050814 68%);padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background-color:#0b1224;border:1px solid #1e293b;border-radius:22px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.55);">
          <tr>
            <td style="height:5px;background:linear-gradient(90deg,#2563eb 0%,#38bdf8 48%,#7c3aed 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:36px 32px 20px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td>
                    <span style="display:inline-block;padding:6px 12px;border-radius:999px;background:linear-gradient(135deg,rgba(37,99,235,0.22),rgba(124,58,237,0.22));border:1px solid rgba(96,165,250,0.35);color:#93c5fd;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
                      ${safeAppName}
                    </span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:22px 0 12px 0;font-size:26px;line-height:1.25;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">
                Verify Your Email Address
              </h1>
              <p style="margin:0 0 12px 0;font-size:15px;line-height:1.65;color:#cbd5e1;">
                Hello <strong style="color:#ffffff;">${safeUserName}</strong>,
              </p>
              <p style="margin:0 0 8px 0;font-size:15px;line-height:1.65;color:#cbd5e1;">
                Welcome! We're glad to have you here.
              </p>
              <p style="margin:0;font-size:15px;line-height:1.65;color:#94a3b8;">
                Use the verification code below to securely verify your email address.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 32px 24px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:linear-gradient(145deg,#0f1a36 0%,#151b3d 100%);border:1px solid rgba(99,102,241,0.45);border-radius:16px;box-shadow:inset 0 1px 0 rgba(255,255,255,0.08);">
                <tr>
                  <td align="center" style="padding:28px 20px;">
                    <div style="font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#93c5fd;margin-bottom:10px;">
                      One-Time Verification Code
                    </div>
                    <div style="font-family:'JetBrains Mono','SFMono-Regular',Consolas,monospace;font-size:38px;line-height:1.15;font-weight:800;letter-spacing:10px;color:#ffffff;padding-left:10px;">
                      ${safeOtp}
                    </div>
                    <div style="margin-top:14px;display:inline-block;padding:5px 14px;border-radius:999px;background-color:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.28);color:#7dd3fc;font-size:12px;font-weight:600;">
                      This code expires in ${expiresMinutes} minutes.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:4px 32px 28px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#080e1d;border:1px solid #1e293b;border-radius:14px;">
                <tr>
                  <td style="padding:18px 20px;">
                    <div style="font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#a5b4fc;margin-bottom:10px;">
                      Security notice
                    </div>
                    <ul style="margin:0;padding:0 0 0 18px;font-size:13px;line-height:1.7;color:#94a3b8;">
                      <li>Never share this code with anyone.</li>
                      <li>Our team will never ask you for your OTP.</li>
                      <li>If you didn't request this verification, simply ignore this email.</li>
                    </ul>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 28px 32px;border-top:1px solid #172036;text-align:center;">
              <p style="margin:0 0 4px 0;font-size:12px;color:#64748b;">
                &copy; 2026 ${safeAppName}. All rights reserved.
              </p>
              <p style="margin:0;font-size:11px;font-weight:600;color:#475569;">
                Secure Authentication System.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

function cleanEnvSecret(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export async function sendEmailViaConfiguredProvider(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const brevoApiKey = cleanEnvSecret(process.env.BREVO_API_KEY);
  const resendApiKey = cleanEnvSecret(process.env.RESEND_API_KEY);
  const webhookUrl = cleanEnvSecret(process.env.EMAIL_WEBHOOK_URL);
  const webhookSecret = cleanEnvSecret(process.env.EMAIL_WEBHOOK_SECRET);
  const smtpUser = cleanEnvSecret(process.env.SMTP_USER);
  const smtpPass = cleanEnvSecret(process.env.SMTP_PASS);
  const smtpHost = cleanEnvSecret(process.env.SMTP_HOST) || 'smtp.gmail.com';
  const smtpPort = Number(cleanEnvSecret(process.env.SMTP_PORT) || 587);
  const smtpSecure = cleanEnvSecret(process.env.SMTP_SECURE) === 'true' || smtpPort === 465;

  const fromEmail = cleanEnvSecret(process.env.EMAIL_FROM) || smtpUser;
  const fromName = cleanEnvSecret(process.env.EMAIL_FROM_NAME) || APP_DISPLAY_NAME;

  if (brevoApiKey) {
    if (brevoApiKey.startsWith('xsmtpsib-')) {
      return {
        delivered: false,
        provider: 'brevo',
        code: 'delivery_failed',
        error:
          'BREVO_API_KEY is an SMTP key (xsmtpsib-...). Paste a REST API v3 key starting with xkeysib- from Brevo → SMTP & API → API Keys.',
      };
    }

    if (!fromEmail) {
      return {
        delivered: false,
        code: 'provider_not_configured',
        error: 'EMAIL_FROM is required when using Brevo email delivery.',
      };
    }

    try {
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoApiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: params.to }],
          subject: params.subject,
          htmlContent: params.html,
          textContent: params.text,
        }),
      });

      const bodyText = await resp.text();
      if (!resp.ok) {
        let providerHint = '';
        try {
          const parsedErr = JSON.parse(bodyText) as { message?: string };
          if (parsedErr.message) {
            providerHint = ` (${parsedErr.message.slice(0, 140)})`;
          }
        } catch {
          // ignore non-JSON error body
        }
        return {
          delivered: false,
          provider: 'brevo',
          code: 'delivery_failed',
          error: `Email provider rejected delivery (${resp.status})${providerHint}. Check EMAIL_FROM sender verification and BREVO_API_KEY.`,
        };
      }

      let messageId: string | undefined;
      try {
        const parsed = JSON.parse(bodyText) as { messageId?: string };
        messageId = parsed.messageId;
      } catch {
        // non-JSON 2xx fallback
      }

      return {
        delivered: true,
        provider: 'brevo',
        messageId,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: 'brevo',
        code: 'delivery_failed',
        error: err instanceof Error ? err.message : 'Unable to reach Brevo email API.',
      };
    }
  }

  if (resendApiKey) {
    const resendFrom = fromEmail || 'onboarding@resend.dev';
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          from: `${fromName} <${resendFrom}>`,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });

      const bodyText = await resp.text();
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'resend',
          code: 'delivery_failed',
          error: `Resend rejected delivery (${resp.status}). Verify RESEND_API_KEY and EMAIL_FROM domain.`,
        };
      }

      let messageId: string | undefined;
      try {
        const parsed = JSON.parse(bodyText) as { id?: string };
        messageId = parsed.id;
      } catch {
        // non-JSON 2xx fallback
      }

      return {
        delivered: true,
        provider: 'resend',
        messageId,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: 'resend',
        code: 'delivery_failed',
        error: err instanceof Error ? err.message : 'Unable to reach Resend email API.',
      };
    }
  }

  if (webhookUrl) {
    try {
      const resp = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(webhookSecret ? { 'X-Webhook-Secret': webhookSecret } : {}),
        },
        body: JSON.stringify({
          secret: webhookSecret || undefined,
          fromName,
          fromEmail: fromEmail || undefined,
          to: params.to,
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });

      const bodyText = await resp.text();
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'webhook',
          code: 'delivery_failed',
          error: `Email webhook returned HTTP ${resp.status}.`,
        };
      }

      let parsed: { ok?: boolean; sent?: boolean; error?: string; messageId?: string } | null = null;
      try {
        parsed = JSON.parse(bodyText) as { ok?: boolean; sent?: boolean; error?: string; messageId?: string };
      } catch {
        // Apps Script may return plain text or redirect HTML on misconfiguration
      }

      if (parsed && (parsed.ok === false || parsed.sent === false)) {
        return {
          delivered: false,
          provider: 'webhook',
          code: 'delivery_failed',
          error: parsed.error || 'Email webhook declined delivery.',
        };
      }

      return {
        delivered: true,
        provider: 'webhook',
        messageId: parsed?.messageId,
      };
    } catch (err) {
      return {
        delivered: false,
        provider: 'webhook',
        code: 'delivery_failed',
        error: err instanceof Error ? err.message : 'Unable to reach email webhook.',
      };
    }
  }

  if (smtpUser && smtpPass) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 12000,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      const info = await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      if (!Array.isArray(info.accepted) || info.accepted.length === 0) {
        return {
          delivered: false,
          provider: 'smtp',
          code: 'delivery_failed',
          error: 'SMTP server did not accept the recipient email address.',
        };
      }

      return {
        delivered: true,
        provider: 'smtp',
        messageId: info.messageId,
      };
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'SMTP email delivery failed.';
      const isTimeout = /timeout|ETIMEDOUT|ECONNREFUSED|ENETUNREACH/i.test(rawMsg);
      return {
        delivered: false,
        provider: 'smtp',
        code: 'delivery_failed',
        error: isTimeout
          ? 'SMTP port blocked or timed out (Render Free Tier blocks ports 465/587). Add BREVO_API_KEY, RESEND_API_KEY, or EMAIL_WEBHOOK_URL (HTTPS) in Render Env Vars.'
          : rawMsg,
      };
    }
  }

  return {
    delivered: false,
    code: 'provider_not_configured',
    error:
      'Email OTP delivery service is not configured. Add HTTPS provider (BREVO_API_KEY, RESEND_API_KEY, or EMAIL_WEBHOOK_URL) or SMTP (SMTP_USER + SMTP_PASS) in server environment secrets.',
  };
}

export class EmailOtpService {
  private readonly secret: string;
  private readonly sender: EmailSenderFn;
  private readonly nowFn: () => number;
  private readonly records = new Map<string, OtpRecord>();
  private readonly emailSendLog = new Map<string, number[]>();
  private readonly ipSendLog = new Map<string, number[]>();
  private readonly verifiedProofs = new Map<string, { email: string; purpose: EmailOtpPurpose; expiresAt: number }>();

  constructor(options?: { secret?: string; sender?: EmailSenderFn; nowFn?: () => number }) {
    this.secret =
      options?.secret ||
      process.env.OTP_HMAC_SECRET ||
      process.env.BIOMETRIC_HMAC_SECRET ||
      crypto.randomBytes(32).toString('hex');
    this.sender = options?.sender || sendEmailViaConfiguredProvider;
    this.nowFn = options?.nowFn || (() => Date.now());
  }

  private recordKey(email: string, purpose: EmailOtpPurpose): string {
    return `${purpose}:${normalizeEmail(email)}`;
  }

  private computeDigest(email: string, purpose: EmailOtpPurpose, otp: string): string {
    return crypto
      .createHmac('sha256', this.secret)
      .update(`${purpose}:${normalizeEmail(email)}:${otp}`)
      .digest('hex');
  }

  private signVerificationToken(email: string, purpose: EmailOtpPurpose, expiresAt: number): string {
    const jti = crypto.randomBytes(12).toString('hex');
    const payload = `${jti}:${normalizeEmail(email)}:${purpose}:${expiresAt}`;
    const mac = crypto.createHmac('sha256', this.secret).update(payload).digest('hex');
    this.verifiedProofs.set(jti, { email: normalizeEmail(email), purpose, expiresAt });
    return `${payload}:${mac}`;
  }

  private prune(now: number): void {
    for (const [k, rec] of this.records.entries()) {
      if (now > rec.expiresAt) this.records.delete(k);
    }
    for (const [k, timestamps] of this.emailSendLog.entries()) {
      const fresh = timestamps.filter((t) => now - t < OTP_SEND_WINDOW_MS);
      if (fresh.length === 0) this.emailSendLog.delete(k);
      else this.emailSendLog.set(k, fresh);
    }
    for (const [k, timestamps] of this.ipSendLog.entries()) {
      const fresh = timestamps.filter((t) => now - t < OTP_SEND_WINDOW_MS);
      if (fresh.length === 0) this.ipSendLog.delete(k);
      else this.ipSendLog.set(k, fresh);
    }
    for (const [k, proof] of this.verifiedProofs.entries()) {
      if (now > proof.expiresAt) this.verifiedProofs.delete(k);
    }
  }

  async issueOtp(params: {
    email: string;
    userName?: string;
    purpose: EmailOtpPurpose;
    clientIp?: string;
  }): Promise<IssueOtpOutcome> {
    if (!isValidEmail(params.email)) {
      return {
        ok: false,
        status: 400,
        code: 'invalid_email',
        error: 'Enter a valid email address.',
      };
    }

    const now = this.nowFn();
    this.prune(now);

    const email = normalizeEmail(params.email);
    const key = this.recordKey(email, params.purpose);
    const existing = this.records.get(key);

    if (existing && now < existing.resendAvailableAt) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resendAvailableAt - now) / 1000));
      return {
        ok: false,
        status: 429,
        code: 'cooldown_active',
        error: `Please wait ${retryAfterSeconds}s before requesting another OTP.`,
        resendAvailableAt: existing.resendAvailableAt,
        retryAfterSeconds,
      };
    }

    const emailHistory = (this.emailSendLog.get(email) || []).filter((t) => now - t < OTP_SEND_WINDOW_MS);
    if (emailHistory.length >= OTP_MAX_SENDS_PER_EMAIL_WINDOW) {
      const oldest = emailHistory[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + OTP_SEND_WINDOW_MS - now) / 1000));
      return {
        ok: false,
        status: 429,
        code: 'abuse_limit',
        error: 'Too many OTP requests for this email address. Please wait before trying again.',
        retryAfterSeconds,
      };
    }

    const ip = (params.clientIp || 'unknown').trim() || 'unknown';
    const ipHistory = (this.ipSendLog.get(ip) || []).filter((t) => now - t < OTP_SEND_WINDOW_MS);
    if (ipHistory.length >= OTP_MAX_SENDS_PER_IP_WINDOW) {
      const oldest = ipHistory[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + OTP_SEND_WINDOW_MS - now) / 1000));
      return {
        ok: false,
        status: 429,
        code: 'ip_rate_limited',
        error: 'Too many verification requests from this network. Please wait and retry.',
        retryAfterSeconds,
      };
    }

    const otp = generateSecureOtp();
    const displayUserName = (params.userName || '').trim() || email.split('@')[0] || 'there';
    const rendered = renderOtpEmailHtml({
      userName: displayUserName,
      otp,
      appName: APP_DISPLAY_NAME,
      expiresMinutes: 5,
    });

    const sendResult = await this.sender({
      to: email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });

    if (!sendResult.delivered) {
      const status = sendResult.code === 'provider_not_configured' ? 503 : 502;
      return {
        ok: false,
        status,
        code: sendResult.code || 'delivery_failed',
        error: sendResult.error || 'Failed to deliver verification email.',
      };
    }

    const expiresAt = now + OTP_EXPIRY_MS;
    const resendAvailableAt = now + OTP_RESEND_COOLDOWN_MS;

    this.records.set(key, {
      email,
      purpose: params.purpose,
      digest: this.computeDigest(email, params.purpose, otp),
      createdAt: now,
      expiresAt,
      resendAvailableAt,
      attemptsRemaining: OTP_MAX_ATTEMPTS,
    });

    emailHistory.push(now);
    ipHistory.push(now);
    this.emailSendLog.set(email, emailHistory);
    this.ipSendLog.set(ip, ipHistory);

    return {
      ok: true,
      status: 200,
      expiresAt,
      resendAvailableAt,
      cooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
      provider: sendResult.provider,
    };
  }

  verifyOtp(params: {
    email: string;
    otp: string;
    purpose: EmailOtpPurpose;
  }): VerifyOtpOutcome {
    if (!isValidEmail(params.email)) {
      return {
        verified: false,
        status: 400,
        code: 'invalid_email',
        error: 'Enter a valid email address.',
      };
    }

    const cleanedOtp = params.otp.trim();
    if (!/^\d{6}$/.test(cleanedOtp)) {
      return {
        verified: false,
        status: 400,
        code: 'invalid_otp_format',
        error: 'Enter a valid 6-digit numeric verification code.',
      };
    }

    const now = this.nowFn();
    const email = normalizeEmail(params.email);
    const key = this.recordKey(email, params.purpose);
    const record = this.records.get(key);

    if (!record) {
      return {
        verified: false,
        status: 400,
        code: 'otp_not_found',
        error: 'No active OTP found for this email. Request a new code.',
      };
    }

    if (now > record.expiresAt) {
      this.records.delete(key);
      return {
        verified: false,
        status: 410,
        code: 'otp_expired',
        error: 'This verification code has expired after 5 minutes. Request a new OTP.',
      };
    }

    const expectedBuf = Buffer.from(record.digest, 'hex');
    const candidateBuf = Buffer.from(this.computeDigest(email, params.purpose, cleanedOtp), 'hex');
    const matches =
      expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf);

    if (!matches) {
      record.attemptsRemaining -= 1;
      if (record.attemptsRemaining <= 0) {
        this.records.delete(key);
        return {
          verified: false,
          status: 429,
          code: 'too_many_attempts',
          attemptsRemaining: 0,
          error: 'Too many incorrect attempts. Please request a fresh verification code.',
        };
      }
      return {
        verified: false,
        status: 400,
        code: 'invalid_otp',
        attemptsRemaining: record.attemptsRemaining,
        error: `Incorrect code. ${record.attemptsRemaining} attempt${record.attemptsRemaining === 1 ? '' : 's'} remaining.`,
      };
    }

    this.records.delete(key);
    const verificationToken = this.signVerificationToken(email, params.purpose, now + 10 * 60 * 1000);

    return {
      verified: true,
      status: 200,
      email,
      purpose: params.purpose,
      verificationToken,
    };
  }
}
