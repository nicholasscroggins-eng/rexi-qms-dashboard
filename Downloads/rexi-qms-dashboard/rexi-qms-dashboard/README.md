# REXI QMS Dashboard — Cloudflare Pages Deployment

## What's in this folder

```
public/index.html          the dashboard (what visitors see)
functions/api/documents.js backend route: GET/PUT the document library
functions/api/records.js   backend route: GET/PUT the records log
wrangler.toml               local test config (not required for deploying)
```

The dashboard now talks to `/api/documents` and `/api/records` instead of
Claude's `window.storage`. Those routes are handled by the two files in
`functions/api/`, which read and write a Cloudflare KV namespace — a small
shared key-value store. That's what makes the data visible to everyone on
the team, from any device, instead of just one browser.

## 1. Create the KV namespace

1. Cloudflare dashboard → **Workers & Pages** → **KV** (left sidebar).
2. **Create a namespace**, name it something like `rexi-qms-kv`.
3. Leave it empty — the app seeds itself with starter data the first time
   it runs and writes back from there.

## 2. Push this folder to GitHub

Cloudflare Pages deploys from a Git repo. Create a new repo (private is
fine) and push this folder's contents to it — `public/`, `functions/`,
`wrangler.toml`, and this README all included.

## 3. Connect Cloudflare Pages to the repo

1. Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** →
   **Connect to Git**.
2. Pick the repo you just pushed.
3. Build settings:
   - **Framework preset:** None
   - **Build command:** *(leave blank)*
   - **Build output directory:** `public`
4. Deploy. It'll succeed, but the Documents/Records tables will show the
   seed data only and won't save yet — that's expected, the KV binding
   isn't wired up until the next step.

## 4. Bind the KV namespace to the Pages project

1. In the Pages project → **Settings** → **Functions** → **KV namespace
   bindings** → **Add binding**.
2. **Variable name:** `QMS_KV` (must match exactly — the functions
   reference `env.QMS_KV`).
3. **KV namespace:** the `rexi-qms-kv` you created in step 1.
4. Add the binding for both **Production** and **Preview**.
5. Redeploy (Pages → Deployments → **Retry deployment**, or just push any
   small commit) so the new binding takes effect.

## 5. Test it

Open the `*.pages.dev` URL. Add or edit a document or record, reload the
page, and confirm it's still there. Open the same URL on your phone or
another computer — you should see the same data, since it's now coming
from KV rather than a single browser.

## Optional next steps

- **Custom domain:** Pages project → **Custom domains** → add something
  like `qms.rexiresale.com` (the domain needs to be on Cloudflare DNS
  already).
- **Restrict access:** this holds compliance-sensitive data, so before
  sharing the link widely, consider putting it behind **Cloudflare Zero
  Trust → Access**, which adds a login gate (e.g. "only
  @rexiresale.com Google accounts") with no code changes needed on this
  side.
- **Local testing before you deploy:** `npx wrangler pages dev public`
  runs the site and functions locally. Add `--kv QMS_KV` to point at a
  local KV namespace for testing without touching production data.
- **Growing past KV:** KV is fine at this scale (a couple of JSON lists).
  If you outgrow it — want per-row queries, reporting, or many
  concurrent editors — the natural upgrade is **D1** (Cloudflare's
  hosted SQLite), which the same Functions pattern can talk to instead.
