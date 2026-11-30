// GET /api/legacy?key=<data set>  -> READ-ONLY view of the data saved before the sites were separated.
// Used only by the one-time "Import earlier data" tool. Nothing can be written here.

import { KEYS, jsonResponse } from "../_shared/sites.js";

export async function onRequestGet({ request, env }) {
  if (!env.QMS_KV) return jsonResponse({ error: "QMS_KV binding missing" }, 503);
  const key = new URL(request.url).searchParams.get("key") || "";
  if (!KEYS[key]) return jsonResponse({ error: "Unknown data set" }, 404);
  const raw = await env.QMS_KV.get(key);
  if (raw === null) return jsonResponse({ exists: false });
  return new Response(JSON.stringify({ exists: true, data: JSON.parse(raw) }), {
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
