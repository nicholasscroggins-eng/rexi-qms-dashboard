// One-time initial account seeding. Only runs if the "users" KV key doesn't
// exist yet or is empty — safe to leave deployed since it self-disables
// after the first successful run.
//
// Recovery path: if setup already ran but the temporary passwords were lost
// before anyone could log in (a lockout, since nobody exists yet who could
// use Manage Users to reset a password), passing ?key=<RESET_SETUP_KEY>
// that matches the RESET_SETUP_KEY secret in Cloudflare will wipe and
// reseed all 5 accounts fresh. This requires a secret only you can set, so
// it's not an open door for anyone who just finds this URL.

import { hashPassword } from "../../_shared/auth.js";

const USERS_KEY = "users";

function genTempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  for (const b of bytes) out += chars[b % chars.length];
  return out;
}

const INITIAL_ACCOUNTS = [
  { name: "Ricardo Castillo", username: "ricardo.castillo", role: "Admin" },
  { name: "Carlos Herrera", username: "carlos.herrera", role: "Admin" },
  { name: "Devon Bonnick", username: "devon.bonnick", role: "Admin" },
  { name: "Constanza Llancaqueo", username: "constanza.llancaqueo", role: "Admin" },
  { name: "Nicholas Scroggins", username: "nicholas.scroggins", role: "Super Admin" }
];

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const providedKey = url.searchParams.get("key");

  const raw = await env.QMS_KV.get(USERS_KEY);
  const existing = raw ? JSON.parse(raw) : [];

  if (existing.length > 0) {
    const resetKey = env.RESET_SETUP_KEY;
    const authorizedReset = resetKey && providedKey && providedKey === resetKey;
    if (!authorizedReset) {
      return new Response(JSON.stringify({
        error: "Accounts already exist — setup has already run. Use the Manage Users screen instead, or see the recovery steps if you're locked out."
      }), {
        status: 409, headers: { "content-type": "application/json" }
      });
    }
    // authorized reset falls through to reseed below
  }

  const created = [];
  const users = [];
  for (const acct of INITIAL_ACCOUNTS) {
    const tempPassword = genTempPassword();
    users.push({
      id: "u_" + crypto.randomUUID(),
      name: acct.name,
      username: acct.username,
      role: acct.role,
      passwordHash: await hashPassword(tempPassword),
      mustChangePassword: true,
      active: true
    });
    created.push({ name: acct.name, username: acct.username, role: acct.role, tempPassword });
  }

  await env.QMS_KV.put(USERS_KEY, JSON.stringify(users));

  return new Response(JSON.stringify({ ok: true, accounts: created }), {
    headers: { "content-type": "application/json" }
  });
}
