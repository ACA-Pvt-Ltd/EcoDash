'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function Home() {
  const router = useRouter();

  // The session cookie is HttpOnly, so this page can't see it; the middleware
  // sends /dashboard back to /login when there's no valid session
  useEffect(() => {
    router.replace('/dashboard');
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="spinner" />
    </div>
  );
}
