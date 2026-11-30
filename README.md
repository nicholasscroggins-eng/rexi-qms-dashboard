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

## Floor Plan (embedded app)

The interactive floor plan lives in its own file, `public/floorplan/index.html`, and the QMS shows it
in the **Floor Plan** tab. To update the floor plan, replace only that one file and redeploy. To update
the QMS, replace only `public/index.html`. Neither update touches the other, or any saved data.

**Required Modules (Training Matrix tab)** sets which modules each group must complete: for **Everyone**, for each **department** (the floor plan's departments) and for each **position**. Someone owes the modules for everyone, plus their department, plus their position. Tick modules, then **Save required modules**. Rules are saved per site (`training-requirements`), are included in the data backup, and need edit access to Training. The floor plan reads them the next time it opens: a required module with no record shows as **Pending**, and the department "Required for everyone" lists show those modules as "set in Training Matrix" (change them in the QMS, not on the floor plan). Modules are matched between the matrix and the floor plan by code (WI-OB-01), or by name where a code is shared by several modules (QF-07 job hazard analyses). Position rules match the position on the person's profile; people with no position listed only get the Everyone and department rules.

**Pending lists open and close** on the floor plan: the "Pending training" list on a person, the "People with pending training" list on a department, and a new "Who has pending training" list on the home panel. The choice is remembered on that computer.

**Sync revisions from Drive (Documents tab).** After you update files in the Drive, click **Sync revisions** on the Google Drive bar at the top of Documents. It reads every file in every category folder (and their sub-folders), matches each to its register entry by document number, and lists what would change before saving anything: the **Revision** comes from the file name (`Rev 3`, `Rev A`, `Rev -`; where several files match a number, the highest rev wins) and the **Approval Date** is set to the file's last-modified date in Drive. A file with no rev in its name keeps the register's revision (it is flagged). Untick any row, or tick "Only change the date where the revision number changed", then **Apply**. It also lists register entries with no file and files with no register entry. Archived documents are skipped. Editing a file's name in Drive to include the rev ("SOP-34 ESD Check, Rev 3") is what makes this reliable.

**UB benches:** the large blue benches in UB (UB-13 to UB-17) are selectable like any other desk, so you can seat technicians and add equipment to them. They take the next desk numbers after the existing UB desks, so current numbers do not change. The thin blue dividers are not selectable; in Edit layout, tick "People can sit at this table" on any other table to make it selectable.

The floor plan keeps its layout, seating and equipment edits in the browser. The QMS copies them to the
shared store (`/api/floorplan-data`, served by `functions/api/floorplan-data.js`) a moment after each
change and loads them back each time the tab is opened, so every computer sees the same plan. The
sidebar **Data backup** button includes the floor plan.

## Safety & Security Audits (QF-12)

Sidebar → **Safety & Security Audits** (also under Forms). Three sites, each with its own checklist and its own stored records:

| Site | Form | Items | Answers | KV key |
|------|------|-------|---------|--------|
| Horizon | QF-12, Rev 4 | 30 | Yes / No / N/A | `ss-audits-horizon` |
| Market | QF-12A (12/2023) | 26 | Pass / Fail / N/A | `ss-audits-market` |
| Coppell | QF-12, Rev 3 | 30 | Yes / No / N/A | `ss-audits-coppell` |

Guided steps: 1 Audit Info → 2 Checklist → 3 Findings & Actions → 4 Review & Sign-off. Save at any step to finish later (status stays *In Progress*). Non-compliant items need a corrective action, owner and due date before the audit can be marked complete, and each finding can create a pre-filled, linked Corrective Action Report. Each audit has a PDF button.

Horizon item 9 (batteries in the sand bucket) is scored the opposite way: **No** is compliant.

Each site only sees its own audit form and its own audits (stored under that site's database). Backend: `functions/api/s/[site]/[key].js`.

When a checklist is revised, add a NEW form id in `SS_FORMS` (and point `SS_SITES[site].formId` at it) instead of editing the old one, so past audits keep the questions they were answered against.

## Cloud storage, multi-computer safety and cloud backups

- **Status panel** (sidebar, "Cloud storage"): checks `/api/health` every 5 minutes while the page is visible (a read-only check; it only writes when you press "Check again" or after a failed save, because the free Cloudflare KV plan allows 1,000 writes a day). Green = the `QMS_KV` binding is attached and working, so everything saved is available from any computer. Red = nothing is being saved to the cloud; fix the binding (Cloudflare → Pages project → Settings → Bindings → KV → `QMS_KV`, for Production **and** Preview) and redeploy. It also warns when you are on a preview address (`<hash>.rexi-qms-dashboard.pages.dev`) instead of the main one.
- **Two computers, one list:** before each save the page checks whether another computer saved in the meantime. Lists of records with ids (Corrective Actions, audits, training sessions, DIP cases…) are merged item by item, so nothing is lost. For other data, the other computer's version is first copied into Cloud history, then replaced. An amber bar tells you when this happened; reload to see everything.
- **Daily cloud backup:** the first time a site's QMS is opened each day the server copies that site's data into a snapshot kept 120 days (a site with nothing saved yet gets none). **Restore from cloud history** (sidebar) restores a snapshot or a version that was overwritten.
- Offline/failed saves are held on that computer, shown in the red bar, and retried; they are never silently dropped.
- Backend files: `functions/api/health.js`, `functions/api/backup.js`.

## Dashboard view: last 6 weeks / year to date

The Internal Redo, True RRR and NPS cards each open on the **last 6 weeks**. Click **Year to date** on a card to show every week loaded, with a horizontal scroll bar (it opens scrolled to the latest week; the row labels and chart axes stay in view). Your choice is remembered per card in that browser. "Edit weeks" always lists every week, and weeks are always shown in week order even if they were uploaded out of order.

## KPI visuals by site

The three KPI cards on the Dashboard (Internal Redo, NPS, True RRR) show only in the **Market St** QMS. Horizon and Coppell show a short "not set up yet" card. To enable another site later, add its slug (`horizon`, `coppell`) to `KPI_SITES` in `public/index.html`; that site starts with empty KPI data.

## Site isolation (one independent QMS per work site)

Horizon / Irving, Coppell and Market St are three separate QMS databases. Nothing overlaps: records, corrective actions, documents, training, audits, dashboards, DSV, floor plan and backups all belong to one site.

- **Picking a site:** the first visit shows a site picker; nothing is loaded or written until a site is chosen. The sidebar site selector switches sites (it reloads into the other site's QMS). Bookmark `?site=horizon`, `?site=coppell` or `?site=market` to open a site directly. The toolbar color shows which site you are in.
- **Storage:** each data set is saved under `site:<slug>:<key>` in the `QMS_KV` namespace via `functions/api/s/[site]/[key].js`. The server rejects unknown sites and keys a site is not allowed to hold (e.g. Horizon cannot touch Market's audit data). The shared list of sites and keys is `functions/_shared/sites.js`; add a site there to create a new one.
- **Forms are locked to the site:** the Site field on records, documents, CARs and training is fixed to the current site and cannot be changed.
- **Backups:** the daily cloud snapshot, "Restore from cloud history" and the Download / Restore backup file are per site (`snap:<site>:<date>`; file `rexi-qms-<site>-backup-<date>.json`). A backup from another site is refused.
- **Earlier shared data:** everything saved before the split is still in KV, untouched under the old key names. `functions/api/legacy.js` reads it (read-only). In each site, sidebar → Data backup → **Import earlier data…** lets you copy only the items tagged for that site (items with no site tag are optional). Whole-data sets that had no site tag (KPI, NPS, Redo, roster) are unchecked unless they belong there. Do this once per site; it can be repeated safely.
- **Starting content (seeds):** Roster/training matrix and KPI/NPS/Redo/True RRR start in **Market**, the DSV flow chart in **Horizon**; the DIP form is Market-only. Change `SEED_ROSTER_SITE`, `SEED_KPI_SITE`, `SEED_DSV_SITE` in `public/index.html` to move them. Other sites start empty.
- **Deploy:** copy the whole folder (including `functions/_shared` and `functions/api/s`), then `npx.cmd wrangler pages deploy public --branch=main --commit-dirty=true`.
- **Sidebar and every page belong to the selected site:** the sidebar shows the site name at the top, page subtitles carry it, and each page reads and writes only that site's data. Two pages are set up for one site only until you add more: the **Floor Plan** (its layout and roster are Market St's; other sites show a "not set up yet" card; add a slug to `FP_SITES` to enable it) and the **Our R2 Certification** card on R2 Certification Lookup (Horizon only; the company lookup works everywhere).
- "Dallas" is now **Coppell** everywhere. Older items tagged "Dallas" are still recognised as Coppell when importing.

## Employee Profiles (New Hire Registration)

Sidebar → **Employee Profiles** (also a card on **Forms**). **+ New Hire Registration** captures: photo, first/last name, TCP user ID, TCP PIN, date of birth, phone, email, home address (street, city, zip), staffing agency, actual start date, position, shift (1st 8:00 AM–4:30 PM, 2nd 5:00 PM–3:30 AM), language, access badge #, locker, and the onboarding items (badge acknowledgement form, orientation, quiz result, OJT result, data security NDA, quality policy, hazmat spill quiz). Saving opens that person's **profile page**: employment, contact and personal details, and onboarding status (x of 7 complete: forms signed, results = Pass). Edit, Print / PDF, Archive/Restore (profiles are archived, never deleted) and a link to the person's Training Matrix record are on the profile.

- Stored per site as `site:<slug>:employees` (backend allow-list in `functions/_shared/sites.js`); included in the site backup and cloud history.
- The same TCP user ID or badge # cannot be assigned to two active employees at a site.
- A new hire is also added to that site's Training Matrix roster (tick-box on the form, on by default).
- The TCP PIN is hidden on the profile until "Show" is clicked and is always hidden when printing. Date of birth, address and PIN are stored in the site's QMS storage like all other data; the app has no per-user permissions, so anyone who can open the site can see them.
- Photos are resized to a small JPEG before saving.

## Earlier Horizon safety & security audits

The eight signed QF-12 Rev 4 audits (Jan 30, Feb 18, Mar 9, Apr 20, May 11, Jun 8, Jul 23 and Aug 19, 2026) are built in as `SS_HISTORY` in `public/index.html`. The first time Horizon's Safety & Security Audits load after deploying, they are added to Horizon's records as completed audits (SS-HOR-001…) and saved. This happens once: if any of the batch is already there nothing is added, a month that already has a completed audit is skipped, and they are never added to another site. Non-compliant items from these forms have no corrective-action follow-up recorded on them, so they are not counted as "open findings".

## Training Matrix: frozen name column

On every Training Matrix grid tab the **Name** column and the header rows stay in view while you scroll across or down. The Position column scrolls with the rest.

## Safety audit findings -> Corrective Action Report

When a finding's **Corrective action** is set to "Open formal Corrective Action Report", a CAR is created automatically (pre-filled with the audit ID, item, result, auditor note, containment, owner and due date), linked to the finding, and shown in Corrective Actions. Changing the owner, due date, containment or details on the finding keeps the CAR in step until the CAR itself is edited. Completing an audit also creates any CAR that is still missing. One CAR per finding; choosing the action again never makes a duplicate. The "Create Corrective Action Report" button remains for creating one without choosing that action.

## Cloudflare KV free-plan limits (why you may get a "50% of daily limit" email)

The free plan allows **1,000 writes, 1,000 deletes and 1,000 lists per day, and 100,000 reads**, reset at 00:00 UTC (7:00 PM Central). Earlier versions wrote a test value to KV on every cloud-status check, once a minute for every open page. The routine check is now read-only and runs every 5 minutes while the page is visible; the write test only runs when you press "Check again" or after a save has failed. Real writes now come only from saving data (one per save, plus one daily backup per site).

## Sign-in (security boundary)

The whole site, including every page, image and `/api/...` data call, requires a sign-in. Only `login.html` and the sign-in calls are public. This is done by `functions/_middleware.js`, so it also protects data calls made outside the browser.

- **Accounts:** Nicholas Scroggins, Ginellys Castillo, Ricardo Castillo, Carlos Herrera and Samuel Saabedra (type the full name, or `nscroggins` / `gcastillo` / `rcastillo` / `cherrera` / `ssaabedra`). They are defined in `functions/_shared/auth.js` as PBKDF2-SHA256 hashes, never as plain passwords. Everyone starts with the same password; **each person should use "Change password" in the sidebar** (8+ characters). A changed password is kept in KV under `auth:user:<id>` and replaces the built-in one.
- **Sessions:** a signed, HttpOnly, Secure cookie lasting 12 hours; "Sign out" in the sidebar ends it. If a session ends while you work, a bar explains that nothing is lost: unsaved entries stay on that computer and upload after you sign in again.
- **Lockout:** 5 wrong passwords lock that account for 15 minutes. (That also means someone who knows a name can lock that person out for 15 minutes.)
- **Signing key:** created automatically and kept in KV (`auth:secret`). To use your own, set a Pages secret named `SESSION_SECRET` (`npx.cmd wrangler pages secret put SESSION_SECRET`); changing it signs everybody out.
- **Adding or removing a person:** edit `USERS` in `functions/_shared/auth.js` (generate a hash with PBKDF2-SHA256, 100,000 iterations, 16-byte salt) and redeploy. Removing a name stops their sessions working immediately after the deploy.
- All three people see all three sites' data. Sign-in controls who gets in, not which site they can open.

## Training matrix: adding people, signatures, and signed records

- **Add employee:** the **+ Add employee** button above the Training Matrix grids adds a person (first name, last name, position) to the current site only. By default they are added to all four sheets (Training Matrix, HS Toolbox Talk, CARs Matrix, Model Matrix); untick the box to add to the current sheet only. Re-adding someone already there does nothing; re-adding someone in the archive restores them.
- **Frozen name column:** the Name column stays in place while you scroll sideways through the training columns, and the header row stays while you scroll down.
- **Training Record form (Forms → Training Record):** after you pick the employees, every selected person gets their own signature box on one page. **Save training record** keeps everyone who signed (it asks first if anyone is unsigned); **Save & finish later** keeps the signatures so far and leaves the unsigned people on a draft you can resume; **Remove** drops someone from the session.
- **Signed record popup:** click any completion date in the matrix to open the record (training, date, trainer, site, description, photos, and each attendee's signature; the person you clicked is highlighted). Print is in the popup. Dates that came from the imported workbook have no signed form, so the popup says so. While **Edit** is on, clicking a date edits it instead.
- Each signature is stored in the training session itself as well as in the matrix cell, so a later re-training of the same topic does not erase the older signed record.

## DIP form: 6M root causes and suggested remediation

- The DIP Case Report (Market St) now picks the root cause in two steps: a **6M category** (Man, Machine, Method, Material, Measurement, Mother Nature) and then a specific root cause (30 in all, codes MAN1-5, MCH1-5, MTH1-5, MAT1-5, MSR1-5, ENV1-5).
- Choosing one shows **suggested remediation** (containment now, corrective action, and prevention). **Add** puts an item into the Corrective Action box; **Add all** adds every item. Everything stays editable. The lists live in `DIP_6M` in `public/index.html`.
- **Repeat cases per tech:** for Man root causes the form counts the same tech's earlier DIP cases in the last 90 days (`DIP_ESC_WINDOW_DAYS`): none = Level 1 (coach), one earlier case or a repeat in the same category = Level 2 (retrain, 2 weeks of 100% OQC), two or more = Level 3 (formal CAR, off the model until re-qualified, management review). For other categories it only notes a repeat so you can check whether a person-related cause was missed. The level is saved with the case.
- Cases saved with the earlier root-cause list (HF / ME / MG / RE) keep their value; editing one shows it under "Earlier root-cause list".

## When Cloudflare's free daily save limit is reached

- The free Workers KV plan allows **1,000 writes a day for the whole Cloudflare account** (every computer, every project that uses KV), resetting at 00:00 UTC (7 PM Central in daylight time, 6 PM in standard time). Reads are not affected, so the site opens and shows data, but nothing can be saved.
- The site now says this plainly ("free daily save limit has been reached", with the reset time) instead of suggesting a binding problem. Changes made meanwhile stay in the browser and upload by themselves after the reset (or press **Check again** / **Retry save**). Don't clear the browser's data in the meantime.
- The sidebar shows **Saves sent from this computer today**, by data set (for example `floorplan-data 40, training-matrix 12`). If the count is high on one computer, that computer's open tabs are the source. Add the numbers from each computer and compare with Cloudflare's KV metrics.
- The Workers Paid plan ($5/month) allows 1 million writes a day and removes the cutoff.

## Sign-in page address

Cloudflare Pages serves `public/login.html` at **/login** and redirects `/login.html` to it. The sign-in check (`functions/_middleware.js`) therefore treats both `/login` and `/login.html` as public and sends signed-out visitors to `/login?next=...`. (An earlier build only allowed `/login.html`, which made the browser loop with "redirected you too many times".)

## Administration, screen access and the Task Calendar

**Admin screen.** The administrator (Nicholas) sees an **Admin** button at the top right. It opens a screen to:

- add a login (name, username, role, which screens and which sites) - a one-time temporary password is shown, and the person must choose their own at first sign-in;
- edit access later (per screen: no access / view only / view & edit; per site: Horizon, Coppell, Market St);
- reset a password, unlock a login after too many wrong passwords, sign one person (or everyone else) out, turn a login off/on, or remove it;
- download an access report (CSV) and read the activity log of every administrator action.

Safeguards: you cannot remove, turn off or demote your own login, and there is always at least one active administrator. Until the first change is saved, the existing five logins behave exactly as before (everyone has every screen and site; only Nicholas is administrator).

**Enforced on the server.** Every request is checked in `functions/_middleware.js` using the rules in `functions/_shared/access.js` (which saved data each screen may read or change). A login without a screen cannot read or write that screen's data even by typing the address. View-only screens refuse saves. Changes to a login apply within about 20 seconds.

**Task Calendar.** One calendar per person, across all sites (KV key `cal:<username>`). The administrator can open anyone's calendar or "Everyone", sees a team summary (open / due in 7 days / overdue / done in the last 7 days), and can assign tasks. Everyone else sees only their own calendar, can add their own tasks (with optional repeat), and can change the status of and add a note to tasks the administrator assigned (but not edit or delete them). Unsent changes are kept in the browser and retried automatically. Calendar saves only write to Cloudflare when something actually changed, and admin actions cost 2-4 writes each, so the free 1,000-writes-a-day plan is not a problem.

New files: `functions/_shared/{access,cal}.js`, `functions/api/admin/{users,log}.js`, `functions/api/cal/{[user],all}.js`.

## Maintenance Log and calendar task links

**Maintenance Log** (Forms, "Maintenance Log"; also opened from the floor plan). One equipment list per site: Horizon, Coppell and Market St. Each item has a type, serial number, desk/location, last and interval for calibration, maintenance and inspection, last repair date, and a history of logged entries (Calibration, Maintenance, Inspection, Repair, Note). Add or remove equipment, edit serial numbers (duplicates in a site are refused) and dates. Logging a Repair/Inspection/Calibration entry updates the matching "last" date.

- Horizon and Coppell save to the site key `equipment` (KV `site:<slug>:equipment`).
- Market St shares the floor plan's own equipment list (inside `floorplan-data`), so the floor plan and the form always show the same items. Edits from either side go through the same blob; if two people edit the floor plan at the same moment the last save wins.
- Floor plan: select a desk or an equipment item, then "Open maintenance form". The floor plan edit form now has inspection and repair fields too.
- Access: `equipment` is readable by Forms/Floor plan/Dashboard and writable by Forms/Floor plan logins; `floorplan-data` is writable by Forms logins (needed for the shared list).

**Task links.** When assigning a calendar task, pick "Linked form": Training record (topic, e.g. Onboarding), Safety audit, Corrective action, DIP case, or Maintenance log (serial number). "Open" on the task (calendar, agenda or task window) switches to the task's site if needed, opens that form (training topic or serial pre-selected) and shows a banner. The task is marked Done automatically the first time that form is saved (training record, audit, CAR, DIP case, or a maintenance log entry); "Don't link" in the banner drops the connection. DIP cases always open at Market St. A login can only follow a link to a site/screen it has access to.

## Menu categories and the floor plan profile link

The left menu is grouped into collapsible categories: **Workspace** (Dashboard, Task Calendar), **Quality System** (Documents, Records, Forms, Corrective Actions, Safety & Security Audits), **Training & People** (Employee Profiles, Training Matrix, Floor Plan) and **Certification** (R2 Certification Lookup, DSVs). Click a category name to collapse or expand it (remembered on each computer). A category is hidden when a login has none of its screens, and opening a screen expands its category.

On the floor plan, selecting an employee (or their desk) shows an **Open profile** link next to the department. It opens that person's Employee Profile (matched by name at the current site). If no profile exists yet it offers to create one with the name pre-filled.

## KPI dashboard layout

Internal Redo (Bounce) Rate and the Weekly NPS chart are stacked in the left column, with True RRR / Bounce Rate beside them on the right. On narrow windows (under about 1100 px) the cards stack in one column.

## Documents tied to Google Drive (MIS (Market) QMS)

Each site connects to one Google Drive folder or shared drive (bar at the top of Documents: Open in Drive, Refresh, Change, Disconnect). **Market St is connected by default to the "MIS (Market) QMS" shared drive** (root id `0AG-19szATsTlUk9PVA`, set in `DEFAULT_DRIVE_ROOTS` in `public/index.html`); Horizon is connected to the "Horizon_QEHSMS" shared drive (root id `0AAOkOdAuttw9Uk9PVA`) and Coppell to "COPPELL_QEHSMS" (`0AIVz8atra3OuUk9PVA`), both set in `DEFAULT_DRIVE_ROOTS`. The connection is saved per site (`drive-folder-map`, key `__root`), so sites never share a Drive.

- Document categories are matched to the Drive sub-folders **by name** ("1 Manuals & Appendix", "2 Procedures", ...), so no pasting per folder. A manual link on a category still overrides the automatic match; "Unlink" stops the auto-link for that category.
- Inside a category the live Drive files appear above the document register, folders first. Click a folder to browse into it (breadcrumbs to go back); the search box filters both the register and the Drive list; Refresh reloads from Drive now (otherwise lists are cached for 5 minutes).
- A register row whose document number starts a Drive file name (SOP-34 -> "SOP-34 ESD_SOP...") gets an "Open in Drive" link. SOP-34 does not match SOP-340.
- Drive folders with no matching category (for example "6 TAPS_Target Attainment Plan") appear under "Other folders in Google Drive" and open as browse-only views.
- **One-time requirement:** the Google service account (the `GOOGLE_CLIENT_EMAIL` environment variable) must be a member of the shared drive (Viewer is enough). Without it the bar shows "Could not read the folder". The server now uses `supportsAllDrives`, which is required for shared drives.
- Reading Drive never writes to KV except the 5-minute list cache; connecting or disconnecting a site writes its `drive-folder-map` once.

## Importing employee photos from Google Drive

Employee Profiles has an **Import photos from Drive** button. It scans a Drive folder (Market St defaults to the badge-photo folder `17Gk8mMoQFX4bZt2TqCEhwrqerTpPtViC`; other sites paste their own link, saved per site as the existing employee-photos folder) and its sub-folders (one level of nesting), skips folders named Terminated, Former, Inactive or Chat_files, and matches each image's file name to an **active** profile ("Ana Hernandez.jpeg" -> Ana Hernandez; hyphens, accents, "(1)" copies and middle names are tolerated). It shows what it found, then **Import** saves each photo into the profile as a 360 px square JPEG (cropped from the top of the picture because badge photos are waist-up).

- New photos are ticked by default; replacing a profile's existing photo is opt-in. Profiles remember the Drive file they came from (`photoSrc`), so a re-scan shows "Already imported" and never repeats work.
- If a person has several photos, the most recently modified file is used.
- Not imported (listed so you can fix them): files with no matching profile, names that match two profiles, matches to archived profiles, and formats a browser cannot display (DNG, TIFF, HEIC, JXR). Convert those to JPG in Drive and re-scan.
- Imported photos appear on the profile, the profile card and the Training Matrix. One KV write per import.
- The folder must be shared with the QMS Google service account (Viewer), same as the Documents connection.

## Risk & Suppliers: Supplier List, Interested Parties, Operational Risk Assessment

A sidebar group, **Risk & Suppliers**, holds three editable lists carried over from the earlier QMS. Each site keeps its own copy (like every other data set).

- **Starting data:** Horizon / Irving starts with the rows copied from the earlier system (15 suppliers, 18 interested parties, 32 risk ratings). Coppell and Market St start empty. The starting rows are saved once, the first time an editor opens the site; a list you empty later is not refilled.
- **Using a list:** search box, a filter (Status / Internal-External / Classification), click a column heading to sort, **Show/Hide Fields** to choose columns (remembered per computer), **Report (download)** to export what is on screen (Excel when available, otherwise CSV). **Edit** opens the row; **Delete** is inside it.
- **Supplier List:** QMS Expiration and Next Review dates turn amber within 90 days and red when past.
- **Operational Risk Assessment:** Score = Impact + Probability + Resolution (each 1 to 5). Low is 5 or under, Medium is 6 to 10, High is 11 or over. This High cutoff is an assumption (the earlier system's screens showed no High rows); change `REG_BANDS` in `public/index.html` if your procedure uses another one. The Adjusted columns (hidden by default, use Show/Hide Fields) recalculate the same way, with "No change" keeping the original number. Date Mod / Rev is stamped automatically on save.
- **Access:** three new screens (Suppliers, Interested parties, Operational risk assessment) appear on the Administration page. Existing non-admin logins do not get them until an administrator grants them. View-only logins can read and export but not change.
- **Text copied from screenshots:** a few long cells in the screenshots were cut off at the column edge (for example some Requirement and Description text). They were copied as visible; complete them from the earlier system if needed.

## Training Matrix: import the AppSheet training log, and jump to a module

**Import AppSheet log** (Market St only, on any of the four matrix tabs). The AppSheet "Training log tracker" was exported once to `public/data/appsheet-training-log.json` (4,891 records: the latest date for each person and module, 595 people, 413 modules). The button opens a preview that matches every person and module to the four matrices (Training Matrix, HS Toolbox Talk, CARs Matrix, Model Matrix) and shows what would change. Nothing is saved until you click Apply.

- Only empty cells are filled, and a date is only replaced by a later one. N/R cells and later dates already on the matrix are never touched.
- People are matched by name (accents, case and punctuation ignored). "Close" name matches (for example "Jose M Martinez" and "Jose Manuel Martinez") are listed with a tick box. People who are not on the matrix are skipped and listed, with a CSV download, so you can add them with **+ Add employee** and run the import again.
- Modules are matched by title, then by code such as (24-15), then by close wording. Close matches are listed with a tick box (the very close ones start ticked). Modules with no column are listed; for each you can pick an existing column or tick **Add column** to create it on the Training Matrix under the category "AppSheet import".
- Running it again is safe: it only reports what is still missing. Apply writes at most four data sets (one save each), so it costs at most four of the 1,000 daily KV writes.
- The data file is only served to logins that have the Training or Employees screen (`functions/_middleware.js`). To refresh it from AppSheet later, replace the JSON file with the same layout (`names`, `titles`, and `records` as `[nameIndex, titleIndex, "YYYY-MM-DD"]`).

**Jump to a training module** (box next to the search box, all four matrix tabs). Type any part of a module name (or pick from the suggestions). The grid scrolls to that column and highlights it. Enter goes to the next match, Shift+Enter to the previous one, Escape clears it. If the module is not on the current sheet, the box says which other sheet has it and lets you switch with one click.

## Floor plan: desk numbers from the marked-up printout

The Market St floor plan now carries the desk numbers written on the printout, and the extra desks it shows (`DESKMAP_REN` and `DESKMAP_ADD` in `public/floorplan/index.html`).

- Existing desks are renumbered where the handwriting was clear (Tier 3, Repair, RB, Training, NTF, Bounce, most of IQC/OQC/Buds, and a few others). Anything that could not be read with confidence keeps its old number; the list is in the floor plan review file.
- The four desks down the far left (75 to 121) are now seats along two long tables, like Disassy. The seats keep their desk record, so anyone already assigned stays put.
- 11 desks are added: three in IBI (51, 38, 156) and eight seats on the RF and WFi benches (87, 88, 103, 104 and 99, 100, 101, 102). The bench tables stay as they were, so nothing already assigned to them moves.
- A layout you already saved in a browser gets these changes once (flag `rexi-fp-deskmap-v1`). After that your own edits are never overwritten, and a desk with a custom number is skipped. **Reset layout** returns to the base plan with the numbers included.
- Any number can be corrected with the **Desk numbers** button.

## Floor plan: 3D view

A **3D** button sits next to **Edit layout** in the floor plan header. It opens a full-screen, view-only 3D model of the floor, built from the same live layout as the 2D plan (so desk numbers, seating and any layout edits show up). **Back to 2D** (or Esc) returns to the plan.

- Toolbar: **Whole floor**, **From above**, **Walk** (eye level; drag to look, W A S D or arrows to move, scroll to step), **Hand** (drag to slide), **Walls / People / Area names** checkboxes, **Save picture** (PNG of the current view).
- Mouse: drag to turn and tilt, right-drag or Shift-drag to slide, scroll to zoom. The pad at the bottom right does the same (rotate, tilt, move, zoom, center); hold a button to repeat.
- Hover any desk, table, shelf, crate or person for a tooltip with its size, for example `Item 4'-0" x 12'-0", 6'-0" tall`. Click a desk for its number, department and who sits there, with a **Show on 2D plan** button.
- The look follows photos of the real floor: green bench tops with a tan shelf underneath, steel monitor rails (the thin tables in the plan), black mesh chairs with arms, waste bins beside about half the desks, chrome wire racks with black totes and cartons, polished gray floor with green walkway tape around each department, white walls with a dark base, blue hanging department signs and, in Walk mode, a ceiling with strip lights. Seated people wear the same smock colors as the 2D plan, long tables carry a place setting per seat, and rooms have walls with doors. **Area colors** turns the department color wash on or off.
- Scale: one plan unit is one inch. The plan does not store doors, so each side room gets a door on the wall facing the main hall (and a matching opening in the hall wall). Heights are fixed: desks and tables 30 in, shelving 6 ft, crates 3 ft, walls and ceiling 12 ft. Steel pillars, wall TVs and equipment cabinets from the photos are not modeled because the plan does not store where they are.
- Files: `public/floorplan/view3d.js` (the viewer, loaded the first time you press 3D) and `public/floorplan/vendor/three.module.min.js` (Three.js r170, MIT licence in `three-LICENSE.txt`, served from your own site, no CDN). `index.html` only gains the button and a `window.FP3D` hand-over. It needs WebGL, which every current browser has.

**Layout changes (RB sign and robots).** The RB sign now sits on the row in front of U-Class Parts, and the long bench beside RXS (the IQC bench, 400 x 60 in) is four modular robot cabinets (R1 to R4, 96 x 56 in each, front facing down the plan). Robots are ordinary boxes with a `robot` flag, so Edit layout can move, rotate or delete them. In 3D they show as dark cabinets with a touchscreen and a red/yellow/green tower light. A layout already saved in a browser gets both changes once (flag `rexi-fp-robots-v1`); after that your own edits are never overwritten.

**OQC now covers robots R1 and R2.** The OQC department area has a second block over the two left robots, and IQC is cut back around it (IQC keeps R3, R4 and the four desks below). A saved department area in a browser gets this once (flag `rexi-fp-oqcrobots-v1`); you can still adjust areas in Edit layout.
