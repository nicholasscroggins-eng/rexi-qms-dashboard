// Google service-account auth + Drive API helper, implemented with Web Crypto
// (no npm dependencies needed, since Cloudflare Pages Functions run on the
// Workers runtime).
//
// Flow: build a signed JWT assertion (RS256) using the service account's
// private key, exchange it at Google's token endpoint for a short-lived
// OAuth access token, then call the Drive API v3 with that token.

function b64urlEncode(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function textEncode(str) { return new TextEncoder().encode(str); }

function pemToDer(pem) {
  const clean = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\\n/g, "\n")   // handle escaped newlines from env var UIs
    .replace(/\s/g, "");
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function importPrivateKey(pem) {
  const der = pemToDer(pem);
  return crypto.subtle.importKey(
    "pkcs8",
    der,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

async function getAccessToken(env) {
  const clientEmail = env.GOOGLE_CLIENT_EMAIL;
  const privateKeyPem = env.GOOGLE_PRIVATE_KEY;
  if (!clientEmail || !privateKeyPem) {
    throw new Error("Missing GOOGLE_CLIENT_EMAIL or GOOGLE_PRIVATE_KEY");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/drive.readonly",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now
  };
  const headerB64 = b64urlEncode(textEncode(JSON.stringify(header)));
  const claimsB64 = b64urlEncode(textEncode(JSON.stringify(claims)));
  const signingInput = `${headerB64}.${claimsB64}`;

  const key = await importPrivateKey(privateKeyPem);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, textEncode(signingInput));
  const jwt = `${signingInput}.${b64urlEncode(new Uint8Array(sig))}`;

  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    })
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error("Google token exchange failed: " + text);
  }
  const data = await resp.json();
  return data.access_token;
}

async function listFilesInFolder(folderId, accessToken) {
  // Works for My Drive folders and for Shared drives (supportsAllDrives), folders first, up to ~1000 items.
  if (!/^[A-Za-z0-9_-]{10,}$/.test(String(folderId || ""))) throw new Error("That is not a valid Drive folder id.");
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const fields = encodeURIComponent("nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,iconLink,size,shortcutDetails)");
  const out = [];
  let pageToken = "";
  for (let page = 0; page < 5; page++) {
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=${fields}&pageSize=200&orderBy=${encodeURIComponent("folder,name")}` +
      `&supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives` + (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "");
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error("Drive files.list failed: " + text);
    }
    const data = await resp.json();
    (data.files || []).forEach((f) => out.push(f));
    pageToken = data.nextPageToken || "";
    if (!pageToken) break;
  }
  return out;
}

export { getAccessToken, listFilesInFolder };
