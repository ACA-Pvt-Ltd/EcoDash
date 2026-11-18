import type { NextConfig } from "next";

// Backend calls go through app/api/backend/[...path] (which adds the admin's
// token from the HttpOnly session cookie); see lib/server/session.ts for the URL.
const nextConfig: NextConfig = {};

export default nextConfig;
