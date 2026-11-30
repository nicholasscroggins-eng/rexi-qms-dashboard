// GET /api/health          -> is cloud storage (the QMS_KV binding) attached? Costs ONE KV read.
// GET /api/health?deep=1   -> also proves a write works (ONE write + ONE read). Only used when someone clicks
//                             "Check again" or after a save has failed.
// Always answers with JSON; ok:false + error explains what is wrong.
//
// Cloudflare's free Workers KV plan allows only 1,000 writes per day, so the routine status check that every
// open page repeats must never write.

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

export async function onRequestGet({ env, request }) {
  const url = new URL(request.url);
  const deep = url.searchParams.get("deep") === "1";
  const out = {
    ok: false,
    binding: !!env.QMS_KV,
    canWrite: null,
    canRead: false,
    deep,
    host: url.hostname,
    at: new Date().toISOString()
  };
  if (!env.QMS_KV) {
    out.error = "The QMS_KV storage binding is not attached to this deployment.";
    return new Response(JSON.stringify(out), { headers: JSON_HEADERS });
  }
  try {
    const probe = "health-check";
    if (deep) {
      await env.QMS_KV.put(probe, String(Date.now()), { expirationTtl: 60 });
      out.canWrite = true;
    }
    const back = await env.QMS_KV.get(probe);
    out.canRead = true;
    out.ok = deep ? back !== null : true;
    if (!out.ok) out.error = "Cloud storage accepted a write but could not read it back.";
  } catch (e) {
    out.error = "Cloud storage error: " + (e && e.message ? e.message : String(e));
  }
  return new Response(JSON.stringify(out), { headers: JSON_HEADERS });
}
