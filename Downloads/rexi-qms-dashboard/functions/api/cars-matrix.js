// GET  /api/cars-matrix  -> returns the stored cars-matrix object (or {} if nothing saved yet)
// PUT  /api/cars-matrix  -> replaces the stored cars-matrix object with the request body

export async function onRequestGet({ env }) {
  const raw = await env.QMS_KV.get("cars-matrix");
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

  await env.QMS_KV.put("cars-matrix", body);
  return new Response(JSON.stringify({ ok: true }), {
    headers: { "content-type": "application/json" }
  });
}
