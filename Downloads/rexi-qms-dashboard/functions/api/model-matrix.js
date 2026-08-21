// GET  /api/model-matrix  -> returns the stored model-matrix object (or {} if nothing saved yet)
// PUT  /api/model-matrix  -> replaces the stored model-matrix object with the request body

export async function onRequestGet({ env }) {
  const raw = await env.QMS_KV.get("model-matrix");
  return new Response(raw || "{}", {
    headers: { "content-type": "application/json" }
  });
}

export async function onRequestPut({ request, env }) {
  const body = await request.text();

  try {
    const parsed = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return new Response(JSON.stringify({ error: "Expected a JSON object" }), {
        status: 400,
        headers: { "content-type": "application/json" }
      });
    }
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid JSON" }), {
      status: 400,
      headers: { "content-type": "application/json" }
    });
  }

  await env.QMS_KV.put("model-matrix", body);
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "content-type": "application/json" }
  });
}
