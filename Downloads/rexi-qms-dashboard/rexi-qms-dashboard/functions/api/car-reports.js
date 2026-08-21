// GET  /api/car-reports  -> returns the stored Action Request list (or [] if nothing saved yet)
// PUT  /api/car-reports  -> replaces the stored list with the request body

export async function onRequestGet({ env }) {
  const raw = await env.QMS_KV.get("car-reports");
  return new Response(raw || "[]", {
    headers: { "content-type": "application/json" }
  });
}

export async function onRequestPut({ request, env }) {
  const body = await request.text();

  try {
    const parsed = JSON.parse(body);
    if (!Array.isArray(parsed)) {
      return new Response(JSON.stringify({ error: "Expected a JSON array" }), {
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

  await env.QMS_KV.put("car-reports", body);
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "content-type": "application/json" }
  });
}
