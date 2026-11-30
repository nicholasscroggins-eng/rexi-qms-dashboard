// Sign-in for the REXI QMS.
// - Users live here with PBKDF2-SHA256 password hashes (never the passwords themselves).
//   A user can change their password from the sidebar; the new hash is then kept in KV (auth:user:<id>)
//   and overrides the one below.
// - A successful sign-in sets a signed, HttpOnly session cookie; functions/_middleware.js checks it on every request.
// - The signing secret is env.SESSION_SECRET if you set one, otherwise a random one is created once and kept in KV.

import { SITE_SLUGS, allScreens, effective } from "./access.js";

export const USERS = {
  nscroggins: { name: "Nicholas Scroggins", salt: "XL61Yd6pn1BbADyZIttqIA==", hash: "CgKV5YtwgimS9OFaGwDrau81kZdzpulTdzNzC8JmYK4=" },
  gcastillo: { name: "Ginellys Castillo", salt: "v+DorHBxOcEDycykgL5mig==", hash: "IZPPg1aiiOAwy10pu+kvAfOMOlOD26sR7cqrVVAQYRw=" },
  rcastillo: { name: "Ricardo Castillo", salt: "DWLivHmWAzN6m1HcaGMnQA==", hash: "t65nNf23y8XaSbGPpeGOnyE3hEaj2spjvYC/aORelYY=" },
  cherrera: { name: "Carlos Herrera", salt: "IghynCJQtBTznJ/yTuh+gw==", hash: "pMkogzVtV/0Pt20w7Ew2CDJPWkt/Ptul1w5oO9VkAj0=" },
  ssaabedra: { name: "Samuel Saabedra", salt: "mVoVgBCrZKD0RArgK8CRUg==", hash: "Wg+iEfECx1GwPEn4RCgIBg+UpsAc+1onWl4hpGivznQ=" }
};

export const SESSION_COOKIE = "qms_session";
export const SESSION_HOURS = 12;
export const MAX_FAILS = 5;          // wrong passwords before that user is locked out
export const LOCK_SECONDS = 900;     // ...for 15 minutes
const PBKDF2_ITER = 100000;          // Cloudflare Workers' maximum

const enc = new TextEncoder();
const b64 = {
  enc: (buf) => { let s = ""; new Uint8Array(buf).forEach((c) => (s += String.fromCharCode(c))); return btoa(s); },
  dec: (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))
};
const b64u = {
  enc: (buf) => b64.enc(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  dec: (str) => b64.dec(str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4))
};

export function json(obj, status, extraHeaders) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ "content-type": "application/json", "cache-control": "no-store" }, extraHeaders || {})
  });
}

/* ---------- The user directory (who exists, their role, screens and sites) ----------
   Kept in KV as "auth:users". Until an administrator saves a change, it is derived from the built-in USERS above:
   Nicholas is the administrator, everyone else keeps full access to every screen and site (as before). */
export const DIR_KEY = "auth:users";
const DIR_TTL_MS = 20000;
let dirCache = null, dirCacheAt = 0;

export function defaultDirectory() {
  const users = {};
  Object.keys(USERS).forEach((id) => {
    const admin = id === "nscroggins";
    users[id] = {
      name: USERS[id].name, role: admin ? "admin" : "user", active: true,
      screens: allScreens("edit"), sites: SITE_SLUGS.slice(), mustChange: false, validAfter: 0, createdAt: null, createdBy: "built-in"
    };
  });
  return { v: 1, users, signOutAllAfter: 0, updatedAt: null, stored: false };
}
export async function loadDirectory(env, fresh) {
  const now = Date.now();
  if (!fresh && dirCache && now - dirCacheAt < DIR_TTL_MS) return dirCache;
  let dir = null;
  if (env.QMS_KV) {
    const raw = await env.QMS_KV.get(DIR_KEY);   // a read error is thrown on purpose: never fall back to "everyone is allowed"
    if (raw) { try { const o = JSON.parse(raw); if (o && o.users) { dir = o; dir.stored = true; } } catch (e) { throw new Error("The user directory is unreadable."); } }
  }
  if (!dir) dir = defaultDirectory();
  dirCache = dir; dirCacheAt = now;
  return dir;
}
export async function saveDirectory(env, dir) {
  dir.v = 1;
  dir.updatedAt = new Date().toISOString();
  const copy = Object.assign({}, dir); delete copy.stored;
  await env.QMS_KV.put(DIR_KEY, JSON.stringify(copy));
  dir.stored = true;
  dirCache = dir; dirCacheAt = Date.now();
}
export function forgetDirectoryCache() { dirCache = null; }

const norm = (t) => String(t || "").toLowerCase().replace(/[^a-z]/g, "");
/* "Nicholas Scroggins", "nscroggins", "N. Scroggins" all find the same user. */
export function findUserId(dir, input) {
  const raw = norm(input);
  if (!raw) return null;
  for (const id of Object.keys(dir.users)) {
    if (raw === id || raw === norm(dir.users[id].name)) return id;
  }
  return null;
}
export function nameTaken(dir, name, exceptId) {
  const n = norm(name);
  return Object.keys(dir.users).some((id) => id !== exceptId && (norm(dir.users[id].name) === n || id === n));
}
export function userView(dir, id) {
  const e = dir.users[id];
  return e ? effective(id, e) : null;
}

/* Easy-to-read temporary password (no 0/O, 1/l/I). */
export function tempPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  let out = "";
  bytes.forEach((b, i) => { out += chars[b % chars.length]; if (i === 3 || i === 7) out += "-"; });
  return out;
}

async function pbkdf2(password, saltBytes, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations: iter }, key, 256));
}
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

export async function makePasswordRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(password, salt, PBKDF2_ITER);
  return { salt: b64.enc(salt), hash: b64.enc(hash), iter: PBKDF2_ITER, changedAt: new Date().toISOString() };
}

/* Checks a password; a password chosen in the app (kept in KV) wins over the built-in one. */
export async function verifyPassword(env, id, password) {
  let rec = USERS[id] || null;
  let iter = PBKDF2_ITER;
  if (env.QMS_KV) {
    try {
      const raw = await env.QMS_KV.get("auth:user:" + id);
      if (raw) { const o = JSON.parse(raw); if (o && o.salt && o.hash) { rec = o; iter = o.iter || PBKDF2_ITER; } }
    } catch (e) { /* fall back to the built-in hash */ }
  }
  if (!rec) { await fakeVerify(); return false; }
  const got = await pbkdf2(String(password || ""), b64.dec(rec.salt), iter);
  return sameBytes(got, b64.dec(rec.hash));
}
/* Spends the same time as a real check so unknown names cannot be told apart. */
export async function fakeVerify() {
  await pbkdf2("x", new Uint8Array(16), PBKDF2_ITER);
}

let cachedSecret = null;
async function getSecret(env) {
  if (env.SESSION_SECRET) return String(env.SESSION_SECRET);
  if (cachedSecret) return cachedSecret;
  if (!env.QMS_KV) return null;
  let s = await env.QMS_KV.get("auth:secret");
  if (!s) {
    s = b64u.enc(crypto.getRandomValues(new Uint8Array(32)));
    await env.QMS_KV.put("auth:secret", s);
    const again = await env.QMS_KV.get("auth:secret");   // if two requests raced, everyone uses the stored one
    if (again) s = again;
  }
  cachedSecret = s;
  return s;
}
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u.enc(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function makeSessionCookie(env, id, iatOverride) {
  const secret = await getSecret(env);
  if (!secret) throw new Error("no secret");
  const iat = iatOverride || Math.floor(Date.now() / 1000);
  const exp = iat + SESSION_HOURS * 3600;
  const payload = b64u.enc(enc.encode(JSON.stringify({ u: id, exp, iat })));
  const sig = await hmac(secret, payload);
  return SESSION_COOKIE + "=" + payload + "." + sig + "; Path=/; Max-Age=" + SESSION_HOURS * 3600 + "; HttpOnly; Secure; SameSite=Lax";
}
export function clearCookie() {
  return SESSION_COOKIE + "=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax";
}

/* Returns { id, iat } for a valid, unexpired session cookie, otherwise null (the directory decides if that user may still sign in). */
export async function readSession(request, env) {
  const cookie = request.headers.get("cookie") || "";
  const m = new RegExp("(?:^|;\\s*)" + SESSION_COOKIE + "=([^;]+)").exec(cookie);
  if (!m) return null;
  const parts = m[1].split(".");
  if (parts.length !== 2) return null;
  let secret;
  try { secret = await getSecret(env); } catch (e) { return null; }
  if (!secret) return null;
  const want = await hmac(secret, parts[0]);
  if (want.length !== parts[1].length) return null;
  let d = 0;
  for (let i = 0; i < want.length; i++) d |= want.charCodeAt(i) ^ parts[1].charCodeAt(i);
  if (d !== 0) return null;
  let p;
  try { p = JSON.parse(new TextDecoder().decode(b64u.dec(parts[0]))); } catch (e) { return null; }
  if (!p || typeof p.u !== "string" || !p.exp || p.exp < Math.floor(Date.now() / 1000)) return null;
  return { id: p.u, iat: p.iat || p.exp - SESSION_HOURS * 3600 };
}
