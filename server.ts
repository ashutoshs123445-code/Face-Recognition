import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { EmailOtpService, type EmailOtpPurpose } from './src/services/emailOtpService';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'face-recognition-f6d6f';
const HMAC_SECRET = process.env.BIOMETRIC_HMAC_SECRET || crypto.randomBytes(32).toString('hex');

const DEFAULT_ADMIN_UIDS = ['8E9MCiPH3uQQiuIKyECsG6wd67q2'];
const DEFAULT_SUPER_ADMINS = ['ashutoshs123445@gmail.com'];

const ADMIN_UIDS = new Set(
  (process.env.ADMIN_UIDS || DEFAULT_ADMIN_UIDS.join(','))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);

const SUPER_ADMIN_EMAILS = new Set(
  (process.env.SUPER_ADMIN_EMAILS || DEFAULT_SUPER_ADMINS.join(','))
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
);

export type Role = 'super_admin' | 'admin' | 'operator' | 'user';

interface VerifiedUser {
  uid: string;
  email: string;
  role: Role;
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

// --- Google Public Cert Cache for Firebase ID Token Verification ---
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${resp.status})`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

function base64UrlDecode(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed bearer token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    role?: string;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm');
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown signing key id');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const validSig = verifier.verify(cert, base64UrlDecode(sigB64));
  if (!validSig) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Token audience mismatch');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token issuer mismatch');
  }
  if (!payload.sub) {
    throw new Error('Token missing subject');
  }

  const email = (payload.email || '').toLowerCase();
  const role = resolveRole(payload.sub, email, payload.role);
  return { uid: payload.sub, email, role };
}

// Runtime RBAC map (synced by super_admin / seeded from env)
const dynamicRoles = new Map<string, Role>();

function resolveRole(uid: string, email: string, claimRole?: string): Role {
  if (SUPER_ADMIN_EMAILS.has(email)) return 'super_admin';
  const assigned = dynamicRoles.get(uid);
  if (assigned) return assigned;
  if (ADMIN_UIDS.has(uid)) return 'admin';
  if (claimRole === 'super_admin' || claimRole === 'admin' || claimRole === 'operator') {
    return claimRole;
  }
  return 'user';
}

const ROLE_WEIGHT: Record<Role, number> = {
  user: 1,
  operator: 2,
  admin: 3,
  super_admin: 4,
};

function requireAuth(minRole: Role = 'user') {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const token = authHeader.slice(7).trim();
    try {
      const user = await verifyFirebaseIdToken(token);
      if (ROLE_WEIGHT[user.role] < ROLE_WEIGHT[minRole]) {
        return res.status(403).json({ error: `Requires ${minRole} privilege` });
      }
      req.user = user;
      next();
    } catch (err) {
      return res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid authentication token',
      });
    }
  };
}

// --- Sliding Window Rate Limiter ---
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > maxRequests) {
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before retrying.',
      });
    }
    next();
  };
}

// --- In-memory Server Idempotency & Challenge State ---
const issuedChallenges = new Map<
  string,
  { nonce: string; steps: string[]; expiresAt: number; uid: string }
>();
const attendanceIdempotency = new Map<
  string,
  { recordedAt: string; status: string; checkInAt: string; checkOutAt?: string }
>();

const serverAuditBuffer: Array<{
  id: string;
  action: string;
  category: string;
  actorUid: string;
  actorEmail: string;
  actorRole: Role;
  details: string;
  severity: 'info' | 'warning' | 'critical';
  timestamp: string;
}> = [];

function signLivenessToken(challengeId: string, uid: string, expiresAt: number): string {
  const payload = `${challengeId}:${uid}:${expiresAt}`;
  const mac = crypto.createHmac('sha256', HMAC_SECRET).update(payload).digest('hex');
  return `${payload}:${mac}`;
}

function verifyLivenessToken(token: string, expectedUid: string): boolean {
  const parts = token.split(':');
  if (parts.length !== 4) return false;
  const [challengeId, uid, expStr, mac] = parts;
  if (uid !== expectedUid) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expectedMac = crypto
    .createHmac('sha256', HMAC_SECRET)
    .update(`${challengeId}:${uid}:${expStr}`)
    .digest('hex');
  return crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expectedMac));
}

function euclidean(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

export function createApiApp(options?: { emailOtpService?: EmailOtpService }) {
  const app = express();
  const emailOtpService = options?.emailOtpService || new EmailOtpService();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const configuredOrigins = new Set(
    [
      process.env.APP_URL || '',
      ...(process.env.ALLOWED_ORIGINS || '').split(','),
      'https://parakh.ashutoshsingh.online',
    ]
      .map((s) => s.trim().replace(/\/$/, ''))
      .filter(Boolean),
  );

  app.use((req, res, next) => {
    const origin = (req.headers.origin || '').replace(/\/$/, '');
    if (origin && configuredOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Structured request logging
  app.use('/api', (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      const duration = Date.now() - start;
      if (process.env.NODE_ENV !== 'test') {
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            method: req.method,
            path: req.originalUrl,
            status: res.statusCode,
            ms: duration,
          }),
        );
      }
    });
    next();
  });

  app.get('/google3e86efbc1eea3564.html', (_req, res) => {
    res.type('text/html').send('google-site-verification: google3e86efbc1eea3564.html');
  });

  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'parakh-api',
      brand: 'PARAKH',
      domain: 'parakh.ashutoshsingh.online',
      runtime: 'node-express',
      fastapiReferenceAvailable: fs.existsSync(path.join(__dirname, 'backend/app/main.py')),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/v1/auth/email-otp/send', rateLimit(20, 60_000), async (req: Request, res: Response) => {
    const { email, userName, purpose = 'login' } = req.body as {
      email?: unknown;
      userName?: unknown;
      purpose?: unknown;
    };

    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ code: 'invalid_email', error: 'Email address is required.' });
    }
    if (purpose !== 'login' && purpose !== 'signup' && purpose !== 'reset') {
      return res.status(400).json({ code: 'invalid_purpose', error: 'Invalid verification purpose.' });
    }

    const result = await emailOtpService.issueOtp({
      email,
      userName: typeof userName === 'string' ? userName.slice(0, 80) : undefined,
      purpose: purpose as EmailOtpPurpose,
      clientIp: req.ip,
    });

    if (!result.ok) {
      if (result.retryAfterSeconds) {
        res.setHeader('Retry-After', String(result.retryAfterSeconds));
      }
      return res.status(result.status).json({
        sent: false,
        code: result.code,
        error: result.error,
        retryAfterSeconds: result.retryAfterSeconds,
        resendAvailableAt: result.resendAvailableAt,
      });
    }

    return res.status(200).json({
      sent: true,
      expiresAt: result.expiresAt,
      resendAvailableAt: result.resendAvailableAt,
      cooldownSeconds: result.cooldownSeconds,
      provider: result.provider,
    });
  });

  app.post('/api/v1/auth/email-otp/verify', rateLimit(30, 60_000), (req: Request, res: Response) => {
    const { email, otp, purpose = 'login' } = req.body as {
      email?: unknown;
      otp?: unknown;
      purpose?: unknown;
    };

    if (typeof email !== 'string' || typeof otp !== 'string') {
      return res.status(400).json({
        verified: false,
        code: 'missing_fields',
        error: 'Email and 6-digit verification code are required.',
      });
    }
    if (purpose !== 'login' && purpose !== 'signup' && purpose !== 'reset') {
      return res.status(400).json({
        verified: false,
        code: 'invalid_purpose',
        error: 'Invalid verification purpose.',
      });
    }

    const outcome = emailOtpService.verifyOtp({
      email,
      otp,
      purpose: purpose as EmailOtpPurpose,
    });

    return res.status(outcome.status).json(outcome);
  });

  app.post('/api/v1/auth/verify-role', rateLimit(60, 60_000), requireAuth('user'), (req: AuthedRequest, res) => {
    const user = req.user!;
    res.json({
      uid: user.uid,
      email: user.email,
      role: user.role,
      permissions: {
        canManageRoles: user.role === 'super_admin',
        canDeleteBiometrics: user.role === 'super_admin' || user.role === 'admin',
        canCorrectAttendance: user.role === 'super_admin' || user.role === 'admin',
        canEnrollOthers: ROLE_WEIGHT[user.role] >= ROLE_WEIGHT.operator,
        canRunScanner: ROLE_WEIGHT[user.role] >= ROLE_WEIGHT.operator,
      },
    });
  });

  app.post('/api/v1/admin/roles', rateLimit(30, 60_000), requireAuth('super_admin'), (req: AuthedRequest, res) => {
    const { targetUid, role } = req.body as { targetUid?: unknown; role?: unknown };
    if (typeof targetUid !== 'string' || !targetUid.trim()) {
      return res.status(400).json({ error: 'targetUid is required' });
    }
    if (role !== 'super_admin' && role !== 'admin' && role !== 'operator' && role !== 'user') {
      return res.status(400).json({ error: 'Invalid role' });
    }
    dynamicRoles.set(targetUid.trim(), role);
    serverAuditBuffer.unshift({
      id: crypto.randomUUID(),
      action: 'ROLE_UPDATED',
      category: 'security',
      actorUid: req.user!.uid,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      details: `Updated role for ${targetUid.trim()} to ${role}`,
      severity: 'warning',
      timestamp: new Date().toISOString(),
    });
    res.json({ ok: true, targetUid: targetUid.trim(), role });
  });

  app.post(
    '/api/v1/biometric/liveness-challenge',
    rateLimit(45, 60_000),
    requireAuth('user'),
    (req: AuthedRequest, res) => {
      const challengeId = crypto.randomUUID();
      const nonce = crypto.randomBytes(16).toString('hex');
      const directions = ['turn_left', 'turn_right'];
      const dir = directions[Math.floor(Math.random() * directions.length)];
      const steps = [dir, 'blink'];
      const issuedAt = Date.now();
      const expiresAt = issuedAt + 45_000;

      issuedChallenges.set(challengeId, {
        nonce,
        steps,
        expiresAt,
        uid: req.user!.uid,
      });

      // Prune expired challenges
      for (const [k, v] of issuedChallenges.entries()) {
        if (v.expiresAt < issuedAt) issuedChallenges.delete(k);
      }

      res.json({ challengeId, nonce, steps, issuedAt, expiresAt });
    },
  );

  app.post(
    '/api/v1/biometric/liveness-verify',
    rateLimit(45, 60_000),
    requireAuth('user'),
    (req: AuthedRequest, res) => {
      const { challengeId, completedSteps, blinkDetected, motionVariance } = req.body as {
        challengeId?: unknown;
        completedSteps?: unknown;
        blinkDetected?: unknown;
        motionVariance?: unknown;
      };

      if (typeof challengeId !== 'string') {
        return res.status(400).json({ error: 'challengeId is required' });
      }
      const record = issuedChallenges.get(challengeId);
      if (!record || record.uid !== req.user!.uid) {
        return res.status(400).json({ error: 'Invalid or unknown liveness challenge' });
      }
      if (Date.now() > record.expiresAt) {
        issuedChallenges.delete(challengeId);
        return res.status(400).json({ error: 'Liveness challenge expired' });
      }
      const stepsArr = Array.isArray(completedSteps) ? completedSteps : [];
      const allDone = record.steps.every((s) => stepsArr.includes(s));
      const motionOk = typeof motionVariance === 'number' && motionVariance > 0.0015;
      if (!allDone || blinkDetected !== true || !motionOk) {
        return res.status(422).json({
          verified: false,
          error: 'Liveness checks incomplete (requires pose change, blink, and micro-motion).',
        });
      }

      issuedChallenges.delete(challengeId);
      const token = signLivenessToken(challengeId, req.user!.uid, Date.now() + 30_000);
      res.json({
        verified: true,
        token,
        limitationNote:
          'Browser challenge-response reduces static photo attacks but cannot guarantee hardware-grade PAD without server-side ArcFace/depth anti-spoofing.',
      });
    },
  );

  app.post(
    '/api/v1/biometric/verify-match',
    rateLimit(60, 60_000),
    requireAuth('operator'),
    (req: AuthedRequest, res) => {
      const {
        probeDescriptor,
        candidates,
        threshold = 0.46,
        ambiguityMargin = 0.04,
        livenessToken,
        requireLiveness = false,
      } = req.body as {
        probeDescriptor?: unknown;
        candidates?: unknown;
        threshold?: number;
        ambiguityMargin?: number;
        livenessToken?: unknown;
        requireLiveness?: boolean;
      };

      if (!Array.isArray(probeDescriptor) || probeDescriptor.length < 64) {
        return res.status(400).json({ error: 'Valid probeDescriptor array is required' });
      }
      if (!Array.isArray(candidates)) {
        return res.status(400).json({ error: 'candidates array is required' });
      }

      if (requireLiveness) {
        if (typeof livenessToken !== 'string' || !verifyLivenessToken(livenessToken, req.user!.uid)) {
          return res.status(403).json({
            matched: false,
            reason: 'liveness_failed',
            error: 'Valid liveness verification token required',
          });
        }
      }

      const probe = probeDescriptor.map(Number);
      let bestUid: string | null = null;
      let bestDist = Infinity;
      let secondDist = Infinity;

      for (const c of candidates as Array<{ uid?: string; descriptors?: number[][] }>) {
        if (!c || typeof c.uid !== 'string' || !Array.isArray(c.descriptors)) continue;
        let minD = Infinity;
        let sumD = 0;
        let cnt = 0;
        for (const tpl of c.descriptors) {
          if (!Array.isArray(tpl) || tpl.length !== probe.length) continue;
          const d = euclidean(probe, tpl.map(Number));
          if (d < minD) minD = d;
          sumD += d;
          cnt++;
        }
        if (cnt === 0) continue;
        const score = 0.7 * minD + 0.3 * (sumD / cnt);
        if (score < bestDist) {
          secondDist = bestDist;
          bestDist = score;
          bestUid = c.uid;
        } else if (score < secondDist) {
          secondDist = score;
        }
      }

      const margin = Number.isFinite(secondDist) ? secondDist - bestDist : 1;
      const confident =
        bestUid !== null &&
        bestDist < Number(threshold) &&
        (!Number.isFinite(secondDist) || margin > Number(ambiguityMargin));

      res.json({
        matched: confident,
        matchedUid: confident ? bestUid : null,
        distance: Number.isFinite(bestDist) ? Number(bestDist.toFixed(4)) : null,
        secondBestDistance: Number.isFinite(secondDist) ? Number(secondDist.toFixed(4)) : null,
        margin: Number.isFinite(margin) ? Number(margin.toFixed(4)) : 1,
        confidenceScore: Number.isFinite(bestDist)
          ? Math.max(0, Math.min(100, Math.round((1 - bestDist / 0.8) * 100)))
          : 0,
        reason: confident ? 'verified' : bestDist >= Number(threshold) ? 'below_threshold' : 'ambiguous',
      });
    },
  );

  app.post(
    '/api/v1/attendance/record',
    rateLimit(60, 60_000),
    requireAuth('operator'),
    (req: AuthedRequest, res) => {
      const {
        personUid,
        sessionId = 'default-morning',
        dateKey,
        action = 'check_in',
        lateAfterTime = '09:15',
        livenessToken,
        requireLiveness = false,
      } = req.body as {
        personUid?: unknown;
        sessionId?: unknown;
        dateKey?: unknown;
        action?: unknown;
        lateAfterTime?: unknown;
        livenessToken?: unknown;
        requireLiveness?: boolean;
      };

      if (typeof personUid !== 'string' || !personUid.trim()) {
        return res.status(400).json({ error: 'personUid is required' });
      }
      if (typeof sessionId !== 'string' || !sessionId.trim()) {
        return res.status(400).json({ error: 'sessionId is required' });
      }
      if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        return res.status(400).json({ error: 'dateKey must be YYYY-MM-DD' });
      }
      if (action !== 'check_in' && action !== 'check_out') {
        return res.status(400).json({ error: 'action must be check_in or check_out' });
      }
      if (requireLiveness) {
        if (typeof livenessToken !== 'string' || !verifyLivenessToken(livenessToken, req.user!.uid)) {
          return res.status(403).json({ error: 'Valid liveness verification token required' });
        }
      }

      const idempotencyKey = `${sessionId.trim()}:${personUid.trim()}:${dateKey}:${action}`;
      const existing = attendanceIdempotency.get(idempotencyKey);
      if (existing) {
        return res.status(200).json({
          idempotentReplay: true,
          alreadyRecorded: true,
          idempotencyKey,
          ...existing,
        });
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const lateCutoff = typeof lateAfterTime === 'string' && /^\d{2}:\d{2}$/.test(lateAfterTime) ? lateAfterTime : '09:15';
      const status = action === 'check_out' ? 'checked_out' : hhmm > lateCutoff ? 'late' : 'present';

      const payload = {
        recordedAt: nowIso,
        status,
        checkInAt: nowIso,
        ...(action === 'check_out' ? { checkOutAt: nowIso } : {}),
      };
      attendanceIdempotency.set(idempotencyKey, payload);

      res.status(201).json({
        idempotentReplay: false,
        alreadyRecorded: false,
        idempotencyKey,
        ...payload,
      });
    },
  );

  app.post('/api/v1/reports/csv', rateLimit(30, 60_000), requireAuth('operator'), (req: AuthedRequest, res) => {
    const { headers, rows } = req.body as { headers?: unknown; rows?: unknown };
    if (!Array.isArray(headers) || !Array.isArray(rows)) {
      return res.status(400).json({ error: 'headers and rows arrays are required' });
    }
    const csvEscape = (val: unknown) => {
      const str = String(val ?? '');
      // Prevent CSV formula injection
      const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const lines = [
      headers.map(csvEscape).join(','),
      ...rows.map((r) => (Array.isArray(r) ? r.map(csvEscape).join(',') : '')),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.send(lines.join('\n'));
  });

  app.get('/api/v1/audit-logs', rateLimit(60, 60_000), requireAuth('admin'), (_req, res) => {
    res.json({ items: serverAuditBuffer.slice(0, 100) });
  });

  app.use('/api', (err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PARAKH listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.NODE_ENV !== 'test' && !process.env.VITEST) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
