import { describe, it, expect, beforeEach, vi } from 'vitest';
import { POST } from './route';

describe('POST /api/report-issue', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('rejects invalid email addresses like "@"', async () => {
    const req = new Request('http://localhost:3000/api/report-issue', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
      body: JSON.stringify({
        email: '@',
        subject: 'Bug report',
        message: 'Something went wrong during conversion.',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 503 instead of false success when RESEND_API_KEY is unset', async () => {
    vi.stubEnv('RESEND_API_KEY', '');

    const req = new Request('http://localhost:3000/api/report-issue', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.2' },
      body: JSON.stringify({
        email: 'user@example.com',
        subject: 'Bug report',
        message: 'Detailed description of the bug.',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.error).toBeTruthy();
  });

  it('rate limits excessive requests from the same IP', async () => {
    vi.stubEnv('RESEND_API_KEY', '');

    for (let i = 0; i < 5; i++) {
      const req = new Request('http://localhost:3000/api/report-issue', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.99' },
        body: JSON.stringify({
          email: 'user@example.com',
          subject: 'Spam check',
          message: 'Testing rate limiting behavior.',
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(503);
    }

    const blockedReq = new Request('http://localhost:3000/api/report-issue', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.99' },
      body: JSON.stringify({
        email: 'user@example.com',
        subject: 'Spam check 6',
        message: 'This sixth request should be rate-limited.',
      }),
    });
    const blockedRes = await POST(blockedReq);
    expect(blockedRes.status).toBe(429);
  });
});
