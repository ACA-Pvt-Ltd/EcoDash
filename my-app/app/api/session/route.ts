import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_API_URL, SESSION_COOKIE, sessionCookieOptions } from '@/lib/server/session';

// POST /api/session — admin sign-in. The token goes into an HttpOnly cookie and
// never reaches the browser's JavaScript; the response carries only the profile.
export async function POST(request: NextRequest) {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, message: 'Invalid request' }, { status: 400 });
  }

  let res: Response;
  try {
    res = await fetch(`${BACKEND_API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: body.email, password: body.password, role: 'admin' }),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ success: false, message: 'Unable to connect to the server.' }, { status: 502 });
  }

  const data = await res.json().catch(() => ({ success: false, message: 'Unexpected response from the server.' }));
  if (!res.ok || !data.success || !data.token) {
    return NextResponse.json({ success: false, message: data.message || 'Invalid credentials.' }, { status: res.ok ? 401 : res.status });
  }

  const response = NextResponse.json({ success: true, data: data.data });
  response.cookies.set(SESSION_COOKIE, data.token, sessionCookieOptions);
  return response;
}

// DELETE /api/session — sign out
export async function DELETE() {
  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
  return response;
}
