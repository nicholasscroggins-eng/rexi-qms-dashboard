// GET /api/cal/all  -> every person's calendar (administrators only; the middleware does not check this one, so it does here)
import { json, loadDirectory } from "../../_shared/auth.js";
import { readCal } from "../../_shared/cal.js";

export async function onRequestGet({ env, data }) {
  if (!data || !data.user || data.user.role !== "admin") return json({ error: "Administrators only.", forbidden: true }, 403);
  if (!env.QMS_KV) return json({ error: "QMS_KV binding missing" }, 503);
  const dir = await loadDirectory(env);
  const ids = Object.keys(dir.users);
  const calendars = {};
  await Promise.all(ids.map(async (id) => {
    const c = await readCal(env, id);
    calendars[id] = { name: dir.users[id].name, active: dir.users[id].active !== false, tasks: c.tasks, updatedAt: c.updatedAt };
  }));
  return json({ ok: true, calendars });
}
