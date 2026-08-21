import { hashPassword } from "../../_shared/auth.js";

const USERS_KEY = "users";

function requireSuperAdmin(data) {
  return data.session && data.session.role === "Super Admin";
}

function sanitize(u) {
  return { id: u.id, name: u.name, username: u.username, role: u.role, active: u.active, mustChangePassword: !!u.mustChangePassword };
}

function genTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

export async function onRequestGet({ env, data }) {
  if (!requireSuperAdmin(data)) {
    return new Response(JSON.stringify({ error: "Super Admin access required" }), { status: 403, headers: { "content-type": "application/json" } });
  }
  const raw = await env.QMS_KV.get(USERS_KEY);
  const users = raw ? JSON.parse(raw) : [];
  return new Response(JSON.stringify(users.map(sanitize)), { headers: { "content-type": "application/json" } });
}

export async function onRequestPost({ request, env, data }) {
  if (!requireSuperAdmin(data)) {
    return new Response(JSON.stringify({ error: "Super Admin access required" }), { status: 403, headers: { "content-type": "application/json" } });
  }
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400, headers: { "content-type": "application/json" } });
  }
  const name = (body.name || "").trim();
  const username = (body.username || "").trim().toLowerCase();
  const role = body.role;
  if (!name || !username || !["Operator", "Admin", "Super Admin"].includes(role)) {
    return new Response(JSON.stringify({ error: "Name, username, and a valid role are required" }), { status: 400, headers: { "content-type": "application/json" } });
  }

  const raw = await env.QMS_KV.get(USERS_KEY);
  const users = raw ? JSON.parse(raw) : [];
  if (users.some(u => u.username === username)) {
    return new Response(JSON.stringify({ error: "That username is already taken" }), { status: 409, headers: { "content-type": "application/json" } });
  }

  const tempPassword = genTempPassword();
  const newUser = {
    id: "u_" + crypto.randomUUID(),
    name, username, role,
    passwordHash: await hashPassword(tempPassword),
    mustChangePassword: true,
    active: true
  };
  users.push(newUser);
  await env.QMS_KV.put(USERS_KEY, JSON.stringify(users));

  return new Response(JSON.stringify({ user: sanitize(newUser), tempPassword }), {
    status: 201, headers: { "content-type": "application/json" }
  });
}

export async function onRequestPut({ request, env, data }) {
  if (!requireSuperAdmin(data)) {
    return new Response(JSON.stringify({ error: "Super Admin access required" }), { status: 403, headers: { "content-type": "application/json" } });
  }
  let body;
  try {
    body = await request.json();
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400, headers: { "content-type": "application/json" } });
  }
  const { id, action } = body;
  if (!id || !action) {
    return new Response(JSON.stringify({ error: "id and action are required" }), { status: 400, headers: { "content-type": "application/json" } });
  }

  const raw = await env.QMS_KV.get(USERS_KEY);
  const users = raw ? JSON.parse(raw) : [];
  const idx = users.findIndex(u => u.id === id);
  if (idx === -1) {
    return new Response(JSON.stringify({ error: "User not found" }), { status: 404, headers: { "content-type": "application/json" } });
  }

  let tempPassword = null;
  if (action === "setRole") {
    if (!["Operator", "Admin", "Super Admin"].includes(body.role)) {
      return new Response(JSON.stringify({ error: "Invalid role" }), { status: 400, headers: { "content-type": "application/json" } });
    }
    users[idx].role = body.role;
  } else if (action === "setActive") {
    users[idx].active = !!body.active;
  } else if (action === "resetPassword") {
    tempPassword = genTempPassword();
    users[idx].passwordHash = await hashPassword(tempPassword);
    users[idx].mustChangePassword = true;
  } else if (action === "rename") {
    if (!body.name || !body.name.trim()) {
      return new Response(JSON.stringify({ error: "Name is required" }), { status: 400, headers: { "content-type": "application/json" } });
    }
    users[idx].name = body.name.trim();
  } else {
    return new Response(JSON.stringify({ error: "Unknown action" }), { status: 400, headers: { "content-type": "application/json" } });
  }

  await env.QMS_KV.put(USERS_KEY, JSON.stringify(users));
  const respBody = { user: sanitize(users[idx]) };
  if (tempPassword) respBody.tempPassword = tempPassword;
  return new Response(JSON.stringify(respBody), { headers: { "content-type": "application/json" } });
}
