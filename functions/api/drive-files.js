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

  if (!/^[A-Za-z0-9_-]{10,}$/.test(folderId)) {
    return new Response(JSON.stringify({ error: "That is not a valid Drive folder id." }), { status: 400, headers: { "content-type": "application/json" } });
  }
  const refresh = url.searchParams.get("refresh") === "1";   // "Refresh" button: skip the 5-minute cache
  const cacheKey = "drive-cache:" + folderId;
  const cached = refresh ? null : await env.QMS_KV.get(cacheKey);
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
    let msg = String(e.message || e);
    if (/File not found|notFound|404/.test(msg)) msg += " (Share the folder or shared drive with the service account email as a Viewer.)";
    return new Response(JSON.stringify({ error: msg }), { status: 502, headers: { "content-type": "application/json" } });
  }
}
