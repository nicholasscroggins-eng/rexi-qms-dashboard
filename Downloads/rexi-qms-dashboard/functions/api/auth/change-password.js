import { hashPassword } from "../../_shared/auth.js";

const USERS_KEY = "users";

export async function onRequestPost({ request, env, data }) {
  const session = data.session;
  if (!session) {
    return new Response(JSON.stringify({ error: "Not authenticated" }), { status: 401, headers: { "content-type": "application/json" } });
  }
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400, headers: { "content-type": "application/json" } });
  }
  const newPassword = body.newPassword || "";
  if (newPassword.length < 8) {
    return new Response(JSON.stringify({ error: "Password must be at least 8 characters" }), { status: 400, headers: { "content-type": "application/json" } });
  }

  const raw = await env.QMS_KV.get(USERS_KEY);
  const users = raw ? JSON.parse(raw) : [];
  const idx = users.findIndex(u => u.id === session.uid);
  if (idx === -1) {
    return new Response(JSON.stringify({ error: "User not found" }), { status: 404, headers: { "content-type": "application/json" } });
  }

  users[idx].passwordHash = await hashPassword(newPassword);
  users[idx].mustChangePassword = false;
  await env.QMS_KV.put(USERS_KEY, JSON.stringify(users));

  return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
}
