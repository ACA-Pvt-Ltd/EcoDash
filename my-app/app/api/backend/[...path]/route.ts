import { NextRequest, NextResponse } from 'next/server';
import { BACKEND_API_URL, SESSION_COOKIE, sessionCookieOptions } from '@/lib/server/session';

/**
 * Same-origin proxy for every portal call to the backend (lib/api.ts apiFetch).
 * It adds the admin's token from the HttpOnly session cookie, so the token is
 * never exposed to page scripts. The backend still checks every permission.
 */
async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  const url = `${BACKEND_API_URL}/${path.map(encodeURIComponent).join('/')}${request.nextUrl.search}`;
  const token = request.cookies.get(SESSION_COOKIE)?.value;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.text(),
      cache: 'no-store',
    });
  } catch {
    return NextResponse.json({ success: false, message: 'Failed to connect to server' }, { status: 502 });
  }

  const response = new NextResponse(await res.text(), {
    status: res.status,
    headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/json' },
  });
  // The backend no longer accepts this token (expired, password changed, account
  // closed): end the portal session too, so the next page load goes to /login
  if (res.status === 401 && token) {
    response.cookies.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 });
  }
  return response;
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE };
