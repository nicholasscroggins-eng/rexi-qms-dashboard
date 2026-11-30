// Cloud backup history for ONE site's QMS (stored in the same KV namespace, always under that site's prefix).
//   POST /api/backup?site=<s>                 -> takes today's snapshot of that site's data (once per day, kept 120 days)
//   POST /api/backup?site=<s>&stash=<key>     -> keeps the body as a restorable copy of <key> (used before a save would
//                                                overwrite changes made on another computer; kept 90 days)
//   GET  /api/backup?site=<s>&list=1          -> lists that site's snapshots and kept copies, newest first
//   GET  /api/backup?site=<s>&id=<id>         -> returns one of them in the same format as "Download backup"
// A backup of one site can never be listed, read or restored through another site.

import { SITES, KEYS, validSite, keysForSite, kvKey, jsonResponse as json } from "../_shared/sites.js";

const MAX_BYTES = 20 * 1024 * 1024;
const DAY = 60 * 60 * 24;

function noBinding() {
  return json({ ok: false, error: "The QMS_KV storage binding is not attached to this deployment." }, 503);
}
function todayCentral() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
}
function siteOf(url) {
  const s = url.searchParams.get("site") || "";
  return validSite(s) ? s : null;
}

export async function onRequestGet({ request, env }) {
  if (!env.QMS_KV) return noBinding();
  const url = new URL(request.url);
  const site = siteOf(url);
  if (!site) return json({ ok: false, error: "Choose a site first." }, 400);
  if (url.searchParams.get("list")) {
    const items = [];
    for (const kind of ["snap", "stash"]) {
      const prefix = kind + ":" + site + ":";
      let cursor;
      do {
        const r = await env.QMS_KV.list({ prefix, cursor });
        r.keys.forEach((k) => items.push(Object.assign({ id: k.name, site }, k.metadata || {})));
        cursor = r.list_complete ? undefined : r.cursor;
      } while (cursor);
    }
    items.sort((a, b) => String(b.at || b.id).localeCompare(String(a.at || a.id)));
    return json({ ok: true, site, items });
  }
  const id = url.searchParams.get("id") || "";
  const okId = new RegExp("^(snap|stash):" + site + ":[A-Za-z0-9:._\\-]+$").test(id);
  if (okId) {
    const raw = await env.QMS_KV.get(id);
    if (raw === null) return json({ ok: false, error: "That backup no longer exists." }, 404);
    return new Response(raw, { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  return json({ ok: false, error: "Bad request" }, 400);
}

export async function onRequestPost({ request, env }) {
  if (!env.QMS_KV) return noBinding();
  const url = new URL(request.url);
  const site = siteOf(url);
  if (!site) return json({ ok: false, error: "Choose a site first." }, 400);
  const allowed = keysForSite(site);
  const stashKey = url.searchParams.get("stash");

  if (stashKey) {
    if (allowed.indexOf(stashKey) === -1) return json({ ok: false, error: "Unknown data set" }, 400);
    const body = await request.text();
    if (body.length > MAX_BYTES) return json({ ok: false, error: "Too large to keep" }, 413);
    let value;
    try { value = JSON.parse(body); } catch (e) { return json({ ok: false, error: "Invalid JSON" }, 400); }
    const at = new Date().toISOString();
    const id = "stash:" + site + ":" + stashKey + ":" + at;
    const doc = { app: "rexi-qms", site, siteName: SITES[site].name, exportedAt: at, note: "Copy of " + stashKey + " kept before it was overwritten", keys: {} };
    doc.keys[stashKey] = value;
    await env.QMS_KV.put(id, JSON.stringify(doc), {
      expirationTtl: 90 * DAY,
      metadata: { at, kind: "overwritten", key: stashKey, bytes: body.length }
    });
    return json({ ok: true, id, site });
  }

  const date = todayCentral();
  const id = "snap:" + site + ":" + date;
  if ((await env.QMS_KV.get(id)) !== null) return json({ ok: true, created: false, id, date, site });
  const keys = {};
  let total = 0, count = 0;
  for (const k of allowed) {
    const raw = await env.QMS_KV.get(kvKey(site, k));
    if (raw === null) continue;
    try { keys[k] = JSON.parse(raw); total += raw.length; count++; } catch (e) { /* skip unreadable */ }
  }
  if (!count) return json({ ok: true, created: false, reason: "nothing saved yet", site });
  if (total > MAX_BYTES) return json({ ok: false, error: "Data is too large to snapshot in one piece." }, 413);
  const at = new Date().toISOString();
  await env.QMS_KV.put(id, JSON.stringify({ app: "rexi-qms", site, siteName: SITES[site].name, exportedAt: at, keys }), {
    expirationTtl: 120 * DAY,
    metadata: { at, kind: "daily", date, count, bytes: total }
  });
  return json({ ok: true, created: true, id, date, count, site });
}
