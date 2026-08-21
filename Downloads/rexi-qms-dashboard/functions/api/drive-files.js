// GET /api/drive-files?folderId=XXXX
// Lists files in a Google Drive folder using a service account. Results are
// cached in KV for 5 minutes per folder so switching between category
// folders (or reloading the page) doesn't re-hit the Drive API every time —
// edits made in Drive show up here within that window, which is what "the
// portal updates when files are edited" means in practice: it reflects
// Drive's own modifiedTime, refreshed at least every 5 minutes.

import { getAccessToken, listFilesInFolder } from "../_shared/google.js";

const CACHE_TTL_SECONDS = 300;

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const folderId = url.searchParams.get("folderId");
  if (!folderId) {
    return new Response(JSON.stringify({ error: "folderId is required" }), { status: 400, headers: { "content-type": "application/json" } });
  }

  const cacheKey = "drive-cache:" + folderId;
  const cached = await env.QMS_KV.get(cacheKey);
  if (cached) {
    return new Response(cached, { headers: { "content-type": "application/json", "X-Cache": "hit" } });
  }

  try {
    const accessToken = await getAccessToken(env);
    const files = await listFilesInFolder(folderId, accessToken);
    const body = JSON.stringify({ files });
    await env.QMS_KV.put(cacheKey, body, { expirationTtl: CACHE_TTL_SECONDS });
    return new Response(body, { headers: { "content-type": "application/json", "X-Cache": "miss" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e.message || e) }), { status: 502, headers: { "content-type": "application/json" } });
  }
}
