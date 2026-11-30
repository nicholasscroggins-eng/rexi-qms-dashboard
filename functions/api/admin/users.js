// Administrator tools for logins.  (The middleware only lets administrators reach /api/admin/*.)
//   GET  /api/admin/users                       -> every login with role, screens, sites, status, last sign-in, locked?
//   POST /api/admin/users  { action, ... }
//        create        { id, name, role, screens, sites }          -> returns a one-time temporary password
//        update        { id, name?, role?, active?, screens?, sites? }
//        resetPassword { id }                                       -> returns a one-time temporary password
//        unlock        { id }          lift a "too many wrong passwords" lock now
//        signout       { id }          end that person's open sessions
//        signoutAll    {}              end everyone's open sessions (the administrator stays signed in)
//        remove        { id, deleteCalendar? }
// Every change is written to the activity log (auth:log, newest 300 kept).
// Free-plan friendly: each action costs 2-4 KV writes.

import {
  loadDirectory, saveDirectory, nameTaken, tempPassword, makePasswordRecord, makeSessionCookie, userView, json, MAX_FAILS
} from "../../_shared/auth.js";
import { SCREENS, SCREEN_IDS, LEVELS, SITE_SLUGS, allScreens, effective } from "../../_shared/access.js";
import { SITES } from "../../_shared/sites.js";

const ID_RE = /^[a-z][a-z0-9]{2,24}$/;
const LOG_KEY = "auth:log";
const LOG_MAX = 300;

async function writeLog(env, by, action, target, detail) {
  let log = [];
  try { const raw = await env.QMS_KV.get(LOG_KEY); if (raw) log = JSON.parse(raw); } catch (e) { log = []; }
  log.unshift({ at: new Date().toISOString(), by, action, target: target || "", detail: detail || "" });
  if (log.length > LOG_MAX) log.length = LOG_MAX;
  try { await env.QMS_KV.put(LOG_KEY, JSON.stringify(log)); } catch (e) { /* the change itself already succeeded */ }
}

function cleanScreens(input, role) {
  const out = allScreens("none");
  if (role === "admin") return allScreens("edit");
  if (input && typeof input === "object") {
    SCREEN_IDS.forEach((s) => { if (LEVELS.indexOf(input[s]) !== -1) out[s] = input[s]; });
  }
  return out;
}
function cleanSites(input) {
  return (Array.isArray(input) ? input : []).filter((s, i, a) => SITE_SLUGS.indexOf(s) !== -1 && a.indexOf(s) === i);
}
function activeAdmins(dir, exceptId) {
  return Object.keys(dir.users).filter((id) => id !== exceptId && dir.users[id].role === "admin" && dir.users[id].active !== false).length;
}

export async function onRequestGet({ env }) {
  if (!env.QMS_KV) return json({ error: "QMS_KV binding missing" }, 503);
  const dir = await loadDirectory(env, true);
  const ids = Object.keys(dir.users);
  const rows = await Promise.all(ids.map(async (id) => {
    const e = dir.users[id];
    let seen = null, fails = 0;
    try { seen = await env.QMS_KV.get("auth:seen:" + id); } catch (x) {}
    try { fails = parseInt((await env.QMS_KV.get("auth:fail:" + id)) || "0", 10) || 0; } catch (x) {}
    const v = effective(id, e);
    return {
      id, name: e.name, role: v.role, active: e.active !== false, screens: v.screens, sites: v.sites,
      mustChange: !!e.mustChange, createdAt: e.createdAt || null, createdBy: e.createdBy || null,
      lastSignIn: seen, locked: fails >= MAX_FAILS
    };
  }));
  rows.sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === "admin" ? -1 : 1));
  return json({
    ok: true, users: rows, stored: !!dir.stored,
    screens: SCREENS, sites: SITE_SLUGS.map((s) => ({ id: s, name: SITES[s].name }))
  });
}

export async function onRequestPost({ request, env, data }) {
  if (!env.QMS_KV) return json({ error: "QMS_KV binding missing" }, 503);
  const me = data.user;
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: "Bad request" }, 400); }
  const action = String((body && body.action) || "");
  const dir = await loadDirectory(env, true);
  const nowSec = Math.floor(Date.now() / 1000);
  const id = String((body && body.id) || "").toLowerCase();
  const bad = (msg, code) => json({ ok: false, error: msg }, code || 400);
  const target = dir.users[id];

  if (action === "create") {
    if (!ID_RE.test(id)) return bad("Username: 3-25 letters or numbers, starting with a letter (for example jsmith).");
    if (dir.users[id]) return bad("That username already exists.");
    const name = String(body.name || "").trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 60) return bad("Enter the person's full name.");
    if (nameTaken(dir, name, null)) return bad("Someone with that name or username already exists.");
    const role = body.role === "admin" ? "admin" : "user";
    const tmp = tempPassword();
    await env.QMS_KV.put("auth:user:" + id, JSON.stringify(await makePasswordRecord(tmp)));
    dir.users[id] = {
      name, role, active: true, screens: cleanScreens(body.screens, role), sites: cleanSites(body.sites),
      mustChange: true, validAfter: 0, createdAt: new Date().toISOString(), createdBy: me.id
    };
    await saveDirectory(env, dir);
    await writeLog(env, me.id, "Added login", id, name + " (" + role + ")");
    return json({ ok: true, tempPassword: tmp, id });
  }

  if (action === "signoutAll") {
    dir.signOutAllAfter = nowSec;
    await saveDirectory(env, dir);
    await writeLog(env, me.id, "Signed everyone out", "", "");
    const cookie = await makeSessionCookie(env, me.id, nowSec + 1);       // the administrator stays signed in
    return json({ ok: true }, 200, { "set-cookie": cookie });
  }

  if (!target) return bad("That login was not found.", 404);

  if (action === "update") {
    const wasAdmin = target.role === "admin";
    const changes = [];
    if (body.name !== undefined) {
      const name = String(body.name).trim().replace(/\s+/g, " ");
      if (name.length < 2 || name.length > 60) return bad("Enter the person's full name.");
      if (nameTaken(dir, name, id)) return bad("Someone with that name already exists.");
      if (name !== target.name) { changes.push("name"); target.name = name; }
    }
    if (body.role !== undefined) {
      const role = body.role === "admin" ? "admin" : "user";
      if (role !== target.role) {
        if (id === me.id && role !== "admin") return bad("You cannot remove your own administrator role. Ask another administrator.");
        if (wasAdmin && role !== "admin" && activeAdmins(dir, id) < 1) return bad("There must always be at least one active administrator.");
        changes.push("role -> " + role); target.role = role;
      }
    }
    if (body.active !== undefined) {
      const active = !!body.active;
      if (active !== (target.active !== false)) {
        if (!active && id === me.id) return bad("You cannot turn off your own login.");
        if (!active && target.role === "admin" && activeAdmins(dir, id) < 1) return bad("There must always be at least one active administrator.");
        target.active = active;
        if (!active) target.validAfter = nowSec;
        changes.push(active ? "turned on" : "turned off");
      }
    }
    if (body.screens !== undefined) { target.screens = cleanScreens(body.screens, target.role); changes.push("screens"); }
    else if (target.role === "admin") target.screens = allScreens("edit");
    if (body.sites !== undefined) { target.sites = cleanSites(body.sites); changes.push("sites"); }
    if (!changes.length) return json({ ok: true, unchanged: true });
    await saveDirectory(env, dir);
    await writeLog(env, me.id, "Changed login", id, changes.join(", "));
    return json({ ok: true });
  }

  if (action === "resetPassword") {
    const tmp = tempPassword();
    await env.QMS_KV.put("auth:user:" + id, JSON.stringify(await makePasswordRecord(tmp)));
    target.mustChange = true;
    target.validAfter = nowSec;
    await saveDirectory(env, dir);
    try { await env.QMS_KV.delete("auth:fail:" + id); } catch (e) {}
    await writeLog(env, me.id, "Reset password", id, "temporary password issued");
    return json({ ok: true, tempPassword: tmp });
  }

  if (action === "unlock") {
    try { await env.QMS_KV.delete("auth:fail:" + id); } catch (e) {}
    await writeLog(env, me.id, "Unlocked login", id, "");
    return json({ ok: true });
  }

  if (action === "signout") {
    if (id === me.id) return bad("Use Sign out in the sidebar to end your own session.");
    target.validAfter = nowSec;
    await saveDirectory(env, dir);
    await writeLog(env, me.id, "Signed out", id, "");
    return json({ ok: true });
  }

  if (action === "remove") {
    if (id === me.id) return bad("You cannot remove your own login.");
    if (target.role === "admin" && activeAdmins(dir, id) < 1) return bad("There must always be at least one active administrator.");
    const nameWas = target.name;
    delete dir.users[id];
    await saveDirectory(env, dir);
    for (const k of ["auth:user:" + id, "auth:seen:" + id, "auth:fail:" + id].concat(body.deleteCalendar ? ["cal:" + id] : [])) {
      try { await env.QMS_KV.delete(k); } catch (e) {}
    }
    await writeLog(env, me.id, "Removed login", id, nameWas + (body.deleteCalendar ? " (calendar deleted)" : " (calendar kept)"));
    return json({ ok: true });
  }

  return bad("Unknown action.");
}
