// Site-wide auth gate — API ONLY. Static pages (index.html, login.html,
// assets) are always served directly with no server-side redirect logic.
//
// This is deliberately simpler than an earlier version that tried to
// redirect unauthenticated HTML page requests server-side — that approach
// collided with Cloudflare Pages' own clean-URL redirect behavior between
// "/login.html" and "/login" and produced a redirect loop. Redirecting
// based on login state is now handled entirely client-side: the app's own
// JS calls /api/auth/me on load and sends itself to /login.html if that
// comes back 401. The server's only job is to protect the *data* — every
// /api/* route (other than login/setup) requires a valid session, and
// write methods are blocked for the "Operator" (view-only) role.

import { getCookie, verifySessionToken } from "./_shared/auth.js";

const PUBLIC_API_PATHS = ["/api/auth/login", "/api/auth/setup"];
const USERS_KEY = "users";

export async function onRequest({ request, next, env, data }) {
  const url = new URL(request.url);
  const pathname = url.pathname;

  // Anything that isn't an API call — index.html, login.html, images, etc.
  // — is served as-is. No redirects happen at this layer at all.
  if (!pathname.startsWith("/api/")) {
    return next();
  }

  if (PUBLIC_API_PATHS.includes(pathname)) {
    return next();
  }

  const secret = env.SESSION_SECRET;
  if (!secret) {
    // Misconfiguration guard: without a signing secret we cannot safely verify
    // sessions, so fail closed rather than silently allowing everyone through.
    return new Response(
      JSON.stringify({ error: "Server is not configured (missing SESSION_SECRET). See setup notes." }),
      { status: 500, headers: { "content-type": "application/json" } }
    );
  }

  const token = getCookie(request, "rexi_session");
  let session = token ? await verifySessionToken(token, secret) : null;

  if (session) {
    // Re-check against the live user record so deactivation/role changes
    // apply immediately rather than waiting out the token's lifetime.
    const raw = await env.QMS_KV.get(USERS_KEY);
    const users = raw ? JSON.parse(raw) : [];
    const liveUser = users.find(u => u.id === session.uid);
    if (!liveUser || !liveUser.active) {
      session = null;
    } else {
      session = { ...session, role: liveUser.role, name: liveUser.name };
    }
  }

  if (!session) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "content-type": "application/json" }
    });
  }

  // Enforce view-only role for write methods against the data API — but never
  // for a user's own account actions (logout, changing their own password).
  const SELF_SERVICE_WRITE_PATHS = ["/api/auth/logout", "/api/auth/change-password"];
  if (["POST", "PUT", "DELETE"].includes(request.method) && !SELF_SERVICE_WRITE_PATHS.includes(pathname)) {
    if (session.role === "Operator") {
      return new Response(JSON.stringify({ error: "View-only account — ask an Admin to make changes." }), {
        status: 403,
        headers: { "content-type": "application/json" }
      });
    }
  }

  // Make the verified (and freshly re-checked) session available to downstream API handlers.
  data.session = session;
  return next();
}
