// GET/PUT /api/drive-folder-map
// Stores which Google Drive folder ID corresponds to each Documents
// category (e.g. "1 Manuals & Appendix" -> a Drive folder ID). Small
// object, one KV key, same pattern as the other object-based endpoints.

const KEY = "drive-folder-map";

export async function onRequestGet({ env }) {
  const raw = await env.QMS_KV.get(KEY);
  return new Response(raw || "{}", { headers: { "content-type": "application/json" } });
}

export async function onRequestPut({ request, env }) {
  const body = await request.text();
  try {
    const parsed = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return new Response(JSON.stringify({ error: "Expected a JSON object" }), { status: 400, headers: { "content-type": "application/json" } });
    }
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), { status: 400, headers: { "content-type": "application/json" } });
  }
  await env.QMS_KV.put(KEY, body);
  return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
}
