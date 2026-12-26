import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'http';
import { createApiApp } from '../server';

let server: Server;
let baseUrl = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  const app = createApiApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Express Biometric API Security & Validation', () => {
  it('returns healthy status from /api/v1/health', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string; service: string };
    expect(json.status).toBe('ok');
    expect(json.service).toBe('face-recognition-system-2.0-api');
  });

  it('rejects unauthenticated access to protected RBAC and biometric routes', async () => {
    const endpoints = [
      { method: 'POST', path: '/api/v1/auth/verify-role' },
      { method: 'POST', path: '/api/v1/biometric/liveness-challenge' },
      { method: 'POST', path: '/api/v1/biometric/verify-match' },
      { method: 'POST', path: '/api/v1/attendance/record' },
      { method: 'GET', path: '/api/v1/audit-logs' },
    ];

    for (const ep of endpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: { 'Content-Type': 'application/json' },
        body: ep.method === 'POST' ? '{}' : undefined,
      });
      expect(res.status).toBe(401);
    }
  });

  it('rejects malformed bearer tokens with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/auth/verify-role`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer not.a.valid.jwt',
      },
    });
    expect(res.status).toBe(401);
  });
});
