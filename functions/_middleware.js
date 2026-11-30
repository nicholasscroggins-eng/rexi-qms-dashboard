// Runs in front of EVERYTHING (pages, images and /api). Nothing is served without a valid sign-in except the
// sign-in page itself and the sign-in endpoints. After sign-in, the user's role / screens / sites (kept in the
// user directory, see _shared/auth.js) decide which data and API calls are allowed.
import { readSession, loadDirectory, userView, json } from "./_shared/auth.js";
import { canRead, canWrite, canSite, canSeeDrive, levelOf } from "./_shared/access.js";
import { KEYS } from "./_shared/sites.js";

// Cloudflare Pages serves login.html at /login (and redirects /login.html there), so both spellings must be public,
// otherwise the sign-in page would redirect to itself forever.
const PUBLIC = new Set(["/login", "/login.html", "/api/auth/login", "/api/auth/logout", "/assets/rexi-icon.png", "/assets/nuventra-logo.png", "/assets/nuventra-icon.png", "/favicon.ico"]);
const LOGIN_PATH = "/login";

const forbidden = (why) => json({ error: why || "Your login does not have access to this.", forbidden: true }, 403);

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (PUBLIC.has(path)) return finish(await next());

  // Refuse changes that were sent from some other website.
  if (method !== "GET" && method !== "HEAD") {
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== url.host) return json({ error: "Forbidden" }, 403);
  }

  const isApi = path.startsWith("/api/");
  const signedOut = () => {
    if (isApi) return json({ error: "Please sign in.", signedOut: true }, 401);
    const next_ = encodeURIComponent((path === "/index.html" ? "/" : path) + url.search);
    return new Response(null, { status: 302, headers: { location: LOGIN_PATH + "?next=" + next_, "cache-control": "no-store" } });
  };

  const session = await readSession(request, env);
  if (!session) return signedOut();

  let dir;
  try { dir = await loadDirectory(env); }
  catch (e) { return isApi ? json({ error: "The user list could not be read. Try again in a moment." }, 503) : new Response("The user list could not be read. Refresh in a moment.", { status: 503 }); }
  const entry = dir.users[session.id];
  if (!entry || entry.active === false) return signedOut();                         // removed or turned off
  if (session.iat <= (entry.validAfter || 0) || session.iat <= (dir.signOutAllAfter || 0)) return signedOut();   // signed out by an administrator
  const user = userView(dir, session.id);

  context.data = context.data || {};
  context.data.user = user;

  // A temporary password must be replaced before anything else.
  if (user.mustChange && isApi && !path.startsWith("/api/auth/")) {
    return json({ error: "Choose a new password first.", mustChange: true }, 403);
  }

  if (isApi) {
    const denied = authorizeApi(user, path, method, url);
    if (denied) return denied;
  } else if (path.startsWith("/data/") && levelOf(user, "training") === "none" && levelOf(user, "employees") === "none") {
    return new Response("Your login does not include the Training screen.", { status: 403, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  } else if ((path === "/floorplan" || path.startsWith("/floorplan/")) && levelOf(user, "floorplan") === "none") {
    return new Response("Your login does not include the Floor plan screen.", { status: 403, headers: { "content-type": "text/plain", "cache-control": "no-store" } });
  }
  return finish(await next());
}

function authorizeApi(user, path, method, url) {
  if (path.startsWith("/api/auth/") || path === "/api/health") return null;
  if (path.startsWith("/api/admin/")) return user.role === "admin" ? null : forbidden("Administrators only.");
  if (path === "/api/legacy") return user.role === "admin" ? null : forbidden("Administrators only.");
  if (path.startsWith("/api/cal/")) return null;                       // the calendar endpoints check their own rules
  if (path === "/api/drive-files" || path === "/api/drive-file-image") return canSeeDrive(user) ? null : forbidden();
  if (path === "/api/backup") {
    const site = url.searchParams.get("site") || "";
    if (!canSite(user, site)) return forbidden("Your login does not include that site.");
    if (method === "GET" && user.role !== "admin") return forbidden("Administrators only.");
    return null;
  }
  const m = /^\/api\/s\/([^/]+)\/([^/]+)$/.exec(path);
  if (m) {
    const site = decodeURIComponent(m[1]), key = decodeURIComponent(m[2]);
    if (!canSite(user, site)) return forbidden("Your login does not include that site.");
    if (!KEYS[key]) return null;                                         // unknown data set -> the endpoint answers 404
    if (method === "GET" || method === "HEAD") return canRead(user, key) ? null : forbidden();
    return canWrite(user, key) ? null : forbidden("Your login can view this screen but not change it.");
  }
  return forbidden();                                                    // anything else is closed by default
}

function finish(res) {
  const out = new Response(res.body, res);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("referrer-policy", "same-origin");
  if ((out.headers.get("content-type") || "").indexOf("text/html") !== -1) out.headers.set("cache-control", "no-store");
  return out;
}
