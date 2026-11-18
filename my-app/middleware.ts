import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === '/login' || pathname.startsWith('/login/')) {
    return NextResponse.next();
  }

  const token = request.cookies.get('ecodash_admin_token')?.value;

  if (!token) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  // Fail closed: without the shared secret no session can be trusted. There is
  // deliberately no fallback value (a published fallback would let anyone mint
  // admin tokens).
  const secretValue = process.env.JWT_SECRET;
  if (!secretValue) {
    console.error('JWT_SECRET is not set for the admin portal; refusing all sessions.');
    return NextResponse.redirect(new URL('/login', request.url));
  }

  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secretValue), { algorithms: ['HS256'] });
    // Mobile-app tokens are signed with the same secret; only admins get in
    if (payload.role !== 'admin' && payload.role !== 'superadmin') throw new Error('Not an admin token');
    return NextResponse.next();
  } catch {
    // Token expired, tampered, not an admin's, or invalid — force re-login
    const response = NextResponse.redirect(new URL('/login', request.url));
    response.cookies.delete('ecodash_admin_token');
    return response;
  }
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/users/:path*',
    '/collectors/:path*',
    '/vendors/:path*',
    '/transactions/:path*',
    '/config/:path*',
    '/content/:path*',
    '/admins/:path*',
    '/roles/:path*',
    '/(admin)/:path*',
  ],
};
