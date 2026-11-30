// Reads one person's calendar from KV (cal:<username>).
export async function readCal(env, uid) {
  const raw = await env.QMS_KV.get("cal:" + uid);
  if (!raw) return { tasks: [], updatedAt: null };
  try { const o = JSON.parse(raw); return { tasks: Array.isArray(o.tasks) ? o.tasks : [], updatedAt: o.updatedAt || null }; }
  catch (e) { return { tasks: [], updatedAt: null }; }
}
