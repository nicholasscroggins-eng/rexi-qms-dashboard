// POST /api/auth/password  { current, next }  -> the signed-in user sets a new password
import { verifyPassword, makePasswordRecord, loadDirectory, saveDirectory, json } from "../../_shared/auth.js";

export async function onRequestPost({ request, env, data }) {
  const user = data && data.user;
  if (!user) return json({ error: "Please sign in." }, 401);
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: "Bad request" }, 400); }
  const current = String((body && body.current) || ""), next = String((body && body.next) || "");
  if (next.length < 8) return json({ error: "Use at least 8 characters." }, 400);
  if (next === current) return json({ error: "The new password must be different from the current one." }, 400);
  if (!(await verifyPassword(env, user.id, current))) return json({ error: "The current password is not correct." }, 403);
  await env.QMS_KV.put("auth:user:" + user.id, JSON.stringify(await makePasswordRecord(next)));
  if (user.mustChange) {
    const dir = await loadDirectory(env, true);
    if (dir.users[user.id]) { dir.users[user.id].mustChange = false; await saveDirectory(env, dir); }
  }
  return json({ ok: true });
}
