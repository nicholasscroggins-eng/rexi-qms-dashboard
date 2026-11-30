// GET /api/s/<site>/<data set>  -> that site's saved data (or [] / {} if nothing saved yet)
// PUT /api/s/<site>/<data set>  -> replaces that site's data with the request body
// One endpoint for every data set; each site is stored under its own prefix (see _shared/sites.js).

import { KEYS, validSite, kvKey, jsonResponse } from "../../../_shared/sites.js";

const MAX_BYTES = 24 * 1024 * 1024;

function resolve(params) {
  const site = String(params.site || "");
  const key = String(params.key || "");
  if (!validSite(site)) return { error: jsonResponse({ error: "Unknown site" }, 404) };
  const def = KEYS[key];
  if (!def || (def.only && def.only !== site)) return { error: jsonResponse({ error: "Unknown data set for this site" }, 404) };
  return { site, key, def };
}

export async function onRequestGet({ env, params }) {
  const r = resolve(params);
  if (r.error) return r.error;
  if (!env.QMS_KV) return jsonResponse({ error: "QMS_KV binding missing" }, 503);
  const raw = await env.QMS_KV.get(kvKey(r.site, r.key));
  return new Response(raw || (r.def.type === "array" ? "[]" : "{}"), {
    headers: { "content-type": "application/json", "cache-control": "no-store", "x-qms-site": r.site }
  });
}

export async function onRequestPut({ request, env, params }) {
  const r = resolve(params);
  if (r.error) return r.error;
  if (!env.QMS_KV) return jsonResponse({ error: "QMS_KV binding missing" }, 503);
  const body = await request.text();
  if (body.length > MAX_BYTES) return jsonResponse({ error: "Too large" }, 413);
  let parsed;
  try { parsed = JSON.parse(body); } catch (e) { return jsonResponse({ error: "Invalid JSON" }, 400); }
  if (r.def.type === "array") {
    if (!Array.isArray(parsed)) return jsonResponse({ error: "Expected a JSON array" }, 400);
  } else if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return jsonResponse({ error: "Expected a JSON object" }, 400);
  }
  try {
    await env.QMS_KV.put(kvKey(r.site, r.key), body);
  } catch (e) {
    const msg = e && e.message ? String(e.message) : String(e);
    if (/limit exceeded|too many|429/i.test(msg)) {
      return jsonResponse({ error: "Cloudflare's free daily save limit has been reached (KV put() limit exceeded for the day)." }, 429);
    }
    return jsonResponse({ error: "Cloud storage error: " + msg }, 503);
  }
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "content-type": "application/json", "x-qms-site": r.site }
  });
}
