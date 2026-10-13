# QP Trucking Solutions — Meeting Doc Automation + Agent Dashboard

**What repeats today (Mon / Wed / Fri, before 7:00 AM ET):**
create a dated folder → copy the previous meeting doc → rename it → update the date, production month, and the whole agent stats table.

**What this system does instead:** a free **Google Apps Script** wakes up at ~5:00 AM ET on Mon/Wed/Fri, does all of it automatically, emails you a link to the finished doc — **plus a private web dashboard** for agent analytics from RingCentral & Momentum, with filters, charts, and every setting editable in your browser instead of in code.

**Cost: $0.** Everything runs on your existing Google account.

> 💡 **Want me to pre-fill your settings before you install?** Send me:
> 1. the link to your **meetings folder** in Drive (the one containing the dated folders),
> 2. the **email** for the morning reports,
> 3. optionally the link to the **First Load Factored Google Sheet** (and which tab/columns).
> I'll bake them into the files so your very first run works.

---

## 🔔 What's new since the original guide (v2.2 – v2.6)

1. **RingCentral numbers now match your Analytics Performance Report exactly** (Total / Inbound / Outbound / Handle Time). The script uses RingCentral's Business Analytics API — the same data source as the report.
   - **One-time step:** RingCentral Developer Console → your app → **Scopes** → add **"Analytics"** → Save. (Same as when you added "Read Accounts".)
   - If that scope is ever missing, the script automatically falls back to the older call-log method and says so in the email.
2. **Points are calculated automatically.** Points Earned = (outbound calls × 1) + (talk minutes × 4). Points Possible = 700 × working days so far this month (weekends + US federal holidays excluded).
3. **First Load Factored nicknames (v2.23).** If the sheet's agent column uses a short name ("Matt"), map it under **Settings → First Load Factored → Name aliases** as `Matt = Matthew Rademaker` (already the default). Rows for a former agent (e.g. "Mark") are listed as *former agent — not counted*; names that match nobody and date cells that are not dates (e.g. `$795 ETF`) show up under *Needs attention* in the morning email so the sheet can be fixed.
4. **Bonus contest window (v2.24).** Results on page 2 cover the **current calendar month** (e.g. Oct 1 – Oct 31). When a saved contest window has already ended, the next run rolls it forward to the new month on its own; you can still type a custom window in Settings → Bonus contest.
5. **First Load Factored is automatic.** Your "CLIENTS" tab is a client list, so the script finds the agent column and the "FIRST LOAD FACTORED" date column by itself and counts each agent's first loads factored this month. **No column letters needed in Settings anymore** (the tab name still matters).
4. **The Total row** at the bottom of the agent table is auto-summed.
5. **Every agent keeps their row in the doc** — data fills in when RingCentral reports it, cells show 0 when there's nothing to report.
6. **Self-diagnosing emails.** If RingCentral ever sends bad or missing data, the morning email contains a **"RingCentral DIAGNOSTIC"** section with the raw data — forward that email to your assistant and it can be fixed without any investigation on your part.
7. **Toolbox helpers** (run from the Apps Script editor dropdown, then copy the execution log):
   `listRingCentralExtensions` · `listRingCentralPhoneNumbers` · `listMomentumStages` · `dumpSampleCalls` · `dumpAnalyticsResponse` · `dumpFirstLoadSheet`

7. **Momentum CRM columns are filled from pipelines.** Settings → Momentum now maps each doc column to a CRM **Pipeline + Stage** (+ optional Status): Term Sheets ← Factoring Prospect / Follow up · Lead/Ins Quotes ← Insurance Quote Needed / Follow up. **Term Sheets counts the Factoring Prospect leads in the Follow up stage worked this month** — the same population as the CRM's *Factoring Opportunity Count Followup Stage* report (v2.24; the window opens the day before the 1st, like that report's "Sep 30 – Oct 31" range; Dead leads no longer count); **Lead/Ins Quotes counts the leads worked this month** (any activity in the month — matching the CRM's Follow-up stage report), and each of those leads counts as a lead even when no quote document is findable; Policies Bound & Premium Written count deals at the **Closed sale stage this month** (any status except lost — closed deals are often left status "open", so 4 closed sales show as 4, not 2). For Lead/Ins Quotes, each lead is counted once when it has an attached quote document, and every attached quote file is counted separately (for example, `4/8`). Quote documents are read from (1) files attached to the opportunity, (2) the contact's file fields, (3) conversation attachments (quotes emailed/texted through the CRM), and (4) the CRM's **Documents & Contracts** records linked to the lead — a document counts as a quote when it is a proposal or its name mentions a quote or one of the carriers in **QUOTE_CARRIERS** (Progressive, Geico, Canal, Cover Badger, Cover Whale, Dynamic). The Location ID is auto-detected — or paste your Momentum web address (the .../location/... code is extracted automatically).

8. **Social Media Line Answered comes from the Social Media call queue** — the same numbers as RingCentral's Queue Reporting (calls answered from the queue per agent). Premium Written shows **Pending** when a policy is Won but the CRM has no premium on it. The Total row sums Premium Written and totals Lead/Ins Quotes as "leads/quotes".

9. **Agents who leave (v2.22).** Type their names in **Dashboard → Settings → Agents → Former agents** (comma-separated) and save. From then on they disappear from the dashboard (filter chips, tables, charts, review tracker), every report and the bonus table, and the next meeting-doc run **deletes their rows from the table** — so the Total row stops counting them. Their CRM deals are skipped and shown in the morning email as "… (former agent) N". Mark Brown, Todd Parker and Macy Norman are already listed (built-in — they stay out even if your saved Settings pre-date their leaving). *Why a separate list:* saved Settings replace the built-in agent list wholesale, so removing a name from the code alone would not have removed it from your saved Settings.
10. **More reliable CRM pulls (v2.22).** Momentum requests that hit a rate limit (429), a server error (5xx) or a dropped connection are retried automatically (short back-off, capped per run) instead of silently counting "no quote" for that lead. A deleted owner login (typically someone who left) no longer freezes a whole column at the previous meeting's numbers when every doc agent is otherwise accounted for. The morning email now also contains a **"Lead/Ins Quotes detail"** line — each lead, how many quotes it got, and **where** they were found (custom-field files / Documents & Contracts / Docs & Files / conversation attachments) — so any difference from the CRM can be traced to one lead.
11. **The Momentum mapping editor is now safe to save (v2.22).** It previously could not show "not lost" (Policies Bound / Premium Written), "worked this month" (Term Sheets / Lead/Ins Quotes) or Term Sheets' two stages, and silently overwrote them on every Save (so lost deals started counting as policies). All three are now editable (several stages: `Follow up, Dead`), and a previously saved "any status" on Policies Bound / Premium Written is repaired to "not lost".

12. **What counts as a quote in Lead/Ins Quotes (v2.22).** Each lead in *Insurance Quote Needed → Follow up* that was worked this month counts as a lead; its quotes are the files the script can *see* on it, found in this order (the first place that has any wins):
    1. **file-upload fields** on the lead or its contact (shown in the contact's Docs & Files → Internal → *Custom Fields* folder);
    2. **Documents & Contracts** records linked to the lead;
    3. **files your agent sent** to the lead through the CRM (email/text attachments — Docs & Files → *Sent*).

    **Not counted:** files the *customer* sent in (Docs & Files → *Received*: loss runs, driver lists, licenses, applications) — they used to be counted as quotes, which inflated the number. A dropdown in **Settings → Momentum CRM → "files a customer sent in"** switches that back on if you ever want it. **Also not visible to any script:** files uploaded *by hand* into a lead's Docs & Files → *Internal* folder — as far as HighLevel's public API reference shows, there is no call that lists them (HighLevel's own ideas board still carries the request "list files inside contact"). If your quotes live there, either send them to the lead through the CRM, or upload them into one multi-file upload field on the contact. The morning email's **"Lead/Ins Quotes detail"** line lists every lead, its quote count, the file names found and where they were found (plus how many customer-sent files were ignored), so a difference from the CRM is traceable to one lead.

*Parts A–D below are still correct; where anything differs, the list above wins.*

## The 2 files (both go into ONE Apps Script project)

| File in this folder | Paste into Apps Script as | Purpose |
|---|---|---|
| `Code.gs.js` | **Code.gs** | Everything except the UI: the Mon/Wed/Fri engine **and** the dashboard server |
| `Dashboard.html` | **Dashboard** (an HTML file) | The dashboard you see in the browser |

Settings live in the script's private property store and are edited from the dashboard — **no code editing ever**.

## What gets automated — and what doesn't (yet)

| Table column | Source | Status |
|---|---|---|
| Folder + doc creation, renaming | Google Drive | ✅ Fully automatic |
| Header date + Production Month | — | ✅ Fully automatic |
| Total = Outbound + Inbound | RingCentral API | ✅ Automatic after **Part B** |
| Total Handle Time (H:M:S) | RingCentral API | ✅ Automatic after **Part B** |
| Social Media Line Answered | RingCentral (one phone number) | ✅ Optional, Part B step 5 |
| First Load Factored | Your Google Sheet | ✅ Automatic after **Part D** |
| Term Sheets, Lead/Ins Quotes, Premium Finance Quotes, Policies Bound, Premium Written, Points | Momentum CRM | 🔶 **Part C** — two options (API or webhook). Until then those cells keep the previous meeting's values and the email reminds you to update them manually |
| % Achieved | Calculated | ✅ Automatic (whenever Points Earned + Possible are numbers) |
| Analytics, filters, charts, CSV export | RingCentral + Momentum | ✅ The dashboard — comes with Part A |

**Safety:** the script never deletes files or folders, and never touches an earlier meeting doc. The only thing it ever removes is the table row of an agent you listed under **Former agents**, and only inside the doc it is building (a copy). Worst case, you delete a duplicated folder by hand. Running it twice on the same day just refreshes the same doc.

---

# Part A — Install everything (~10 minutes, one time)

### 1. Create the project
Go to **script.google.com** (signed in with the Google account you use for the meeting docs) → **New project** → click the name "Untitled project" (top-left) and rename it **QP Meeting Automation**.

### 2. Paste the code
The editor opens a file called **Code.gs** with a few sample lines — select all of it, delete, and paste the **entire contents of `Code.gs.js`**. Click **💾 Save**.

### 3. Set the timezone to Eastern Time ← critical
Click **⚙ Project Settings** (gear, left sidebar) → **Time zone** → **(GMT−05:00) Eastern Time**. The 5 AM trigger and every date in folder names follow Eastern Time; daylight saving is handled automatically.

### 4. Add the dashboard UI
In the file list (left), click **+ (Add file)** → **HTML** → name it exactly **`Dashboard`** → open it, select all of its default content, delete, and paste the **entire contents of `Dashboard.html`**. **💾 Save**.

### 5. Deploy the dashboard
Top-right: **Deploy → New deployment** → click the **⚙ gear** → choose **Web app**:
- Description: `QP Agent Dashboard`
- **Execute as: Me** (so it can read your Drive, RingCentral and Momentum data)
- **Who has access: Only myself** ← recommended. The dashboard can edit settings, so keep it private.

Click **Deploy** → **Authorize** (Review permissions → your account → if you see *"Google hasn't verified this app"*: **Advanced → Go to QP Meeting Automation (unsafe)** — it's your own script → **Allow**) → copy the **Web app URL**.

### 6. Open your dashboard 🎉
Paste the URL into your browser and bookmark it. You'll see three tabs: **📊 Analytics**, **⚙️ Settings**, **📄 Meeting Doc**.

### 7. Configure (in the dashboard — no code)
**⚙️ Settings** tab → fill:
- **Meetings folder ID** — open the meetings folder in Drive; the address bar shows `drive.google.com/drive/folders/` followed by a long ID. Paste that.
- **Notification email** — where the ~5 AM report goes.

Click **💾 Save settings** — it warns you about anything incomplete.

### 8. First run
**📄 Meeting Doc** tab → leave today's date → **▶ Run now**. Watch the log:
- a new dated folder (e.g. `090926 Agent Training Meeting`) appears in your meetings folder,
- the previous meeting's doc is copied inside, renamed, header updated,
- a confirmation email arrives.

If anything's off, the log tells you exactly what to fix.

### 9. Turn on the schedule
Same tab → **Install 5 AM ET schedule** → status turns ✅ *Mon / Wed / Fri 5:00–5:15 AM ET* (≈2 hours before your 7 AM deadline — Google triggers can fire ~15 min late, so we don't cut it close).

**From this point, your Mon/Wed/Fri routine is automated.** Plug in the data sources below whenever you have them — each one is just dashboard settings.

---

# Part B — RingCentral: calls + handle time (~10 minutes, one time)

1. **Create the app:** go to **developer.ringcentral.com** (sign in with RingCentral; ask the RC admin to join you if the login is company-managed) → **Console → Apps → Create App** → **REST API App** → name it `QP Meeting Automation` → type **Server-only (No UI)** → **Auth: JWT auth flow** → scope **Read Call Log** → save. You get a **Client ID** and **Client Secret**.
2. **Get the JWT:** **Console → Credentials → Create Credential → JWT** → associate it with your app → copy the long token.
3. **Go to production:** apps start in sandbox — on the app page click **Apply for Production** (private apps are usually approved instantly). Use the production values.
4. **Fill settings:** dashboard **⚙️ Settings → RingCentral** → paste Client ID, Secret, JWT → set **ON** → Save.
5. **Extensions:** **RingCentral Admin Portal (service.ringcentral.com) → Phone System → Users** — each agent has an extension number (e.g. `101`). Put them next to each agent's name in Settings.
6. **Test:** Analytics tab → Refresh. You should see calls, handle time, charts.

**Counting logic** (verify once against RingCentral's own report): per agent, calls with result **"Answered"** only, split Inbound/Outbound; Handle Time = sum of answered-call durations. The **Counting rule** setting switches to *all attempts* if that's how you count today.

**Optional — Social Media Line Answered:** if that column counts inbound calls answered on one specific number, put it in the **Social media line number** setting (E.164 format, e.g. `+18175550100`).

---

# Part C — Momentum CRM (Nowcerts / GoHighLevel white-label)

Covers **Term Sheets, Lead/Ins Quotes, Premium Finance Quotes, Policies Bound, Premium Written, Points**. You said "maybe webhook, maybe API" — both work; pick one:

### Option 1 — API (cleanest)
1. The **agency admin** in Momentum opens **Settings → Private Integrations** (enable under **Settings → Labs** if hidden).
2. **Create** a Private Integration named `QP Meeting Automation` with read-only scopes: **opportunities.readonly**, **contacts.readonly**, **users.readonly**, **conversations.readonly**, **medias.readonly** (in the scope picker's wording: Opportunities/View, Contacts/View, Users/View, Conversations/View **and** Conversation Messages/View **and** Media Storage/View) — all are used (users = deal attribution, contacts = quote files, conversations = quotes emailed/texted to leads, media storage = the location's shared media library only — it cannot list the files inside a lead's own **Docs & Files** panel (see item 12 of the list above), opportunities = pipelines/stages). If the morning email ever says "contact lookup(s) failed (HTTP 401/403)", "conversation lookup(s) failed (HTTP 401/403)", or "Docs & Files lookup(s) failed (HTTP 401/403)", the token is missing that scope: edit the integration (three-dot menu → Edit → Next), tick the missing scope, click **Update**, and re-run. **If the error persists after the scope was added, the token was issued before the scope and will never gain it** — click **Rotate** on the integration (or create a new integration with *all* the scopes above ticked from the start), copy the new token (it is shown only once), and paste it into Dashboard → Settings → Momentum.
3. Dashboard Settings → Momentum: paste the token (starts with `PIT-`), set Mode **api**.
4. **Send me your pipeline stage names** (screenshot or typed list). Fill the **stage → column** mapping in Settings (e.g. stage *Term Sheet* → column *Term Sheets*) and each agent's **GHL User ID**. ~20 minutes and it's live. Until the mapping is filled, the script safely skips and says so — it never writes guessed numbers.

> If the token returns 401/404 against `services.leadconnectorhq.com`, tell me — Nowcerts may expose the API under their own domain, and we'll switch the **API base URL** setting.

### Option 2 — Webhook → Google Sheet (no API key)
1. In your data spreadsheet: **Extensions → Apps Script** → paste:

```js
function doPost(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName('Momentum');
  if (!sh) sh = ss.insertSheet('Momentum');
  sh.appendRow([new Date(), JSON.parse(e.postData.contents)]);
  return ContentService.createTextOutput('ok');
}
```

2. **Deploy → New deployment → Web app** → *Execute as: Me* → *Who has access: Anyone* → copy the URL.
3. In Momentum, create a **Workflow** that triggers on the relevant opportunity events (e.g. *stage changed to Term Sheet*) with a **Webhook** action pointing at that URL.
4. Dashboard Settings → Momentum: Mode **sheet**, spreadsheet ID + tab name `Momentum`. Columns are recognized from the header row (*Term Sheets, Lead/Ins Quotes, Premium Finance Quotes, Policies Bound, Premium Written, Points Earned, Points Possible, Social Media*).

You can also just paste values into that tab by hand on meeting mornings — 2 minutes — and the script sweeps them into the doc.

---

# Part D — First Load Factored from your Google Sheet (~3 minutes)

Dashboard **⚙️ Settings → First Load Factored**: set **ON**, paste the **Spreadsheet ID** (from the Sheet's URL), the **Tab name**, and which columns hold the **agent name** (default A) and the **value** (default B).

Rules: names matched case-insensitively; if an agent appears on several rows, the **bottom row wins**. If your sheet's layout is different (e.g. agents in rows, dates across columns), tell me how it's arranged and I'll adapt the reader.

---

# A normal morning after everything is on

| Time (ET) | What happens |
|---|---|
| ~5:00 AM Mon/Wed/Fri | Script runs: folder, doc copy + rename, header, table data, % Achieved |
| ~5:02 AM | ✅ Email: link to the doc + anything that needs your eyes |
| before 7:00 AM | You eyeball the flagged cells, hit record — done |
| anytime | Dashboard: live agent numbers, filters, CSV, settings |

Month rollover (October 1st, etc.) is automatic: production month changes and the RingCentral range resets to month-to-date.

### Dashboard cheat-sheet
- **📊 Analytics** — date range + presets (Today / This month / Last 7 / Last 30), agent chips, answered-only toggle, KPI cards, 3 charts, sortable table, CSV download. Pulls cached 5 min; ranges up to 31 days (RingCentral limit). All dates Eastern Time.
- **⚙️ Settings** — every option; secrets show *"saved — leave blank to keep"*; Save warns about anything incomplete.
- **📄 Meeting Doc** — Run now for today or **any past date** (rebuild an old doc); install/remove the schedule; full run log; confirmation email still goes out.

---

# Troubleshooting

| Symptom | Fix |
|---|---|
| "Google hasn't verified this app" | Advanced → Go to … (unsafe) → Allow. Normal for your own scripts. |
| Dashboard: "Script function not found: doGet" | The `Code.gs.js` content wasn't saved into Code.gs of this project — re-paste and Save. |
| Dashboard: "HTML file not found: Dashboard" | The HTML file must be named exactly **Dashboard** (no `.html` in the name box). |
| Dashboard URL shows old code after edits | Deploy → Manage deployments → ✏️ Edit → Version: **New version** → Deploy (URL stays the same). |
| Charts blank but tables fine | Your network blocks the charts CDN — tables and CSV still work. |
| "Range must be 1–31 days" | RingCentral limit — pull month by month. |
| Run log: "Meetings folder ID is not configured" | Settings → Meetings folder ID → paste the ID from the folder URL → Save → run again. |
| Nothing ran at 5 AM | Check the 📄 tab's schedule status; check Project Settings timezone is **Eastern Time**; triggers can lag ~15 min — that's why we fire at 5, not 6:45. |
| Email says "RingCentral login failed" | Client ID/Secret/JWT mismatch, or app still in sandbox (Part B step 3). |
| RingCentral HTTP 429 | Rate limit during manual tests — wait a minute, run again. |
| Table not updating | The doc's table header row must contain **Agent** and **Total**. |
| Agent row skipped | Name in the table ≠ name in Settings (spacing matters). |
| Copy fails with a Shared-Drive error | If the meetings folder is a Shared Drive, tell me — 5-minute code switch. |

---

# FAQ

- **Can I run it manually?** Yes — dashboard 📄 tab. Refreshes today's doc; never duplicates.
- **New agent joins?** Add them in Settings (name + extension) and add their row in the doc's table.
- **An agent leaves?** Settings → Agents → **Former agents** → type the name → Save. The next meeting-doc run removes their row from the new doc and the Total row recalculates. (Don't just delete them from the agents list — the doc row would stay.) ⚠️ ▶ Run now on a date whose doc already exists refreshes that doc *in place* — it would overwrite numbers you corrected by hand, so only use it on a doc you are happy to have rebuilt. If they come back, remove the name from Former agents and add them under Agents again.
- **Meeting skipped on a holiday?** Nothing happens; the next run copies the most recent previous doc, so the chain never breaks.
- **The "Total" row?** Left blank like today — say the word and I'll add auto-summing.
- **Logs?** Apps Script → **Executions**.
- **Security?** Everything lives in your own Apps Script project. The web app runs as you and is deployed "Only myself"; secrets are masked in the dashboard; tokens are read-only. Credentials are visible only to accounts you add as project editors.

---

## Your to-do list

- [ ] **Part A** — 10 min: install, configure, first run OK, schedule on
- [ ] **Part B** — 10 min: RingCentral app + JWT + extensions in Settings
- [ ] **Part D** — 3 min: First Load Factored sheet in Settings
- [ ] **Part C** — decide API vs webhook; if API, get the token and **send me the pipeline stage names** to finish the mapping together
