/**
 * Every portal call goes through the portal's own /api/backend proxy
 * (app/api/backend/[...path]/route.ts), which adds the admin's token from the
 * HttpOnly session cookie. The browser never holds the token itself.
 */
async function apiFetch(path: string, options?: RequestInit) {
  const res = await fetch(`/api/backend${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  return res.json();
}

export { apiFetch };
