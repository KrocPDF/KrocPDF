import { NextResponse } from 'next/server';

interface ReportIssuePayload {
  email: string;
  category: string;
  subject: string;
  message: string;
  environment?: {
    userAgent?: string;
    url?: string;
    timestamp?: string;
  };
}

// Target email address configured underneath — never exposed to client bundles
const RECIPIENT_EMAIL = process.env.REPORT_ISSUE_EMAIL || 'krocpdf@gmail.com';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// In-memory sliding window rate limit: max 5 reports per 10 minutes per client IP
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const rateLimitStore = new Map<string, number[]>();

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  // Prune expired entries across all clients so inactive IPs do not accumulate indefinitely
  for (const [key, entries] of rateLimitStore.entries()) {
    const active = entries.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    if (active.length === 0) {
      rateLimitStore.delete(key);
    } else {
      rateLimitStore.set(key, active);
    }
  }

  const timestamps = rateLimitStore.get(ip) || [];
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    return true;
  }
  timestamps.push(now);
  rateLimitStore.set(ip, timestamps);
  return false;
}

export async function POST(req: Request) {
  try {
    const clientIp = getClientIp(req);
    if (isRateLimited(clientIp)) {
      return NextResponse.json(
        { error: 'Too many reports submitted recently. Please try again later.' },
        { status: 429 },
      );
    }

    const body: ReportIssuePayload = await req.json();
    const { email, category, subject, message, environment } = body;

    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      return NextResponse.json(
        { error: 'A valid reply email address is required.' },
        { status: 400 },
      );
    }

    const cleanSubject = typeof subject === 'string' ? subject.trim() : '';
    if (!cleanSubject || cleanSubject.length > 200) {
      return NextResponse.json(
        { error: 'Please provide a concise subject (1–200 characters).' },
        { status: 400 },
      );
    }

    const cleanMessage = typeof message === 'string' ? message.trim() : '';
    if (cleanMessage.length < 5 || cleanMessage.length > 5000) {
      return NextResponse.json(
        { error: 'Please provide a description between 5 and 5000 characters.' },
        { status: 400 },
      );
    }

    const cleanCategory =
      typeof category === 'string' && category.trim() ? category.trim().slice(0, 60) : 'Bug Report';
    const now = new Date().toISOString();

    const formattedBody = [
      `From: ${cleanEmail}`,
      `Category: ${cleanCategory}`,
      `Timestamp: ${now}`,
      environment?.userAgent ? `User-Agent: ${String(environment.userAgent).slice(0, 300)}` : null,
      environment?.url ? `Origin URL: ${String(environment.url).slice(0, 300)}` : null,
      '',
      '--- MESSAGE ---',
      cleanMessage,
      '--- END MESSAGE ---',
    ]
      .filter(Boolean)
      .join('\n');

    // Always persist full report payload to server logs so submissions are never lost
    console.info(
      `[Report-Issue] Received report:\nTo: ${RECIPIENT_EMAIL}\nReply-To: ${cleanEmail}\nCategory: ${cleanCategory}\nSubject: ${cleanSubject}\nMessage:\n${cleanMessage}`,
    );

    if (!process.env.RESEND_API_KEY) {
      console.error('[Report-Issue] Email delivery failed: RESEND_API_KEY is not configured.');
      return NextResponse.json(
        {
          error:
            'Issue email delivery is temporarily unavailable. Please open an issue on GitHub instead.',
        },
        { status: 503 },
      );
    }

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'KrocPDF Feedback <notifications@krocpdf.app>',
        to: [RECIPIENT_EMAIL],
        reply_to: cleanEmail,
        subject: `[KrocPDF ${cleanCategory}] ${cleanSubject}`,
        text: formattedBody,
      }),
    });

    if (!resendRes.ok) {
      const errData = await resendRes.text();
      console.error('[Report-Issue] Resend API error:', errData);
      return NextResponse.json(
        { error: 'Failed to deliver your issue report. Please try again later.' },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Issue report successfully received. The team has been notified.',
    });
  } catch (err: unknown) {
    console.error('[Report-Issue] Internal error processing request:', err);
    return NextResponse.json(
      { error: 'Failed to process issue submission. Please try again.' },
      { status: 500 },
    );
  }
}
