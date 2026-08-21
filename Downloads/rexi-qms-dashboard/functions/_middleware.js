// Site-wide auth gate. Runs before every request (static pages and /api/*).
//
// Rules:
//  - /login.html, /api/auth/login, and /assets/* are always allowed through.
//  - Everything else requires a valid session cookie.
//    - No/invalid session: HTML page requests get redirected to /login.html;
//      everything else (API, etc.) gets a 401 JSON response.
//  - The user's live record is checked on every request (not just what's
//    baked into the signed token) so that deactivating an account or
//    changing someone's role takes effect immediately, not just after
//    their existing session expires.
//  - Once a session is valid, write requests (POST/PUT/DELETE) to /api/* are
//    blocked for the "Operator" role (view-only access) with a 403 response.
//    User-management endpoints additionally require the "Super Admin" role
//    (enforced inside functions/api/auth/users.js itself).

import { getCookie, verifySessionToken } from "./_shared/auth.js";

const PUBLIC_PATHS = ["/login.html", "/login", "/api/auth/login", "/api/auth/setup"];
const USERS_KEY = "users";

function isPublic(pathname) {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  if (pathname.startsWith("/assets/")) return true;
  return false;
}

export async function onRequest({ request, next, env, data }) {
  const url = new URL(request.url);
  const pathname = url.pathname;

  if (isPublic(pathname)) {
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

  const wantsHtml = pathname === "/" || pathname.endsWith(".html") || (!pathname.startsWith("/api/") && !pathname.includes("."));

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
    if (wantsHtml) {
      return Response.redirect(url.origin + "/login.html", 302);
    }
    return new Response(JSON.stringify({ error: "Not authenticated" }), {
      status: 401,
      headers: { "content-type": "application/json" }
    });
  }

  // Enforce view-only role for write methods against the data API — but never
  // for a user's own account actions (logout, changing their own password).
  const SELF_SERVICE_WRITE_PATHS = ["/api/auth/logout", "/api/auth/change-password"];
  if (pathname.startsWith("/api/") && ["POST", "PUT", "DELETE"].includes(request.method) && !SELF_SERVICE_WRITE_PATHS.includes(pathname)) {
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
