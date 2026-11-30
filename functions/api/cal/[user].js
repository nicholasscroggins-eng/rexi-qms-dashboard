// One calendar per person (all sites together), kept in KV as  cal:<username>.
//   GET /api/cal/<username>   -> { ok, tasks, updatedAt }       (your own calendar, or any calendar if you are an administrator)
//   PUT /api/cal/<username>   { ops: [ {op:"upsert", task:{...}}, {op:"delete", id:"..."} ] } -> { ok, tasks, conflicts }
// Rules (enforced here, not just in the browser):
//   - people with the "My calendar" screen set to View can read their own calendar; Edit lets them add and change tasks
//   - a person can create their own tasks and change or delete them freely
//   - a task an administrator assigned can only have its status and the person's own note changed by that person
//   - administrators can read and change every calendar and assign tasks to anyone
// Only writes to KV when something actually changed (free plan: 1,000 writes/day).

import { json, loadDirectory } from "../../_shared/auth.js";
import { levelOf } from "../../_shared/access.js";
import { readCal } from "../../_shared/cal.js";

const MAX_TASKS = 3000;
const STATUS = ["todo", "doing", "done"];
const PRIORITY = ["low", "normal", "high"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;
const SITE_OK = ["", "horizon", "coppell", "market"];
const LINK_TYPES = ["training", "audit", "car", "dip", "maint"];

const str = (v, max) => String(v == null ? "" : v).replace(/\r/g, "").slice(0, max);
function validDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

function cleanTask(t) {
  if (!t || typeof t !== "object" || !ID_RE.test(String(t.id || ""))) return { error: "Bad task id." };
  const title = str(t.title, 200).trim();
  if (!title) return { error: "A task needs a title." };
  const date = str(t.date, 10);
  if (!validDate(date)) return { error: "Pick a valid date." };
  const start = str(t.start, 5), end = str(t.end, 5);
  if ((start && !TIME_RE.test(start)) || (end && !TIME_RE.test(end))) return { error: "Times must look like 14:30." };
  return {
    task: {
      id: t.id, title, date, start, end,
      status: STATUS.indexOf(t.status) !== -1 ? t.status : "todo",
      priority: PRIORITY.indexOf(t.priority) !== -1 ? t.priority : "normal",
      category: str(t.category, 30).trim(),
      site: SITE_OK.indexOf(t.site || "") !== -1 ? (t.site || "") : "",
      notes: str(t.notes, 2000),
      empNote: str(t.empNote, 1000),
      // the form this task asks for: opens it from the calendar and marks the task done when the form is saved
      link: t.link && LINK_TYPES.indexOf(t.link.type) !== -1 ? { type: t.link.type, ref: str(t.link.ref, 120).trim() } : null
    }
  };
}

// same content regardless of key order, ignoring the saved-at stamp
function canon(t) {
  const o = Object.assign({}, t); delete o.updatedAt;
  return JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k] == null ? "" : o[k]]));
}

async function gate(env, data, uid, needEdit) {
  const me = data.user;
  const isAdmin = me.role === "admin";
  if (!isAdmin && uid !== me.id) return json({ error: "You can only open your own calendar." }, 403);
  const lv = levelOf(me, "calendar");
  if (lv === "none") return json({ error: "Your login does not include the calendar.", forbidden: true }, 403);
  if (needEdit && lv !== "edit") return json({ error: "Your calendar is view-only for this login.", forbidden: true }, 403);
  const dir = await loadDirectory(env);
  if (!dir.users[uid]) return json({ error: "That person was not found." }, 404);
  return null;
}

/* id -> full name for the people who assigned these tasks (so a standard user sees "assigned by Nicholas Scroggins") */
async function namesFor(env, tasks) {
  const dir = await loadDirectory(env);
  const out = {};
  tasks.forEach((t) => { if (t.createdBy && dir.users[t.createdBy]) out[t.createdBy] = dir.users[t.createdBy].name; });
  return out;
}

export async function onRequestGet({ env, params, data }) {
  if (!env.QMS_KV) return json({ error: "QMS_KV binding missing" }, 503);
  const uid = String(params.user || "").toLowerCase();
  const denied = await gate(env, data, uid, false);
  if (denied) return denied;
  const c = await readCal(env, uid);
  return json({ ok: true, user: uid, tasks: c.tasks, updatedAt: c.updatedAt, names: await namesFor(env, c.tasks) });
}

export async function onRequestPut({ request, env, params, data }) {
  if (!env.QMS_KV) return json({ error: "QMS_KV binding missing" }, 503);
  const me = data.user;
  const isAdmin = me.role === "admin";
  const uid = String(params.user || "").toLowerCase();
  const denied = await gate(env, data, uid, true);
  if (denied) return denied;
  let body;
  try { body = await request.json(); } catch (e) { return json({ error: "Bad request" }, 400); }
  const ops = body && Array.isArray(body.ops) ? body.ops : null;
  if (!ops || !ops.length || ops.length > 400) return json({ error: "Nothing to save." }, 400);

  const cur = await readCal(env, uid);
  const byId = new Map(cur.tasks.map((t) => [t.id, t]));
  const now = new Date().toISOString();
  const conflicts = [], rejected = [];
  let changed = false;

  for (const op of ops) {
    if (!op || typeof op !== "object") continue;
    if (op.op === "delete") {
      const ex = byId.get(op.id);
      if (!ex) continue;
      if (!isAdmin && ex.createdBy !== me.id) { rejected.push({ id: op.id, error: "Only the person who assigned that task can delete it." }); continue; }
      byId.delete(op.id); changed = true;
      continue;
    }
    if (op.op !== "upsert") continue;
    const r = cleanTask(op.task);
    if (r.error) { rejected.push({ id: op.task && op.task.id, error: r.error }); continue; }
    const incoming = r.task;
    const ex = byId.get(incoming.id);
    if (ex) {
      const base = op.task.updatedAt || "";
      if (base && ex.updatedAt && base < ex.updatedAt) { conflicts.push(incoming.id); continue; }   // someone else changed it since this copy was loaded
      let next;
      if (!isAdmin && ex.createdBy !== me.id) {
        // assigned to this person by an administrator: only progress can change
        next = Object.assign({}, ex, { status: incoming.status, empNote: incoming.empNote });
      } else {
        next = Object.assign({}, incoming, { createdBy: ex.createdBy, createdAt: ex.createdAt });
      }
      next.doneAt = next.status === "done" ? (ex.status === "done" && ex.doneAt ? ex.doneAt : now) : "";
      const same = canon(next) === canon(ex);
      if (same) continue;
      next.updatedAt = now;
      byId.set(next.id, next); changed = true;
    } else {
      if (byId.size >= MAX_TASKS) { rejected.push({ id: incoming.id, error: "This calendar is full." }); continue; }
      const next = Object.assign({}, incoming, {
        createdBy: me.id, createdAt: now, updatedAt: now, doneAt: incoming.status === "done" ? now : ""
      });
      byId.set(next.id, next); changed = true;
    }
  }

  let updatedAt = cur.updatedAt;
  const tasks = Array.from(byId.values());
  if (changed) {
    updatedAt = now;
    const out = JSON.stringify({ v: 1, tasks, updatedAt });
    try { await env.QMS_KV.put("cal:" + uid, out); }
    catch (e) {
      const msg = e && e.message ? String(e.message) : String(e);
      if (/limit exceeded|too many|429/i.test(msg)) return json({ error: "Cloudflare's free daily save limit has been reached (KV put() limit exceeded for the day)." }, 429);
      return json({ error: "Cloud storage error: " + msg }, 503);
    }
  }
  return json({ ok: true, user: uid, tasks, updatedAt, conflicts, rejected, changed, names: await namesFor(env, tasks) });
}
