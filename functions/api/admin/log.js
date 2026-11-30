// GET /api/admin/log -> recent administrator actions (newest first)
import { json } from "../../_shared/auth.js";
export async function onRequestGet({ env }) {
  if (!env.QMS_KV) return json({ error: "QMS_KV binding missing" }, 503);
  let log = [];
  try { const raw = await env.QMS_KV.get("auth:log"); if (raw) log = JSON.parse(raw); } catch (e) { log = []; }
  return json({ ok: true, log });
}
