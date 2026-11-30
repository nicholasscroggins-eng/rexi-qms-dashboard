// GET /api/drive-file-image?fileId=XXXX
// Streams an image file's actual bytes from Google Drive through our
// service account's read access, so employee photos can be displayed with
// a plain <img> tag without needing the Drive files to be publicly shared —
// the browser never talks to Google directly, only to this same-origin proxy.
//
// Cached briefly at the edge (photos rarely change) to avoid hitting the
// Drive API on every page view.

import { getAccessToken } from "../_shared/google.js";

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const fileId = url.searchParams.get("fileId");
  if (!fileId) {
    return new Response(JSON.stringify({ error: "fileId is required" }), { status: 400, headers: { "content-type": "application/json" } });
  }

  if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) {
    return new Response(JSON.stringify({ error: "That is not a valid Drive file id." }), { status: 400, headers: { "content-type": "application/json" } });
  }

  try {
    const accessToken = await getAccessToken(env);
    const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
    const resp = await fetch(driveUrl, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!resp.ok) {
      const text = await resp.text();
      return new Response(JSON.stringify({ error: "Could not fetch image: " + text }), { status: 502, headers: { "content-type": "application/json" } });
    }
    const contentType = resp.headers.get("content-type") || "application/octet-stream";
    return new Response(resp.body, {
      headers: {
        "content-type": contentType,
        "cache-control": "public, max-age=3600"
      }
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e.message || e) }), { status: 502, headers: { "content-type": "application/json" } });
  }
}
