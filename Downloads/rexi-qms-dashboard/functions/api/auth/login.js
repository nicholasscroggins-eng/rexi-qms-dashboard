import { verifyPassword, createSessionToken, sessionCookieHeader } from "../../_shared/auth.js";

const USERS_KEY = "users";

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400, headers: { "content-type": "application/json" } });
  }
  const username = (body.username || "").trim().toLowerCase();
  const password = body.password || "";
  if (!username || !password) {
    return new Response(JSON.stringify({ error: "Username and password are required" }), { status: 400, headers: { "content-type": "application/json" } });
  }

  const raw = await env.QMS_KV.get(USERS_KEY);
  const users = raw ? JSON.parse(raw) : [];
  const user = users.find(u => u.username === username);

  if (!user || !user.active) {
    return new Response(JSON.stringify({ error: "Invalid username or password" }), { status: 401, headers: { "content-type": "application/json" } });
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    return new Response(JSON.stringify({ error: "Invalid username or password" }), { status: 401, headers: { "content-type": "application/json" } });
  }

  const secret = env.SESSION_SECRET;
  if (!secret) {
    return new Response(JSON.stringify({ error: "Server is not configured (missing SESSION_SECRET)." }), { status: 500, headers: { "content-type": "application/json" } });
  }

  const token = await createSessionToken({ uid: user.id, username: user.username, name: user.name, role: user.role }, secret);

  return new Response(JSON.stringify({
    name: user.name,
    role: user.role,
    mustChangePassword: !!user.mustChangePassword
  }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "Set-Cookie": sessionCookieHeader(token)
    }
  });
}
