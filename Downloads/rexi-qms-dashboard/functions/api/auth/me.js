// Returns the current session's user info. The site-wide middleware has
// already verified the session by the time this runs, and attached it to
// data.session — if it's missing here, the middleware would have already
// returned a 401 before this handler ever ran.
//
// We look up the live user record (rather than trusting only what's baked
// into the signed session token) so that mustChangePassword and active
// status stay accurate even if they changed after the session was issued.

const USERS_KEY = "users";

export async function onRequestGet({ data, env }) {
  const session = data.session;
  if (!session) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), { status: 401, headers: { "content-type": "application/json" } });
  }

  const raw = await env.QMS_KV.get(USERS_KEY);
  const users = raw ? JSON.parse(raw) : [];
  const user = users.find(u => u.id === session.uid);

  if (!user || !user.active) {
    return new Response(JSON.stringify({ error: "Account no longer active" }), { status: 401, headers: { "content-type": "application/json" } });
  }

  return new Response(JSON.stringify({
    name: user.name,
    role: user.role,
    username: user.username,
    mustChangePassword: !!user.mustChangePassword
  }), {
    headers: { "content-type": "application/json" }
  });
}
