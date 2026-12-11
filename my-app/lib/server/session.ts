// Imported only by route handlers (app/api/**), never by client components.

/**
 * Server-side half of the admin session. The backend JWT lives only in an
 * HttpOnly cookie, so page scripts (and anything injected into them) can't
 * read it; app/api/backend/[...path] attaches it to backend calls instead.
 */
export const SESSION_COOKIE = 'ecodash_admin_token';
export const SESSION_MAX_AGE = 60 * 60 * 24; // 24 hours

export const BACKEND_API_URL = (
  process.env.BACKEND_API_URL || process.env.NEXT_PUBLIC_BACKEND_URL || 'https://eco-dash-tawny.vercel.app/api'
).replace(/\/+$/, '');

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'strict' as const,
  path: '/',
  maxAge: SESSION_MAX_AGE,
};
