// POST /api/auth/login  { username, password }
import { findUserId, loadDirectory, verifyPassword, fakeVerify, makeSessionCookie, json, MAX_FAILS, LOCK_SECONDS } from "../../_shared/auth.js";

export async function onRequestPost({ request, env }) {
  if (!env.QMS_KV) return json({ error: "Storage is not connected, so sign-in is unavailable." }, 503);
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: "Bad request" }, 400); }
  let dir;
  try { dir = await loadDirectory(env, true); } catch (e) { return json({ error: "The user list could not be read. Try again in a moment." }, 503); }
  const id = findUserId(dir, body && body.username);
  const password = String((body && body.password) || "");
  const bad = () => json({ error: "Incorrect name or password." }, 401);

  if (!id) { await fakeVerify(); return bad(); }

  const failKey = "auth:fail:" + id;
  let fails = 0;
  try { fails = parseInt((await env.QMS_KV.get(failKey)) || "0", 10) || 0; } catch (e) {}
  if (fails >= MAX_FAILS) return json({ error: "Too many wrong passwords. This account is locked for 15 minutes.", locked: true }, 429);

  if (!(await verifyPassword(env, id, password))) {
    try { await env.QMS_KV.put(failKey, String(fails + 1), { expirationTtl: LOCK_SECONDS }); } catch (e) {}
    const left = MAX_FAILS - (fails + 1);
    return json({ error: left > 0 ? "Incorrect name or password." : "Too many wrong passwords. This account is locked for 15 minutes.", locked: left <= 0 }, left > 0 ? 401 : 429);
  }
  if (dir.users[id].active === false) return json({ error: "This login has been turned off. Ask the QMS administrator.", disabled: true }, 403);
  if (fails > 0) { try { await env.QMS_KV.delete(failKey); } catch (e) {} }
  let cookie;
  try { cookie = await makeSessionCookie(env, id); } catch (e) { return json({ error: "Could not start a session." }, 500); }
  try { await env.QMS_KV.put("auth:seen:" + id, new Date().toISOString()); } catch (e) { /* only used for the "last sign-in" column */ }
  return json({ ok: true, mustChange: !!dir.users[id].mustChange }, 200, { "set-cookie": cookie });
}
