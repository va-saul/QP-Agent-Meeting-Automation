// v2.25 — TERM SHEETS -> SIGNED FACTORING APP. The meeting-doc column is
//            renamed to "SIGNED FACTORING APP" and it is now filled from the
//            Factoring pipeline's "Signed Decipher App & Contracts" stage
//            (pipeline "Factoring Prospect", worked this month) instead of
//            Follow up. The script renames the doc's header cell itself, so
//            an older meeting doc picks the new name up on the next run; a
//            saved Settings copy still holding the old 'Term Sheets' mapping
//            is migrated on load (its pipeline is reused, its Follow up /
//            Dead stages are replaced), and the bonus program "Highest Term
//            Sheets Issued" follows the same metric (its type moved from
//            termSheets to signedFactoringApp; the old value is still read).
//            Nothing else moved: Leads & Quotes, Policies, Premium, First
//            Load, RingCentral and the bonus table are untouched.
// v2.22 — FORMER AGENTS (Mark Brown, Todd Parker left). New setting
//            FORMER_AGENTS (Dashboard -> Settings -> Agents -> "Former agents"):
//            those names are stripped from AGENTS on every load (a saved
//            Settings copy replaces the default list wholesale, so editing
//            the defaults alone would change nothing), their rows are DELETED
//            from the meeting-doc table (the Total row stops counting them),
//            and their CRM deals are skipped and listed as "former agent".
//            CRM robustness: 429 / 5xx / dropped connections are retried with
//            a capped back-off instead of silently becoming "no quote found";
//            a deleted owner login no longer freezes a column when every doc
//            agent is otherwise accounted for; the morning email gains a
//            per-lead "Lead/Ins Quotes detail" line (lead, quotes, source).
//            Policies Bound / Premium Written status '' (written by the old
//            Dashboard editor) migrates back to '!lost'.
//            QUOTES = WHAT THE AGENT SENT: the conversation-attachment source
//            counted EVERY file on a lead's email/SMS threads, including the
//            customer's own loss runs, driver lists, licenses and applications
//            (direction 'inbound' = the Docs & Files "Received" folder), which
//            inflated Lead/Ins Quotes. Inbound files are now reported but not
//            counted (Settings -> Momentum -> QUOTE_COUNT_RECEIVED switches
//            that back on). The per-lead audit line also shows the file names
//            found and the dates that put the lead in the month.
//            DOCS & FILES (media storage): per HighLevel's public reference,
//            GET /medias/files takes altType=location only — it lists the
//            shared media library, not a lead's Docs & Files panel, and no
//            public call lists a contact's hand-uploaded (Internal) files.
//            The v2.20/v2.21 source stays (harmless) but the email now says
//            when it finds nothing attached to contacts.
// v2.21 — Docs & Files quotes read from ONE location-wide media index
//            (the per-contact media query is rejected for location-scoped
//            tokens: "grants access to location X but you're requesting...");
//            files are attributed to contacts client-side via altType/altId.
//            Stage names resolve by prefix too ("Dead" -> "Dead or Lost").
// v2.20 — new quote source: the contact's Docs & Files panel (All /
//            Internal / Sent / Received) via the Media Storage API, with
//            carrier-name matching and version fallback.
// v2.19 — Term Sheets: multi-stage mapping (Follow up + Dead) with the
//            worked-this-month window — a deal that died mid-month after
//            being worked still earned its term sheet (Twisted Express).
// v2.18 — Lead/Ins Quotes: every lead worked this month counts as a LEAD
//            (window 'active' = any activity in the month, matching the
//            CRM's stage reports); quote documents remain the denominator.
// v2.17 — Policies Bound / Premium Written count by Closed sale STAGE
//            this month (status open or won; lost excluded) — two of
//            September's four closed deals were still status 'open'.
// v2.16 — mapping corrected to the CRM's own stage reports: Term Sheets
//            and Lead/Ins Quotes count the WHOLE stage (a 'month' window
//            dropped 5 of 9 factoring and 4 of 8 insurance Follow-up
//            leads); Documents endpoint gets version fallback + honest
//            failure reporting (a read failure is no longer reported as
//            "no records at all").
// v2.15.3 — per-pass failure-code counts (the bonus pass no longer shows
//            cumulative codes, e.g. "HTTP 401 x5" for 1 new failure).
// v2.15.2 — conversation attachments as a quote source (quotes emailed or
//            texted through the CRM), multi-file custom-field fix, deep
//            listMomentumStages lead dump.
// v2.15.1 — contact-read diagnostics: HTTP status per failed lookup, v3
//            fallback, Documents samples, per-pass bonus reporting.
// v2.15 — Leads & Quotes accuracy: team list, quote-Documents API, deep pagination.
/*******************************************************************************
 * QP TRUCKING SOLUTIONS — AGENT TRAINING MEETING AUTOMATION — ALL-IN-ONE CODE
 * Paste this ENTIRE file into the Apps Script editor as "Code.gs".
 * (It contains the meeting-doc engine AND the dashboard server. The only other
 * file to add is the HTML file "Dashboard" — see SETUP-GUIDE.md, Part A.)
 *
 * Runs Mon / Wed / Fri before 7:00 AM Eastern and:
 *   1. Creates today's dated folder, e.g. "091626 Agent Training Meeting",
 *      inside your meetings folder (reuses it if it already exists).
 *   2. Copies the previous meeting doc into it, renamed to today's date.
 *   3. Updates the header: "Updated on ..." date + "Production Month (...)".
 *   4. Fills the agent table:
 *        - Calls (Outbound + Inbound) and Total Handle Time  -> RingCentral API
 *        - Points Earned = 1 x outbound + 4 x talk-minutes   -> calculated
 *        - Points Possible = 700 x working days (no weekends/US federal
 *          holidays)                                          -> calculated
 *        - First Load Factored                               -> a Google Sheet
 *        - Signed Factoring App / Quotes / Policies / Premium -> Momentum CRM
 *        - % Achieved                                        -> calculated
 *   5. Emails a summary of what was filled and what needs a manual check.
 *
 * v2.20: DOCS & FILES PANEL QUOTES. The user's quote PDFs are NOT in
 *   Documents & Contracts — they are in the contact's Docs & Files panel
 *   (tabs All / Internal / Sent / Received; Internal = manual uploads).
 *   New source: the Media Storage API (GET /medias/files, scope
 *   medias.readonly) probed with the contact association (altType=contact
 *   — undocumented but the same association the panel uses; v3 first,
 *   2023-02-21 fallback). A file counts as a quote document when its NAME
 *   mentions a configured carrier (Progressive, Geico, Canal, Cover
 *   Badger, Cover Whale, Dynamic) or "quote". Order: opportunity/contact
 *   custom-field files -> linked Documents & Contracts -> Docs & Files
 *   panel -> conversation attachments -> carrier-name fallback. The
 *   carrier list is now a shared helper (used by the Documents index too).
 *   Failures are reported with the HTTP code and the medias.readonly fix,
 *   per pass, exactly like contact/conversation failures.
 *
 * v2.19: TERM SHEETS = FOLLOW UP + DEAD, WORKED THIS MONTH. The user's
 *   September mapping is 1 Daisy, 4 Ella, 1 Mark, 3 Matthew, 1 Todd (= 10,
 *   the CRM report's rows) — which includes Twisted Express: created Sep
 *   2025, worked and moved to Dead in Sep 2026. A column can now map to a
 *   LIST of stages (PIPELINE_MAP stages: ['Follow up','Dead']); Term
 *   Sheets migrates to stages Follow up + Dead with window 'active'
 *   (worked this month). New-stage and stale leads stay excluded.
 *
 * v2.18: LEAD/INS QUOTES LEADS = THE LEADS BEING WORKED. The user supplied
 *   the CRM's Follow-up report: 8 insurance leads this month (Daisy 3,
 *   Ella 1, Mark 1, Matthew 3). Two fixes:
 *   - a lead now counts as a LEAD even when no quote document is findable
 *     (previously only leads with attachments counted — the Sep run showed
 *     4/10 instead of 8 leads). The quote number stays "attached quote
 *     documents found on those leads";
 *   - new window 'active': a lead counts when ANY of its dates (created,
 *     updated, stage/status change) falls in the month — the CRM's stage
 *     reports include leads created earlier that were worked in the
 *     period, but exclude stale ones (a whole-stage window had pulled in
 *     an old Mark Brown lead that is not in the report). Term Sheets
 *     stays whole-stage (user-confirmed 14).
 *
 * v2.17: CLOSED SALE = STAGE, NOT STATUS. The user's CRM shows 4 closed
 *   insurance deals this month; the meeting table said 2 because the
 *   mapping required status 'won' — and Darrance Johnson / Dwayne Terry
 *   sit AT the Closed sale stage with status still 'open'. Policies Bound
 *   and Premium Written now count every deal at the Closed sale stage
 *   this month whose status is not 'lost' (mapping status '!lost';
 *   getCfg_ migrates the old 'won' value). The Double-Incentive bonus
 *   count follows the same rule; the Factoring-Won bonus and the
 *   factoring cross-check stay won-only.
 *
 * v2.16: MAPPING CORRECTED TO THE CRM REPORTS (user supplied the CRM's own
 *   Insurance/Factoring Follow-up and Won exports for September):
 *   - Term Sheets and Lead/Ins Quotes now count every lead CURRENTLY in the
 *     mapped stage. A stored 'month' window (first date found: wonAt /
 *     lastStatusChangeAt / ... / createdAt) had silently dropped every
 *     Follow-up lead not touched since Sep 1 — 5 of 9 factoring leads and
 *     4 of 8 insurance leads were missing from the 092626 meeting table
 *     (Term Sheets showed 7, the CRM has 9; only 4 of 8 quote leads were
 *     even checked). getCfg_ migrates both columns to window 'all';
 *     Policies Bound / Premium Written stay won-only-this-month (they
 *     matched the CRM: 2 policies / 40,173 premium).
 *   - Documents & Contracts (where the carrier-named quote proposals
 *     live): the reader now falls back from API version v3 to 2021-07-28
 *     when a response is non-200 or not the documented shape, accepts the
 *     documents array under alternate keys, and a genuine read failure is
 *     reported as a problem ("could not be read — HTTP x / unrecognized
 *     response") instead of the misleading "no records at all".
 *   - listMomentumStages dumps the Documents endpoint under BOTH versions
 *     with the raw body when the shape is unrecognized.
 *
 * v2.15.3: PER-PASS FAILURE CODES — the bonus pass' problem lines now
 *   count THIS pass' failures per HTTP code (the 092626 v2.15.2 run showed
 *   "1 conversation lookup(s) failed (HTTP 401 x5)" — 1 new failure but the
 *   cumulative code tally). Scope-fix hints also updated: editing a Private
 *   Integration's scopes does NOT regenerate the token (GHL docs) — the
 *   existing token keeps working, nothing to re-paste.
 *
 * v2.15.2: CONVERSATION QUOTES (after the 2nd v2.15.1 live run: contacts
 *   read fine but NO files existed on them and Documents & Contracts was
 *   empty — the quotes are emailed/texted PDFs that live on conversation
 *   MESSAGES, which no source had looked at):
 *   - new quote source: for a lead with no files and no linked document,
 *     its conversations are scanned (GET /conversations/search?contactId=)
 *     and attachments on email/SMS messages count as quote documents.
 *     Call/voicemail recordings are NOT files and never count. Cached per
 *     contact per run, own lookup budget (MAX_QUOTE_CONVERSATION_LOOKUPS,
 *     default 200), failures reported with the HTTP code + the
 *     conversations.readonly fix, exactly like contact reads;
 *   - multi-file custom fields: GHL stores several upload URLs as ONE
 *     comma-separated string — each URL now counts as its own file
 *     (previously N files in one field counted as 1);
 *   - listMomentumStages dumps, for every Lead/Ins Quotes lead: the
 *     opportunity's custom fields, the contact's every custom field, and
 *     the conversation scan result — one run now shows exactly where the
 *     quotes live (or proves they are not in the CRM at all).
 *
 * v2.15.1: CONTACT DIAGNOSTICS (after the first v2.15 live run: every
 *   contact lookup failed, so contact-file quotes stayed unknown):
 *   - every failed contact read now reports its HTTP status in the email
 *     (403/401 = the token lacks contacts.readonly — with the exact fix;
 *     404 = deleted lead; 429 = rate limit) plus the first error body;
 *   - GET /contacts/{id} retries once under API version "v3" when
 *     "2021-07-28" fails (white-label deployments differ), 404 excepted;
 *   - the quote-Documents index reports how many documents it SCANNED and
 *     samples their names/types when none looked like quotes (so the
 *     naming can be recognized and matched);
 *   - the bonus pass reports its OWN contact failures (per-pass deltas)
 *     instead of re-reporting the main pass' totals, and Double-Incentive
 *     "no readable state" now says WHY (contact HTTP code);
 *   - listMomentumStages dumps the Documents & Contracts first page too.
 *
 * v2.15: LEADS & QUOTES ACCURACY — the three CRM API breaks that froze the
 *   Lead/Ins Quotes (and Policies / Premium) columns are fixed:
 *   - GET /users/ REJECTS "limit" (HTTP 422 "property limit should not
 *     exist"), so the team list came back empty and deal owners could not be
 *     attributed. The team is now read WITHOUT limit (self-verifying "page"
 *     pagination), with GET /users/search (v3 — where skip/limit are legal)
 *     as the fallback, plus per-owner-id resolution (a 404 proves the user
 *     no longer exists, so the deal can be skipped instead of freezing).
 *   - GET /proposals/document REJECTS limit=100 (HTTP 422 "limit must not be
 *     greater than 21"), which killed the whole quote-Documents source. It
 *     now pages 20 records at a time (documented params: limit/skip/total).
 *   - The opportunities search stopped at 10 pages (1000 records), so the
 *     1000+ record "Insurance Quote Needed" pipeline was discarded and its
 *     columns kept stale cells. Fetches now use the documented server-side
 *     filters pipelineStageId + status (whole-pipeline fetch only as a
 *     fallback), de-duplicate pages by opportunity id, follow meta.total,
 *     and page until the stage is fully read.
 *   Attribution is now precise instead of all-or-nothing: deals owned by
 *   KNOWN non-agents (admins, ex-staff, unassigned) are skipped and listed
 *   in the morning email; only an owner that cannot be read at all still
 *   preserves the previous cells. A failed quote lookup no longer aborts
 *   the run — failures are counted and reported (may undercount, visible).
 *   Double-Incentive states now read the deal's contact record (the search
 *   response never embedded it — states were always unreadable before).
 *   One run = one shared cache (pipelines, team, quote documents, contact
 *   records), so the bonus pass never re-pays the main pass' API calls.
 *
 * v2.13.0: BONUS CONTEST (doc page 2) goes live. Settings (Dashboard ->
 *   Bonus contest) holds the window dates + an editable program list; every
 *   run re-collects RingCentral / First Load / Momentum over the contest
 *   window and fills the page-2 table (Amount + Current Leaders). Reviews
 *   are typed per agent in Settings (optional Google/Trustpilot API keys add
 *   whole-business totals to the morning email as a cross-check). Double
 *   Incentive counts insurance bound in KY/TN/TX — state read from the
 *   deal's contact address. The bonus fill can never break the main doc.
 *
 * v2.14: Lead/Ins Quotes counts the quote documents actually attached to
 *   each CRM lead (including multi-file custom fields and contact documents),
 *   instead of treating carrier names found in the API payload as quotes.
 *   A lead counts once when it has one or more quote files; every attached
 *   quote file counts separately (for example, 4 leads / 8 quotes).
 *
 * v2.12.6: user's full Queue Reporting screenshot settles the rule — each
 *   queue call has exactly ONE owner: Mark 1 (answered 8:27), Daisy 1
 *   (answered 27s), Carol Fields 1 (the MISSED Sep 14 call — Carol is not
 *   even a doc agent, and not the last member rung, so "last leg" was
 *   wrong). Production now counts only calls the agent ANSWERED; missed
 *   calls stay unattributed until testSocialQueue's full leg dump shows how
 *   RingCentral picks their owner.
 *
 * v2.12.5: SOCIAL SOURCE CONFIRMED (test E + user's Queue Reporting
 *   screenshot): the queue's OWN call log, with each call attributed to ONE
 *   agent exactly like Queue Reporting's "Total Calls" column — the member
 *   who answered (Accepted leg), or the last member rung when the call was
 *   missed. Verified Sep 16: 3 calls MTD -> Carol Fields 1 (missed),
 *   Daisy May 1 (answered 27s, transferred), 1 more below the screenshot
 *   fold (8:27 handle). The doc's Social column now fills from this rule.
 *
 * v2.12.4: the queue aggregation CONNECTS but returns each member's TOTAL
 *   call stats (not queue-only), so production Social is PARKED — cells
 *   untouched, note in the morning email — until the queue-filtered source
 *   is confirmed. testSocialQueue now probes 5 candidates (A-E), including
 *   the queue's own call log.
 *
 * v2.12.3: RC rejects future timeTo (ANL-302 "cannot be after the current
 *   moment") — the range is now clamped to "now" everywhere (main fetch AND
 *   the queue test). Grouping format is confirmed working.
 *
 * v2.12.2: RC revealed the exact queue format — grouping accepts ONLY
 *   { groupByMembers: 'Queue', keys: [...] } and the queue id must be a
 *   STRING ("String expected, but got 62856839012"). Queue confirmed:
 *   "Social Media Lead", ext 78, id 62856839012.
 *
 * v2.12 CHANGES:
 *   - Social queue analytics: RC expects "groupByMembers" (plural); the queue
 *     id is sent under "keys" first, then "ids" — whichever RC accepts.
 *   - Momentum /users/ requires locationId — now always sent.
 *   - "Won this month" (Policies/Premium/cross-check) now uses the date the
 *     deal actually became Won (lastStatusChangeAt), not stage-move dates.
 *
 * v2.11.1: the header's "Updated on" date is ALWAYS the real date of the
 *   update (Eastern Time) — even when refreshing an older doc from the
 *   dashboard. "Production Month" follows the doc's own month.
 *
 * v2.11 CHANGES (points + totals row):
 *   - Points Possible (MTD) = 700 x EVERY working day so far this month
 *     (Mon-Fri, US federal holidays excluded, TODAY included).
 *   - % Achieved = Points Earned / Points Possible (Earned = 1 x outbound
 *     call + 4 x talk minute) — recomputed everywhere.
 *   - Total row now totals every stat column from the doc cells themselves:
 *     Lead/Ins Quotes totals as "leads/quotes" (e.g. 5/12), Premium Finance
 *     Quotes totals (0 when all zero), comma numbers ("21,897") sum, and
 *     "Pending" cells are skipped.
 *
 * v2.10 CHANGES (Social via queue + premium polish):
 *   - Social Media Line Answered now comes from the SOCIAL MEDIA QUEUE —
 *     per-user calls answered from the queue, the same numbers RingCentral's
 *     own Queue Reporting shows. The queue is found automatically by name.
 *   - Premium Written shows "Pending" when a policy is Won but the CRM has
 *     no premium amount on it (instead of 0).
 *   - Total row now also sums Premium Written (comma-formatted numbers work;
 *     "Pending" cells are skipped) and totals Lead/Ins Quotes as "L/Q".
 *
 * v2.9 CHANGES (Momentum CRM — pipeline + stage mapping):
 *   - The Momentum mapping now has PIPELINE and STAGE separately (as in the
 *     CRM), plus an optional STATUS filter and count window:
 *       Term Sheets     <- pipeline "Factoring", stage "Follow Up"
 *       Lead/Ins Quotes <- pipeline "Insurance Quote Needed", stage
 *                          "Follow Up" — counts each lead once when it has
 *                          one or more attached quote documents; every file
 *                          counts as one quote (carrier-name detection is
 *                          retained only for old records without files).
 *       Policies Bound  <- pipeline "Insurance Quote Needed", stage "Closed",
 *                          status Won (this month)
 *       Premium Written <- same as Policies Bound, but sums the opportunity
 *                          value (premium)
 *   - Location ID: auto-detected from the CRM when left empty in Settings
 *     (v2.9.2: also scans /users/ for it, logs every detection attempt, and
 *     accepts a full pasted .../location/<id>/... web address in Settings).
 *   - v2.9.3: real CRM names locked in — pipeline "Factoring Prospect",
 *     stage "Closed sale" (old defaults auto-corrected on load, user edits
 *     untouched); team list read with retry + per-user fallback; deals that
 *     can't be attributed list their owner IDs so they can be pasted into
 *     Settings -> Agents; diagnostics dump deals from the mapped stages +
 *     one full contact.
 *   - listMomentumStages now dumps raw opportunities (shows where the
 *     carrier/quote data lives) and auto-detects the Location ID.
 *
 * v2.24 CHANGES (Term Sheets window + contest window + First Load polish):
 *   - TERM SHEETS follows the CRM's "Factoring Opportunity Count Followup
 *     Stage" report: the Follow up stage ONLY (Dead dropped again), deals
 *     worked in the window, and the window opens ONE DAY BEFORE the 1st
 *     (graceDays: 1) because that report's range runs "Sep 30 - Oct 31".
 *     User-confirmed 10/13: Ella 1, Matthew 1.
 *   - BONUS CONTEST window = the current calendar month (Oct 1 - Oct 31).
 *     A saved window that has already ended rolls forward automatically
 *     (BONUS.AUTO_ROLL_MONTH) so the contest never goes stale.
 *   - FIRST LOAD: a date cell that is not a date ("$795 ETF" — a former
 *     agent's row) is now an INFO line, not a NEEDS ATTENTION item: such a
 *     row can never change a count.
 *
 * v2.8 CHANGES (correction — agent rows STAY in the doc):
 *   - Undid the "exclude agents" feature. Every agent name stays in the
 *     meeting doc table: when RingCentral returns data for an agent it is
 *     filled in; when RingCentral has none, the cells show 0.
 *
 * v2.7 CHANGES:
 *   - EXCLUDE_AGENTS setting: agents who haven't started calling (trainees)
 *     can be left out of the meeting doc — their rows are REMOVED from the
 *     table and they're excluded from the Total row and the dashboard.
 *     Editable in the dashboard ("Exclude from the doc"), pre-set to
 *     Macy Norman, Mason Morris, Mitch Kean. When someone starts calling,
 *     remove their name there and Save.
 *   - Social line diagnostics upgraded: the request now also asks for
 *     call-type counters (queue/pickup/transferred), and the email's
 *     DIAGNOSTIC section lists per-user social-line totals.
 *
 * v2.6 CHANGES:
 *   - First Load Factored: fully automatic. Your CLIENTS sheet is a client
 *     list (not an agent list), so the script now finds the agent column and
 *     the "FIRST LOAD FACTORED" date column by itself and counts each
 *     agent's first loads factored in the current month. No column letters
 *     needed in Settings anymore.
 *   - The Total row at the bottom of the agent table is now auto-summed.
 *
 * v2.5 CHANGES (talk-time FIX — found via your diagnostic email):
 *   - ROOT CAUSE FIXED: RingCentral's API returns talk time under SHORT
 *     field names (allCalls, callsByDirection, callsSegments...) even though
 *     the request uses the documented long names (allCallsDuration...).
 *     The script now reads BOTH — Handle Time fills in.
 *   - Handle Time = total call duration (allCalls timer); the email now has
 *     a "verify vs Analytics report" line showing handle / outbound handle /
 *     liveTalk / internal-vs-external inbound for the first agent, so the
 *     definition can be confirmed against your report in one glance.
 *   - Social line: when it comes back 0, the email now also lists call
 *     volumes for EVERY company number (shows whether that line receives
 *     calls at all).
 *
 * v2.4 CHANGES:
 *   - Talk time: the request now asks RingCentral for ALL 8 documented
 *     talk-time fields, and the script accepts whichever one comes back
 *     (including "live talk" seconds). One of them is what your report uses.
 *   - Never-zero protection: if RingCentral's answer is empty, unmatched, or
 *     all zeros, the script REFUSES to wipe the table and uses the older
 *     call-log method instead (so Total/Handle never turn to 0 again).
 *   - Self-diagnosing email: whenever Handle Time or Social is broken, the
 *     morning email now includes the RAW data RingCentral sent (section
 *     "RingCentral DIAGNOSTIC"). Forward that email to your assistant and
 *     the columns can be wired in permanently — no other step needed.
 *
 * v2.3 CHANGES (fixes the 0s in Handle Time / Social):
 *   - Talk time: if the Analytics API returns counts but NO handle time,
 *     the script automatically retries through RingCentral's LEGACY
 *     analytics endpoint before giving up (and says so in the email).
 *   - Safety: an empty or unmatched Analytics response can no longer wipe
 *     the table to 0s — the script falls back to the call-log instead.
 *   - New counters requested (internal/external split, missed/voicemail)
 *     so inbound counts can be aligned exactly with the Analytics report.
 *   - dumpAnalyticsResponse now prints month-to-date raw records from BOTH
 *     endpoints plus the Social line records — one paste fixes everything.
 *
 * v2.2 CHANGES (the big one — numbers now MATCH your Analytics report):
 *   - RingCentral data now comes from the Business Analytics API — the SAME
 *     data source as the Analytics > Performance Report you check manually.
 *     Total Calls / Inbound / Outbound / Answered / Handle Time now match
 *     the report exactly (handle time was ~7x too low with the call log).
 *   - ONE API request now fetches ALL agents at once — no more 429
 *     rate-limit failures (the Mitch / Todd problem is gone).
 *   - Social Media Line Answered is counted through the Analytics API too.
 *   - ONE-TIME STEP REQUIRED: add the "Analytics" scope to your RingCentral
 *     app in the Developer Console (same place you added Read Accounts).
 *     Until then the script automatically falls back to the old call-log
 *     method and says so in the email.
 *   - New toolbox helpers: dumpAnalyticsResponse, dumpFirstLoadSheet.
 *   - First Load sheet: when 0 agents match, the email now includes a
 *     preview of the sheet rows so the layout can be identified.
 *
 * v2.1 CHANGES:
 *   - Handle Time fix: call log uses the full "Detailed" view (the simple
 *     view does not always include call duration)
 *   - Social Media Line: phone numbers normalized - "(833) 762-3464" works
 *   - New toolbox helper: dumpSampleCalls
 *
 * v2 CHANGES:
 *   - RingCentral: automatic retry + slower pacing (fixes 429 rate limits)
 *   - Points: automatic Points Earned / Points Possible / % Achieved
 *   - Spreadsheet & folder IDs are auto-cleaned (paste a full URL, it works)
 *   - Handle-time column matching made more tolerant
 *   - Toolbox helpers at the bottom (extensions, phone numbers, Momentum stages)
 *
 * SETTINGS: the defaults below are only a SEED. After the Dashboard is
 * deployed, settings live in the script's property store and are edited from
 * the dashboard — those values win over the defaults below.
 *
 * It is always safe to run this twice: it never deletes anything.
 ******************************************************************************/

/*===============================================================================
  1) DEFAULT CONFIG — seed values (editable later from the Dashboard)
===============================================================================*/

const DEFAULT_CONFIG = {

  // The Drive folder that holds all the dated meeting folders.
  // Paste the folder ID — or the whole folder URL, it gets cleaned automatically.
  PARENT_FOLDER_ID: 'PASTE_FOLDER_ID_HERE',

  // Where the morning summary email goes.
  NOTIFY_EMAIL: 'you@qptruckingsolutions.com',

  // ---- Bonus contest (doc page 2) — Dashboard -> Settings -> Bonus contest ----
  // The window is the contest period; PROGRAMS drive the page-2 table.
  // metric types: outbound | handleTime | signedFactoringApp | firstLoad | leadIns |
  //   policies | premium | doubleIncentive | factoringWon |
  //   reviewsGoogle | reviewsTrustpilot | reviewsBbbFb
  BONUS: {
    START: '2026-08-25',                       // contest window start (yyyy-MM-dd)
    END: '2026-09-30',                         // contest window end
    // v2.24: when the saved window has already ended, the next run rolls it
    // to the current calendar month (1st -> last day) automatically.
    AUTO_ROLL_MONTH: true,
    BUSINESS_NAME: 'QP Trucking Solutions',    // for the review-total lookups
    GOOGLE_API_KEY: '',                        // optional (Google Places API)
    TRUSTPILOT_API_KEY: '',                    // optional (Trustpilot API)
    PROGRAMS: [
      { name: 'Double Incentive on Direct Deals (KY, TN, TX)', amount: '',     type: 'doubleIncentive' },
      { name: 'Google / Video Client Reviews',  amount: '$50',  type: 'reviewsGoogle' },
      { name: 'Trustpilot Client Reviews',      amount: '$25',  type: 'reviewsTrustpilot' },
      { name: 'BBB & Facebook Feedback',        amount: '$25',  type: 'reviewsBbbFb' },
      { name: 'Highest Outbound Dial Count',    amount: '$200', type: 'outbound' },
      { name: 'Top Total Handle Time (RingCentral)', amount: '$200', type: 'handleTime' },
      { name: 'Highest Signed Factoring Apps',  amount: '$200', type: 'signedFactoringApp' },
      { name: 'Top First Load Factored Volume', amount: '$200', type: 'firstLoad' },
      { name: 'Highest Lead/Ins Quotes Provided', amount: '$200', type: 'leadIns' },
      { name: 'Top Total Policies Bound',       amount: '$200', type: 'policies' },
      { name: 'Highest Overall Premium Written', amount: '$200', type: 'premium' },
      { name: 'Factoring Accounts Converted During Renewal', amount: '$400', type: 'factoringWon' }
    ],
    REVIEWS: { google: {}, trustpilot: {}, bbbfb: {} }   // per-agent, typed in Settings
  },

  // Agents — names EXACTLY as they appear in the first column of the meeting
  // table. rcExtension = the agent's RingCentral ID (the LONG number, e.g.
  // 62552950012 — from the listRingCentralExtensions toolbox helper).
  // ghlUserId is only needed for the Momentum API (Part C).
  AGENTS: [
    { name: 'Daisy May',         rcExtension: '', ghlUserId: '' },
    { name: 'Ella Shaw',         rcExtension: '', ghlUserId: '' },
    { name: 'Matthew Rademaker', rcExtension: '', ghlUserId: '' },
    { name: 'Mitch Kean',        rcExtension: '', ghlUserId: '' },
    { name: 'Mason Morris',      rcExtension: '', ghlUserId: '' }
  ],

  // v2.22 — agents who LEFT the company (Mark Brown, Todd Parker; v2.23 Macy
  // Norman). Whatever
  // an older saved Settings copy still lists under AGENTS, these names are
  // stripped on every load, so they vanish from the meeting doc (their table
  // rows are removed), the bonus table, the review tracker and the Dashboard.
  // Their CRM deals are skipped and listed in the morning email as "former
  // agent". Edit in Dashboard -> Settings -> Agents -> "Former agents".
  FORMER_AGENTS: ['Mark Brown', 'Todd Parker', 'Macy Norman'],

  // ---- RingCentral (calls + handle time) — guide Part B ----
  RINGCENTRAL: {
    ENABLED: false,
    SERVER: 'https://platform.ringcentral.com',
    CLIENT_ID: '',
    CLIENT_SECRET: '',
    JWT: '',
    ONLY_COUNT_ANSWERED: true,      // count calls that actually connected
    SOCIAL_MEDIA_NUMBER: ''         // e.g. '+18175550100' — inbound calls
                                    // answered on this number fill the
                                    // "Social Media Line Answered" column.
                                    // Find it: listRingCentralPhoneNumbers.
  },

  // ---- Points (auto-calculated from RingCentral data) ----
  POINTS: {
    AUTO: true,                  // compute Points Earned + Points Possible
    DAILY_TARGET: 700,           // points possible per working day
    PER_OUTBOUND_CALL: 1,        // points per answered outbound call
    PER_TALK_MINUTE: 4,          // points per minute of talk time
    INCLUDE_MEETING_DAY: true    // true = every working day so far this month (incl. today) x 700
  },

  // ---- First Load Factored — from a Google Sheet (guide Part D) ----
  FIRST_LOAD_SHEET: {
    ENABLED: false,
    SPREADSHEET_ID: '',             // full URL also accepted (auto-cleaned)
    TAB_NAME: 'Sheet1',
    AGENT_COLUMN: 'A',
    VALUE_COLUMN: 'B',
    // v2.23 — nicknames used in the sheet's agent column -> agent name as in
    // AGENTS. "Matt" (and "Matt R", "Matt (TL)") count for Matthew Rademaker.
    // Edit in Dashboard -> Settings -> First Load Factored -> "Name aliases".
    NAME_ALIASES: { 'Matt': 'Matthew Rademaker' }
    // If an agent appears more than once, the LAST row wins.
  },

  // ---- Momentum CRM columns (guide Part C) ----
  // MODE: 'off' (manual) | 'sheet' (read from a Google Sheet tab) | 'api'
  MOMENTUM: {
    MODE: 'off',
    API_BASE: 'https://services.leadconnectorhq.com',
    API_TOKEN: '',                  // Private Integration token (PIT-...)
    LOCATION_ID: '',                // sub-account (location) ID — auto-detected if empty
    // Which CRM pipeline + stage (+ optional status) fills which doc column.
    // window: 'all' = whole board as of now, 'month' = only items touched this month.
    PIPELINE_MAP: {
      // v2.25: TERM SHEETS -> SIGNED FACTORING APP. The column is filled
      // from the Signed Decipher App & Contracts stage of the Factoring
      // pipeline (worked in the month, window 'active'). User-confirmed
      // 11/04/2026.
      'Signed Factoring App': { pipeline: 'Factoring Prospect', stages: ['Signed Decipher App & Contracts'], status: '', window: 'active' },
      // window 'active' = leads worked this month (any date field in the
      // month) — matches the CRM's Follow-up stage reports (v2.18).
      'Lead/Ins Quotes': { pipeline: 'Insurance Quote Needed', stage: 'Follow up',   status: '',     window: 'active' },
      // status '!lost' = any status except lost. A closed deal is often left
      // status 'open' after the agent moves it to Closed sale (v2.17).
      'Policies Bound':  { pipeline: 'Insurance Quote Needed', stage: 'Closed sale', status: '!lost', window: 'month' },
      'Premium Written': { pipeline: 'Insurance Quote Needed', stage: 'Closed sale', status: '!lost', window: 'month' }
    },
    LEGACY_CARRIER_QUOTES: false, // opt in only if carrier mentions are your agreed quote metric
    QUOTE_CARRIERS: ['Progressive', 'Geico', 'Canal', 'Cover Badger', 'Cover Whale', 'Dynamic'],
    // v2.15 tuning (defaults are safe; no Dashboard field needed):
    MAX_QUOTE_CONTACT_LOOKUPS: 300,  // per run: contact records checked for quote files
    QUOTE_CONVERSATION_ATTACHMENTS: true, // quotes emailed/texted to leads count as documents
    QUOTE_COUNT_RECEIVED: false,          // v2.22: false = only files the AGENT SENT count as quotes; files a customer sent in (loss runs, licenses, applications) do not
    MAX_QUOTE_CONVERSATION_LOOKUPS: 200,  // per run: conversation API calls for quote attachments
    QUOTE_DOCS_FILES: true,               // contact Docs & Files panel (Internal/Sent/Received) counts
    MAX_QUOTE_MEDIA_LOOKUPS: 100,         // per run: media-storage PAGES for the location-wide Docs & Files index
    DOC_INDEX_MAX_PAGES: 100,        // quote-Documents index pages (20 documents each)
    STAGE_FETCH_MAX_PAGES: 50,       // opportunities pages per pipeline/stage (100 each)
    STAGE_TO_COLUMN: {},            // legacy, unused
    SHEET: {
      SPREADSHEET_ID: '',
      TAB_NAME: 'Momentum',
      AGENT_COLUMN: 'A'
    }
  },

  // ---- Header behaviour ----
  HEADER: {
    PUT_DATE_IN_HEADER: true        // "Updated on Wed, Sep 16, 2026 (Mon, Wed, Fri)"
  }
};

/*===============================================================================
  2) CONSTANTS + SETTINGS STORE — no need to edit below this line
===============================================================================*/

const TZ = 'America/New_York';            // Eastern Time (auto-handles DST)
const MEETING_TITLE_SUFFIX = 'Agent Training Meeting';
const CONFIG_KEY = 'QP_CONFIG';

// v2.25: the meeting-doc column "Term Sheets" is now "Signed Factoring App".
// The old name is kept everywhere a saved Settings copy, a Google-Sheet tab
// or an older meeting doc may still carry it.
const SIGNED_FACTORING_APP_COL = 'Signed Factoring App';
const SIGNED_FACTORING_APP_LEGACY_COL = 'Term Sheets';
const SIGNED_FACTORING_APP_DEFAULT_STAGE = 'Signed Decipher App & Contracts';
const SIGNED_FACTORING_APP_DEFAULT_PIPELINE = 'Factoring Prospect';

const SHEET_FIELD_MATCHERS = [
  { field: SIGNED_FACTORING_APP_COL,     test: /signed\s*factor|factoring\s*app|factored\s*app|term\s*sheet/i },
  { field: 'Lead/Ins Quotes',            test: /lead\s*\/?\s*ins/i },
  { field: 'Premium Finance Quotes',     test: /premium\s*finance/i },
  { field: 'Policies Bound',             test: /policies?\s*bound/i },
  { field: 'Premium Written',            test: /premium\s*written/i },
  { field: 'Points Earned',              test: /points?\s*earned/i },
  { field: 'Points Possible (MTD)',      test: /points?\s*possible/i },
  { field: 'Social Media Line Answered', test: /social\s*media/i }
];

const FIELD_TO_COLKEY = {
  'Signed Factoring App': 'signedFactoringApp',
  'Lead/Ins Quotes': 'leadIns',
  'Premium Finance Quotes': 'premFin',
  'Policies Bound': 'policies',
  'Premium Written': 'premWritten',
  'Points Earned': 'pointsEarned',
  'Points Possible (MTD)': 'pointsPossible',
  'Social Media Line Answered': 'social'
};

// Reads the settings saved by the Dashboard (if any), merged over the
// defaults, with folder/sheet IDs cleaned (full URLs also work).
function getCfg_() {
  let cfg = DEFAULT_CONFIG;
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(CONFIG_KEY);
    if (raw) cfg = deepMerge_(DEFAULT_CONFIG, JSON.parse(raw));
  } catch (e) { /* fall back to defaults */ }
  cfg = JSON.parse(JSON.stringify(cfg));
  cfg.PARENT_FOLDER_ID = extractFolderId_(cfg.PARENT_FOLDER_ID);
  if (cfg.FIRST_LOAD_SHEET) {
    cfg.FIRST_LOAD_SHEET.SPREADSHEET_ID = extractSpreadsheetId_(cfg.FIRST_LOAD_SHEET.SPREADSHEET_ID);
  }
  if (cfg.MOMENTUM && cfg.MOMENTUM.SHEET) {
    cfg.MOMENTUM.SHEET.SPREADSHEET_ID = extractSpreadsheetId_(cfg.MOMENTUM.SHEET.SPREADSHEET_ID);
  }
  if (cfg.MOMENTUM && cfg.MOMENTUM.LOCATION_ID !== undefined) {
    cfg.MOMENTUM.LOCATION_ID = sanitizeLocationId_(cfg.MOMENTUM.LOCATION_ID);
  }
  // v2.9.3: correct the first mapping defaults to the CRM's real names
  // ("Factoring Prospect" pipeline, "Closed sale" stage). Only values still
  // holding the old defaults are touched — user edits are never overwritten.
  if (cfg.MOMENTUM && cfg.MOMENTUM.PIPELINE_MAP) {
    const pm = cfg.MOMENTUM.PIPELINE_MAP;
    const fixMap_ = function (col, field, was, now) {
      if (pm[col] && pm[col][field] === was) pm[col][field] = now;
    };
    fixMap_(SIGNED_FACTORING_APP_COL, 'pipeline', 'Factoring', 'Factoring Prospect');
    fixMap_('Policies Bound', 'stage', 'Closed', 'Closed sale');
    fixMap_('Premium Written', 'stage', 'Closed', 'Closed sale');
    // v2.25: an older saved Settings copy (or a copy written by the previous
    // Dashboard) keys the mapping as 'Term Sheets' and points at the Follow
    // up / Dead stages. Rename the key and re-point the stage: the pipeline
    // is kept (both are the Factoring pipeline), the stage is replaced by
    // Signed Decipher App & Contracts, and the worked-this-month window is
    // kept.
    if (pm[SIGNED_FACTORING_APP_LEGACY_COL] || pm[SIGNED_FACTORING_APP_COL]) {
      const old = pm[SIGNED_FACTORING_APP_LEGACY_COL] || {};
      const cur = pm[SIGNED_FACTORING_APP_COL] || {};
      const merged = deepMerge_(old, cur);
      merged.pipeline = merged.pipeline || 'Factoring Prospect';
      merged.stages = [SIGNED_FACTORING_APP_DEFAULT_STAGE];
      merged.stage = SIGNED_FACTORING_APP_DEFAULT_STAGE;
      if (!merged.window) merged.window = 'active';
      merged.status = merged.status || '';
      delete merged.graceDays;                 // v2.24's offset belonged to Follow up
      pm[SIGNED_FACTORING_APP_COL] = merged;
      delete pm[SIGNED_FACTORING_APP_LEGACY_COL];
    }
    // v2.25: the Signed Factoring App column counts the deals WORKED in the
    // window at the Signed Decipher App & Contracts stage (the CRM's own
    // stage reports include deals created earlier that were worked in the
    // period). A stored 'month' / 'all' window is lifted to 'active'.
    if (pm[SIGNED_FACTORING_APP_COL]) {
      const sf = pm[SIGNED_FACTORING_APP_COL];
      if (sf.window === 'month' || sf.window === 'all' || !sf.window) sf.window = 'active';
      sf.stages = [SIGNED_FACTORING_APP_DEFAULT_STAGE];
      sf.stage = SIGNED_FACTORING_APP_DEFAULT_STAGE;
      delete sf.graceDays;
    }
    // v2.18: Lead/Ins leads = the leads WORKED this month (the CRM's own
    // Follow-up report population), not the whole board and not
    // created-this-month only. User-confirmed 092726.
    if (pm['Lead/Ins Quotes'] &&
        (pm['Lead/Ins Quotes'].window === 'month' || pm['Lead/Ins Quotes'].window === 'all')) {
      pm['Lead/Ins Quotes'].window = 'active';
    }
    // v2.17: a closed deal is AT the Closed sale stage — its status is often
    // still 'open' (2 of September's 4 closed deals were). Count the stage,
    // exclude only 'lost'. User-confirmed 092726.
    // v2.22: the old Dashboard mapping editor had no '!lost' choice, so every
    // Settings save rewrote these two columns' status to '' (any status) and
    // lost deals started counting. '' is never a deliberate choice here.
    ['Policies Bound', 'Premium Written'].forEach(function (col) {
      if (pm[col] && (pm[col].status === 'won' || pm[col].status === '')) pm[col].status = '!lost';
    });
  }
  // v2.11: Points Possible counts EVERY working day so far this month
  // (incl. today) — user-confirmed rule.
  if (cfg.POINTS && cfg.POINTS.INCLUDE_MEETING_DAY === false) {
    cfg.POINTS.INCLUDE_MEETING_DAY = true;
  }
  // v2.22: agents who left never appear anywhere — not in the doc, the bonus
  // table, the review tracker or the Dashboard — even when an older saved
  // Settings copy (which replaces the default AGENTS list wholesale) still
  // lists them.
  // v2.24: contest window = the current calendar month once the saved one is over.
  if (cfg.BONUS && cfg.BONUS.AUTO_ROLL_MONTH !== false) {
    try {
      const nowB = new Date();
      const yB = Number(Utilities.formatDate(nowB, TZ, 'yyyy'));
      const mB = Number(Utilities.formatDate(nowB, TZ, 'M'));
      const firstYmd = Utilities.formatDate(new Date(yB, mB - 1, 1), TZ, 'yyyy-MM-dd');
      const lastYmd = Utilities.formatDate(new Date(yB, mB, 0), TZ, 'yyyy-MM-dd');
      if (!cfg.BONUS.END || String(cfg.BONUS.END) < firstYmd) {
        cfg.BONUS.START = firstYmd;
        cfg.BONUS.END = lastYmd;
      }
    } catch (e) { /* keep the saved window */ }
  }
  // v2.23: the built-in list is always unioned in — a saved copy made before
  // someone left would otherwise bring them back.
  cfg.FORMER_AGENTS = normalizeNameList_(normalizeNameList_(cfg.FORMER_AGENTS).concat(DEFAULT_CONFIG.FORMER_AGENTS || []));
  const former = formerAgentSet_(cfg);
  if (cfg.FORMER_AGENTS.length) {
    if (Array.isArray(cfg.AGENTS)) {
      cfg.AGENTS = cfg.AGENTS.filter(function (a) {
        return a && !former[normalizeName_(a.name)];
      });
    }
    if (cfg.BONUS && cfg.BONUS.REVIEWS && typeof cfg.BONUS.REVIEWS === 'object') {
      Object.keys(cfg.BONUS.REVIEWS).forEach(function (kind) {
        const byAgent = cfg.BONUS.REVIEWS[kind];
        if (!byAgent || typeof byAgent !== 'object') return;
        Object.keys(byAgent).forEach(function (n) {
          if (former[normalizeName_(n)]) delete byAgent[n];
        });
      });
    }
  }
  return cfg;
}

// v2.22: a list of names typed as "A, B; C" (or an array) -> clean, de-duplicated
// array of display names.
function normalizeNameList_(v) {
  let arr = [];
  if (Array.isArray(v)) arr = v;
  else if (typeof v === 'string') arr = v.split(/[,;\n]+/);
  const seen = {};
  const out = [];
  arr.forEach(function (n) {
    const s = String(n === null || n === undefined ? '' : n).replace(/\s+/g, ' ').trim();
    const k = normalizeName_(s);
    if (!k || seen[k]) return;
    seen[k] = true;
    out.push(s);
  });
  return out;
}

// v2.22: normalized-name lookup of the agents who left (cfg.FORMER_AGENTS).
function formerAgentSet_(cfg) {
  const set = {};
  ((cfg && cfg.FORMER_AGENTS) || []).forEach(function (n) {
    const k = normalizeName_(n);
    if (k) set[k] = true;
  });
  return set;
}

// v2.22: does a doc-table cell / CRM user name belong to an agent who left?
// "Mark Brown" and "Mark Brown (TL)" match; "Mark Brownlee" does not.
function isFormerAgentName_(former, name) {
  const n = normalizeName_(name || '');
  if (!n) return false;
  if (former[n]) return true;
  for (const k in former) {
    if (n.indexOf(k + ' ') === 0 || n.indexOf(k + '(') === 0) return true;
  }
  return false;
}

function saveCfg_(cfg) {
  PropertiesService.getScriptProperties()
    .setProperty(CONFIG_KEY, JSON.stringify(cfg || {}));
}

function deepMerge_(base, over) {
  const out = {};
  const keys = {};
  Object.keys(base || {}).forEach(function (k) { keys[k] = true; });
  Object.keys(over || {}).forEach(function (k) { keys[k] = true; });
  Object.keys(keys).forEach(function (k) {
    const b = (base || {})[k];
    const o = (over || {})[k];
    if (o === undefined) out[k] = b;
    else if (b && typeof b === 'object' && !Array.isArray(b) &&
             o && typeof o === 'object' && !Array.isArray(o)) {
      out[k] = deepMerge_(b, o);
    } else {
      out[k] = o;
    }
  });
  return out;
}

// Accepts a bare ID, "ID/edit?gid=0#gid=0", or a full URL -> returns the ID.
function extractSpreadsheetId_(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  if (/^https?:/i.test(s)) return s;
  return s.split(/[\/?#]/)[0];
}

// Accepts a bare ID or a full Drive folder URL -> returns the ID.
function extractFolderId_(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const m = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  if (/^https?:/i.test(s)) return s;
  return s.split(/[\/?#]/)[0];
}

/*===============================================================================
  3) MAIN — run manually, from the Mon/Wed/Fri trigger, or from the Dashboard
===============================================================================*/

// forDate (optional): a Date to build the doc for a DIFFERENT day — used by the
// dashboard's "create for date" feature (backfilling a past day works too).
function createMeetingPack(forDate) {
  const summary = { lines: [], problems: [] };
  try {
    const CONFIG = getCfg_();
    if (!CONFIG.PARENT_FOLDER_ID || String(CONFIG.PARENT_FOLDER_ID).indexOf('PASTE') === 0) {
      summary.problems.push('Meetings folder ID is not configured. Open the Dashboard -> Settings -> "Meetings folder ID", paste the ID (or the folder URL), Save, then run again.');
      sendReport_(false, 'not configured', '', summary);
      return { ok: false, docName: '', link: '', lines: summary.lines, problems: summary.problems };
    }
    const now = (forDate instanceof Date && !isNaN(forDate.getTime())) ? forDate : new Date();
    const stamp = Utilities.formatDate(now, TZ, 'MMddyy');   // e.g. 091626
    const docName = stamp + ' ' + MEETING_TITLE_SUFFIX;

    const parent = DriveApp.getFolderById(CONFIG.PARENT_FOLDER_ID);
    summary.lines.push('Meetings folder: ' + parent.getName());

    // -- 1. today's dated folder ----------------------------------------------
    const folder = getOrCreateFolder_(parent, docName);

    // -- 2. the doc: reuse today's if it exists, else copy the previous one ---
    let docFile = findMeetingDocIn_(folder);
    if (!docFile) {
      const previous = findPreviousMeetingDoc_(parent, stamp);
      if (previous) {
        docFile = previous.makeCopy(docName, folder);
        summary.lines.push('Copied "' + previous.getName() + '" -> "' + docName + '"');
      } else {
        docFile = createBlankMeetingDoc_(docName, folder);
        summary.lines.push('No previous meeting doc found — created a fresh one.');
      }
    } else {
      summary.lines.push("Today's doc already existed — refreshed it.");
    }

    const doc = DocumentApp.openById(docFile.getId());

    // -- 3. header: "Updated on" = the REAL update date (EST) ---------------
    updateHeader_(doc, now, summary, new Date());

    // -- 4. gather data from all sources ---------------------------------------
    const data = collectData_(now, summary);

    // -- 5. write the table ----------------------------------------------------
    fillTable_(doc, data, now, summary);

    // -- 5b. page-2 bonus contest table — never blocks the main doc ----------
    try {
      const contest = collectContestData_(now, summary);
      if (contest) fillBonusTable_(doc, contest, summary);
    } catch (e5) {
      summary.problems.push('Bonus table: ' + (e5 && e5.message ? e5.message : e5));
    }
    doc.saveAndClose();

    summary.lines.unshift('MEETING DOC READY: ' + docName);
    sendReport_(true, docName, docFile.getUrl(), summary);
    return { ok: true, docName: docName, link: docFile.getUrl(),
             lines: summary.lines, problems: summary.problems };
  } catch (err) {
    summary.problems.push('FATAL: ' + (err && err.message ? err.message : err));
    sendReport_(false, 'run failed', '', summary);
    return { ok: false, docName: '', link: '',
             lines: summary.lines, problems: summary.problems };
  }
}

/*===============================================================================
  4) SCHEDULE — run installSchedule() once, or use the Dashboard
===============================================================================*/

function installSchedule() {
  removeSchedule();
  [ScriptApp.WeekDay.MONDAY,
   ScriptApp.WeekDay.WEDNESDAY,
   ScriptApp.WeekDay.FRIDAY].forEach(function (day) {
    ScriptApp.newTrigger('createMeetingPack')
      .timeBased()
      .onWeekDay(day)
      .atHour(5)        // 5:00–5:15 AM Eastern => before the 7 AM ET deadline
      .nearMinute(15)
      .create();
  });
}

function removeSchedule() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'createMeetingPack') ScriptApp.deleteTrigger(t);
  });
}

/*===============================================================================
  5) DRIVE HELPERS
===============================================================================*/

function getOrCreateFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function findMeetingDocIn_(folder) {
  const it = folder.getFilesByType(MimeType.GOOGLE_DOCS);
  let fallback = null;
  while (it.hasNext()) {
    const f = it.next();
    if (f.getName().indexOf(MEETING_TITLE_SUFFIX) > -1) return f;
    if (!fallback) fallback = f;
  }
  return fallback;
}

// Most recent PREVIOUS meeting doc: dated sibling folders first, then dated
// docs sitting directly inside the parent folder.
function findPreviousMeetingDoc_(parent, todayStamp) {
  let bestFolder = null, bestStamp = null;
  const folders = parent.getFolders();
  while (folders.hasNext()) {
    const f = folders.next();
    const m = f.getName().match(/(\d{6})/);
    if (!m || m[1] >= todayStamp) continue;
    if (!bestStamp || m[1] > bestStamp) { bestStamp = m[1]; bestFolder = f; }
  }
  if (bestFolder) {
    const d = findMeetingDocIn_(bestFolder);
    if (d) return d;
  }
  let fbFile = null, fbStamp = null;
  const files = parent.getFilesByType(MimeType.GOOGLE_DOCS);
  while (files.hasNext()) {
    const file = files.next();
    const m = file.getName().match(/(\d{6})/);
    if (!m || m[1] >= todayStamp) continue;
    if (!fbStamp || m[1] > fbStamp) { fbStamp = m[1]; fbFile = file; }
  }
  return fbFile;
}

function createBlankMeetingDoc_(name, folder) {
  const doc = DocumentApp.create(name);
  const file = DriveApp.getFileById(doc.getId());
  folder.addFile(file);
  DriveApp.getRootFolder().removeFile(file);
  return file;
}

/*===============================================================================
  6) HEADER — "Updated on ..." + "Production Month (...)"
===============================================================================*/

function updateHeader_(doc, docDate, summary, updatedOn) {
  const CONFIG = getCfg_();
  // "Updated on" always shows the REAL date of this update (Eastern Time),
  // even when refreshing an older doc; the Production Month follows the doc.
  const when = (updatedOn instanceof Date && !isNaN(updatedOn.getTime())) ? updatedOn : new Date();
  const dayName   = Utilities.formatDate(when, TZ, 'EEE');
  const longDate  = Utilities.formatDate(when, TZ, 'MMM d, yyyy');
  const monthName = Utilities.formatDate(docDate, TZ, 'MMMM');

  let touched = false;
  const paras = doc.getBody().getParagraphs();
  for (let i = 0; i < paras.length; i++) {
    const t = paras[i].getText();
    if (t.indexOf('Updated on') === -1 && t.indexOf('Production Month') === -1) continue;

    const et = paras[i].editAsText();   // replaceText keeps bold formatting
    if (CONFIG.HEADER.PUT_DATE_IN_HEADER && t.indexOf('Updated on') > -1) {
      et.replaceText('Updated on[^)]*\\)',
        'Updated on ' + dayName + ', ' + longDate + ' (Mon, Wed, Fri)');
    }
    et.replaceText('Production Month\\s*\\([^)]*\\)', 'Production Month (' + monthName + ')');
    touched = true;
  }
  summary.lines.push(touched
    ? 'Header updated (date + production month).'
    : 'WARNING: could not find the "Updated on / Production Month" line — check the doc.');
}

/*===============================================================================
  7) DATA COLLECTION — RingCentral + Google Sheets + Momentum
===============================================================================*/

function collectData_(now, summary) {
  const CONFIG = getCfg_();
  const data = {};
  CONFIG.AGENTS.forEach(function (a) {
    data[a.name] = { outbound: null, inbound: null, handleSec: null,
                     socialMedia: null, firstLoad: null, cols: {} };
  });

  const fromIso = monthStartUtcIso_(now);          // month-to-date

  if (CONFIG.RINGCENTRAL.ENABLED) {
    fetchRingCentral_(data, summary, fromIso, null);
  } else {
    summary.lines.push('RingCentral: OFF — calls & handle time kept from the previous doc (Part B / Settings).');
  }

  if (CONFIG.FIRST_LOAD_SHEET.ENABLED) {
    fetchFirstLoadSheet_(data, summary,
      Utilities.formatDate(now, TZ, 'yyyy-MM') + '-01',     // month start
      Utilities.formatDate(now, TZ, 'yyyy-MM-dd'));         // today
  }

  if (CONFIG.MOMENTUM.MODE === 'sheet') {
    fetchMomentumSheet_(data, summary);
  } else if (CONFIG.MOMENTUM.MODE === 'api') {
    fetchMomentumApi_(fromIso, null, data, summary);
  } else {
    summary.lines.push('Momentum: OFF — ' + SIGNED_FACTORING_APP_COL +
      ', Quotes, Policies, Premium, Points kept from the previous doc (Part C / Settings).');
  }
  return data;
}

/*------------------------------------------------------------------------------
  RingCentral — Analytics API FIRST (one request for every agent; the same
  numbers as the Analytics Performance Report). If that is unavailable (e.g.
  the "Analytics" scope has not been added yet), it automatically falls back
  to the per-agent call-log API, which also builds per-day buckets for the
  Dashboard's trend chart.
------------------------------------------------------------------------------*/

function fetchRingCentral_(data, summary, fromIso, toIso) {
  const CONFIG = getCfg_();
  const rc = CONFIG.RINGCENTRAL;
  if (!rc.CLIENT_ID || !rc.CLIENT_SECRET || !rc.JWT) {
    summary.problems.push('RingCentral is ENABLED but CLIENT_ID / CLIENT_SECRET / JWT are missing — skipped.');
    return;
  }
  try {
    const token = rcToken_(rc);

    // ---- PREFERRED: Business Analytics API — ONE request for ALL agents.
    //      Same data source as the Analytics > Performance Report, so the
    //      numbers match it exactly. Needs the "Analytics" scope (one-time).
    try {
      const res = rcAnalyticsForAgents_(token, rc, fromIso, toIso, CONFIG.AGENTS);
      let okA = 0;
      CONFIG.AGENTS.forEach(function (agent) {
        const s = res.byAgent[agent.name];
        if (s && data[agent.name]) {
          data[agent.name].outbound = s.outbound;
          data[agent.name].inbound = s.inbound;
          data[agent.name].handleSec = s.handleSec;
          data[agent.name].socialMedia = s.social;
          data[agent.name].daily = {};
          okA++;
        }
      });
      if (res.noRecord.length) {
        summary.lines.push('RingCentral: no calls this period for ' + res.noRecord.join(', ') + ' (shown as 0).');
      }
      if (res.socialNote) summary.problems.push('RingCentral: ' + res.socialNote);
      if (res.socialHow) summary.lines.push('RingCentral: Social Media Line = ' + res.socialHow + '.');
      if (res.handleNote) summary.problems.push('RingCentral: ' + res.handleNote);
      if (res.debug) summary.problems.push('RingCentral DIAGNOSTIC (forward this to your assistant): ' + res.debug);
      if (res.check) summary.lines.push('RingCentral: ' + res.check);
      summary.lines.push('RingCentral (Analytics API): ' + okA + ' agent(s) updated' +
        (toIso ? ' Custom range.' : ' Range: month to date.'));
      return;
    } catch (e) {
      summary.problems.push('RingCentral Analytics API failed (' + e + ') — used the call-log API instead. ' +
        'FIX: in the RingCentral Developer Console open your app, add the "Analytics" scope, save. ' +
        'After that the numbers will match your Analytics Performance Report.');
    }

    // ---- FALLBACK: per-agent call-log (older method — numbers may differ
    //      from the Analytics Performance Report).
    let ok = 0, fail = 0;
    CONFIG.AGENTS.forEach(function (agent) {
      if (!agent.rcExtension) {
        summary.problems.push('No RingCentral ID set for ' + agent.name + '.');
        fail++;
        return;
      }
      try {
        const s = rcStatsForExtension_(token, agent.rcExtension, fromIso, rc, toIso);
        if (data[agent.name]) {
          data[agent.name].outbound = s.outbound;
          data[agent.name].inbound = s.inbound;
          data[agent.name].handleSec = s.handleSec;
          data[agent.name].socialMedia = s.social;
          data[agent.name].daily = s.daily;
        }
        ok++;
      } catch (e) {
        summary.problems.push('RingCentral failed for ' + agent.name + ' (ID ' + agent.rcExtension + '): ' + e);
        fail++;
      }
      Utilities.sleep(800);      // pacing between agents (rate-limit safety)
    });
    summary.lines.push('RingCentral (call-log fallback): ' + ok + ' agent(s) updated' + (fail ? ', ' + fail + ' failed — see problems.' : '.') +
      (toIso ? ' Custom range.' : ' Range: month to date.'));
  } catch (e) {
    summary.problems.push('RingCentral login failed: ' + e);
  }
}

function rcToken_(rc) {
  const resp = UrlFetchApp.fetch(rc.SERVER + '/restapi/oauth/token', {
    method: 'post',
    muteHttpExceptions: true,
    headers: {
      'Authorization': 'Basic ' + Utilities.base64Encode(rc.CLIENT_ID + ':' + rc.CLIENT_SECRET),
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    payload: {
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: rc.JWT
    }
  });
  const body = JSON.parse(resp.getContentText());
  if (resp.getResponseCode() !== 200) {
    throw (body.error_description || body.error || 'token request failed');
  }
  return body.access_token;
}

// GET with automatic retry on 429 rate limits (call-log is in the "Heavy"
// group: ~10 requests per 10 seconds — so we also pace requests slowly).
function rcGet_(url, token) {
  let lastResp = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const resp = UrlFetchApp.fetch(url, {
      method: 'get',
      muteHttpExceptions: true,
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
    });
    lastResp = resp;
    if (resp.getResponseCode() !== 429) return resp;
    Utilities.sleep(11000);     // wait out the 10-second window, then retry
  }
  return lastResp;
}

/*===============================================================================
  Business Analytics API — ONE request returns per-user totals for EVERY user
  at once: Total / Inbound / Outbound / Answered calls + Handle Time. This is
  the same data source as the Analytics > Performance Report in the RingCentral
  app, so the numbers match it exactly. Requires the "Analytics" scope.
================================================================================*/

// Builds the POST body for the aggregate request.
//   filters: optional callFilters object (e.g. { calledNumbers: ['+1...'] })
//   withTimers: true to also request handle-time (duration) totals.
function rcAnalyticsBody_(fromIso, toIso, filters, withTimers, groupBy) {
  const body = {
    grouping: { groupBy: groupBy || 'Users' },
    timeSettings: {
      timeZone: TZ,
      timeRange: { timeFrom: rcIsoMillis_(fromIso), timeTo: rcIsoMillis_(toIso) }
    },
    responseOptions: {
      counters: {
        allCalls:         { aggregationType: 'Sum' },
        callsByDirection: { aggregationType: 'Sum' },
        callsByResponse:  { aggregationType: 'Sum' },
        callsByOrigin:    { aggregationType: 'Sum' },
        callsByResult:    { aggregationType: 'Sum' },
        callsByType:      { aggregationType: 'Sum' },
        callsSegments:    { aggregationType: 'Sum' }
      }
    }
  };
  if (withTimers) {
    body.responseOptions.timers = {
      allCallsDuration:            { aggregationType: 'Sum' },
      callsDurationByDirection:    { aggregationType: 'Sum' },
      callsDurationByOrigin:       { aggregationType: 'Sum' },
      callsDurationByResponse:     { aggregationType: 'Sum' },
      callsSegmentsDuration:       { aggregationType: 'Sum' },
      callsDurationByResult:       { aggregationType: 'Sum' },
      callsDurationByType:         { aggregationType: 'Sum' },
      callsDurationByCompanyHours: { aggregationType: 'Sum' }
    };
  }
  if (filters) body.callFilters = filters;
  return body;
}

// '2026-09-01T04:00:00Z' -> '2026-09-01T04:00:00.000Z' (format the API wants)
// Minimal body for the LEGACY aggregate endpoint (older analytics API) —
// used to recover TALK TIME if the current endpoint returns none.
function rcLegacyAnalyticsBody_(fromIso, toIso) {
  return {
    grouping: { groupBy: 'Users' },
    timeSettings: {
      timeZone: TZ,
      timeRange: { timeFrom: rcIsoMillis_(fromIso), timeTo: rcIsoMillis_(toIso) }
    },
    responseOptions: {
      counters: {
        allCalls:         { aggregationType: 'Sum' },
        callsByDirection: { aggregationType: 'Sum' }
      },
      timers: {
        allCallsDuration:         { aggregationType: 'Sum' },
        callsDurationByDirection: { aggregationType: 'Sum' }
      }
    }
  };
}

function rcIsoMillis_(iso) {
  const s = String(iso || '');
  if (/\.\d+Z$/.test(s)) return s;
  return s.replace(/Z$/, '.000Z');
}

// POST with retry on 429 / server errors (we only make 1-2 of these per run).
function rcPostJson_(url, token, payload) {
  let lastResp = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const resp = UrlFetchApp.fetch(url, {
      method: 'post',
      muteHttpExceptions: true,
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      payload: JSON.stringify(payload)
    });
    lastResp = resp;
    const code = resp.getResponseCode();
    if (code !== 429 && code < 500) return resp;
    Utilities.sleep(6000);
  }
  return lastResp;
}

// Runs the aggregate request (handles pagination, max 4 pages of 200).
// Returns the raw per-user record array.
// Finds the Social Media call queue (call queues are "Department"-type
// extensions). Returns {id, name, all} — "all" lists every queue found, for
// diagnostics. Used for the Social Media Line Answered column so it matches
// RingCentral's Queue Reporting.
function rcFindSocialQueue_(token, rc) {
  const url = rc.SERVER + '/restapi/v1.0/account/~/extension?type=Department&perPage=300';
  const resp = UrlFetchApp.fetch(url, {
    method: 'get', muteHttpExceptions: true,
    headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
  });
  if (resp.getResponseCode() !== 200) {
    throw 'call queue list HTTP ' + resp.getResponseCode() + ' — ' + resp.getContentText().substring(0, 150);
  }
  const recs = (JSON.parse(resp.getContentText()).records) || [];
  let match = null;
  const names = [];
  recs.forEach(function (e) {
    names.push(String(e.name || '?') + ' (ext ' + e.extensionNumber + ')');
    if (!match && /social/i.test(String(e.name || ''))) match = e;
  });
  return { id: match ? String(match.id) : '', name: match ? String(match.name) : '', all: names };
}

/* The queue's own call log — the exact data behind Queue Reporting. A call
   counts for the ONE member who answered it: the last member leg with result
   "Accepted" (Mark's 8:27 call, Daisy's 27s call). Missed calls are NOT
   attributed yet — Queue Reporting credited the missed Sep 14 call to Carol
   Fields (not a current queue member, not the last leg rung), so
   testSocialQueue prints every leg of every call to pin that rule. The
   queue's own master leg (to.extensionId == queue id) is never counted.
   Returns { map: {extId -> count, 'name:...' -> count}, calls: N,
   answered: M, parsed: 'one line per call', legs: [per-leg dump],
   rawFirst: 'first call JSON' }. */
function rcSocialQueueAnswered_(token, rc, queue, fromIso, toIso) {
  const qid = String(queue.id);
  let all = [];
  for (let page = 1; page <= 4; page++) {
    const url = rc.SERVER + '/restapi/v1.0/account/~/extension/' + encodeURIComponent(qid) +
      '/call-log?view=Detailed&perPage=100&page=' + page +
      '&dateFrom=' + encodeURIComponent(fromIso) +
      '&dateTo=' + encodeURIComponent(toIso);
    const resp = rcGet_(url, token);
    if (resp.getResponseCode() !== 200) {
      throw 'queue call-log HTTP ' + resp.getResponseCode() + ' — ' +
        resp.getContentText().substring(0, 150);
    }
    const recs = (JSON.parse(resp.getContentText()).records) || [];
    all = all.concat(recs);
    if (recs.length < 100) break;
    Utilities.sleep(800);
  }
  const map = {};
  const parts = [];
  const legLines = [];
  let answeredCalls = 0;
  all.forEach(function (call, ci) {
    const memberLegs = (call.legs || []).filter(function (lg) {
      const to = lg.to || {};
      return to.extensionId && String(to.extensionId) !== qid;
    });
    // owner: the LAST member leg with result Accepted (the answerer)
    let owner = null;
    for (let i = memberLegs.length - 1; i >= 0; i--) {
      if (/accept/i.test(String(memberLegs[i].result || ''))) { owner = memberLegs[i]; break; }
    }
    const extId = owner && owner.to && owner.to.extensionId ? String(owner.to.extensionId) : '';
    const nm = owner && owner.to ? String(owner.to.name || '') : '';
    if (owner) answeredCalls++;
    if (extId) {
      map[extId] = (map[extId] || 0) + 1;
      const key = normalizeName_(nm);
      if (key) map['name:' + key] = (map['name:' + key] || 0) + 1;
    }
    parts.push(String(call.startTime || '?').substring(5, 16) + ' from ' +
      ((call.from && call.from.phoneNumber) || '?') + ' (' + String(call.result || '?') +
      ') -> ' + (nm || 'no member') + (owner ? ' ANSWERED' : ' missed (unattributed)'));
    // full leg dump — testSocialQueue prints it to pin the missed-call rule
    legLines.push('CALL ' + (ci + 1) + ' of ' + all.length + ': ' + String(call.startTime || '?') +
      ' from ' + ((call.from && call.from.phoneNumber) || '?') +
      ' result ' + String(call.result || '?') + ' duration ' + (call.duration || 0) + 's');
    (call.legs || []).forEach(function (lg, j) {
      const to = lg.to || {};
      legLines.push('  leg ' + (j + 1) + ': ' + (to.name || '?') + ' | id ' + (to.extensionId || '?') +
        ' | ' + String(lg.result || '?') + ' | ' + (lg.duration || 0) + 's / ' + (lg.durationMs || 0) + 'ms' +
        ' | start ' + String(lg.startTime || '?') + ' | ' + String(lg.legType || '') +
        (lg.master ? ' | MASTER' : ''));
    });
  });
  const parsed = all.length + ' call(s): ' + (parts.join(' | ') || 'none').substring(0, 900);
  return { map: map, calls: all.length, answered: answeredCalls, parsed: parsed,
           legs: legLines, rawFirst: all.length ? JSON.stringify(all[0], null, 2).substring(0, 1200) : '' };
}

function rcAnalyticsRecords_(token, rc, body, path) {
  const endpoint = path || '/analytics/calls/v1/accounts/~/aggregation/fetch';
  let all = [];
  for (let page = 1; page <= 4; page++) {
    const url = rc.SERVER + endpoint + '?page=' + page + '&perPage=200';
    const resp = rcPostJson_(url, token, body);
    const code = resp.getResponseCode();
    const text = resp.getContentText();
    if (code !== 200) {
      let hint = '';
      if (code === 403 || /CMN-401|access/i.test(text)) hint = ' (the "Analytics" scope is probably missing on your RingCentral app)';
      throw 'Analytics API HTTP ' + code + hint + ' — ' + text.substring(0, 200);
    }
    const parsed = JSON.parse(text);
    const recs = (parsed.data && parsed.data.records) || parsed.records ||
                 (Array.isArray(parsed.data) ? parsed.data : []);
    all = all.concat(recs);
    if (recs.length < 200) break;
    Utilities.sleep(1200);
  }
  return all;
}

// Turns one raw analytics record into plain numbers. Field-name variations
// (inbound/Inbound, values/duration/...) are all tolerated.
function rcParseAnalyticsRecord_(rec) {
  const info = (rec && rec.info) || {};
  const c = (rec && rec.counters) || {};
  const t = (rec && rec.timers) || {};

  const vals = function (o) { return (o && o.values) ? o.values : (o || {}); };
  const pick = function (o, keys) {
    for (let i = 0; i < keys.length; i++) {
      if (o[keys[i]] !== undefined && o[keys[i]] !== null && !isNaN(Number(o[keys[i]]))) {
        return Number(o[keys[i]]);
      }
    }
    return 0;
  };
  const sumVals = function (o) {
    if (o === null || o === undefined) return 0;
    if (typeof o === 'number') return isNaN(o) ? 0 : o;
    if (typeof o === 'object') {
      let s = 0;
      for (const k in o) { const n = Number(o[k]); if (!isNaN(n)) s += n; }
      return s;
    }
    const n = Number(o);
    return isNaN(n) ? 0 : n;
  };
  // Some responses return milliseconds. A month of talk time can never
  // exceed 10,000,000 seconds, so anything bigger is treated as milliseconds.
  const fixUnits = function (sec) { return sec > 10000000 ? Math.round(sec / 1000) : Math.round(sec); };

  const dirV   = vals(c.callsByDirection);
  const respV  = vals(c.callsByResponse);
  const origV  = vals(c.callsByOrigin);
  const resV   = vals(c.callsByResult);
  // The API returns timers under SHORT names (allCalls, callsByDirection,
  // callsSegments, ...) even though the request uses "...Duration" names.
  // Accept both.
  const durV   = vals(t.allCalls || t.allCallsDuration);
  const durDirV = vals(t.callsByDirection || t.callsDurationByDirection);
  const segV   = vals(t.callsSegments || t.callsSegmentsDuration);
  const respDurV = vals(t.callsByResponse || t.callsDurationByResponse);

  // --- talk time: accept whichever timer shape RingCentral returns --------
  let handleRaw = sumVals(durV) || sumVals(t.allCalls) || sumVals(t.allCallsDuration);
  if (!handleRaw) {
    handleRaw = (pick(durDirV, ['outbound', 'Outbound']) + pick(durDirV, ['inbound', 'Inbound'])) || sumVals(durDirV);
  }
  if (!handleRaw) {
    // segment durations: live talk + holds/parks/transfers = engaged time
    handleRaw = pick(segV, ['livetalk', 'liveTalk', 'LiveTalk', 'talk']) +
                pick(segV, ['holds', 'hold', 'Holds']) +
                pick(segV, ['parks', 'park', 'Parks']) +
                pick(segV, ['transfers', 'transfer', 'Transfers']);
  }
  if (!handleRaw) handleRaw = sumVals(segV);
  if (!handleRaw) {
    handleRaw = sumVals(respDurV) || sumVals(vals(t.callsByOrigin || t.callsDurationByOrigin)) ||
                sumVals(vals(t.callsByResult || t.callsDurationByResult)) ||
                sumVals(vals(t.callsByType || t.callsDurationByType));
  }

  const inb  = pick(dirV, ['inbound', 'Inbound']);
  const outb = pick(dirV, ['outbound', 'Outbound']);
  const liveTalkSec = fixUnits(pick(segV, ['liveTalk', 'livetalk', 'LiveTalk', 'talk']));
  return {
    id:    String((rec && rec.key) || info.id || info.extensionId || ''),
    name:  String(info.name || ''),
    ext:   String(info.extensionNumber || ''),
    totalCalls:  (inb + outb) || pick(vals(c.allCalls), ['total', 'Total', 'allCalls']) || sumVals(vals(c.allCalls)),
    inbound:     inb,
    outbound:    outb,
    answered:    pick(respV, ['answered', 'Answered']),
    originInternal:  pick(origV, ['internal', 'Internal']),
    originExternal:  pick(origV, ['external', 'External']),
    resultMissed:    pick(resV, ['missed', 'Missed']),
    resultVoicemail: pick(resV, ['voicemail', 'Voicemail']),
    handleSec:   fixUnits(handleRaw),
    handleSecOut: fixUnits(pick(durDirV, ['outbound', 'Outbound'])),
    liveTalkSec: liveTalkSec
  };
}

/* Fetches per-user aggregates with ONE request, plus (if a Social Media line
   number is set) ONE more request for calls answered on that line, and maps
   everything onto the agents by RingCentral ID (falls back to name).
   Returns { byAgent: { name -> stats }, noRecord: [names], socialNote: '' } */
function rcAnalyticsForAgents_(token, rc, fromIso, toIso, agents) {
  const nowIso = Utilities.formatDate(new Date(), 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'");
  let toIsoFixed = toIso || nowIso;
  if (new Date(toIsoFixed).getTime() > Date.now()) toIsoFixed = nowIso;  // RC ANL-302: timeTo cannot be in the future
  const records = rcAnalyticsRecords_(token, rc, rcAnalyticsBody_(fromIso, toIsoFixed, null, true));
  const parsed = records.map(rcParseAnalyticsRecord_);

  // An empty response must never wipe the table to 0s — treat as failure.
  if (!parsed.length) {
    throw 'Analytics API returned an empty response (no user records)';
  }

  // --- if call COUNTS came back but TALK TIME did not, retry through the
  //     legacy aggregate endpoint before giving up -------------------------
  let handleNote = '';
  const anyCalls = parsed.some(function (p) { return (p.inbound + p.outbound) > 0; });
  let anyHandle = parsed.some(function (p) { return p.handleSec > 0; });
  if (anyCalls && !anyHandle) {
    let rescued = false;
    try {
      const legacy = rcAnalyticsRecords_(token, rc, rcLegacyAnalyticsBody_(fromIso, toIsoFixed),
        '/analytics/phone/performance/v1/accounts/~/calls/aggregate').map(rcParseAnalyticsRecord_);
      const lById = {}, lByName = {};
      legacy.forEach(function (p) {
        if (p.id) lById[p.id] = p;
        if (p.name) lByName[normalizeName_(p.name)] = p;
      });
      parsed.forEach(function (p) {
        const m = (p.id && lById[p.id]) || lByName[normalizeName_(p.name)];
        if (m && m.handleSec > 0) {
          p.handleSec = m.handleSec;
          if (m.handleSecOut) p.handleSecOut = m.handleSecOut;
        }
      });
      rescued = parsed.some(function (p) { return p.handleSec > 0; });
    } catch (e2) { /* legacy endpoint unavailable — dump will reveal why */ }
    if (!rescued) {
      handleNote = 'Handle Time came back 0 from RingCentral for every agent. ' +
        'Run dumpAnalyticsResponse (toolbox) and send the output to your assistant so talk time can be wired in.';
    }
  }

  // --- Social Media Line Answered ------------------------------------------
  // SOURCE (v2.12.6, confirmed against the user's full Queue Reporting
  // screenshot): the Social Media Lead queue's OWN call log. A call counts
  // for the ONE member who answered it (leg result "Accepted") — verified
  // row-for-row: Mark 1 (8:27), Daisy 1 (27s), all other agents 0. The
  // missed Sep 14 call belongs to Carol Fields (not a doc agent) by
  // RingCentral's own rule, which is still being pinned — missed calls are
  // NOT attributed to anyone for now (they would not change a doc number
  // today). testSocialQueue prints every leg of every call to finish this.
  let socialMap = null;             // null = leave the doc cells untouched
  let socialNote = '';
  let socialRawFirst = null;
  let socialParsed = '';
  let socialHow = '';
  const socialNum = normalizePhone_(rc.SOCIAL_MEDIA_NUMBER);
  try {
    const q = rcFindSocialQueue_(token, rc);
    if (q && q.id) {
      const sq = rcSocialQueueAnswered_(token, rc, q, fromIso, toIsoFixed);
      socialMap = sq.map;
      socialHow = 'calls answered from the "' + q.name + '" queue — ' + sq.answered + ' of ' +
        sq.calls + ' call(s) this month (per Queue Reporting)';
      socialRawFirst = sq.rawFirst;
      socialParsed = sq.parsed;
    } else {
      socialNote = 'No call queue with "social" in its name was found' +
        (q && q.all && q.all.length ? ' (queues: ' + q.all.join(', ').substring(0, 400) + ')' : ' (no call queues found)') + '.';
    }
  } catch (e) {
    socialNote = 'Social Media queue counts unavailable (' + e + ').';
    socialMap = null;
  }

  // --- match records to agents: ID first, then name ---
  const byId = {}, byName = {};
  parsed.forEach(function (p) {
    if (p.id) byId[p.id] = p;
    if (p.name) byName[normalizeName_(p.name)] = p;
  });

  const byAgent = {}, noRecord = [];
  agents.forEach(function (a) {
    const p = (a.rcExtension && byId[String(a.rcExtension)]) || byName[normalizeName_(a.name)] || null;
    if (!p) {
      byAgent[a.name] = { outbound: 0, inbound: 0, answered: 0, handleSec: 0, handleSecOut: 0, social: 0 };
      noRecord.push(a.name);
      return;
    }
    let social = null;              // null = leave the doc cell untouched
    if (socialMap) {
      social = (p.id && socialMap[p.id] !== undefined ? socialMap[p.id] : 0) ||
               (socialMap['name:' + normalizeName_(p.name)] !== undefined ? socialMap['name:' + normalizeName_(p.name)] : 0);
    }
    byAgent[a.name] = {
      outbound: p.outbound, inbound: p.inbound, answered: p.answered,
      handleSec: p.handleSec, handleSecOut: p.handleSecOut, social: social
    };
  });
  // None of the API's user records matched your agents — do not zero the table.
  if (noRecord.length === agents.length && agents.length > 0) {
    throw 'Analytics API returned ' + parsed.length + ' user record(s) but NONE matched your agents ' +
      'by RingCentral ID or name — not overwriting the table. RAW RECORD 1: ' +
      String(JSON.stringify(records[0])).substring(0, 1800);
  }
  // Everything matched but every value is 0 — almost certainly a bad response;
  // do not zero the table.
  const allZero = agents.every(function (a) {
    const s = byAgent[a.name];
    return s && (s.outbound + s.inbound + s.handleSec) === 0;
  });
  if (agents.length && allZero) {
    throw 'Analytics API matched your agents but every value came back 0 — not overwriting the table. ' +
      'RAW RECORD 1: ' + String(JSON.stringify(records[0])).substring(0, 1800);
  }

  // --- diagnostics: when something is broken, carry the raw data out so the
  //     morning email can include it (forward to assistant = instant fix) ---
  let debug = '';
  if (handleNote) {
    debug = 'RAW RECORD 1: ' + String(JSON.stringify(records[0])).substring(0, 2000);
  }
  const socialWorked = socialMap && agents.some(function (a) {
    return byAgent[a.name] && (byAgent[a.name].social || 0) > 0;
  });
  if (socialMap && !socialWorked) {
    let cnInfo = '';
    try {
      const cnRecs = rcAnalyticsRecords_(token, rc,
        rcAnalyticsBody_(fromIso, toIsoFixed, null, false, 'CompanyNumbers'));
      cnInfo = cnRecs.map(function (r) {
        const p = rcParseAnalyticsRecord_(r);
        return (p.name || p.ext || p.id || '?') + '=' + p.totalCalls +
          ' (' + p.inbound + 'in/' + p.outbound + 'out)';
      }).join(', ').substring(0, 1200);
    } catch (e3) { cnInfo = 'CompanyNumbers request failed: ' + e3; }
    debug += (debug ? ' || ' : '') + 'SOCIAL LINE (' + socialNum + '): ' +
      (socialRawFirst ? socialRawFirst.substring(0, 1200) : 'request returned NO user records') +
      ' || SOCIAL PER USER: ' + (socialParsed || 'none') +
      ' || COMPANY NUMBERS (calls per number): ' + cnInfo;
  }
  if (debug) {
    debug += ' || PARSED USERS: ' + parsed.map(function (p) {
      return p.name + ' ' + p.totalCalls + 'calls/' + p.handleSec + 's';
    }).join('; ').substring(0, 1200);
  }

  // One compact line so the handle-time / inbound definitions can be
  // verified against the Analytics Performance Report.
  let check = '';
  for (let i = 0; i < agents.length; i++) {
    const p0 = (agents[i].rcExtension && byId[String(agents[i].rcExtension)]) ||
               byName[normalizeName_(agents[i].name)];
    if (p0 && (p0.inbound + p0.outbound) > 0) {
      check = 'verify vs Analytics report — ' + p0.name + ': handle ' + secondsToHMS_(p0.handleSec) +
        ' (out ' + secondsToHMS_(p0.handleSecOut) + ', liveTalk ' + secondsToHMS_(p0.liveTalkSec) + ')' +
        ' | inbound ' + p0.inbound + ' (internal ' + p0.originInternal + ' / external ' + p0.originExternal + ')' +
        ' | answered ' + p0.answered;
      break;
    }
  }
  return { byAgent: byAgent, noRecord: noRecord, socialNote: socialNote,
           handleNote: handleNote, debug: debug, check: check, socialHow: socialHow };
}

/*------------------------------------------------------------------------------
  Fallback: per-agent call-log API (older method — used only while the
  "Analytics" scope is missing, or if the Analytics API is unavailable).
------------------------------------------------------------------------------*/

function rcStatsForExtension_(token, ext, fromIso, rc, toIso) {
  const stats = { outbound: 0, inbound: 0, handleSec: 0, social: 0, daily: {} };
  const socialNum = normalizePhone_(rc.SOCIAL_MEDIA_NUMBER);  // "(833) 762-3464" -> "+18337623464"
  ['Inbound', 'Outbound'].forEach(function (dir) {
    let page = 1;
    while (page < 100) {                                  // hard safety cap
      let url = rc.SERVER + '/restapi/v1.0/account/~/extension/' + encodeURIComponent(ext) +
        '/call-log?view=Detailed&direction=' + dir + '&dateFrom=' + fromIso;
      if (toIso) url += '&dateTo=' + toIso;
      url += '&perPage=1000&page=' + page;
      const resp = rcGet_(url, token);
      if (resp.getResponseCode() !== 200) {
        throw 'call-log HTTP ' + resp.getResponseCode() + ' — ' + String(resp.getContentText()).substring(0, 200);
      }
      const body = JSON.parse(resp.getContentText());
      (body.records || []).forEach(function (r) {
        const answered = rcIsAnswered_(r.result);
        const dur = Number(r.duration || r.billDuration || 0);   // seconds
        const bucket = dayBucket_(stats.daily, r.startTime);
        if (answered || !rc.ONLY_COUNT_ANSWERED) {
          stats[dir.toLowerCase()] += 1;
          if (bucket) bucket[dir.toLowerCase()] = (bucket[dir.toLowerCase()] || 0) + 1;
        }
        if (answered) {
          stats.handleSec += dur;
          if (bucket) bucket.sec = (bucket.sec || 0) + dur;
          if (dir === 'Inbound' && socialNum && r.to &&
              normalizePhone_(r.to.phoneNumber) === socialNum) stats.social += 1;
        }
      });
      Utilities.sleep(1200);                              // rate-limit pacing
      if (body.navigation && body.navigation.nextPage) page++;
      else break;
    }
  });
  return stats;
}

// RingCentral spells "answered" a few different ways depending on call type.
function rcIsAnswered_(result) {
  const r = String(result || '').toLowerCase();
  return r === 'answered' || r === 'accepted' || r === 'callaccepted';
}

// "(833) 762-3464" / "833-762-3464" / "+1 833 762 3464" -> "+18337623464"
function normalizePhone_(p) {
  if (!p) return '';
  let d = String(p).replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.length === 10) d = '1' + d;      // assume US number without country code
  if (d.length === 11 && d.charAt(0) === '1') return '+1' + d.substring(1);
  return '+' + d;
}

// Buckets a call into its Eastern-Time calendar day, for trend charts.
function dayBucket_(daily, startTimeIso) {
  if (!startTimeIso) return null;
  const key = Utilities.formatDate(new Date(startTimeIso), TZ, 'yyyy-MM-dd');
  if (!daily[key]) daily[key] = { in: 0, out: 0, sec: 0 };
  return daily[key];
}

/*------------------------------------------------------------------------------
  First Load Factored — simple two-column read from a Google Sheet
------------------------------------------------------------------------------*/

function fetchFirstLoadSheet_(data, summary, fromYmd, toYmd) {
  const CONFIG = getCfg_();
  const cfg = CONFIG.FIRST_LOAD_SHEET;
  if (!cfg.SPREADSHEET_ID) {
    summary.problems.push('First Load sheet is ENABLED but SPREADSHEET_ID is missing — skipped.');
    return;
  }
  try {
    const ss = SpreadsheetApp.openById(cfg.SPREADSHEET_ID);
    let sh = ss.getSheetByName(cfg.TAB_NAME);
    if (!sh) {
      sh = ss.getSheets()[0];
      if (!sh) throw 'spreadsheet has no tabs';
      summary.problems.push('First Load: tab "' + cfg.TAB_NAME + '" not found — used the first tab "' +
        sh.getSheetName() + '" instead. Fix the tab name in Settings if that is wrong.');
    }
    const values = sh.getDataRange().getValues();
    if (!values.length) throw 'the sheet is empty';

    // ---- find the header row + the "First Load Factored" date column ------
    let headerRow = -1, flCol = -1;
    for (let r = 0; r < Math.min(3, values.length); r++) {
      for (let c = 0; c < values[r].length; c++) {
        if (/first\s*load/i.test(String(values[r][c] || ''))) { headerRow = r; flCol = c; break; }
      }
      if (flCol >= 0) break;
    }

    // ---- find the agent column: the one containing the most agent names ---
    // v2.23: nicknames (NAME_ALIASES) and former agents count as hits too.
    const aliases = flAliasMap_(cfg.NAME_ALIASES, data);
    const former = formerAgentSet_(CONFIG);
    let agentCol = -1, agentColHits = 0;
    for (let c = 0; c < values[0].length; c++) {
      if (c === flCol) continue;                     // the date column is not the agent column
      let hits = 0;
      for (let r = headerRow + 1; r < values.length; r++) {
        const cell = values[r][c];
        if (cell === '' || cell === null) continue;
        if (flResolveAgent_(cell, data, aliases, former)) hits++;
      }
      if (hits > agentColHits) { agentColHits = hits; agentCol = c; }
    }

    if (flCol < 0 || agentCol < 0 || agentColHits === 0) {
      let preview = '';
      for (let r = 0; r < Math.min(values.length, 8); r++) {
        preview += ' | r' + (r + 1) + ': ' +
          values[r].slice(0, 8).map(function (v) { return v === '' ? '·' : String(v); }).join(' ~ ');
      }
      summary.problems.push('First Load: could not find the agent names in any column (date column found: ' +
        (flCol >= 0 ? 'YES' : 'NO') + '). Run dumpFirstLoadSheet (toolbox) and send the output to your assistant. Preview:' +
        preview.substring(0, 500));
      return;
    }

    // ---- count each agent's First Loads factored inside the date window ---
    const from = fromYmd || Utilities.formatDate(new Date(), TZ, 'yyyy-MM') + '-01';
    const to = toYmd || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    for (const name in data) data[name].firstLoad = 0;
    let counted = 0, rowsWithAgent = 0;
    const formerHits = {};        // v2.23: rows of agents who left (not counted)
    const unknownHits = {};       // v2.23: rows whose agent matches nobody (dated in the window)
    const badDates = [];          // v2.23: matched rows whose date cell is not a date
    const aliasHits = {};         // v2.23: nickname -> agent, for the audit line
    for (let r = headerRow + 1; r < values.length; r++) {
      const cell = values[r][agentCol];
      if (cell === '' || cell === null || cell === undefined) continue;
      const hit = flResolveAgent_(cell, data, aliases, former);
      const dateCell = values[r][flCol];
      const key = flDateKey_(dateCell);
      const inWindow = key && key >= from && key <= to;
      if (!hit) {
        if (inWindow) {
          const label = String(cell).replace(/\s+/g, ' ').trim();
          unknownHits[label] = (unknownHits[label] || 0) + 1;
        }
        continue;
      }
      if (hit.former) {
        if (inWindow) formerHits[hit.name] = (formerHits[hit.name] || 0) + 1;
        continue;
      }
      rowsWithAgent++;                              // one row belongs to one agent
      if (hit.alias) aliasHits[hit.alias] = hit.name;
      if (inWindow) { data[hit.name].firstLoad++; counted++; }
      else if (!key && flDateUnreadable_(dateCell)) {
        badDates.push(hit.name.split(' ')[0] + ' "' + String(dateCell).replace(/\s+/g, ' ').trim().substring(0, 40) + '"');
      }
    }
    const flParts = [];
    for (const name in data) {
      if (data[name].firstLoad) flParts.push(name.split(' ')[0] + ' ' + data[name].firstLoad);
    }
    const aliasNote = Object.keys(aliasHits).map(function (a) { return '"' + a + '" = ' + aliasHits[a]; });
    summary.lines.push('First Load Factored: ' + counted + ' first load(s) factored ' + from + ' to ' + to +
      (flParts.length ? ' — ' + flParts.join(', ') : ' — no agents matched any rows') +
      ' (agent column: "' + String(values[headerRow][agentCol] || colIndexToLetter_(agentCol)) +
      '", date column: "' + String(values[headerRow][flCol] || 'First Load') + '", ' +
      rowsWithAgent + ' client rows have an agent' +
      (aliasNote.length ? '; nicknames read: ' + aliasNote.join(', ') : '') + ').');
    const formerNames = Object.keys(formerHits);
    if (formerNames.length) {
      summary.lines.push('First Load: ' + formerNames.map(function (n) { return n + ' x' + formerHits[n]; }).join(', ') +
        ' (former agent) — not counted.');
    }
    const unknownNames = Object.keys(unknownHits);
    if (unknownNames.length) {
      let total = 0;
      unknownNames.forEach(function (n) { total += unknownHits[n]; });
      summary.problems.push('First Load: ' + total + ' first load(s) in ' + from + ' to ' + to +
        ' have an agent name that matches none of your agents: ' +
        unknownNames.map(function (n) { return '"' + n + '" x' + unknownHits[n]; }).join(', ') +
        ' — use the agent\u2019s name as in Settings (e.g. "Matthew" or "Matthew Rademaker"), or add a nickname under' +
        ' Settings -> First Load Factored -> Name aliases (e.g. Matt = Matthew Rademaker).');
    }
    // v2.24: an info line, not a NEEDS ATTENTION item — such a row can never
    // change a count, and it is often not a date at all ("$795 ETF").
    if (badDates.length) {
      summary.lines.push('First Load: skipped ' + badDates.length + ' row(s) whose date cell is not a date — ' +
        badDates.join(', ') + ' (type a date there, e.g. ' + Utilities.formatDate(new Date(), TZ, 'M/d/yyyy') +
        ', if it should count).');
    }
  } catch (e) {
    summary.problems.push('First Load sheet failed: ' + e);
  }
}

// Does this sheet cell belong to this agent? "Daisy", "Daisy May" and
// "Daisy May (Team Lead)" all match agent "Daisy May".
// v2.23: `aliases` (normalized nickname -> agent name, see flAliasMap_) lets
// "Matt" / "Matt R" / "Matt (TL)" match "Matthew Rademaker".
function flMatchesAgent_(cell, agentName, aliases) {
  const c = normalizeName_(String(cell || ''));
  if (!c) return false;
  const a = normalizeName_(agentName);
  if (c === a) return true;
  if (c.indexOf(a + ' ') === 0) return true;        // cell: "Daisy May (TL)"
  if (a.indexOf(c + ' ') === 0) return true;        // cell: "Daisy"
  return !!flAliasFor_(c, aliases, a);
}

// v2.23: NAME_ALIASES ({ 'Matt': 'Matthew Rademaker' } or "Matt = Matthew
// Rademaker, Mo = Mohammed X") -> { 'matt': 'Matthew Rademaker' } using the
// agent names exactly as they appear in `data` (aliases pointing at nobody
// are dropped; the target itself may be a first name, "Matt = Matthew").
function flAliasMap_(raw, data) {
  const out = {};
  let pairs = [];
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    pairs = Object.keys(raw).map(function (k) { return [k, raw[k]]; });
  } else if (typeof raw === 'string') {
    raw.split(/[,;\n]+/).forEach(function (part) {
      const m = part.split(/=|->|:/);
      if (m.length >= 2) pairs.push([m[0], m.slice(1).join('=')]);
    });
  }
  pairs.forEach(function (pr) {
    const nick = normalizeName_(String(pr[0] || ''));
    const target = String(pr[1] === null || pr[1] === undefined ? '' : pr[1]).replace(/\s+/g, ' ').trim();
    if (!nick || !target) return;
    for (const name in (data || {})) {
      if (flMatchesAgent_(target, name)) { out[nick] = name; return; }
    }
  });
  return out;
}

// v2.23: the agent name a normalized cell maps to through an alias ('' if
// none). With `onlyAgent` set, only an alias pointing at that agent counts.
function flAliasFor_(c, aliases, onlyAgent) {
  if (!aliases) return '';
  for (const nick in aliases) {
    if (c === nick || c.indexOf(nick + ' ') === 0 || c.indexOf(nick + '(') === 0) {
      if (onlyAgent && normalizeName_(aliases[nick]) !== onlyAgent) continue;
      return aliases[nick];
    }
  }
  return '';
}

// v2.23: which agent does a sheet cell belong to?
//   { name }                  -> an active agent (via full name, first name or alias)
//   { name, alias }           -> matched through a nickname
//   { name, former: true }    -> an agent who left (FORMER_AGENTS)
//   null                      -> nobody
function flResolveAgent_(cell, data, aliases, former) {
  const c = normalizeName_(String(cell || ''));
  if (!c) return null;
  for (const name in data) {
    if (flMatchesAgent_(cell, name, aliases)) {
      const a = normalizeName_(name);
      const viaAlias = !(c === a || c.indexOf(a + ' ') === 0 || a.indexOf(c + ' ') === 0);
      return viaAlias ? { name: name, alias: c.split(' ')[0] } : { name: name };
    }
  }
  for (const k in (former || {})) {
    if (c === k || c.indexOf(k + ' ') === 0 || c.indexOf(k + '(') === 0 || k.indexOf(c + ' ') === 0) {
      return { name: k.replace(/\b\w/g, function (ch) { return ch.toUpperCase(); }), former: true };
    }
  }
  return null;
}

// A sheet cell -> 'yyyy-MM-dd' (empty string when it is not a date)
function flDateKey_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  if (!s || /^(n\/?a|no|none|-|tbd)$/i.test(s)) return '';
  let d = new Date(s);
  if (isNaN(d.getTime())) {
    // v2.23: a date typed inside text ("9/30 $795 ETF", "paid 10/2/26")
    const m = s.match(/(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?/);
    if (!m) return '';
    let y = m[3] ? Number(m[3]) : Number(Utilities.formatDate(new Date(), TZ, 'yyyy'));
    if (y < 100) y += 2000;
    d = new Date(y, Number(m[1]) - 1, Number(m[2]));
    if (isNaN(d.getTime()) || d.getMonth() !== Number(m[1]) - 1) return '';
  }
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}

// v2.23: the cell holds something, but not a date we can read
function flDateUnreadable_(v) {
  if (v instanceof Date) return isNaN(v.getTime());
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (!s || /^(n\/?a|no|none|-|tbd)$/i.test(s)) return false;
  return !flDateKey_(v);
}

// 0-based column index -> letter (A, B, ... AA)
function colIndexToLetter_(i) {
  let s = '';
  i = i + 1;
  while (i > 0) {
    const m = (i - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    i = Math.floor((i - 1) / 26);
  }
  return s;
}

/*------------------------------------------------------------------------------
  Momentum, mode 'sheet' — header row names the columns, agent column first
------------------------------------------------------------------------------*/

function fetchMomentumSheet_(data, summary) {
  const CONFIG = getCfg_();
  const cfg = CONFIG.MOMENTUM.SHEET;
  if (!cfg.SPREADSHEET_ID) {
    summary.problems.push('Momentum MODE "sheet" needs MOMENTUM.SHEET.SPREADSHEET_ID — skipped.');
    return;
  }
  try {
    const sh = SpreadsheetApp.openById(cfg.SPREADSHEET_ID).getSheetByName(cfg.TAB_NAME);
    if (!sh) throw 'tab "' + cfg.TAB_NAME + '" not found';
    const values = sh.getDataRange().getValues();

    let hdr = -1;                                         // find header row
    for (let r = 0; r < Math.min(values.length, 10); r++) {
      for (let c = 0; c < values[r].length; c++) {
        if (/agent/i.test(String(values[r][c]))) { hdr = r; break; }
      }
      if (hdr > -1) break;
    }
    if (hdr === -1) throw 'no header row found (need a cell containing "Agent")';

    const aCol = colLetterToIndex_(cfg.AGENT_COLUMN);
    const colFields = {};
    values[hdr].forEach(function (h, c) {
      for (let i = 0; i < SHEET_FIELD_MATCHERS.length; i++) {
        if (SHEET_FIELD_MATCHERS[i].test.test(String(h))) { colFields[c] = SHEET_FIELD_MATCHERS[i].field; break; }
      }
    });

    let updates = 0;
    for (let rr = hdr + 1; rr < values.length; rr++) {
      const agent = normalizeName_(values[rr][aCol] || '');
      if (!agent) continue;
      for (const name in data) {
        if (normalizeName_(name) !== agent) continue;
        for (const c in colFields) { data[name].cols[colFields[c]] = values[rr][c]; updates++; }
      }
    }
    summary.lines.push('Momentum (from Sheet): ' + updates + ' value(s) read.');
  } catch (e) {
    summary.problems.push('Momentum sheet failed: ' + e);
  }
}

/*------------------------------------------------------------------------------
  Momentum, mode 'api' — GoHighLevel API (opportunities grouped by stage).
  Needs API_TOKEN + PIPELINE_MAP (Settings -> Momentum). ghlUserId per agent
  and/or the team list are used for attribution. If anything is missing it
  safely skips and reports — never writes guessed numbers.
------------------------------------------------------------------------------*/

/* One Apps Script execution = one cache. The meeting run AND the page-2 bonus
   pass call the same collectors; this cache (30-minute freshness) makes the
   second pass free: pipelines, team list, quote-Documents index and contact
   records are fetched once per run, not once per pass. */
var GHL_RUN_CACHE = null;

function ghlRunCache_() {
  const now = Date.now();
  if (!GHL_RUN_CACHE || !GHL_RUN_CACHE.ts ||
      (now - GHL_RUN_CACHE.ts) > 30 * 60 * 1000) {
    GHL_RUN_CACHE = {
      ts: now, locationId: undefined, pipelines: {}, users: {},
      docIndex: {}, contacts: {}
    };
  }
  return GHL_RUN_CACHE;
}

// Pipelines (+ their stages) for one location — cached for the whole run.
function ghlGetPipelines_(m, locationId) {
  const cache = ghlRunCache_();
  if (cache.pipelines[locationId]) return cache.pipelines[locationId];
  const pResp = ghlGet_(m, '/opportunities/pipelines', 'v3', { locationId: locationId });
  if (pResp.getResponseCode() !== 200) {
    throw 'pipelines HTTP ' + pResp.getResponseCode() + ' — ' + ghlErrText_(pResp);
  }
  const pipelines = JSON.parse(pResp.getContentText()).pipelines || [];
  cache.pipelines[locationId] = pipelines;
  return pipelines;
}

/* Fetches EVERY opportunity of one pipeline — optionally one stage and one
   status — with real pagination. Added in v2.15 after "pagination limit
   reached" froze the Insurance Quote Needed columns:
     - server-side filters first (pipelineStageId + status are documented v3
       params), so a 1000+ record pipeline is no longer downloaded whole;
     - if the stage filter is rejected (HTTP error) or ignored (records from
       other stages come back), it retries the whole pipeline and the caller
       keeps filtering client-side — the v2.14 behaviour, never worse;
     - pages are de-duplicated by opportunity id, so a broken "page" param
       (the same page forever) can no longer masquerade as ten full pages;
     - meta.total, when the API sends it, is followed exactly.
   Returns { opps, complete, note } — note is set when something was off. */
function ghlFetchOpportunitiesAll_(m, locationId, pipeline, opts) {
  opts = opts || {};
  const limit = 100;
  const maxPages = Number(opts.maxPages || 50);
  const stageId = String(opts.stageId || '');
  const status = String(opts.status || '');
  let useStage = !!stageId;
  let lastNote = '';
  let lastNotice = '';
  for (let round = 0; round < 2; round++) {
    const byId = {};
    const opps = [];
    let total = null;
    let complete = false;
    let errCode = 0;
    let errText = '';
    let filterIgnored = false;
    for (let page = 1; page <= maxPages; page++) {
      const params = { locationId: locationId, pipelineId: pipeline.id,
                       limit: limit, page: page };
      if (useStage) params.pipelineStageId = stageId;
      params.status = status || 'all';     // explicit, like the old fetch
      let resp;
      try {
        resp = ghlGet_(m, '/opportunities/search', 'v3', params);
      } catch (e) {
        return { opps: [], complete: false, note: 'request error — ' + e };
      }
      if (resp.getResponseCode() !== 200) {
        errCode = resp.getResponseCode();
        errText = ghlErrText_(resp);
        break;
      }
      let body;
      try { body = JSON.parse(resp.getContentText()); } catch (eJ) { errText = 'invalid JSON response'; break; }
      const list = body.opportunities;
      if (!Array.isArray(list)) { errText = 'no opportunities array in response'; break; }
      let fresh = 0;
      list.forEach(function (o) {
        const id = String(o.id || o._id || '');
        if (id && !byId[id]) { byId[id] = true; opps.push(o); fresh++; }
      });
      if (body.meta && Number(body.meta.total) > 0) total = Number(body.meta.total);
      // Was the stage filter honored? Records from other stages mean "no".
      if (useStage && list.length) {
        const wrongStage = list.some(function (o) {
          const sid = String(o.pipelineStageId || o.pipeline_stage_id || '');
          return sid && sid !== stageId;
        });
        if (wrongStage) { filterIgnored = true; break; }
      }
      if (list.length < limit) { complete = true; break; }
      if (fresh === 0) {
        // The page param is stuck (same records again) — everything we can
        // read has been read. Complete only when the total confirms it.
        complete = (total === null || opps.length >= total);
        if (!complete) lastNote = 'pagination stopped returning new records after ' + opps.length + ' of ' + total;
        break;
      }
      if (total !== null && opps.length >= total) { complete = true; break; }
      Utilities.sleep(400);
    }
    if (filterIgnored && useStage) {
      lastNotice = 'stage filter ignored by the API — fetched the whole pipeline instead';
      useStage = false;
      continue;                        // retry pipeline-wide, filter client-side
    }
    if (errCode && useStage) {
      lastNotice = 'stage filter rejected (HTTP ' + errCode + ') — fetching the whole pipeline instead';
      useStage = false;
      continue;                        // maybe the param, not the request, is bad
    }
    if (errCode) {
      return { opps: opps, complete: false,
               note: 'opportunities HTTP ' + errCode + ' — ' + errText };
    }
    if (!complete && !lastNote) {
      lastNote = 'pagination limit reached at ' + maxPages + ' page(s) / ' + opps.length + ' record(s)' +
        (total !== null ? ' of ' + total : '');
    }
    return { opps: opps, complete: complete,
             note: complete ? '' : lastNote, notice: lastNotice };
  }
  return { opps: [], complete: false, note: 'unreachable' };
}

/* Per-pass failure-code deltas: {x403: 2} minus the pass-start snapshot,
   keeping only codes that occurred THIS pass (the bonus pass reports its
   own failures, not the main pass' cumulative tally). */
function ghlFailCodeDeltas_(current, start) {
  const deltas = {};
  Object.keys(current || {}).forEach(function (k) {
    const d = Number(current[k]) - Number((start || {})[k] || 0);
    if (d > 0) deltas[k] = d;
  });
  return deltas;
}

function fetchMomentumApi_(fromIso, toIso, data, summary, forceWindow) {
  const CONFIG = getCfg_();
  const m = CONFIG.MOMENTUM;
  if (!m.API_TOKEN) { summary.problems.push('Momentum MODE "api" needs API_TOKEN — skipped.'); return; }
  const map = m.PIPELINE_MAP || {};
  if (!Object.keys(map).length) {
    summary.problems.push('Momentum API: no pipeline mapping configured (Settings -> Momentum).');
    return;
  }
  try {
    // ---- location id (setting wins; otherwise auto-detected) ----
    const locationId = ghlResolveLocationId_(m);
    if (!locationId) {
      summary.problems.push('Momentum: Location ID missing. Run listMomentumStages (toolbox) once — it ' +
        'auto-detects the ID — or paste it into Settings -> Momentum.');
      return;
    }

    // ---- pipelines + stages (names -> ids, forgiving matching) ----
    const pipelines = ghlGetPipelines_(m, locationId);
    const pipeByKey = {};
    pipelines.forEach(function (p) { pipeByKey[ghlNorm_(p.name)] = p; });

    // ---- fetch opportunities for every pipeline/stage/status combo we need.
    //      v2.15: the search is filtered SERVER-SIDE by stage (+status) — the
    //      documented v3 params — so a 1000+ record pipeline is no longer
    //      downloaded whole, and pagination runs until the stage is complete.
    //      If the server-side filter is rejected or ignored, the whole
    //      pipeline is fetched and the stage filter stays client-side.
    const oppsByPipeline = {};   // pipeline name -> { pipeline, stages, opps }
    const oppsByKey = {};        // "pipeline|stage|status" -> { opps, complete }
    const neededPipes = {};
    Object.keys(map).forEach(function (col) {
      if (map[col] && map[col].pipeline) neededPipes[map[col].pipeline] = true;
    });
    Object.keys(neededPipes).forEach(function (pn) {
      const p = pipeByKey[ghlNorm_(pn)];
      if (!p) {
        summary.problems.push('Momentum: pipeline "' + pn + '" was not found. Pipelines in the CRM: ' +
          pipelines.map(function (x) { return x.name; }).join(', '));
        return;
      }
      const stageIds = {};
      (p.stages || []).forEach(function (s) { stageIds[ghlNorm_(s.name)] = s.id; });

      // which stage/status combos does the mapping need from this pipeline?
      // v2.19: a column may map to a LIST of stages — one combo per stage,
      // de-duplicated across columns (v2.25: Signed Factoring App maps to
      // the single stage "Signed Decipher App & Contracts").
      const combos = {};
      Object.keys(map).forEach(function (col) {
        const cfg = map[col] || {};
        if (ghlNorm_(cfg.pipeline || '') !== ghlNorm_(pn)) return;
        ghlMappingStages_(cfg).forEach(function (st) {
          const stageKey = ghlNorm_(st || '');
          const statusKey = String(cfg.status || '').toLowerCase();
          if (!combos[stageKey + '/' + statusKey]) {
            combos[stageKey + '/' + statusKey] = { stage: st || '', status: statusKey };
          }
        });
      });

      const unionById = {};
      const union = [];
      const fuzzyStages = {};               // v2.21: report each fuzzy match once
      Object.keys(combos).forEach(function (ck) {
        const cb = combos[ck];
        // v2.21: forgiving stage resolution ("Dead" -> "Dead or Lost")
        const stageRes = cb.stage ? ghlResolveStageName_(p.stages, cb.stage)
                                  : { id: '', fuzzy: false, actual: '', ambiguous: '' };
        if (cb.stage && stageRes.fuzzy && !fuzzyStages[ghlNorm_(cb.stage)]) {
          fuzzyStages[ghlNorm_(cb.stage)] = true;
          summary.lines.push('Momentum: stage "' + cb.stage + '" matched the CRM stage "' +
            stageRes.actual + '" in "' + p.name + '" — update Settings -> Momentum to the exact name if a different stage was meant.');
        }
        const stageId = cb.stage ? stageRes.id : '';
        // '!lost' is a client-side rule (any status except lost) — the API
        // only accepts a single concrete status, so fetch the whole stage.
        const res = ghlFetchOpportunitiesAll_(m, locationId, p,
          { stageId: stageId, status: cb.status === '!lost' ? '' : cb.status,
            maxPages: m.STAGE_FETCH_MAX_PAGES });
        const comboLabel = ' (' + p.name + (cb.stage ? ' / ' + cb.stage : '') +
          (cb.status === '!lost' ? ' / not lost' : (cb.status ? ' / ' + cb.status : '')) + ').';
        if (res.notice) summary.lines.push('Momentum: ' + res.notice + comboLabel);
        if (res.note) summary.problems.push('Momentum: ' + res.note + comboLabel);
        oppsByKey[ghlNorm_(pn) + '|' + ghlNorm_(cb.stage) + '|' + cb.status] =
          { opps: res.opps, complete: res.complete };
        res.opps.forEach(function (o) {
          const id = String(o.id || o._id || '');
          if (id && !unionById[id]) { unionById[id] = true; union.push(o); }
        });
      });
      oppsByPipeline[pn] = { pipeline: p, stages: stageIds, opps: union };
    });

    // ---- users: assignedTo id -> name (list sources, then per-owner) ----
    const seenIds = {};
    Object.keys(oppsByPipeline).forEach(function (pn) {
      (oppsByPipeline[pn].opps || []).forEach(function (o) {
        const uid = o.assignedTo || o.assigned_to || '';
        if (uid) seenIds[uid] = true;
      });
    });
    const usersRes = ghlGetUsers_(m, Object.keys(seenIds), locationId);
    const users = usersRes.users;
    if (usersRes.err) {
      summary.problems.push('Momentum: could not read the team list from the CRM (' +
        usersRes.err.substring(0, 120) + '). Attribution may be incomplete — check the skipped-owner list.');
    } else if (usersRes.how) {
      summary.lines.push('Momentum: team list read via ' + usersRes.how + '.');
    }

    // ---- v2.22: who can an owner be? ---------------------------------------
    // (a) agents who LEFT (Settings -> Former agents): their deals are not
    //     anyone's number — skipped and reported as "former agent".
    // (b) an owner id that cannot be read at all is NOT a doc agent when every
    //     agent in this report is otherwise accounted for (a Momentum user id
    //     in Settings, or found by name in the team list) — typically the
    //     deleted login of someone who left. Such deals are skipped + listed
    //     instead of freezing the whole column ("cells preserved — may be
    //     stale"), which would keep the previous meeting's numbers.
    const formerSet = formerAgentSet_(CONFIG);
    const teamNameSet = {};
    Object.keys(users || {}).forEach(function (id) { teamNameSet[normalizeName_(users[id])] = true; });
    const reportedNames = Object.keys(data);
    const everyAgentAccounted = reportedNames.length > 0 && reportedNames.every(function (nm) {
      if (teamNameSet[normalizeName_(nm)]) return true;
      return (CONFIG.AGENTS || []).some(function (a) {
        return normalizeName_(a.name) === normalizeName_(nm) && !!a.ghlUserId;
      });
    });
    const retryAtStart = Object.assign({ retried: 0, gaveUp: 0 }, ghlRunCache_().retry || {});

    // Documents & Contracts are stored at the location level rather than
    // inside the opportunity search response. Read them once and associate
    // quote-named documents with their contact IDs/names below. This is a
    // best-effort source; custom-field uploads remain the primary source.
    const quoteDocIndex = Object.keys(map).indexOf('Lead/Ins Quotes') > -1
      ? ghlGetQuoteDocumentIndex_(m, locationId, summary)
      : { byId: {}, byEmail: {}, byName: {} };

    // ---- apply the mapping ----
    const monthStartIso = fromIso || null;
    const counts = {};
    const validColumns = {};
    let unattributed = 0, anyQuoteInfo = false, noQuoteSkipped = 0, quoteLookupErrors = 0;
    let quoteDocumentLeads = 0, quoteDocumentCount = 0, contactDocumentsRead = 0;
    const leadAudit = {};                         // v2.22: agent -> ['Lead name 3 [source]', ...]
    const windowSkipped = {};                     // v2.18/19: leads not touched in the window, per column
    let skippedUnassigned = 0;
    const skippedNonAgent = {};
    // Shared contact cache (run-level): the bonus pass reuses every contact
    // record the main pass already read, and the lookup budget is per run.
    const contactCache = ghlRunCache_().contacts;
    // Per-pass snapshot — the bonus pass must report ITS OWN failures, not
    // re-report the main pass' (the shared counters are cumulative).
    const statsAtStart = contactCache.__stats
      ? { fails: contactCache.__stats.fails, skips: contactCache.__stats.skips,
          convFails: contactCache.__stats.convFails, convSkips: contactCache.__stats.convSkips,
          convThreads: contactCache.__stats.convThreads,
          convShapeNote: contactCache.__stats.convShapeNote,
          mediaFails: contactCache.__stats.mediaFails, mediaSkips: contactCache.__stats.mediaSkips,
          mediaContacts: contactCache.__stats.mediaContacts,
          mediaShapeNote: contactCache.__stats.mediaShapeNote,
          mediaPages: contactCache.__stats.mediaPages,
          mediaIndexed: contactCache.__stats.mediaIndexed,
          mediaContactFiles: contactCache.__stats.mediaContactFiles,
          mediaCapped: contactCache.__stats.mediaCapped,
          failCodes: Object.assign({}, contactCache.__stats.failCodes),
          convFailCodes: Object.assign({}, contactCache.__stats.convFailCodes),
          mediaFailCodes: Object.assign({}, contactCache.__stats.mediaFailCodes) }
      : { fails: 0, skips: 0, convFails: 0, convSkips: 0, convThreads: 0, convShapeNote: '',
          mediaFails: 0, mediaSkips: 0, mediaContacts: 0, mediaShapeNote: '',
          mediaPages: 0, mediaIndexed: 0, mediaContactFiles: 0, mediaCapped: 0,
          failCodes: {}, convFailCodes: {}, mediaFailCodes: {} };
    const unknownIds = {};
    Object.keys(map).forEach(function (col) {
      const cfg = map[col];
      if (!cfg || !cfg.pipeline) return;
      const entry = oppsByPipeline[cfg.pipeline];
      if (!entry) return;
      // v2.19: multi-stage columns. Every mapped stage must resolve to an
      // id; a missing stage is reported and skipped, and the column only
      // freezes when NO stage resolved (single-stage columns behave exactly
      // as before).
      const stageNames = ghlMappingStages_(cfg);
      const stageIdSet = {};
      let stagesFound = 0;
      stageNames.forEach(function (sn) {
        if (!sn) { stagesFound++; return; }        // '' = whole pipeline
        // v2.21: forgiving resolution — exact name first, then a unique
        // prefix ("Dead" -> "Dead or Lost").
        const sr = ghlResolveStageName_(entry.pipeline.stages, sn);
        if (sr.id) { stageIdSet[sr.id] = true; stagesFound++; return; }
        summary.problems.push('Momentum: stage "' + sn + '" was not found in pipeline "' + cfg.pipeline +
          '" for ' + col + '.' +
          (sr.ambiguous
            ? ' It matches SEVERAL stages: ' + sr.ambiguous + ' — use the exact name in Settings -> Momentum.'
            : ' Stages there: ' +
              (entry.pipeline.stages || []).map(function (s) { return s.name; }).join(', ')));
      });
      if (!stagesFound) return;                    // nothing usable — column incomplete
      // v2.15: each column reads its own pipeline/stage/status fetch result.
      // v2.19: union of the results for every mapped stage (id-deduplicated
      // — the whole-pipeline fallback can serve several stages at once).
      const statusKey = String(cfg.status || '').toLowerCase();
      const colOpps = [];
      const colSeen = {};
      let colComplete = true;
      stageNames.forEach(function (sn) {
        const combo = oppsByKey[ghlNorm_(cfg.pipeline) + '|' + ghlNorm_(sn || '') + '|' + statusKey];
        if (!combo || !combo.complete) { colComplete = false; return; }
        (combo.opps || []).forEach(function (o) {
          const id = String(o.id || o._id || '');
          if (id) { if (colSeen[id]) return; colSeen[id] = true; }
          colOpps.push(o);
        });
      });
      if (!colComplete) return;   // reported below, once, per column
      validColumns[col] = true;
      colOpps.forEach(function (o) {
        const sid = String(o.pipelineStageId || o.pipeline_stage_id || '');
        if (Object.keys(stageIdSet).length && !stageIdSet[sid]) return;
        const oppStatus = String(o.status || '').toLowerCase();
        if (cfg.status === '!lost') {
          if (oppStatus === 'lost') return;           // v2.17: stage-based, lost excluded
        } else if (cfg.status && oppStatus !== String(cfg.status).toLowerCase()) {
          return;
        }
        if ((cfg.window === 'month' || forceWindow) && monthStartIso && !ghlOppInMonth_(o, monthStartIso, toIso)) return;
        // v2.18: window 'active' = the lead was worked during the window
        // (any date field inside it). Used for Lead/Ins Quotes so the lead
        // population matches the CRM's Follow-up stage reports: leads
        // created earlier but still worked count; stale leads do not.
        if (cfg.window === 'active' && monthStartIso && !ghlOppActiveInMonth_(o, ghlShiftIsoDays_(monthStartIso, -(Number(cfg.graceDays) || 0)), toIso)) {
          windowSkipped[col] = (windowSkipped[col] || 0) + 1;
          return;
        }
        const uid = o.assignedTo || o.assigned_to || '';
        let agentName = agentByGhlId_(uid);
        if (!agentName && users[uid]) {
          for (const name in data) {
            if (normalizeName_(name) === normalizeName_(users[uid])) { agentName = name; break; }
          }
        }
        if (!agentName || !data[agentName]) {
          // v2.15 attribution is precise instead of all-or-nothing:
          //   - no owner set            -> skip the deal (it is nobody's number)
          //   - owner is a KNOWN user who is not a doc agent (admin, ex-staff)
          //     or a configured agent outside this doc -> skip the deal and
          //     list it in the email
          //   - owner could not be read from the CRM at all -> ONLY this
          //     preserves the cells (attribution really is incomplete).
          if (!uid) { skippedUnassigned++; return; }
          if (users[uid] || usersRes.knownMissing[uid] || agentName) {
            let label = users[uid] || agentName || '(deleted user ' + uid + ')';
            if (isFormerAgentName_(formerSet, label)) label += ' (former agent)';   // v2.22
            skippedNonAgent[label] = (skippedNonAgent[label] || 0) + 1;
            return;
          }
          if (everyAgentAccounted) {
            // v2.22: the owner's login cannot be read (deleted — typically
            // someone who left) and every agent in this report is otherwise
            // accounted for, so this deal is nobody's number: skip + list it.
            const gone = '(unreadable owner ' + uid + ')';
            skippedNonAgent[gone] = (skippedNonAgent[gone] || 0) + 1;
            return;
          }
          delete validColumns[col]; // unknown ownership makes this column incomplete
          unattributed++;
          if (uid) unknownIds[uid] = (unknownIds[uid] || 0) + 1;
          return;
        }
        if (!counts[agentName]) counts[agentName] = {};
        const c = counts[agentName];
        if (col === 'Premium Written') {
          c[col] = (c[col] || 0) + (Number(o.monetaryValue || o.monetary_value) || 0);
        } else if (col === 'Lead/Ins Quotes') {
          // A CRM lead is one opportunity. A quote is one document attached
          // to that lead, not one carrier name in the opportunity text. The
          // documents can be stored in a multi-file custom field on either
          // the opportunity or its contact. Read the opportunity first, then
          // the linked Documents & Contracts index, then the contact when
          // neither had files. Keep the carrier-name check as a backwards-
          // compatible fallback for older records without attachments.
          // v2.15: a failed lookup counts as "no quote found" and is
          // reported — it no longer aborts the whole column.
          let quoteResult = null;
          try {
            quoteResult = ghlQuoteDocumentsForOpportunity_(
              o, m.QUOTE_CARRIERS, m, locationId, contactCache, quoteDocIndex);
          } catch (eQ) {
            quoteLookupErrors++;
            quoteResult = { documents: 0, carrierQuotes: 0, contactRead: false };
          }
          if (quoteResult.contactRead) contactDocumentsRead++;
          const q = quoteResult.documents || quoteResult.carrierQuotes || 0;
          if (quoteResult.documents > 0) {
            quoteDocumentLeads++;
            quoteDocumentCount += quoteResult.documents;
            anyQuoteInfo = true;
          } else if (quoteResult.carrierQuotes > 0) {
            anyQuoteInfo = true;
          }
          // v2.18: EVERY lead in the window counts as a lead — one being
          // worked is a lead even when its quote document is not findable.
          // The attached documents are the quote number (0 when none found).
          if (!c[col]) c[col] = { leads: 0, quotes: 0 };
          c[col].leads++;
          c[col].quotes += q;
          if (q === 0) noQuoteSkipped++;
          // v2.22: per-lead audit trail — which lead produced how many quotes,
          // and from which source — so any mismatch against the CRM is one
          // glance in the morning email instead of a guess.
          if (!leadAudit[agentName]) leadAudit[agentName] = [];
          leadAudit[agentName].push(
            String(o.name || (o.contact && o.contact.name) || ('lead ' + (o.id || '?'))).substring(0, 28) +
            ' ' + q + (q > 0 && quoteResult.source ? ' [' + quoteResult.source + ']' : '') +
            (quoteResult.detail ? ' {' + quoteResult.detail + '}' : '') +
            ' (' + ghlOppDatesLabel_(o) + ')');
        } else {
          c[col] = (c[col] || 0) + 1;
        }
      });
    });

    // Publish only complete, resolved columns. Unknown is not zero.
    Object.keys(data).forEach(function (name) {
      if (!data[name].cols) data[name].cols = {};
      Object.keys(validColumns).forEach(function (col) {
        data[name].cols[col] = col === 'Lead/Ins Quotes' ? '0/0' : '0';
      });
    });
    Object.keys(map).forEach(function (col) {
      if (!validColumns[col]) summary.problems.push('Momentum: ' + col + ' incomplete; existing cells preserved (may be stale).');
    });
    // ---- write into the doc data ----
    let filled = 0;
    Object.keys(counts).forEach(function (agentName) {
      if (!data[agentName]) return;
      Object.keys(counts[agentName]).forEach(function (col) {
        if (!validColumns[col]) return;
        const v = counts[agentName][col];
        if (col === 'Lead/Ins Quotes') {
          data[agentName].cols[col] = v.leads + '/' + v.quotes;   // v2.18: leads/quotes, always
        } else if (col === 'Premium Written') {
          // policy sold but the CRM has no premium amount -> "Pending", not 0
          const policies = (counts[agentName]['Policies Bound'] || 0);
          data[agentName].cols[col] = (v === 0 && policies > 0)
            ? 'Pending' : Math.round(v).toLocaleString('en-US');
        } else {
          data[agentName].cols[col] = String(v);
        }
        filled++;
      });
    });
    summary.lines.push('Momentum (API): ' + filled + ' table cell(s) filled for ' +
      Object.keys(counts).length + ' agent(s).');

    // per-column totals — verify against the CRM's own reports every morning
    const colTotals = {};
    let pendCount = 0;
    Object.keys(counts).forEach(function (an) {
      Object.keys(counts[an]).forEach(function (cc) {
        const v = counts[an][cc];
        if (cc === 'Lead/Ins Quotes') {
          if (!colTotals[cc]) colTotals[cc] = { leads: 0, quotes: 0 };
          colTotals[cc].leads += v.leads;
          colTotals[cc].quotes += v.quotes;
        } else {
          colTotals[cc] = (colTotals[cc] || 0) + v;
          if (cc === 'Premium Written' && v === 0 && (counts[an]['Policies Bound'] || 0) > 0) pendCount++;
        }
      });
    });
    const totParts = Object.keys(colTotals).map(function (cc) {
      if (cc === 'Lead/Ins Quotes') {
        return cc + ': ' + colTotals[cc].leads + ' lead(s)/' + colTotals[cc].quotes + ' quote(s)';
      }
      if (cc === 'Premium Written') {
        return cc + ': ' + Math.round(colTotals[cc]).toLocaleString('en-US') +
          (pendCount ? ' (+' + pendCount + ' Pending)' : '');
      }
      return cc + ': ' + colTotals[cc];
    });
    summary.lines.push('Momentum totals: ' + (totParts.join(' | ') || 'nothing counted') + '.');
    if (!forceWindow) {
      const auditParts = Object.keys(leadAudit).map(function (an) {
        const list = leadAudit[an];
        return an + ': ' + list.slice(0, 25).join(', ') +
          (list.length > 25 ? ', +' + (list.length - 25) + ' more' : '');
      });
      if (auditParts.length) {
        summary.lines.push('Lead/Ins Quotes detail (lead, quotes, where found) — ' + auditParts.join(' | '));
      }
    }
    const retryNow = ghlRunCache_().retry || { retried: 0, gaveUp: 0 };
    const retriedThisPass = (retryNow.retried || 0) - retryAtStart.retried;
    const gaveUpThisPass = (retryNow.gaveUp || 0) - retryAtStart.gaveUp;
    if (retriedThisPass > 0) {
      summary.lines.push('Momentum: ' + retriedThisPass + ' request(s) hit a rate limit / server hiccup and were retried automatically.');
    }
    if (gaveUpThisPass > 0) {
      summary.problems.push('Momentum: ' + gaveUpThisPass + ' request(s) still failed after 3 retries (rate limit / ' +
        'server error) — the affected leads may undercount. Re-run in a few minutes.');
    }
    const qStats = contactCache.__stats ||
      { fails: 0, skips: 0, max: 0, failCodes: {}, failSample: '',
        convFails: 0, convSkips: 0, convMax: 0, convFailCodes: {}, convFailSample: '',
        convThreads: 0, convShapeNote: '',
        mediaFails: 0, mediaSkips: 0, mediaMax: 0, mediaFailCodes: {}, mediaFailSample: '',
        mediaContacts: 0, mediaShapeNote: '',
        mediaPages: 0, mediaIndexed: 0, mediaContactFiles: 0, mediaCapped: 0 };
    const failsThisPass = qStats.fails - statsAtStart.fails;
    const skipsThisPass = qStats.skips - statsAtStart.skips;
    const convFailsThisPass = qStats.convFails - statsAtStart.convFails;
    const convSkipsThisPass = qStats.convSkips - statsAtStart.convSkips;
    const convThreadsThisPass = qStats.convThreads - statsAtStart.convThreads;
    const mediaFailsThisPass = qStats.mediaFails - statsAtStart.mediaFails;
    const mediaSkipsThisPass = qStats.mediaSkips - statsAtStart.mediaSkips;
    const mediaContactsThisPass = qStats.mediaContacts - statsAtStart.mediaContacts;
    const mediaPagesThisPass = qStats.mediaPages - statsAtStart.mediaPages;
    if (quoteDocumentLeads || quoteDocumentCount || contactDocumentsRead || convThreadsThisPass ||
        mediaContactsThisPass) {
      const qp = [];
      if (contactDocumentsRead) qp.push(contactDocumentsRead + ' contact record(s) checked');
      if (mediaContactsThisPass) qp.push(mediaContactsThisPass + ' Docs & Files folder(s) scanned');
      if (convThreadsThisPass) qp.push(convThreadsThisPass + ' conversation thread(s) scanned');
      summary.lines.push('Momentum quote documents: ' + quoteDocumentLeads + ' lead(s) / ' +
        quoteDocumentCount + ' attached quote document(s)' +
        (qp.length ? ' (' + qp.join(', ') + ').' : '.'));
    }
    // v2.15: transparent attribution — what was excluded and why.
    const skippedNon = Object.keys(skippedNonAgent).map(function (k) {
      return k + ' ' + skippedNonAgent[k];
    });
    if (skippedUnassigned || skippedNon.length) {
      summary.lines.push('Momentum attribution: ' +
        (skippedNon.length ? skippedNon.join(', ') + '; ' : '') +
        skippedUnassigned + ' unassigned deal(s) excluded (owners are not doc agents).');
    }
    if (failsThisPass > 0 || quoteLookupErrors) {
      // v2.15.3: per-pass code counts — the bonus pass must not re-report
      // the main pass' failures ("x5" for one new failure confused the
      // 092626 run read-out).
      const codeDeltas = ghlFailCodeDeltas_(qStats.failCodes, statsAtStart.failCodes);
      const codes = Object.keys(codeDeltas).map(function (k) {
        return 'HTTP ' + k.substring(1) + ' x' + codeDeltas[k];
      }).join(', ');
      let hint = '';
      if (codeDeltas.x403 || codeDeltas.x401) {
        hint = ' 403/401 = the Private Integration token cannot read contacts. Fix: Momentum -> Settings -> Private Integrations -> edit the QP integration -> select the Contacts / View scope -> Update. If this error persists on the next run, the token predates the scope: click Rotate (or create a new integration with ALL scopes), copy the new token, and paste it into Dashboard -> Settings -> Momentum.';
      } else if (codeDeltas.x404) {
        hint = ' 404 = those contact records no longer exist (deleted leads).';
      } else if (codeDeltas.x429) {
        hint = ' 429 = rate limit — re-running in a few minutes usually fixes it.';
      }
      summary.problems.push('Momentum: ' + failsThisPass + ' contact lookup(s) failed' +
        (codes ? ' (' + codes + ')' : '') +
        (quoteLookupErrors ? ' and ' + quoteLookupErrors + ' quote lookup error(s)' : '') +
        ' — Lead/Ins Quotes may undercount.' + hint +
        (qStats.failSample ? ' First error: ' + String(qStats.failSample).substring(0, 120) : ''));
    }
    if (skipsThisPass > 0) {
      summary.problems.push('Momentum: contact-file check skipped for ' + skipsThisPass +
        ' lead(s) — lookup budget of ' + qStats.max +
        ' reached — Lead/Ins Quotes may undercount.');
    }
    // v2.15.2: conversation-scan failures get the same treatment as contact
    // failures — the HTTP code plus the exact remedy in the morning email.
    if (convFailsThisPass > 0) {
      const convCodeDeltas = ghlFailCodeDeltas_(qStats.convFailCodes, statsAtStart.convFailCodes);
      const convCodes = Object.keys(convCodeDeltas).map(function (k) {
        return 'HTTP ' + k.substring(1) + ' x' + convCodeDeltas[k];
      }).join(', ');
      let convHint = '';
      if (convCodeDeltas.x403 || convCodeDeltas.x401) {
        convHint = ' 403/401 = the Private Integration token cannot read conversations. Fix: Momentum -> Settings -> Private Integrations -> edit the QP integration -> tick Conversations / View AND Conversation Messages / View -> Update. If this error persists on the next run, the token predates the scope: click Rotate (or create a new integration with ALL scopes), copy the new token, and paste it into Dashboard -> Settings -> Momentum.';
      } else if (convCodeDeltas.x429) {
        convHint = ' 429 = rate limit — re-running in a few minutes usually fixes it.';
      }
      summary.problems.push('Momentum: ' + convFailsThisPass + ' conversation lookup(s) failed' +
        (convCodes ? ' (' + convCodes + ')' : '') +
        ' — quotes emailed or texted through the CRM could not be counted.' + convHint +
        (qStats.convFailSample ? ' First error: ' + String(qStats.convFailSample).substring(0, 120) : ''));
    }
    if (convSkipsThisPass > 0) {
      summary.problems.push('Momentum: conversation scan skipped for ' + convSkipsThisPass +
        ' lead(s) — conversation lookup budget of ' + qStats.convMax +
        ' reached — Lead/Ins Quotes may undercount.');
    }
    if (qStats.convShapeNote && qStats.convShapeNote !== statsAtStart.convShapeNote) {
      summary.lines.push('Momentum: the conversations endpoint answered with an unrecognized ' +
        'shape — emailed/texted quote attachments may have been missed. First response: ' +
        String(qStats.convShapeNote).substring(0, 120));
    }
    // v2.20/21: Docs & Files panel failures get the same treatment.
    if (mediaFailsThisPass > 0) {
      const mediaCodeDeltas = ghlFailCodeDeltas_(qStats.mediaFailCodes, statsAtStart.mediaFailCodes);
      const mediaCodes = Object.keys(mediaCodeDeltas).map(function (k) {
        return 'HTTP ' + k.substring(1) + ' x' + mediaCodeDeltas[k];
      }).join(', ');
      let mediaHint = '';
      if (/grants access to location/i.test(String(qStats.mediaFailSample || ''))) {
        mediaHint = ' The token belongs to a DIFFERENT location than the one configured — Settings -> Momentum: clear the Location ID, run listMomentumStages (toolbox) once to auto-detect it, then re-run.';
      } else if (mediaCodeDeltas.x403 || mediaCodeDeltas.x401) {
        mediaHint = ' 403/401 = the Private Integration token cannot read the media storage. Fix: edit the QP integration -> select Media Storage / View (medias.readonly) -> Update; if it persists, Rotate the token (or create a new integration with ALL scopes) and paste the new token into Dashboard -> Settings -> Momentum.';
      } else if (mediaCodeDeltas.x429) {
        mediaHint = ' 429 = rate limit — re-running in a few minutes usually fixes it.';
      }
      summary.problems.push('Momentum: ' + mediaFailsThisPass + ' Docs & Files lookup(s) failed' +
        (mediaCodes ? ' (' + mediaCodes + ')' : '') +
        ' — files uploaded to the contact\u2019s Docs & Files panel could not be counted.' + mediaHint +
        (qStats.mediaFailSample ? ' First error: ' + String(qStats.mediaFailSample).substring(0, 120) : ''));
    }
    if (mediaPagesThisPass > 0) {
      summary.lines.push('Momentum Docs & Files: ' + qStats.mediaIndexed + ' file(s) read from ' +
        'the CRM\u2019s media storage (' + qStats.mediaContactFiles + ' attached to contacts)' +
        (qStats.mediaCapped ? ' — stopped early at the page/budget cap; if the CRM holds more files, raise MAX_QUOTE_MEDIA_LOOKUPS.' : '.'));
      // v2.22: say what "0 attached to contacts" MEANS. HighLevel's media API
      // (GET /medias/files, altType=location) lists the location's shared media
      // library; per its public reference it has no contact association, and
      // no public endpoint lists the files inside a lead's Docs & Files panel.
      if (!qStats.mediaContactFiles) {
        summary.lines.push('Momentum: NOTE — no media-storage file belongs to a contact (the media API lists the ' +
          'shared media library only). Files uploaded BY HAND into a lead\u2019s Docs & Files panel (Internal) are not ' +
          'exposed by the CRM\u2019s public API, so they cannot be counted. A quote is counted when it was sent to the ' +
          'lead through the CRM (email/text attachment), sits in a file-upload field on the lead/contact, or is a ' +
          'Documents & Contracts record — see \"Lead/Ins Quotes detail\" above for where each lead\u2019s quotes were found.');
      }
    }
    if (mediaSkipsThisPass > 0) {
      summary.problems.push('Momentum: Docs & Files scan skipped for ' + mediaSkipsThisPass +
        ' lead(s) — Docs & Files lookup budget of ' + qStats.mediaMax +
        ' reached — Lead/Ins Quotes may undercount.');
    }
    if (qStats.mediaShapeNote && qStats.mediaShapeNote !== statsAtStart.mediaShapeNote) {
      summary.lines.push('Momentum: the Docs & Files (media storage) response was not in the ' +
        'expected shape — panel files may have been missed. First response: ' +
        String(qStats.mediaShapeNote).substring(0, 120));
    }
    if (unattributed) {
      const idList = Object.keys(unknownIds).map(function (id) {
        return id + ' (' + unknownIds[id] + ' deal' + (unknownIds[id] > 1 ? 's' : '') +
          (users[id] ? ' = ' + users[id] : '') + ')';
      });
      summary.problems.push('Momentum API: ' + unattributed + ' deal(s) skipped — owner not matched to an ' +
        'agent: ' + (idList.join('; ') || 'no owner set') + '. If one is your agent, paste that ID into ' +
        'Settings -> Agents -> their Momentum user ID box.');
    }
    if (noQuoteSkipped) {
      summary.lines.push('Momentum: ' + noQuoteSkipped + ' Follow-Up lead(s) counted as LEADS with no ' +
        'findable quote document (their quote number is 0) — if quotes are attached in the CRM, run ' +
        'listMomentumStages (toolbox) so the attachment can be wired up.');
    }
    Object.keys(windowSkipped).forEach(function (col) {
      if (col === 'Lead/Ins Quotes') {
        summary.lines.push('Momentum: ' + windowSkipped[col] + ' Follow-Up lead(s) not touched since ' +
          String(fromIso || '').substring(0, 10) + ' were EXCLUDED from Lead/Ins Quotes (stale leads). ' +
          'If one of them should count, it needs activity this month or tell your assistant.');
      } else {
        summary.lines.push('Momentum: ' + windowSkipped[col] + ' lead(s) not touched since ' +
          String(fromIso || '').substring(0, 10) + ' were EXCLUDED from ' + col + ' (stale leads).');
      }
    });
    // v2.25: name the stage the Signed Factoring App column was counted from,
    // so the morning email shows the pipeline/stage rule in one line.
    if (validColumns[SIGNED_FACTORING_APP_COL]) {
      const sf = (CONFIG.MOMENTUM.PIPELINE_MAP || {})[SIGNED_FACTORING_APP_COL] || {};
      summary.lines.push('Momentum: ' + SIGNED_FACTORING_APP_COL + ' = pipeline "' +
        (sf.pipeline || '?') + '" / stage "' + ghlMappingStages_(sf).join(', ') +
        '" / worked this month' + (sf.graceDays ? ' (+' + sf.graceDays + ' day grace)' : '') + '.');
    }
    if (!anyQuoteInfo) {
      const st = contactCache.__stats;
      summary.lines.push('Momentum: quote documents/carrier details were not found on the opportunities, ' +
        'contacts, or conversation threads' +
        (st && st.fails ? ' (' + st.fails + ' contact record(s) could NOT be read — see the contact error above)' : '') +
        (st && st.convFails ? ' (' + st.convFails + ' conversation lookup(s) failed — see the conversation error above)' : '') +
        '. If quotes are visible in the CRM, run listMomentumStages (toolbox) and send the output so ' +
        'quote counting can be wired to the exact field.');
    }

    // ---- cross-check: factoring deals WON this month (compare with the
    //      First Load sheet and the CRM's "Factoring Won" report) -----------
    try {
      // v2.25: the cross-check follows the Signed Factoring App mapping's
      // pipeline rather than a hard-coded name.
      const sfCfg = map[SIGNED_FACTORING_APP_COL] || {};
      const fp = pipeByKey[ghlNorm_(sfCfg.pipeline || SIGNED_FACTORING_APP_DEFAULT_PIPELINE)];
      if (fp) {
        const won = ghlFetchOpportunitiesAll_(m, locationId, fp, { status: 'won', maxPages: 10 });
        if (won.complete) {
          const wOpps = won.opps;
          const wonBy = {};
          let wonMtd = 0;
          wOpps.forEach(function (o) {
            if (monthStartIso && !ghlOppInMonth_(o, monthStartIso, toIso)) return;
            wonMtd++;
            const nm = agentByGhlId_(o.assignedTo) || users[o.assignedTo] || '(unassigned)';
            wonBy[nm] = (wonBy[nm] || 0) + 1;
          });
          const byStr = Object.keys(wonBy).map(function (k) { return k + ' ' + wonBy[k]; }).join(', ');
          summary.lines.push('Momentum cross-check: ' + wonMtd + ' factoring deal(s) WON this month (' +
            (byStr || 'none') + ') — compare with First Load Factored / the CRM Factoring Won report.');
        }
      }
    } catch (eW) { /* cross-check only — never blocks the table */ }
  } catch (e) {
    summary.problems.push('Momentum API failed: ' + e);
  }
}

/* Raw single-contact fetch with API-version fallback. GET /contacts/{id}
   exists under BOTH '2021-07-28' and 'v3'; if one misbehaves (white-label
   deployments differ) the other is tried. A 404 is final — no retry.
   Returns { contact, code, err } — contact is null when it could not be
   read, code is the last HTTP status (200, 403, 404, -1 transport error). */
function ghlFetchContact_(m, contactId) {
  const versions = ['2021-07-28', 'v3'];
  let lastCode = 0;
  let lastBody = '';
  for (let i = 0; i < versions.length; i++) {
    let resp;
    try {
      resp = ghlGet_(m, '/contacts/' + encodeURIComponent(contactId), versions[i], {});
    } catch (e) {
      lastCode = -1;
      lastBody = String(e).substring(0, 100);
      continue;
    }
    const code = resp.getResponseCode();
    if (code === 200) {
      try {
        const body = JSON.parse(resp.getContentText());
        return { contact: (body.contact || body) || null, code: 200, err: '' };
      } catch (eJ) {
        lastCode = -2;
        lastBody = 'invalid JSON response';
        continue;
      }
    }
    lastCode = code;
    lastBody = String(resp.getContentText() || '').substring(0, 100);
    if (code === 404) break;          // the contact really is not there
  }
  return { contact: null, code: lastCode, err: lastBody };
}

/* Shared per-run quote-lookup budget block on the contact cache. The
   contact reads, the Docs & Files scans and the conversation scans each
   draw from here — with SEPARATE budgets: they hit different endpoints
   and different rate limits. */
function ghlQuoteStats_(ctx, m) {
  if (!ctx.__stats) {
    const budget = Number((m && m.MAX_QUOTE_CONTACT_LOOKUPS) || 300);
    const convBudget = Number((m && m.MAX_QUOTE_CONVERSATION_LOOKUPS) || 200);
    const mediaBudget = Number((m && m.MAX_QUOTE_MEDIA_LOOKUPS) || 100);
    ctx.__stats = {
      left: budget, max: budget, fails: 0, skips: 0,
      failCodes: {}, failSample: '',
      convLeft: convBudget, convMax: convBudget, convFails: 0, convSkips: 0,
      convFailCodes: {}, convFailSample: '', convThreads: 0, convShapeNote: '',
      mediaLeft: mediaBudget, mediaMax: mediaBudget, mediaFails: 0, mediaSkips: 0,
      mediaFailCodes: {}, mediaFailSample: '', mediaContacts: 0, mediaShapeNote: '',
      mediaPages: 0, mediaIndexed: 0, mediaContactFiles: 0, mediaCapped: 0
    };
  }
  return ctx.__stats;
}

/* Carrier-name matcher built from Settings (QUOTE_CARRIERS). Quote files are
   NAMED after carriers in this CRM ("Progressive", "Geico", "Cover Whale").
   Used by both the Documents & Contracts index and the Docs & Files panel
   scan so one config drives every source. */
function ghlCarrierRegex_(m) {
  const carriers = (m && m.QUOTE_CARRIERS && m.QUOTE_CARRIERS.length)
    ? m.QUOTE_CARRIERS
    : ['Progressive', 'Geico', 'Canal', 'Cover Badger', 'Cover Whale', 'Dynamic'];
  return new RegExp(carriers.map(function (c) {
    return String(c).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
  }).join('|'), 'i');
}

/* Quote files that were EMAILED or TEXTED to a lead never appear on the
   contact record or in Documents & Contracts — they are attachments on the
   conversation's messages. Scans a contact's conversations (most recent
   first, capped) and returns:
     { count, threads, messages, fail, code, err, sample, skipped, shapeNote }
   - count      attachment URLs on email/SMS messages (deduplicated). Call
                and voicemail recordings also arrive as attachments and are
                deliberately EXCLUDED — they are calls, not quote files.
   - fail/code  the conversations endpoint could not be read (403 usually
                means the token lacks conversations.readonly)
   - shapeNote  HTTP 200 but an unrecognized body — set when the endpoint
                answered without a conversations array
   Cached per contact for the whole run ('conv:<id>' keys live beside the
   contact records in the same cache object and cannot collide with ids). */
function ghlConversationAttachments_(m, locationId, contactId, ctx) {
  const cache = ctx || {};
  const cacheKey = 'conv:' + contactId;
  if (Object.prototype.hasOwnProperty.call(cache, cacheKey)) return cache[cacheKey];
  const st = ghlQuoteStats_(cache, m);
  const out = { count: 0, threads: 0, messages: 0, fail: false, code: 0,
                err: '', sample: '', skipped: false, shapeNote: '',
                received: 0, names: [] };    // v2.22: customer-sent files ignored + sample file names
  if (!m || !m.API_TOKEN || !locationId || !contactId ||
      m.QUOTE_CONVERSATION_ATTACHMENTS === false) {
    cache[cacheKey] = out;
    return out;
  }
  if (st.convLeft > 0) {
    st.convLeft--;
  } else {
    st.convSkips++;
    out.skipped = true;
    cache[cacheKey] = out;
    return out;
  }

  // ---- the contact's conversations (most recent first) ----
  let conversations = null;
  try {
    let resp = ghlGet_(m, '/conversations/search', '2021-04-15',
      { locationId: locationId, contactId: contactId, limit: 10 });
    if (resp.getResponseCode() !== 200) {
      // white-label builds differ on the version this endpoint lives under
      const retry = ghlGet_(m, '/conversations/search', '2021-07-28',
        { locationId: locationId, contactId: contactId, limit: 10 });
      if (retry.getResponseCode() === 200) resp = retry;
    }
    const code = resp.getResponseCode();
    if (code !== 200) {
      out.fail = true;
      out.code = code;
      out.err = String(resp.getContentText() || '').substring(0, 100);
      cache[cacheKey] = out;
      return out;
    }
    const body = JSON.parse(resp.getContentText());
    if (!body || !Array.isArray(body.conversations)) {
      // 200 but not the documented shape — do not fail the run over it, but
      // leave a note so the morning email can say the scan may have missed.
      out.shapeNote = String(JSON.stringify(body || null)).substring(0, 120);
      cache[cacheKey] = out;
      return out;
    }
    conversations = body.conversations;
  } catch (e) {
    out.fail = true;
    out.code = -1;
    out.err = String(e).substring(0, 100);
    cache[cacheKey] = out;
    return out;
  }

  const seen = {};
  const MAX_CONVERSATIONS = 10;      // per contact — most recent threads
  const MAX_MESSAGE_PAGES = 3;       // per conversation (up to 100 each)
  out.threads = Math.min(conversations.length, MAX_CONVERSATIONS);
  for (let ci = 0; ci < conversations.length && ci < MAX_CONVERSATIONS; ci++) {
    const convId = conversations[ci] && (conversations[ci].id || conversations[ci]._id);
    if (!convId) continue;
    let lastMessageId = '';
    for (let page = 0; page < MAX_MESSAGE_PAGES; page++) {
      if (st.convLeft > 0) {
        st.convLeft--;
      } else {
        st.convSkips++;
        break;
      }
      let resp;
      try {
        const params = { limit: 100 };
        if (lastMessageId) params.lastMessageId = lastMessageId;
        resp = ghlGet_(m, '/conversations/' + encodeURIComponent(convId) + '/messages',
          'v3', params);
        if (resp.getResponseCode() === 422) {           // some builds reject limit=100
          resp = ghlGet_(m, '/conversations/' + encodeURIComponent(convId) + '/messages',
            'v3', lastMessageId ? { limit: 20, lastMessageId: lastMessageId } : { limit: 20 });
        }
      } catch (eM) {
        out.fail = true;
        out.code = -1;
        out.err = String(eM).substring(0, 100);
        break;
      }
      if (resp.getResponseCode() !== 200) {
        // v3 rejected — one retry under the legacy version, then give up on
        // this thread (the failure is reported; other sources still count).
        let legacy = null;
        try {
          legacy = ghlGet_(m, '/conversations/' + encodeURIComponent(convId) + '/messages',
            '2021-07-28', lastMessageId ? { limit: 20, lastMessageId: lastMessageId } : { limit: 20 });
        } catch (eL) { /* reported below via resp */ }
        if (!legacy || legacy.getResponseCode() !== 200) {
          out.fail = true;
          out.code = resp.getResponseCode();
          out.err = String(resp.getContentText() || '').substring(0, 100);
          break;
        }
        resp = legacy;
      }
      let body;
      try { body = JSON.parse(resp.getContentText()); } catch (eJ) { break; }
      // v3 wraps the list: { messages: { messages: [...], nextPage, lastMessageId } };
      // older versions return the array directly.
      const wrapper = body && body.messages;
      const list = Array.isArray(wrapper) ? wrapper
        : (wrapper && Array.isArray(wrapper.messages)) ? wrapper.messages
        : Array.isArray(body) ? body : null;
      if (!list) {
        out.shapeNote = out.shapeNote || String(JSON.stringify(body).substring(0, 120));
        break;
      }
      for (let mi = 0; mi < list.length; mi++) {
        const msg = list[mi];
        if (!msg) continue;
        out.messages++;
        const mType = String(msg.messageType || msg.type || '');
        const mTypeNum = Number(msg.type);
        // Call (1) and voicemail (10) messages carry recording URLs as
        // attachments — they are calls, not quote files.
        if (/CALL|VOICEMAIL|ACTIVITY/i.test(mType) || mTypeNum === 1 || mTypeNum === 10) continue;
        const atts = msg.attachments || msg.attachment || [];
        const attList = Array.isArray(atts) ? atts : [atts];
        for (let ai = 0; ai < attList.length; ai++) {
          const a = attList[ai];
          let url = '';
          if (typeof a === 'string') url = a;
          else if (a && typeof a === 'object') url = a.url || a.fileUrl || a.file_url || '';
          url = String(url || '').trim();
          if (!url || !/^https?:\/\//i.test(url)) continue;
          const key = 'url:' + url.split(/[?#]/)[0];
          if (seen[key]) continue;
          seen[key] = true;
          // v2.22: a quote is a document the AGENT provided. A file the
          // customer sent in (inbound: loss runs, driver lists, licenses,
          // applications — the Docs & Files "Received" folder) is not one.
          // Unknown direction still counts (older builds omit the field).
          if (String(msg.direction || '').toLowerCase() === 'inbound' && m.QUOTE_COUNT_RECEIVED !== true) {
            out.received++;
            continue;
          }
          out.count++;
          if (!out.sample) out.sample = url;
          if (out.names.length < 4) out.names.push(ghlUrlFileName_(url));
        }
      }
      const more = wrapper && typeof wrapper === 'object' && wrapper.nextPage;
      const oldest = list.length
        ? String((list[list.length - 1].id || list[list.length - 1]._id) || '') : '';
      if (!more || !oldest || oldest === lastMessageId) break;
      lastMessageId = oldest;
      Utilities.sleep(120);
    }
    if (out.fail && out.code === 403) break;   // scope problem — every thread would fail
    Utilities.sleep(120);
  }
  st.convThreads += out.threads;
  cache[cacheKey] = out;
  return out;
}

// v2.22: a readable file name from an attachment URL ("…/Progressive%20Quote.pdf?x=1"
// -> "Progressive Quote.pdf") for the audit line.
function ghlUrlFileName_(url) {
  let base = String(url || '').split(/[?#]/)[0].split('/').pop() || '';
  try { base = decodeURIComponent(base); } catch (e) { /* keep as is */ }
  return base.substring(0, 40) || 'file';
}

/* v2.21: the Docs & Files panel index. The per-contact media query
   (altType=contact) is REJECTED for location-scoped Private Integration
   tokens — the 092726 run showed: "Access denied: Your token grants access
   to location <id> but you're requesting location <contact id>". But the
   same token CAN read the location's whole media library, and every file
   object in the documented schema carries its own altType/altId — so the
   panel files are read from ONE location-wide index (paginated, cached per
   run) and attributed client-side: a file whose altType is 'contact' and
   altId is the contact's id belongs to that contact's Docs & Files panel.
   Failures are cached too — one bad token never becomes N retry storms. */
function ghlMediaIndex_(m, locationId, ctx) {
  const st = ghlQuoteStats_(ctx, m);
  if (Object.prototype.hasOwnProperty.call(ctx, '__mediaIndex')) return ctx.__mediaIndex;
  const out = { fail: false, code: 0, err: '', shapeNote: '', pages: 0,
                total: 0, byContact: {}, contactFiles: 0, otherFiles: 0,
                capped: false, skipped: false };
  ctx.__mediaIndex = out;            // cache immediately, success or failure
  if (!m || !m.API_TOKEN || !locationId || m.QUOTE_DOCS_FILES === false) {
    out.skipped = true;
    return out;
  }

  const MEDIA_VERSIONS = ['v3', '2023-02-21'];
  const LIMIT = 100;                 // files per page
  const MAX_PAGES = 50;              // 50 x 100 = 5,000 files per library
  const globalSeen = {};             // a repeated page (fetchAll ignoring
  const all = [];                    // offset) must not duplicate files
  let workingVersion = '';
  for (let page = 0; page < MAX_PAGES; page++) {
    if (st.mediaLeft <= 0) {
      out.capped = true;
      if (page === 0) out.skipped = true;
      st.mediaSkips++;
      break;
    }
    st.mediaLeft--;
    let list = null;
    let failCode = 0;
    let failText = '';
    // v2.21: after page 1, the version that answered is tried first.
    const versions = workingVersion
      ? [workingVersion].concat(MEDIA_VERSIONS.filter(function (v) { return v !== workingVersion; }))
      : MEDIA_VERSIONS;
    for (let vi = 0; vi < versions.length && !list; vi++) {
      let resp;
      try {
        resp = ghlGet_(m, '/medias/files', versions[vi], {
          altType: 'location', altId: locationId, type: 'file',
          sortBy: 'updatedAt', sortOrder: 'desc',
          limit: String(LIMIT), offset: String(page * LIMIT), fetchAll: 'true'
        });
      } catch (e) {
        failCode = -1;
        failText = String(e);
        continue;
      }
      const code = resp.getResponseCode();
      if (code !== 200) {
        failCode = code;
        failText = ghlErrText_(resp);
        continue;
      }
      let body;
      try { body = JSON.parse(resp.getContentText()); } catch (eJ) {
        failCode = -2;
        failText = 'invalid JSON response';
        continue;
      }
      const arr = body && (Array.isArray(body.files) ? body.files
        : Array.isArray(body.data) ? body.data : null);
      if (!arr) {
        failCode = -3;
        failText = 'unrecognized response: ' + String(resp.getContentText()).substring(0, 120);
        out.shapeNote = String(failText);
        continue;
      }
      list = arr;
      workingVersion = versions[vi];
    }
    if (!list) {
      out.fail = true;
      out.code = failCode;
      out.err = String(failText).substring(0, 100);
      break;
    }
    out.pages++;
    let newOnPage = 0;
    list.forEach(function (f) {
      if (!f || typeof f !== 'object') return;
      const name = String(f.name || f.fileName || f.title || (f.url || '').split('/').pop() || '');
      const url = String(f.url || f.fileUrl || f.path || '');
      if (!name && !url) return;
      const key = 'f:' + (url || name).split(/[?#]/)[0];
      if (globalSeen[key]) return;
      globalSeen[key] = true;
      newOnPage++;
      all.push(f);
    });
    // A short page ends the library; a page that added nothing new means
    // the server ignored the offset (fetchAll) — stop before duplicating.
    if (newOnPage === 0 || list.length < LIMIT) break;
  }
  if (out.fail) return out;

  out.total = all.length;
  const byContactSeen = {};
  all.forEach(function (f) {
    const at = String(f.altType || f.alt_type || '').toLowerCase();
    const aid = String(f.altId || f.alt_id || '');
    const name = String(f.name || f.fileName || f.title || (f.url || '').split('/').pop() || '');
    const url = String(f.url || f.fileUrl || f.path || '');
    if (at === 'contact' && aid) {
      if (!out.byContact[aid]) out.byContact[aid] = [];
      const key = 'f:' + (url || name).split(/[?#]/)[0];
      const seenKey = aid + '|' + key;
      if (byContactSeen[seenKey]) return;
      byContactSeen[seenKey] = true;
      out.byContact[aid].push({ name: name, url: url });
      out.contactFiles++;
    } else {
      out.otherFiles++;
    }
  });
  st.mediaPages = out.pages;
  st.mediaIndexed = out.total;
  st.mediaContactFiles = out.contactFiles;
  if (out.capped) st.mediaCapped = 1;
  return out;
}

/* The contact's Docs & Files panel — the tabs All / Internal / Sent /
   Received on the right side of a contact in the CRM. Internal = files the
   team uploaded straight to the contact; Sent/Received = conversation
   attachments (counted by the conversation scan too, but this panel is the
   one place they are all visible together). v2.21: served from the
   location-wide media index — no per-contact API call at all. A file counts
   as a quote document when its NAME mentions a configured carrier or
   "quote". Returns { count, total, names, fail, code, err, skipped,
   shapeNote }. */
function ghlContactDocsFiles_(m, locationId, contactId, ctx) {
  const cache = ctx || {};
  const cacheKey = 'docs:' + contactId;
  if (Object.prototype.hasOwnProperty.call(cache, cacheKey)) return cache[cacheKey];
  const st = ghlQuoteStats_(cache, m);
  const out = { count: 0, total: 0, names: [], fail: false, code: 0,
                err: '', skipped: false, shapeNote: '' };
  cache[cacheKey] = out;
  if (!m || !m.API_TOKEN || !locationId || !contactId ||
      m.QUOTE_DOCS_FILES === false) {
    return out;
  }
  const idx = ghlMediaIndex_(m, locationId, cache);
  if (idx.skipped && idx.pages === 0) {
    out.skipped = true;
    return out;
  }
  if (idx.fail) {
    out.fail = true;
    out.code = idx.code;
    out.err = idx.err;
    out.shapeNote = idx.shapeNote;
    return out;
  }
  const files = idx.byContact[String(contactId)] || [];
  const carrierRe = ghlCarrierRegex_(m);
  files.forEach(function (f) {
    out.total++;
    // A quote file is NAMED after a carrier (or mentions "quote") — the
    // user's files are "Progressive", "Geico", "Canal", "Cover Whale", ...
    if (carrierRe.test(f.name) || /quote/i.test(f.name)) {
      out.count++;
      if (out.names.length < 5) out.names.push(f.name.substring(0, 60));
    }
  });
  st.mediaContacts++;
  return out;
}

// GET a Momentum/GoHighLevel endpoint. Version 'v3' for opportunities/
// pipelines, '2021-07-28' for older endpoints (users, contacts).

function ghlGet_(m, path, version, params) {
  let url = m.API_BASE + path;
  const keys = Object.keys(params || {});
  if (keys.length) {
    url += '?' + keys.map(function (k) {
      return encodeURIComponent(k) + '=' + encodeURIComponent(params[k]);
    }).join('&');
  }
  const opts = {
    method: 'get', muteHttpExceptions: true,
    headers: {
      'Authorization': 'Bearer ' + m.API_TOKEN,
      'Accept': 'application/json',
      'Version': version || '2021-07-28'
    }
  };
  // v2.22: TRANSIENT failures — 429 (rate limit), 5xx, a dropped connection —
  // are retried with a short back-off. Before, one 429 in the early-morning
  // run silently became "no quote found" for that lead and the Lead/Ins
  // Quotes number came out low. The wait is capped per call (Retry-After is
  // honoured) and per run, so a bad API day can never eat the 6-minute
  // Apps Script limit; 4xx answers (401/403/404/422) are final and never retried.
  const run = ghlRunCache_();
  if (!run.retry) run.retry = { waitedMs: 0, retried: 0, gaveUp: 0 };
  const MAX_WAIT_PER_RUN_MS = 60000;
  let resp = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    resp = null;
    try {
      resp = UrlFetchApp.fetch(url, opts);
      lastErr = null;
    } catch (e) {
      lastErr = e;
    }
    if (resp) {
      const code = resp.getResponseCode();
      if (code !== 429 && code < 500) return resp;      // success or a final 4xx
    }
    if (attempt === 3 || run.retry.waitedMs >= MAX_WAIT_PER_RUN_MS) {
      run.retry.gaveUp++;
      break;
    }
    let waitMs = 1000 * Math.pow(2, attempt);            // 1s, 2s, 4s
    if (resp) {
      try {
        const hdrs = resp.getHeaders ? resp.getHeaders() : null;
        const retryAfter = Number(hdrs && (hdrs['Retry-After'] || hdrs['retry-after']));
        if (retryAfter > 0) waitMs = Math.min(10000, retryAfter * 1000);
      } catch (eH) { /* no header — keep the default wait */ }
    }
    run.retry.retried++;
    run.retry.waitedMs += waitMs;
    Utilities.sleep(waitMs);
  }
  if (resp) return resp;
  throw lastErr;
}

function ghlErrText_(resp) {
  return String(resp.getContentText()).substring(0, 200);
}

/* Team users: id -> name. v2.15 fix: GET /users/ REJECTS a "limit" query
   param (HTTP 422 "property limit should not exist") — the old call sent
   limit=100, the whole team list failed, and deal owners could not be
   attributed. The team is now read without it:
     1. GET /users/?locationId=... — deprecated endpoint, no limit; "page"
        is used self-verifyingly (stop when a page adds no new users).
     2. GET /users/search (Version v3) — the CURRENT endpoint, where
        skip/limit are legal params; paged by skip until count is reached.
     3. Any owner id that is still unknown is resolved one by one with
        GET /users/{id} — a 404 proves the user no longer exists, so deals
        they own can be skipped instead of freezing the column.
   Result is cached for the whole run (the bonus pass reuses it) and
   returned as { users, knownMissing, unresolved, err, how }. */
function ghlGetUsers_(m, ids, locationId) {
  const cache = ghlRunCache_();
  const key = String(locationId || 'none');
  if (!cache.users[key]) {
    cache.users[key] = { users: {}, knownMissing: {}, unresolved: {}, attempted: {},
                         err: '', how: '' };
  }
  const entry = cache.users[key];

  // ---- list sources: tried once per run ------------------------------------
  if (!entry.listTried) {
    entry.listTried = true;
    let listErr = '';

    // source 1: deprecated GET /users/ — NO limit param (it 422s)
    try {
      let page = 1;
      while (page <= 30) {
        const params = locationId ? { locationId: locationId } : {};
        if (page > 1) params.page = page;
        const uResp = ghlGet_(m, '/users/', '2021-07-28', params);
        if (uResp.getResponseCode() !== 200) {
          listErr = 'HTTP ' + uResp.getResponseCode() + ' — ' + ghlErrText_(uResp);
          break;
        }
        const list = JSON.parse(uResp.getContentText()).users || [];
        let fresh = 0;
        list.forEach(function (u) {
          if (u.id && !entry.users[u.id]) {
            entry.users[u.id] = u.name || u.email || u.id;
            fresh++;
          }
        });
        if (!list.length || fresh === 0) break;      // end of list (or page stuck)
        page++;
        Utilities.sleep(300);
      }
      if (Object.keys(entry.users).length) {
        entry.how = '/users/ list (' + Object.keys(entry.users).length + ' user(s))';
        listErr = '';    // page 2+ may reject the page param — the team itself was read
      }
    } catch (e) { listErr = String(e); }

    // source 2: current GET /users/search (v3 — skip/limit are legal there)
    if (!Object.keys(entry.users).length) {
      try {
        let skip = 0;
        while (skip < 2000) {
          const sParams = { limit: 100, skip: skip };
          if (locationId) sParams.locationId = locationId;
          const sResp = ghlGet_(m, '/users/search', 'v3', sParams);
          if (sResp.getResponseCode() !== 200) {
            if (!listErr) listErr = 'users/search HTTP ' + sResp.getResponseCode() + ' — ' + ghlErrText_(sResp);
            break;
          }
          const body = JSON.parse(sResp.getContentText());
          const list = body.users || [];
          list.forEach(function (u) {
            if (u.id) entry.users[u.id] = u.name || u.email || u.id;
          });
          skip += list.length;
          const total = Number(body.count || 0);
          if (!list.length || (total && skip >= total)) break;
          Utilities.sleep(300);
        }
        if (Object.keys(entry.users).length) {
          entry.how = '/users/search (' + Object.keys(entry.users).length + ' user(s))';
          listErr = '';
        }
      } catch (e) { if (!listErr) listErr = String(e); }
    }
    entry.err = listErr;
  }

  // ---- per-owner resolution: every call, for ids not known yet -------------
  (ids || []).forEach(function (id) {
    if (!id || entry.attempted[id]) return;
    entry.attempted[id] = true;
    if (entry.users[id] || entry.knownMissing[id]) return;
    try {
      const r = ghlGet_(m, '/users/' + id, '2021-07-28', locationId ? { locationId: locationId } : {});
      const code = r.getResponseCode();
      if (code === 200) {
        const j = JSON.parse(r.getContentText());
        const u = j.user || j;
        entry.users[id] = u.name || ((u.firstName || '') + ' ' + (u.lastName || '')).trim() || u.email || id;
      } else if (code === 404) {
        entry.knownMissing[id] = true;    // the user really does not exist
      } else {
        entry.unresolved[id] = true;
      }
    } catch (e) {
      entry.unresolved[id] = true;
    }
    Utilities.sleep(250);
  });
  return entry;
}

// "Follow Up" == "follow-up" == "FollowUp" for pipeline/stage matching
/* Stage-name resolution with forgiveness. Exact match (case/punctuation-
   insensitive via ghlNorm_) first; then a UNIQUE prefix match — the CRM
   renamed the "Dead" stage to "Dead or Lost" while the stored mapping kept
   the old name, and trailing spaces sneak into stage names ("Follow up ").
   Returns { id, fuzzy, actual, ambiguous } — fuzzy=true means a prefix
   match was used, ambiguous lists the candidates when several matched. */
function ghlResolveStageName_(stages, name) {
  const out = { id: '', fuzzy: false, actual: '', ambiguous: '' };
  if (!name) return out;
  const want = ghlNorm_(name);
  if (!want) return out;
  const list = Array.isArray(stages) ? stages : [];
  for (let i = 0; i < list.length; i++) {
    if (list[i] && list[i].id && ghlNorm_(list[i].name) === want) {
      out.id = list[i].id;
      return out;
    }
  }
  const hits = [];
  for (let i = 0; i < list.length; i++) {
    const st = list[i];
    if (!st || !st.id) continue;
    const have = ghlNorm_(st.name);
    if (!have) continue;
    if (have.indexOf(want) === 0 || want.indexOf(have) === 0) hits.push(st);
  }
  if (hits.length === 1) {
    out.id = hits[0].id;
    out.fuzzy = true;
    out.actual = hits[0].name;
  } else if (hits.length > 1) {
    out.ambiguous = hits.map(function (st) { return st.name; }).join(', ');
  }
  return out;
}

function ghlNorm_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Accepts a bare Location ID or a whole pasted web address containing
// .../location/<id>/... and returns just the ID.
function sanitizeLocationId_(v) {
  const s = String(v || '').trim();
  const m = s.match(/\/location\/([A-Za-z0-9_-]+)/);
  return m ? m[1] : s;
}

// Scans parsed JSON for "locationId":"..." — auto-detects the sub-account
// id off contacts or users records.
function ghlFindLocationId_(obj) {
  const m = JSON.stringify(obj || {}).match(/"locationId"\s*:\s*"([^"]+)"/);
  return m ? m[1] : '';
}

// Finds the sub-account (location) id: from Settings if set, otherwise read
// off any contact, then off any user (the token is sub-account level).
// v2.15: cached for the whole run; the /users/ probe no longer sends "limit"
// (that endpoint rejects it with HTTP 422).
function ghlResolveLocationId_(m) {
  const fromSettings = sanitizeLocationId_(m.LOCATION_ID);
  if (fromSettings) return fromSettings;
  const cache = ghlRunCache_();
  if (cache.locationId !== undefined) return cache.locationId;
  let found = '';
  try {
    const resp = ghlGet_(m, '/contacts/', '2021-07-28', { limit: 1 });
    if (resp.getResponseCode() === 200) {
      found = ghlFindLocationId_(JSON.parse(resp.getContentText()));
    }
  } catch (e) { /* ignore */ }
  if (!found) {
    try {
      const uResp = ghlGet_(m, '/users/', '2021-07-28', {});
      if (uResp.getResponseCode() === 200) {
        found = ghlFindLocationId_(JSON.parse(uResp.getContentText()));
      }
    } catch (e) { /* ignore */ }
  }
  cache.locationId = found;
  return found;
}

// Did this opportunity mention any quoted carrier (Progressive, Geico, ...)?
// This is retained only as a fallback for old records that have no file
// metadata. It is deliberately not the primary quote counter: one carrier
// name is not necessarily one attached quote document.
function ghlCountCarrierQuotes_(o, carriers) {
  if (!carriers || !carriers.length || !o) return 0;
  let text = String(o.name || '');
  const collect = function (v) {
    if (v === null || v === undefined) return;
    if (typeof v === 'object') { for (const k in v) collect(v[k]); return; }
    text += ' ' + String(v);
  };
  collect(o.customFields || o.custom_fields || []);
  collect(o.relations || []);     // contact tags can carry carrier names
  collect(o.contact || {});
  let n = 0;
  carriers.forEach(function (c) {
    if (text.toLowerCase().indexOf(String(c).toLowerCase()) > -1) n++;
  });
  return n;
}

/*
 * A Lead/Ins Quote is represented in Momentum by an uploaded file. Depending
 * on how the file was added, GHL returns it in one of these shapes:
 *
 *   { customFields: [{ field_value: [{ url, meta: { originalname, ... } }] }] }
 *   { attachments: [{ url, fileName: ... }] }
 *   contact.customFields[...]       // contact-level document field
 *   Documents & Contracts record linked to the lead's contact/opportunity
 *   files in the contact's Docs & Files panel (Internal/Sent/Received) —
 *   served from one location-wide media index, attributed via altType/altId
 *   attachments on the contact's conversation messages (emailed/texted)
 *
 * Lookup order (v2.20 — cheapest and most reliable first):
 *   1. files on the opportunity itself (already in the search payload)
 *   2. the contact record — file-upload custom fields, unioned with the
 *      opportunity's files. Fetched once per contact per RUN (shared
 *      cache), with a per-run budget so a huge stage cannot exceed the
 *      script's runtime. A failed fetch no longer aborts the column — it
 *      is counted and reported (the lead may undercount, visibly).
 *   3. quote documents linked to the lead's contact/opportunity in the
 *      location-wide Documents & Contracts index (in memory, no API call)
 *   3.5 the contact's Docs & Files panel — carrier-named files in the
 *      All/Internal/Sent/Received tabs, read from the location-wide media
 *      index (one paginated read per run, zero per-contact calls)
 *   3.7 conversation attachments — quotes emailed or texted to the lead
 *      live on the conversation's messages, not on the contact record.
 *      Scanned only when no files and no linked document were found, with
 *      its own budget and the same non-fatal, reported failure handling.
 *   4. legacy carrier-name mentions (opt-in only).
 * The returned file keys de-duplicate the outer file object and its nested
 * meta.url (otherwise every upload would be counted twice).
 */
function ghlQuoteDocumentsForOpportunity_(o, carriers, m, locationId, contactCache, quoteDocIndex) {
  const ctx = contactCache || {};
  const stats = ghlQuoteStats_(ctx, m);

  // 1. files on the opportunity itself (free — already fetched)
  const opportunityFiles = ghlQuoteFileKeys_(o);

  // 2. the contact record (cached per run; budgeted; failures are non-fatal
  //    but every failure's HTTP status is recorded so the morning email can
  //    say WHY contacts could not be read — 403 = token scope, 404 = deleted).
  //    The union of opportunity + contact files is the quote count — an early
  //    return on opportunity files alone would undercount the quotes.
  let contact = null;
  let contactRead = false;
  const contactId = o && (o.contactId || o.contact_id || o.contactID || (o.contact && o.contact.id));
  if (contactId && m && m.API_TOKEN) {
    if (Object.prototype.hasOwnProperty.call(ctx, contactId)) {
      contact = ctx[contactId];
    } else if (stats.left > 0) {
      stats.left--;
      contactRead = true;
      const r = ghlFetchContact_(m, contactId);
      if (r.contact) {
        contact = r.contact;
      } else {
        stats.fails++;
        const ck = 'x' + r.code;
        stats.failCodes[ck] = (stats.failCodes[ck] || 0) + 1;
        if (!stats.failSample && r.err) stats.failSample = r.err;
      }
      ctx[contactId] = contact;
      Utilities.sleep(120);              // light pacing against rate limits
    } else {
      ctx.__stats.skips++;
    }
  }

  const contactFiles = ghlQuoteFileKeys_(contact);
  const uniqueFiles = {};
  opportunityFiles.keys.concat(contactFiles.keys).forEach(function (key) { uniqueFiles[key] = true; });
  const fileCount = Object.keys(uniqueFiles).length;
  if (fileCount > 0) {
    return { documents: fileCount, carrierQuotes: 0, contactRead: contactRead, source: 'custom-field files',
             detail: Object.keys(uniqueFiles).slice(0, 4).map(function (k) {
               return ghlUrlFileName_(k.replace(/^(url|file):/, '').split('|')[0]);
             }).join(', ') };
  }

  // 3. linked Documents & Contracts — matched on the ids/names we have. (A
  //    failed index is simply skipped; the fetch itself already reported
  //    the error once.)
  if (quoteDocIndex && !quoteDocIndex.failed) {
    const linkedDocuments = ghlCountLinkedQuoteDocuments_(o, contact, quoteDocIndex);
    if (linkedDocuments > 0) {
      return { documents: linkedDocuments, carrierQuotes: 0, contactRead: contactRead, source: 'Documents & Contracts', detail: '' };
    }
  }

  // 3.6 the contact's Docs & Files panel (v2.20/v2.21) — Internal uploads
  //     and sent/received files. This is where the CRM's quote PDFs actually
  //     live when Documents & Contracts is empty. Served from the shared
  //     location-wide media index (built once per run), carrier-name
  //     matched, cached per contact per run.
  if (contactId && m && m.API_TOKEN && locationId) {
    const docsKey = 'docs:' + contactId;
    const docsCached = Object.prototype.hasOwnProperty.call(ctx, docsKey);
    const docs = ghlContactDocsFiles_(m, locationId, contactId, ctx);
    if (!docsCached && docs.fail) {
      stats.mediaFails++;
      const dk = 'x' + docs.code;
      stats.mediaFailCodes[dk] = (stats.mediaFailCodes[dk] || 0) + 1;
      if (!stats.mediaFailSample && docs.err) stats.mediaFailSample = docs.err;
    }
    if (!docsCached && docs.shapeNote && !stats.mediaShapeNote) stats.mediaShapeNote = docs.shapeNote;
    if (docs.count > 0) {
      return { documents: docs.count, carrierQuotes: 0, contactRead: contactRead, source: 'Docs & Files',
               detail: (docs.names || []).join(', ') };
    }
  }

  // 3.5 conversation attachments (v2.15.2) — quotes that were emailed or
  //     texted to the lead are attachments on conversation messages, not
  //     files on the contact. Only reached when nothing else was found, so
  //     the extra API calls are spent on leads that still need them.
  if (contactId && m && m.API_TOKEN && locationId) {
    const convKey = 'conv:' + contactId;
    const wasCached = Object.prototype.hasOwnProperty.call(ctx, convKey);
    const conv = ghlConversationAttachments_(m, locationId, contactId, ctx);
    // Count a failure only the FIRST time this contact is scanned — the
    // bonus pass reuses the cached result and reports its own deltas.
    if (!wasCached && conv.fail) {
      stats.convFails++;
      const ck = 'x' + conv.code;
      stats.convFailCodes[ck] = (stats.convFailCodes[ck] || 0) + 1;
      if (!stats.convFailSample && conv.err) stats.convFailSample = conv.err;
    }
    if (!wasCached && conv.shapeNote && !stats.convShapeNote) stats.convShapeNote = conv.shapeNote;
    if (conv.count > 0) {
      return { documents: conv.count, carrierQuotes: 0, contactRead: contactRead, source: 'conversation attachments',
               detail: (conv.names || []).join(', ') +
                 (conv.received ? ' (+' + conv.received + ' customer-sent ignored)' : '') };
    }
    if (conv.received > 0) {
      // nothing the agent sent, but the customer sent files in: say so (visible, not counted)
      return { documents: 0, carrierQuotes: 0, contactRead: contactRead, source: '',
               detail: conv.received + ' customer-sent file(s) ignored' };
    }
  }

  // 4. Old CRM records may only contain carrier names such as "Progressive"
  //    and have no uploaded-file metadata. Opt-in only.
  const fallbackObject = {
    name: o && o.name,
    customFields: (o && (o.customFields || o.custom_fields)) || [],
    relations: (o && o.relations) || [],
    contact: contact || (o && o.contact) || {}
  };
  const legacyQuotes = m && m.LEGACY_CARRIER_QUOTES ? ghlCountCarrierQuotes_(fallbackObject, carriers) : 0;
  return {
    documents: 0,
    carrierQuotes: legacyQuotes,
    contactRead: contactRead,
    source: legacyQuotes > 0 ? 'carrier names (legacy)' : '',
    detail: ''
  };
}

// Return one key per non-deleted uploaded file found in an opportunity or
// contact payload. GHL file-upload custom fields use field_value arrays; the
// other collection names cover the attachment/document shapes used by older
// Momentum versions and by API integrations.
function ghlQuoteFileKeys_(obj) {
  const keys = {};
  if (!obj || typeof obj !== 'object') return { count: 0, keys: [] };

  const fileCollections = [
    'customFields', 'custom_fields', 'attachments', 'attachment',
    'documents', 'document', 'files', 'fileAttachments', 'file_attachments',
    'uploadedFiles', 'uploaded_files'
  ];

  const addFile = function (v, hint) {
    if (v === null || v === undefined) return;
    if (typeof v === 'string') {
      // GHL file-upload custom fields store several uploads as ONE comma-
      // separated string of URLs ("url1,url2") — v2.15.2 counts each URL as
      // its own file instead of the whole string as one.
      const pieces = v.split(',').map(function (p) { return p.trim(); })
        .filter(function (p) { return p.length > 0; });
      pieces.forEach(function (s) {
        // A URL (or file name) stored directly in a file-upload custom
        // field. Do not count ordinary text such as a carrier name.
        if (!/^https?:\/\//i.test(s) && !/\.(pdf|docx?|xlsx?|csv|jpe?g|png|gif|zip|txt)(?:[?#]|$)/i.test(s)) return;
        const key = 'url:' + s.split(/[?#]/)[0];
        keys[key] = true;
      });
      return;
    }
    if (typeof v !== 'object' || v.deleted === true) return;

    const meta = v.meta || v.metadata || {};
    const url = v.url || v.fileUrl || v.file_url || v.downloadUrl || v.download_url ||
      v.href || meta.url || meta.fileUrl || meta.file_url || '';
    const name = v.originalname || v.originalName || v.fileName || v.filename ||
      v.file_name || v.name || meta.originalname || meta.originalName ||
      meta.fileName || meta.filename || meta.file_name || '';
    const mime = v.mimetype || v.mimeType || v.mime_type || meta.mimetype ||
      meta.mimeType || meta.mime_type || '';
    const size = v.size || meta.size;
    const fileish = url && (name || mime || size !== undefined || v.meta ||
      v.metadata || /\.(pdf|docx?|xlsx?|csv|jpe?g|png|gif|zip|txt)(?:[?#]|$)/i.test(String(url)));
    if (!fileish) return;

    // File uploads from GHL have a stable URL. For integrations that omit
    // the URL, retain a useful de-duplication key from name + size + hint.
    const key = url
      ? 'url:' + String(url).split(/[?#]/)[0]
      : 'file:' + String(name || 'unknown') + '|' + String(size || '') + '|' + String(hint || '');
    keys[key] = true;
  };

  const scan = function (v, hint, allowDirectString) {
    if (v === null || v === undefined) return;
    if (typeof v === 'string') {
      if (allowDirectString) addFile(v, hint);
      return;
    }
    if (Array.isArray(v)) {
      v.forEach(function (item) { scan(item, hint, allowDirectString); });
      return;
    }
    if (typeof v !== 'object' || v.deleted === true) return;

    // Count the outer file object first. Its meta object is scanned below,
    // but the URL key prevents the nested copy from being counted again.
    addFile(v, hint);
    Object.keys(v).forEach(function (k) {
      const child = v[k];
      const childHint = String(hint || '') + ' ' + k;
      // Only strings under a file-oriented collection are URLs/files. This
      // prevents names, IDs and arbitrary custom-field text from counting.
      if (typeof child === 'string') {
        if (allowDirectString && /file|url|document|attachment|upload|value/i.test(k)) {
          addFile(child, childHint);
        }
      } else {
        scan(child, childHint, allowDirectString || /file|url|document|attachment|upload|value/i.test(k));
      }
    });
  };

  const scanHolder = function (holder, prefix) {
    if (!holder || typeof holder !== 'object') return;
    fileCollections.forEach(function (field) {
      if (holder[field] !== undefined && holder[field] !== null) {
        scan(holder[field], String(prefix || '') + field, true);
      }
    });
  };
  scanHolder(obj, '');
  // Some API responses embed the contact while omitting contactId. Include
  // its file collections too; URL de-duplication keeps the result stable.
  scanHolder(obj.contact, 'contact.');
  return { count: Object.keys(keys).length, keys: Object.keys(keys) };
}

// Load quote-named records from HighLevel's location-level Documents &
// Contracts endpoint. Documents are indexed by every contact reference the
// API gives us because accounts differ on whether the reference is in links,
// recipients, or a top-level contactId.
// v2.15: the endpoint rejects limit > 21 (HTTP 422) — the old limit=100
// killed the whole source. It now pages 20 documents at a time (the
// documented params: locationId, limit, skip; the response carries the
// real total) and the index is cached for the whole run.
function ghlGetQuoteDocumentIndex_(m, locationId, summary) {
  const runCache = ghlRunCache_();
  if (runCache.docIndex[locationId]) return runCache.docIndex[locationId];
  const index = { byId: {}, byEmail: {}, byName: {}, total: 0 };
  if (!m || !m.API_TOKEN || !locationId) return index;
  const seen = {};
  const add = function (bucket, key, doc) {
    const k = String(key || '').trim();
    if (!k) return;
    if (!bucket[k]) bucket[k] = [];
    const docKey = String(doc._id || doc.documentId || doc.id || 'doc-' + index.total);
    if (!bucket[k].some(function (d) { return String(d._id || d.documentId || d.id) === docKey; })) {
      bucket[k].push(doc);
    }
  };
  const addName = function (v, doc) {
    if (v === null || v === undefined) return;
    const n = normalizeName_(v);
    if (n) add(index.byName, n, doc);
  };
  const addId = function (v, doc) {
    if (v !== null && v !== undefined && String(v).trim()) add(index.byId, String(v), doc);
  };
  const addEmail = function (v, doc) {
    if (v !== null && v !== undefined && String(v).trim()) add(index.byEmail, String(v).toLowerCase().trim(), doc);
  };

  const DOC_LIMIT = 20;                        // API cap: 422 on limit > 21
  const maxPages = Number(m.DOC_INDEX_MAX_PAGES || 100);
  // v2.20: shared, config-driven carrier matcher (QUOTE_CARRIERS).
  const carrierRe = ghlCarrierRegex_(m);
  let scanned = 0;                             // every document seen (pre-filter)
  const samples = [];                          // first few names, for diagnostics
  // v2.16: white-label builds differ on which API version serves this
  // endpoint, and some wrap the array under a different key. Try v3 first,
  // fall back to 2021-07-28 on non-200 OR an unrecognized body, and make the
  // version sticky once one works. A real read failure is reported as a
  // problem — it must never masquerade as "no documents exist".
  const DOC_VERSIONS = ['v3', '2021-07-28'];
  let docVersion = null;
  const docArray_ = function (b) {
    if (!b || typeof b !== 'object') return null;
    const keys = ['documents', 'proposals', 'data', 'docs'];
    for (let i = 0; i < keys.length; i++) {
      if (Array.isArray(b[keys[i]])) return b[keys[i]];
    }
    return null;
  };
  for (let page = 0; page < maxPages; page++) {
    let body = null;
    let docs = null;
    let failCode = 0;
    let failText = '';
    const versions = docVersion ? [docVersion] : DOC_VERSIONS;
    for (let vi = 0; vi < versions.length; vi++) {
      let resp;
      try {
        resp = ghlGet_(m, '/proposals/document', versions[vi], {
          locationId: locationId, limit: DOC_LIMIT, skip: page * DOC_LIMIT
        });
      } catch (e) {
        failCode = -1;
        failText = String(e);
        continue;
      }
      const code = resp.getResponseCode();
      if (code !== 200) {
        failCode = code;
        failText = ghlErrText_(resp);
        continue;
      }
      try {
        body = JSON.parse(resp.getContentText());
      } catch (eJ) {
        failCode = -2;
        failText = 'invalid JSON response';
        continue;
      }
      docs = docArray_(body);
      if (!docs) {
        failCode = -3;
        failText = 'unrecognized response: ' +
          String(resp.getContentText()).substring(0, 120);
        continue;
      }
      docVersion = versions[vi];               // sticky for the next pages
      break;
    }
    if (!docs) {
      index.failed = true;
      if (summary) {
        summary.problems.push('Momentum quote Documents API could not be read — ' +
          (failCode > 0 ? 'HTTP ' + failCode + ' — ' : '') +
          String(failText).substring(0, 150));
      }
      break;
    }
    docs.forEach(function (doc) {
      scanned++;
      if (samples.length < 8) {
        samples.push(String(doc.name || doc.title || '(unnamed)') + ' [' +
          String(doc.type || '?') + '/' + String(doc.status || '?') + ']');
      }
      if (!doc || doc.deleted === true) return;
      const docText = [doc.name, doc.title, doc.subject, doc.type, doc.templateName]
        .filter(Boolean).join(' ');
      // Proposals are the CRM's quote-document type. Names also catch PDF/
      // quote records stored as a generic document, and anything named
      // after one of the configured carriers.
      const isQuote = String(doc.type || '').toLowerCase() === 'proposal' ||
        /quote|insurance|carrier/i.test(docText) || carrierRe.test(docText);
      if (!isQuote) return;
      const docKey = String(doc._id || doc.documentId || doc.id || '');
      if (docKey && !seen[docKey]) { seen[docKey] = true; index.total++; }

      addId(doc.contactId || doc.contact_id, doc);
      addId(doc.opportunityId || doc.opportunity_id || (doc.opportunity && doc.opportunity.id), doc);
      addName(doc.contactName || doc.contact_name, doc);
      addEmail(doc.email || doc.contactEmail || doc.contact_email, doc);
      (doc.recipients || []).forEach(function (r) {
        addId(r.contactId || r.contact_id, doc);
        // Some accounts use recipients[].id as the contact reference; it is
        // harmless to index it and makes those accounts resolve correctly.
        addId(r.id, doc);
        addEmail(r.email, doc);
        addName(r.contactName, doc);
        addName([r.firstName, r.lastName].filter(Boolean).join(' '), doc);
      });
      (doc.links || []).forEach(function (link) {
        if (!link) return;
        if ((link.entityType && String(link.entityType).toLowerCase() !== 'contacts') ||
            (link.entityName && String(link.entityName).toLowerCase() !== 'contacts')) return;
        addId(link.contactId || link.contact_id || link.referenceId, doc);
        addName(link.contactName, doc);
        addEmail(link.email, doc);
      });
      (doc.fillableFields || []).forEach(function (field) {
        if (field && String(field.entityType || '').toLowerCase() === 'contacts') {
          addId(field.contactId || field.contact_id || field.id, doc);
          if (field.value && /name/i.test(String(field.fieldId || ''))) addName(field.value, doc);
        }
      });
    });
    if (docs.length < DOC_LIMIT ||
        (body.total !== undefined && page * DOC_LIMIT + docs.length >= Number(body.total))) break;
    if (page === maxPages - 1) index.truncated = true;
    Utilities.sleep(200);
  }
  runCache.docIndex[locationId] = index;
  index.scanned = scanned;
  index.samples = samples;
  if (summary) {
    if (index.total) {
      summary.lines.push('Momentum Documents API: indexed ' + index.total +
        ' quote/proposal document(s) out of ' + scanned + ' scanned.');
    } else if (scanned) {
      // 0 quote-named documents among N — show what IS there so the naming
      // can be recognized and the filter widened if these are the quotes.
      summary.lines.push('Momentum Documents API: scanned ' + scanned +
        ' document(s) — none looked like quotes. Samples: ' +
        samples.join(' | ').substring(0, 400));
    } else if (!index.failed) {
      // A 200 with a valid empty list — genuinely no documents. (A FAILED
      // read is reported above as a problem and says so here.)
      summary.lines.push('Momentum Documents API: the CRM has no Documents & Contracts records at all.');
    } else {
      summary.lines.push('Momentum Documents API: could not be read — see the error above. ' +
        'Quote documents linked to leads could not be counted.');
    }
  }
  if (summary && index.truncated) {
    summary.problems.push('Momentum quote Documents index stopped at ' + (maxPages * DOC_LIMIT) +
      ' document(s) and more exist — quote counts may undercount.');
  }
  return index;
}

function ghlCountLinkedQuoteDocuments_(o, contact, index) {
  if (!index) return 0;
  const matched = {};
  const match = function (bucket, key) {
    if (!bucket || !key) return;
    (bucket[key] || []).forEach(function (doc) {
      const id = String(doc._id || doc.documentId || doc.id || JSON.stringify(doc));
      matched[id] = true;
    });
  };
  const idValues = [
    o && (o.contactId || o.contact_id || o.contactID),
    o && o.id,
    contact && (contact.id || contact.contactId)
  ];
  idValues.forEach(function (v) { if (v) match(index.byId, String(v)); });

  const emailValues = [
    o && (o.email || o.contactEmail || o.contact_email),
    contact && (contact.email || contact.emailAddress)
  ];
  emailValues.forEach(function (v) { if (v) match(index.byEmail, String(v).toLowerCase().trim()); });

  const names = [];
  const addName = function (v) { if (v) names.push(normalizeName_(v)); };
  addName(o && (o.contactName || o.contact_name));
  if (contact) {
    addName(contact.name);
    addName([contact.firstName, contact.lastName].filter(Boolean).join(' '));
  }
  names.forEach(function (n) { if (n) match(index.byName, n); });
  return Object.keys(matched).length;
}

// Was this opportunity won/changed in the current month? (uses the first
// date field the CRM provides: won -> stage-change -> updated -> created)
/* "Worked during the window": true when ANY of the opportunity's date
   fields (won, status/stage change, updated, created) falls inside it.
   The CRM's own stage reports include leads created in earlier months
   that were worked in the period, and exclude stale ones — this reproduces
   that population. ghlOppInMonth_ (first date found) does not: a lead
   created Aug 18 and still being worked in September has a pre-Sep
   createdAt and was wrongly excluded. */
/* The stage names a column maps to: the v2.19 `stages` list when present,
   otherwise the single `stage`. '' = whole pipeline (no stage filter). */
function ghlMappingStages_(cfg) {
  if (cfg && cfg.stages && cfg.stages.length) return cfg.stages;
  return [(cfg && cfg.stage) || ''];
}

// v2.22: "created 08-18, stage 09-05, upd 09-29" — the dates that put a lead in
// the 'worked this month' window, so a lead that only counts because someone
// re-assigned or touched it (e.g. an agent's leads moved after they left) is
// visible in the audit line.
function ghlOppDatesLabel_(o) {
  // Pure JS and exception-proof: a diagnostics label must never break a run.
  // (UTC calendar day — a one-day wobble is irrelevant for an audit line.)
  const pick = function (keys) {
    for (let i = 0; i < keys.length; i++) {
      const v = o && o[keys[i]];
      if (v === undefined || v === null || v === '') continue;
      const n = /^\d+$/.test(String(v)) ? Number(v) : null;
      const ms = n !== null ? (n > 2000000000 ? n : n * 1000) : new Date(v).getTime();
      if (!isNaN(ms)) return new Date(ms).toISOString().substring(5, 10);
    }
    return '';
  };
  try {
    const parts = [];
    const cr = pick(['createdAt', 'created_at', 'dateAdded']);
    const sg = pick(['lastStageChangeAt', 'last_stage_change_at']);
    const up = pick(['updatedAt', 'updated_at', 'lastStatusChangeAt', 'last_status_change_at']);
    if (cr) parts.push('new ' + cr);
    if (sg) parts.push('stage ' + sg);
    if (up) parts.push('upd ' + up);
    return parts.join(', ') || 'no dates';
  } catch (e) {
    return 'no dates';
  }
}

// v2.24: an ISO timestamp moved by N days ("graceDays" — the CRM's own
// month report opens the day before the 1st).
function ghlShiftIsoDays_(iso, days) {
  if (!days) return iso;
  const ms = new Date(iso).getTime();
  if (isNaN(ms)) return iso;
  return new Date(ms + days * 86400000).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function ghlOppActiveInMonth_(o, fromIso, toIso) {
  const fields = ['wonAt', 'won_at', 'lastStatusChangeAt', 'last_status_change_at',
    'lastStageChangeAt', 'last_stage_change_at', 'updatedAt', 'updated_at', 'createdAt', 'created_at'];
  const fromMs = new Date(fromIso).getTime();
  const toMs = toIso ? new Date(toIso).getTime() : null;
  if (isNaN(fromMs)) return false;
  for (let i = 0; i < fields.length; i++) {
    const v = o[fields[i]];
    if (v === undefined || v === null || v === '') continue;
    const n = /^\d+$/.test(String(v)) ? Number(v) : null;
    const ms = n !== null ? (n > 2000000000 ? n : n * 1000) : new Date(v).getTime();
    if (isNaN(ms)) continue;
    if (ms >= fromMs && (!toMs || ms <= toMs)) return true;
  }
  return false;
}

function ghlOppInMonth_(o, monthStartIso, toIso) {
  const fields = ['wonAt', 'won_at', 'lastStatusChangeAt', 'last_status_change_at',
    'lastStageChangeAt', 'last_stage_change_at', 'updatedAt', 'updated_at', 'createdAt', 'created_at'];
  for (let i = 0; i < fields.length; i++) {
    const v = o[fields[i]];
    if (v === undefined || v === null || v === '') continue;
    const n = /^\d+$/.test(String(v)) ? Number(v) : null;
    const ms = n !== null ? (n > 2000000000 ? n : n * 1000) : new Date(v).getTime();
    if (isNaN(ms)) continue;
    return ms >= new Date(monthStartIso).getTime() && (!toIso || ms <= new Date(toIso).getTime());
  }
  return false;
}

function agentByGhlId_(ghlId) {
  if (!ghlId) return null;
  const CONFIG = getCfg_();
  for (let i = 0; i < CONFIG.AGENTS.length; i++) {
    if (CONFIG.AGENTS[i].ghlUserId === ghlId) return CONFIG.AGENTS[i].name;
  }
  return null;
}

// GET with pagination for GHL list endpoints.
function usFederalHolidays_(year) {
  const hol = [];
  const fixed = function (m, d) { return new Date(year, m - 1, d); };
  const nthDow = function (m, dow, n) {
    const d = new Date(year, m - 1, 1);
    let count = 0;
    while (true) {
      if (d.getDay() === dow) {
        count++;
        if (count === n) return new Date(year, m - 1, d.getDate());
      }
      d.setDate(d.getDate() + 1);
    }
  };
  const lastDow = function (m, dow) {
    const d = new Date(year, m, 0);
    while (d.getDay() !== dow) d.setDate(d.getDate() - 1);
    return new Date(year, m - 1, d.getDate());
  };
  hol.push(fixed(1, 1));             // New Year's Day
  hol.push(nthDow(1, 1, 3));         // MLK Day — 3rd Monday of January
  hol.push(nthDow(2, 1, 3));         // Presidents' Day — 3rd Monday of February
  hol.push(lastDow(5, 1));           // Memorial Day — last Monday of May
  hol.push(fixed(6, 19));            // Juneteenth
  hol.push(fixed(7, 4));             // Independence Day
  hol.push(nthDow(9, 1, 1));         // Labor Day — 1st Monday of September
  hol.push(nthDow(10, 1, 2));        // Columbus Day — 2nd Monday of October
  hol.push(fixed(11, 11));           // Veterans Day
  hol.push(nthDow(11, 4, 4));        // Thanksgiving — 4th Thursday of November
  hol.push(fixed(12, 25));           // Christmas Day
  const set = {};
  hol.forEach(function (d) {
    set[ymdKey_(d)] = true;
    const dow = d.getDay();
    if (dow === 6) { const o = new Date(d.getTime() - 86400000); set[ymdKey_(o)] = true; } // Sat -> Fri
    if (dow === 0) { const o = new Date(d.getTime() + 86400000); set[ymdKey_(o)] = true; } // Sun -> Mon
  });
  return set;
}

function ymdKey_(d) {
  return d.getFullYear() + '-' +
    ('0' + (d.getMonth() + 1)).slice(-2) + '-' +
    ('0' + d.getDate()).slice(-2);
}

function isWorkingDay_(d, holidaySet) {
  const dow = d.getDay();
  if (dow === 0 || dow === 6) return false;     // Sunday / Saturday
  return !holidaySet[ymdKey_(d)];
}

// Counts working days from fromDate through toDate (inclusive), Eastern dates.
function countWorkingDays_(fromDate, toDate) {
  if (!fromDate || !toDate) return 0;
  const holidaySet = usFederalHolidays_(fromDate.getFullYear());
  let count = 0;
  const d = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  const end = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  let safety = 0;
  while (d.getTime() <= end.getTime() && safety < 400) {
    if (isWorkingDay_(d, holidaySet)) count++;
    d.setDate(d.getDate() + 1);
    safety++;
  }
  return count;
}

// 2141.87 -> "2141.87", 3076 -> "3076", 1668.8 -> "1668.8"
function trimNumber_(n) {
  return String(Math.round(n * 100) / 100);
}

/*===============================================================================
  9) THE TABLE — locate it, then fill each agent row
===============================================================================*/

function fillTable_(doc, data, now, summary) {
  const CONFIG = getCfg_();
  const tables = doc.getBody().getTables();

  let table = null;
  for (let i = 0; i < tables.length; i++) {
    let headerText = '';
    const row0 = tables[i].getRow(0);
    for (let c = 0; c < row0.getNumCells(); c++) headerText += row0.getCell(c).getText() + ' ';
    if (/agent/i.test(headerText) && /total/i.test(headerText)) { table = tables[i]; break; }
  }
  if (!table) {
    summary.problems.push('Could not find the agent stats table (header row must contain "Agent" and "Total").');
    return;
  }

  // ---- Points possible (same for every agent) — 700 x working days MTD ----
  let pointsPossible = null;
  if (CONFIG.POINTS && CONFIG.POINTS.AUTO) {
    const y = Number(Utilities.formatDate(now, TZ, 'yyyy'));
    const m = Number(Utilities.formatDate(now, TZ, 'M'));
    const day = Number(Utilities.formatDate(now, TZ, 'd'));
    const monthStart = new Date(y, m - 1, 1);
    const lastDay = new Date(y, m, 0);
    const through = new Date(y, m - 1, CONFIG.POINTS.INCLUDE_MEETING_DAY ? day : day - 1);
    const wdElapsed = countWorkingDays_(monthStart, through);
    const wdMonth = countWorkingDays_(monthStart, lastDay);
    pointsPossible = wdElapsed * CONFIG.POINTS.DAILY_TARGET;
    summary.lines.push('Points: ' + pointsPossible + ' possible month-to-date (' +
      wdElapsed + ' working days x ' + CONFIG.POINTS.DAILY_TARGET +
      '). Monthly target: ' + (wdMonth * CONFIG.POINTS.DAILY_TARGET) +
      ' (' + wdMonth + ' working days).');
  }

  // map column headers -> our field keys (fuzzy, order-safe)
  const col = {};
  const headerRow = table.getRow(0);
  for (let c = 0; c < headerRow.getNumCells(); c++) {
    const h = normalizeName_(headerRow.getCell(c).getText());
    if (/^agent/.test(h)) col.agent = c;
    else if (h.indexOf('outbound') > -1 && h.indexOf('total') > -1) col.total = c;
    else if (/handle|talk|duration/.test(h)) col.handle = c;
    else if (h.indexOf('points earned') > -1) col.pointsEarned = c;
    else if (h.indexOf('points possible') > -1) col.pointsPossible = c;
    else if (h.indexOf('achieved') > -1) col.pct = c;
    else if (h.indexOf('social') > -1) col.social = c;
    // v2.25: the column is "SIGNED FACTORING APP" in the doc; every spelling
    // (and the old "Term Sheets") resolves to it.
    else if (/term\s*sheet|signed\s*factor|factoring\s*app|factored\s*app/.test(h)) col.signedFactoringApp = c;
    else if (h.indexOf('first load') > -1) col.firstLoad = c;
    else if (h.indexOf('lead') > -1) col.leadIns = c;
    else if (h.indexOf('premium finance') > -1) col.premFin = c;
    else if (h.indexOf('policies') > -1) col.policies = c;
    else if (h.indexOf('premium written') > -1) col.premWritten = c;
  }

  // ---- v2.25: rename the column header to "SIGNED FACTORING APP" ---------
  // The doc is a copy of the previous meeting's doc, so its header still says
  // "Term Sheets". Rename it once per doc so the meeting table matches the
  // new wording; the Total row and formatting are untouched.
  if (col.signedFactoringApp !== undefined) {
    try {
      const hdrCell = headerRow.getCell(col.signedFactoringApp);
      const hdrText = String(hdrCell.getText() || '').trim();
      // v2.25: any recognized spelling ("Term Sheets", "Signed Factoring
      // Application", "Signed Factoring App & Contracts") is normalized to
      // exactly "SIGNED FACTORING APP".
      if (normalizeName_(hdrText) !== normalizeName_(SIGNED_FACTORING_APP_COL)) {
        // Prefer the rich-text edit (keeps the header's bold/formatting);
        // fall back to a plain cell write if that is not available.
        try {
          const et = hdrCell.editAsText();
          if (et) et.replaceText('term\\s*sheets?', 'SIGNED FACTORING APP');
        } catch (eTxt) { /* plain write below */ }
        if (normalizeName_(String(hdrCell.getText() || '')) !== normalizeName_(SIGNED_FACTORING_APP_COL)) {
          setCell_(table, 0, col.signedFactoringApp, 'SIGNED FACTORING APP');
        }
        summary.lines.push('Table: column header "' + (hdrText || '?') + '" renamed to "SIGNED FACTORING APP".');
      }
    } catch (eH2) {
      summary.problems.push('Table: could not rename the "Term Sheets" header to "SIGNED FACTORING APP" (' + eH2 + ').');
    }
  }

  // ---- v2.22: rows of agents who LEFT are removed. The new doc is a copy of
  //      the previous one, so without this their rows would come back every
  //      meeting (frozen at their last numbers) and still feed the Total row.
  //      Only names listed under Settings -> Former agents are ever removed;
  //      the header row and the Total row are never touched.
  const formerSet = formerAgentSet_(CONFIG);
  if (Object.keys(formerSet).length) {
    const currentSet = {};
    (CONFIG.AGENTS || []).forEach(function (a) { currentSet[normalizeName_(a.name)] = true; });
    const removedRows = [];
    for (let r = table.getNumRows() - 1; r >= 1; r--) {
      const rowName = table.getCell(r, col.agent === undefined ? 0 : col.agent).getText().trim();
      const rowKey = normalizeName_(rowName);
      if (!rowKey || rowKey.indexOf('total') === 0) continue;
      if (currentSet[rowKey]) continue;                    // a current agent always wins
      if (isFormerAgentName_(formerSet, rowName)) {
        table.removeRow(r);
        removedRows.push(rowName);
      }
    }
    if (removedRows.length) {
      summary.lines.push('Table: removed the row(s) of former agent(s): ' +
        removedRows.reverse().join(', ') + '.');
    }
  }

  let rowsUpdated = 0;
  const rowsSkipped = [];
  const seenInTable = {};
  for (let r = 1; r < table.getNumRows(); r++) {
    const agentCell = table.getCell(r, col.agent === undefined ? 0 : col.agent);
    const agentName = agentCell.getText().trim();
    if (!agentName) continue;
    if (normalizeName_(agentName).indexOf('total') === 0) continue;   // skip Total row

    let d = null;
    for (const name in data) {
      if (normalizeName_(name) === normalizeName_(agentName)) { d = data[name]; seenInTable[name] = true; break; }
    }
    if (!d) { rowsSkipped.push(agentName); continue; }
    rowsUpdated++;

    // --- calls + handle time (RingCentral) ----------------------------------
    if (d.outbound !== null) {
      const total = (d.outbound || 0) + (d.inbound || 0);
      setCell_(table, r, col.total,
        total === 0 ? '0' : total + ' = ' + (d.outbound || 0) + ' + ' + (d.inbound || 0));
      setCell_(table, r, col.handle, secondsToHMS_(d.handleSec || 0));
      if (d.socialMedia !== null) setCell_(table, r, col.social, String(d.socialMedia));
    }

    // --- First Load Factored (Google Sheet) -----------------------------------
    if (d.firstLoad !== null && d.firstLoad !== undefined) {
      setCell_(table, r, col.firstLoad, String(d.firstLoad));
    }

    // --- Momentum columns (API or Sheet) --------------------------------------
    SHEET_FIELD_MATCHERS.forEach(function (fm) {
      const key = FIELD_TO_COLKEY[fm.field];
      if (fm.field === 'Social Media Line Answered' && d.socialMedia !== null) return; // RC wins
      if (d.cols[fm.field] !== undefined) setCell_(table, r, col[key], String(d.cols[fm.field]));
    });

    // --- Points (auto from RingCentral):                                     
    //     earned = calls x points-per-call + talk minutes x points-per-minute
    if (pointsPossible !== null && d.outbound !== null) {
      const earned = (d.outbound || 0) * CONFIG.POINTS.PER_OUTBOUND_CALL +
                     ((d.handleSec || 0) / 60) * CONFIG.POINTS.PER_TALK_MINUTE;
      setCell_(table, r, col.pointsEarned, trimNumber_(earned));
      setCell_(table, r, col.pointsPossible, String(pointsPossible));
    }

    // --- % Achieved — recomputed whenever both points cells hold numbers ------
    if (col.pct !== undefined && col.pointsEarned !== undefined && col.pointsPossible !== undefined) {
      const pe = parseNumber_(table.getCell(r, col.pointsEarned).getText());
      const pp = parseNumber_(table.getCell(r, col.pointsPossible).getText());
      if (pe !== null && pp !== null && pp > 0) {
        setCell_(table, r, col.pct, (100 * pe / pp).toFixed(2) + '%');
      }
    }
  }

  const missingRows = Object.keys(data).filter(function (n) { return !seenInTable[n]; });
  if (missingRows.length) {
    summary.problems.push('In Settings but NO ROW in the doc table (add a row for them in the latest doc, '
      + 'e.g. copy one from an older doc): ' + missingRows.join(', '));
  }

  // ---- Total row at the bottom: auto-sum everything we know -------------
  for (let r = 1; r < table.getNumRows(); r++) {
    const label = normalizeName_(table.getCell(r, col.agent === undefined ? 0 : col.agent).getText());
    if (!label || label.indexOf('total') !== 0) continue;

    // --- calls / handle / points come from the fetched data ---------------
    let sumCalls = 0, sumHandle = 0, sumEarned = 0;
    let anyCallsData = false;
    for (const name in data) {
      const d = data[name];
      if (d.outbound !== null && d.outbound !== undefined) {
        sumCalls += (d.outbound || 0) + (d.inbound || 0);
        sumHandle += (d.handleSec || 0);
        sumEarned += (d.outbound || 0) * CONFIG.POINTS.PER_OUTBOUND_CALL +
                     ((d.handleSec || 0) / 60) * CONFIG.POINTS.PER_TALK_MINUTE;
        anyCallsData = true;
      }
    }
    if (anyCallsData) {
      if (col.total !== undefined) setCell_(table, r, col.total, String(sumCalls));
      if (col.handle !== undefined) setCell_(table, r, col.handle, secondsToHMS_(sumHandle));
      if (col.pointsEarned !== undefined) setCell_(table, r, col.pointsEarned, trimNumber_(sumEarned));
      if (pointsPossible !== null && col.pointsPossible !== undefined) {
        setCell_(table, r, col.pointsPossible, String(pointsPossible));
      }
      if (pointsPossible && col.pct !== undefined) {
        setCell_(table, r, col.pct, (100 * sumEarned / pointsPossible).toFixed(2) + '%');
      }
    }

    // Reconcile point totals against the displayed agent rows, not one agent's target.
    let earnedTotal = 0, possibleTotal = 0, pointsSeen = false;
    for (let rr = 1; rr < table.getNumRows(); rr++) {
      const label = normalizeName_(table.getCell(rr, col.agent === undefined ? 0 : col.agent).getText());
      if (!label || label.indexOf('total') === 0) continue;
      if (col.pointsEarned !== undefined && col.pointsPossible !== undefined) {
        const e = parseNumber_(table.getCell(rr, col.pointsEarned).getText());
        const p = parseNumber_(table.getCell(rr, col.pointsPossible).getText());
        if (e !== null && p !== null) { earnedTotal += e; possibleTotal += p; pointsSeen = true; }
      }
    }
    if (pointsSeen) {
      setCell_(table, r, col.pointsEarned, trimNumber_(earnedTotal));
      setCell_(table, r, col.pointsPossible, trimNumber_(possibleTotal));
      setCell_(table, r, col.pct, possibleTotal > 0 ? (100 * earnedTotal / possibleTotal).toFixed(2) + '%' : '0%');
    }

    // --- every other column is totaled from the CELLS themselves ----------
    // (exactly what the doc shows: plain numbers, comma numbers like
    // "21,897", "leads/quotes" cells; "Pending" is skipped)
    const STAT_COLS = [
      ['social', ''], ['signedFactoringApp', ''], ['firstLoad', ''],
      ['leadIns', 'lq'], ['premFin', ''], ['policies', ''], ['premWritten', 'money']
    ];
    const cellTotals = {};
    const lqTotal = { leads: 0, quotes: 0, seen: false };
    for (let rr = 1; rr < table.getNumRows(); rr++) {
      const lbl = normalizeName_(table.getCell(rr, col.agent === undefined ? 0 : col.agent).getText());
      if (lbl && lbl.indexOf('total') === 0) continue;      // never sum the total row itself
      STAT_COLS.forEach(function (sc) {
        const ci = col[sc[0]];
        if (ci === undefined || ci === null) return;
        const txt = String(table.getCell(rr, ci).getText() || '').trim();
        if (txt === '') return;
        const lq = txt.match(/^(\d+)\s*\/\s*(\d+)$/);
        if (lq) {
          if (sc[1] === 'lq') {
            lqTotal.leads += Number(lq[1]);
            lqTotal.quotes += Number(lq[2]);
            lqTotal.seen = true;
          }
          return;
        }
        const n = Number(txt.replace(/[$,\s]/g, ''));
        if (sc[1] === 'lq' && !isNaN(n)) { lqTotal.leads += n; lqTotal.seen = true; }
        if (!isNaN(n)) cellTotals[sc[0]] = (cellTotals[sc[0]] || 0) + n;
      });
    }
    STAT_COLS.forEach(function (sc) {
      const ci = col[sc[0]];
      if (ci === undefined || ci === null) return;
      if (sc[1] === 'lq') {
        if (lqTotal.seen) setCell_(table, r, ci, lqTotal.leads + '/' + lqTotal.quotes);
      } else if (cellTotals[sc[0]] !== undefined) {
        setCell_(table, r, ci, sc[1] === 'money'
          ? Math.round(cellTotals[sc[0]]).toLocaleString('en-US')
          : String(cellTotals[sc[0]]));
      }
    });
    summary.lines.push('Table: Total row auto-summed.');
    break;
  }

  summary.lines.push('Table: ' + rowsUpdated + ' agent row(s) processed.');
  if (rowsSkipped.length) {
    summary.problems.push('Agents in the table but NOT in Settings (left untouched): ' + rowsSkipped.join(', '));
  }
}

/*===============================================================================
  10) SMALL UTILITIES
===============================================================================*/

function setCell_(table, r, c, value) {
  if (c === undefined || c === null || c < 0) return;
  const cell = table.getCell(r, c);
  const text = String(value);
  try {
    cell.setText(text);
  } catch (e) {                                   // extremely defensive fallback
    cell.editAsText().replaceText('^[\\s\\S]*$', text);
  }
}

function secondsToHMS_(total) {
  if (!total || total <= 0) return '0';
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  return h + ':' + p(m) + ':' + p(s);
}

function parseNumber_(s) {
  const m = String(s).replace(/[,$%\s]/g, '');
  if (!m || isNaN(Number(m))) return null;
  return Number(m);
}

function normalizeName_(s) {
  return String(s).toLowerCase().replace(/\s+/g, ' ').trim();
}

function colLetterToIndex_(letter) {
  const l = String(letter).trim().toUpperCase();
  let idx = 0;
  for (let i = 0; i < l.length; i++) idx = idx * 26 + (l.charCodeAt(i) - 64);
  return idx - 1;
}

// 1st of the current month, 00:00 Eastern, as a UTC ISO timestamp.
/*===============================================================================
  BONUS CONTEST (doc page 2) — custom window, custom programs, live results.
===============================================================================*/

/* Second data pass over the CONTEST window (start -> min(end, today)): the
   SAME collectors as page 1 (RingCentral, First Load sheet, Momentum) into an
   isolated data object, plus manual review counters from Settings. Page 1 is
   never touched. Returns null when the contest is not configured. */
function collectContestData_(now, summary) {
  const CONFIG = getCfg_();
  const B = CONFIG.BONUS || {};
  const programs = (B.PROGRAMS || []).filter(function (p) { return p && p.name && p.type; });
  if (!programs.length) return null;
  if (!B.START) {
    summary.problems.push('Bonus: no contest start date in Settings — bonus table left untouched.');
    return null;
  }
  const todayYmd = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const startYmd = String(B.START);
  if (startYmd > todayYmd) {
    summary.problems.push('Bonus: contest start ' + startYmd + ' is in the future — table left untouched.');
    return null;
  }
  let endYmd = String(B.END || todayYmd);
  if (endYmd > todayYmd) endYmd = todayYmd;          // never count the future

  const data = {};
  CONFIG.AGENTS.forEach(function (a) {
    data[a.name] = { outbound: null, inbound: null, handleSec: null,
                     socialMedia: null, firstLoad: null, cols: {} };
  });
  const range = etDayRangeToUtcIso_(startYmd, endYmd);
  const cSum = { lines: [], problems: [] };           // contest-pass notes (quiet)

  if (CONFIG.RINGCENTRAL.ENABLED) {
    try { fetchRingCentral_(data, cSum, range.fromIso, null); }
    catch (e) { summary.problems.push('Bonus (RingCentral): ' + e); }
  }
  if (CONFIG.FIRST_LOAD_SHEET.ENABLED) {
    try { fetchFirstLoadSheet_(data, cSum, startYmd, endYmd); }
    catch (e) { summary.problems.push('Bonus (First Load): ' + e); }
  }
  if (CONFIG.MOMENTUM.MODE === 'api') {
    try { fetchMomentumApi_(range.fromIso, range.toIso, data, cSum, true); }
    catch (e) { summary.problems.push('Bonus (Momentum): ' + e); }
  }
  (cSum.problems || []).forEach(function (p) { summary.problems.push('Bonus: ' + p); });

  // closed-sale deals for double incentive + factoring won
  const need = {};
  programs.forEach(function (p) { need[p.type] = true; });
  data.__doubleIncentive = {};
  data.__factoringWon = {};
  if (CONFIG.MOMENTUM.MODE === 'api' && (need.doubleIncentive || need.factoringWon)) {
    const map = CONFIG.MOMENTUM.PIPELINE_MAP || {};
    const polCfg = map['Policies Bound'] || {};
    if (need.doubleIncentive) {
      try {
        const res = ghlClosedDealsInWindow_(polCfg.pipeline || 'Insurance Quote Needed',
          polCfg.stage || 'Closed sale', range.fromIso, '!lost');
        const deals = res.deals;
        const statesFound = {}; let noState = 0;
        deals.forEach(function (d) {
          if (d.state) statesFound[d.state] = true; else noState++;
          if ((d.state === 'TX' || d.state === 'KY' || d.state === 'TN') && d.agent) {
            data.__doubleIncentive[d.agent] = (data.__doubleIncentive[d.agent] || 0) + 1;
          }
        });
        summary.lines.push('Bonus double incentive: ' + deals.length +
          ' bound insurance deal(s) in the contest window; states seen: ' +
          (Object.keys(statesFound).join(', ') || 'none') +
          (noState ? '; ' + noState + ' without a readable state' +
            (res.contactFail ? ' (contact lookup failed: ' + res.contactFail + ')' : '') : '') + '.');
      } catch (e) { summary.problems.push('Bonus (Double Incentive): ' + e); }
    }
    if (need.factoringWon) {
      try {
        // v2.25: follow the Signed Factoring App mapping's pipeline (it is the
        // Factoring pipeline) rather than the old 'Term Sheets' key.
        const sfCfg = map[SIGNED_FACTORING_APP_COL] || map[SIGNED_FACTORING_APP_LEGACY_COL] || {};
        const fac = ghlClosedDealsInWindow_(sfCfg.pipeline || SIGNED_FACTORING_APP_DEFAULT_PIPELINE,
          'Closed sale', range.fromIso).deals;
        fac.forEach(function (d) {
          if (d.agent) data.__factoringWon[d.agent] = (data.__factoringWon[d.agent] || 0) + 1;
        });
      } catch (e) { summary.problems.push('Bonus (Factoring Won): ' + e); }
    }
  }

  data.__reviews = {
    google: (B.REVIEWS && B.REVIEWS.google) || {},
    trustpilot: (B.REVIEWS && B.REVIEWS.trustpilot) || {},
    bbbfb: (B.REVIEWS && B.REVIEWS.bbbfb) || {}
  };
  data.__programList = programs;
  data.__window = { start: startYmd, end: endYmd };
  data.__agents = CONFIG.AGENTS.map(function (a) { return a.name; });

  fetchReviewTotals_(B, summary);                    // optional cross-check
  return data;
}

/* Lists one pipeline's WON deals whose stage is stageName and whose latest
   change is on/after fromIso. Each item: { agent, name, state } — the state
   comes from the deal's embedded contact (address / custom fields). */
/* Closed-sale deals in the contest window, for the bonus sheet.
   statusMode 'won' (default) counts only status=won deals — used for the
   Factoring Won bonus. statusMode '!lost' (v2.17) counts every deal at the
   stage whose status is not 'lost' — used for the Double Incentive, because
   closed insurance deals are often left status 'open' after the agent moves
   them to Closed sale. Returns { deals, contactFail }. */
function ghlClosedDealsInWindow_(pipelineName, stageName, fromIso, statusMode) {
  const CONFIG = getCfg_();
  const m = CONFIG.MOMENTUM;
  if (!m.API_TOKEN) throw 'Momentum API token missing';
  const locationId = ghlResolveLocationId_(m);
  if (!locationId) throw 'Location ID missing';
  const pipelines = ghlGetPipelines_(m, locationId);
  let pipe = null;
  pipelines.forEach(function (p) { if (ghlNorm_(p.name) === ghlNorm_(pipelineName)) pipe = p; });
  if (!pipe) throw 'pipeline "' + pipelineName + '" not found';
  let stageId = null;
  (pipe.stages || []).forEach(function (s) { if (ghlNorm_(s.name) === ghlNorm_(stageName)) stageId = s.id; });
  if (!stageId) throw 'stage "' + stageName + '" not found in ' + pipelineName;
  // v2.15: stage + status are filtered server-side (the old call downloaded
  // the whole pipeline and stopped at 10 pages — won deals beyond the 1000th
  // record were silently missed). v2.17: '!lost' mode fetches the whole
  // stage (the API takes one concrete status) and filters client-side.
  const wantAllButLost = String(statusMode || 'won') === '!lost';
  const fetched = ghlFetchOpportunitiesAll_(m, locationId, pipe,
    { stageId: stageId, status: wantAllButLost ? '' : 'won', maxPages: m.STAGE_FETCH_MAX_PAGES });
  if (!fetched.complete) {
    throw 'won-deal fetch incomplete (' + (fetched.note || 'pagination limit') + ')';
  }
  const opps = fetched.opps;
  const seenIds = {};
  opps.forEach(function (o) { const uid = o.assignedTo || o.assigned_to || ''; if (uid) seenIds[uid] = true; });
  const users = (ghlGetUsers_(m, Object.keys(seenIds), locationId).users) || {};
  const agentFromUid_ = function (uid) {
    let agent = agentByGhlId_(uid);
    if (!agent && users[uid]) {
      const un = normalizeName_(String(users[uid]));
      for (let i = 0; i < CONFIG.AGENTS.length; i++) {
        if (normalizeName_(CONFIG.AGENTS[i].name) === un) return CONFIG.AGENTS[i].name;
      }
    }
    return agent;
  };
  const contactCache = ghlRunCache_().contacts;
  const contactFails = {};                       // HTTP code -> count
  const contactFor_ = function (o) {
    const contactId = o && (o.contactId || o.contact_id || o.contactID);
    if (!contactId) return null;
    if (Object.prototype.hasOwnProperty.call(contactCache, contactId)) {
      return contactCache[contactId];
    }
    const r = ghlFetchContact_(m, contactId);    // 2021-07-28 then v3
    if (!r.contact) {
      const ck = 'HTTP ' + r.code;
      contactFails[ck] = (contactFails[ck] || 0) + 1;
    }
    contactCache[contactId] = r.contact;
    Utilities.sleep(120);
    return r.contact;
  };
  const out = [];
  opps.forEach(function (o) {
    const st = String(o.status || '').toLowerCase();
    if (wantAllButLost ? st === 'lost' : st !== 'won') return;
    if (!ghlOppInMonth_(o, fromIso)) return;
    out.push({
      agent: agentFromUid_(o.assignedTo || o.assigned_to || '') || '',
      name: String(o.name || ''),
      // v2.15: the search response never embeds the contact, so the state
      // is read from the contact record (shared per-run cache).
      state: ghlDealState_(o, contactFor_(o))
    });
  });
  const failStr = Object.keys(contactFails).map(function (k) {
    return k + ' x' + contactFails[k];
  }).join(', ');
  return { deals: out, contactFail: failStr };
}

/* Best-effort US state (2 letters) from a GHL opportunity + its contact
   record: contact.state, contact.addresses[], or any custom field whose
   name/key mentions "state". v2.15: the contact is passed in (fetched by
   the caller, cached) because the search response never embeds it.
   Returns '' when nothing readable is found. */
function ghlDealState_(o, contact) {
  const c = contact || (o && o.contact) || {};
  const tryVal = function (v) {
    if (v === null || v === undefined || v === '') return '';
    const s = String(v).toUpperCase().trim();
    if (/^[A-Z]{2}$/.test(s) && s !== 'NA') return s;
    const full = { TEXAS: 'TX', KENTUCKY: 'KY', TENNESSEE: 'TN' };
    if (full[s]) return full[s];
    const m2 = s.match(/\b(TX|KY|TN)\b/);
    return m2 ? m2[1] : '';
  };
  if (c.state) { const v = tryVal(c.state); if (v) return v; }
  const addrs = c.addresses || c.address || [];
  if (Array.isArray(addrs)) {
    for (let i = 0; i < addrs.length; i++) {
      const v = tryVal((addrs[i] || {}).state || (addrs[i] || {}).region);
      if (v) return v;
    }
  }
  const cf = [].concat(c.customFields || [], o.customFields || []);
  for (let i = 0; i < cf.length; i++) {
    const f = cf[i] || {};
    const label = String(f.name || f.key || f.field || '');
    if (/state/i.test(label)) { const v = tryVal(f.value); if (v) return v; }
  }
  return '';
}

/* One program's per-agent value over the contest window. null = no data. */
function contestMetricValues_(contest, type) {
  const names = contest.__agents || [];
  const vals = {};
  const colNum = function (a, col) {
    const cols = (contest[a] && contest[a].cols) || {};
    const v = cols[col] !== undefined ? cols[col]
      : (col === SIGNED_FACTORING_APP_COL ? cols[SIGNED_FACTORING_APP_LEGACY_COL] : undefined);
    if (v === null || v === undefined || v === '') return null;
    return parseNumber_(v);
  };
  names.forEach(function (a) {
    const d = contest[a] || {};
    let v = null;
    if (type === 'outbound')       v = (d.outbound === null || d.outbound === undefined) ? null : Number(d.outbound);
    else if (type === 'handleTime') v = (d.handleSec === null || d.handleSec === undefined) ? null : Number(d.handleSec);
    // v2.25: 'termSheets' is the old name of this bonus metric — still read.
    else if (type === 'signedFactoringApp' || type === 'termSheets') v = colNum(a, SIGNED_FACTORING_APP_COL);
    else if (type === 'firstLoad')  v = (d.firstLoad === null || d.firstLoad === undefined) ? null : Number(d.firstLoad);
    else if (type === 'leadIns') {
      const raw = d.cols ? d.cols['Lead/Ins Quotes'] : null;
      v = (raw === null || raw === undefined || raw === '') ? null
        : parseNumber_(String(raw).indexOf('/') > -1 ? String(raw).split('/')[1] : raw);
    }
    else if (type === 'policies')        v = colNum(a, 'Policies Bound');
    else if (type === 'premium')         v = colNum(a, 'Premium Written');
    else if (type === 'doubleIncentive') v = (contest.__doubleIncentive || {})[a] || 0;
    else if (type === 'factoringWon')    v = (contest.__factoringWon || {})[a] || 0;
    else if (type === 'reviewsGoogle')     v = Number(((contest.__reviews || {}).google || {})[a]) || 0;
    else if (type === 'reviewsTrustpilot') v = Number(((contest.__reviews || {}).trustpilot || {})[a]) || 0;
    else if (type === 'reviewsBbbFb')      v = Number(((contest.__reviews || {}).bbbfb || {})[a]) || 0;
    if (v !== null && (isNaN(v) || v < 0)) v = null;
    vals[a] = v;
  });
  return vals;
}

/* Fills the page-2 bonus table: Amount + Current Leader(s) per program row.
   Rows whose category is not in Settings stay untouched, and a metric with
   NO data at all (source off) leaves its row alone too. */
function fillBonusTable_(doc, contest, summary) {
  const tables = doc.getBody().getTables();
  let table = null;
  for (let i = 0; i < tables.length; i++) {
    const row0 = tables[i].getRow(0);
    let h = '';
    for (let c = 0; c < row0.getNumCells(); c++) h += row0.getCell(c).getText() + ' ';
    if (/bonus\s*category/i.test(h)) { table = tables[i]; break; }
  }
  if (!table) {
    summary.problems.push('Bonus: page-2 bonus table not found (its header row must say "Bonus Category").');
    return;
  }
  const normKey_ = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  const programs = contest.__programList || [];
  let filled = 0;
  const untouched = [];
  for (let r = 1; r < table.getNumRows(); r++) {
    const catCell = table.getCell(r, 0).getText();
    const nCat = normKey_(catCell);
    if (!nCat) continue;
    let prog = null;
    for (let i = 0; i < programs.length; i++) {
      const nP = normKey_(programs[i].name);
      if (nCat === nP || nCat.indexOf(nP) === 0 || nP.indexOf(nCat) === 0) { prog = programs[i]; break; }
    }
    if (!prog) { untouched.push(String(catCell).trim().substring(0, 40)); continue; }
    const vals = contestMetricValues_(contest, prog.type);
    const hasData = Object.keys(vals).some(function (a) { return vals[a] !== null && vals[a] !== undefined; });
    if (!hasData) continue;                       // source off — leave the row alone
    const ranked = Object.keys(vals)
      .filter(function (a) { return vals[a] !== null && vals[a] !== undefined && vals[a] > 0; })
      .sort(function (x, y) { return vals[y] - vals[x]; });
    const fmtVal = function (v) {
      if (prog.type === 'handleTime') return secondsToHMS_(v);
      if (prog.type === 'premium') return v >= 1000 ? '$' + (Math.round(v / 100) / 10) + 'K' : '$' + Math.round(v);
      return Math.round(v).toLocaleString('en-US');
    };
    const leaders = ranked.length
      ? ranked.map(function (a) { return a + ' (' + fmtVal(vals[a]) + ')'; }).join(', ')
      : '(0)';
    const nCells = table.getRow(r).getNumCells();
    if (prog.amount && nCells > 1) setCell_(table, r, 1, prog.amount);
    if (nCells > 2) setCell_(table, r, 2, leaders.substring(0, 480));
    filled++;
  }
  summary.lines.push('Bonus contest ' + contest.__window.start + ' to ' + contest.__window.end +
    ': ' + filled + ' row(s) updated on page 2.');
  if (untouched.length) {
    summary.lines.push('Bonus rows left untouched (not in Settings): ' + untouched.join(' | ').substring(0, 300));
  }
}

/* Optional morning-email cross-check: whole-business review totals. Only
   runs when the API keys are set (Settings -> Bonus contest). */
function fetchReviewTotals_(B, summary) {
  const name = String(B.BUSINESS_NAME || '').trim();
  const parts = [];
  if (B.TRUSTPILOT_API_KEY && name) {
    try {
      const url = 'https://api.trustpilot.com/v1/business-units/find?name=' + encodeURIComponent(name);
      const resp = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true,
        headers: { apikey: B.TRUSTPILOT_API_KEY } });
      if (resp.getResponseCode() === 200) {
        const j = JSON.parse(resp.getContentText());
        parts.push('Trustpilot ' + (j.numberOfReviews || 0) + ' reviews' +
          (j.trustpilotRating && j.trustpilotRating.trustScore
            ? ' (' + j.trustpilotRating.trustScore + '\u2605)' : ''));
      } else {
        summary.problems.push('Bonus: Trustpilot lookup HTTP ' + resp.getResponseCode() +
          ' — ' + resp.getContentText().substring(0, 120));
      }
    } catch (e) { summary.problems.push('Bonus: Trustpilot lookup failed (' + e + ').'); }
  }
  if (B.GOOGLE_API_KEY && name) {
    try {
      const fUrl = 'https://maps.googleapis.com/maps/api/place/findplacefromtext/json?input=' +
        encodeURIComponent(name) + '&inputtype=textquery&key=' + encodeURIComponent(B.GOOGLE_API_KEY);
      const fResp = UrlFetchApp.fetch(fUrl, { method: 'get', muteHttpExceptions: true });
      const fJ = JSON.parse(fResp.getContentText());
      const pid = fJ && fJ.candidates && fJ.candidates[0] && fJ.candidates[0].place_id;
      if (fJ && fJ.status === 'OK' && pid) {
        const dUrl = 'https://maps.googleapis.com/maps/api/place/details/json?place_id=' +
          encodeURIComponent(pid) + '&fields=name,rating,user_ratings_total&key=' +
          encodeURIComponent(B.GOOGLE_API_KEY);
        const dResp = UrlFetchApp.fetch(dUrl, { method: 'get', muteHttpExceptions: true });
        const r = (JSON.parse(dResp.getContentText()).result) || {};
        parts.push('Google ' + (r.user_ratings_total || 0) + ' reviews' +
          (r.rating ? ' (' + r.rating + '\u2605)' : ''));
      } else {
        summary.problems.push('Bonus: Google review lookup — ' + (fJ && fJ.status) +
          ' (check the API key / business name).');
      }
    } catch (e) { summary.problems.push('Bonus: Google review lookup failed (' + e + ').'); }
  }
  if (parts.length) summary.lines.push('Review totals (whole business): ' + parts.join(' | ') + '.');
}

function monthStartUtcIso_(now) {
  const y = Number(Utilities.formatDate(now, TZ, 'yyyy'));
  const m = Number(Utilities.formatDate(now, TZ, 'M'));
  const monthStart = new Date(y, m - 1, 1, 0, 0, 0);
  return Utilities.formatDate(monthStart, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'");
}

// 'yyyy-MM-dd' (Eastern calendar days) -> UTC ISO range covering those days.
// Requires the script timezone to be Eastern (guide step 3).
function etDayRangeToUtcIso_(fromYmd, toYmd) {
  const f = String(fromYmd).split('-').map(Number);
  const t = String(toYmd).split('-').map(Number);
  const start = new Date(f[0], f[1] - 1, f[2], 0, 0, 0);
  const end = new Date(t[0], t[1] - 1, t[2], 23, 59, 59);
  return {
    fromIso: Utilities.formatDate(start, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'"),
    toIso: Utilities.formatDate(end, 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'")
  };
}

/*===============================================================================
  11) EMAIL REPORT
===============================================================================*/

function sendReport_(ok, docName, link, summary) {
  const CONFIG = getCfg_();
  const email = CONFIG.NOTIFY_EMAIL;
  if (!email) return;
  const subject = ok
    ? '[QP Meetings] Ready: ' + docName
    : '[QP Meetings] AUTOMATION FAILED — action needed';
  let body = summary.lines.join('\n');
  if (summary.problems.length) body += '\n\nPROBLEMS / NEEDS ATTENTION:\n - ' + summary.problems.join('\n - ');
  if (link) body += '\n\nOpen the doc: ' + link;
  body += '\n\n— QP meeting automation (Google Apps Script)';
  try {
    MailApp.sendEmail(email, subject, body);
  } catch (e) {
    console.log('Could not send email: ' + e);
  }
}

/*===============================================================================
  DASHBOARD SERVER — serves Dashboard.html and the API the dashboard calls
  (google.script.run). This section is part of Code.gs, same file as the engine.
  Deploy as a Web app: Execute as "Me"  |  Who has access: "Only myself".
===============================================================================*/

/* ============================== WEB APP ============================== */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Dashboard')
    .setTitle('QP Agent Dashboard')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ============================== SETTINGS ============================== */

const SECRET_MASK = '__SET__';

// Everything except secrets, which are masked ('__SET__' means "saved, hidden").
function apiGetSettings() {
  const cfg = JSON.parse(JSON.stringify(getCfg_()));
  cfg.RINGCENTRAL.CLIENT_SECRET = cfg.RINGCENTRAL.CLIENT_SECRET ? SECRET_MASK : '';
  cfg.RINGCENTRAL.JWT = cfg.RINGCENTRAL.JWT ? SECRET_MASK : '';
  cfg.MOMENTUM.API_TOKEN = cfg.MOMENTUM.API_TOKEN ? SECRET_MASK : '';
  return cfg;
}

function apiSaveSettings(newCfg) {
  try {
    if (!newCfg || typeof newCfg !== 'object') return { ok: false, error: 'Bad payload' };
    const current = getCfg_();

    // Preserve secrets the user did not re-type.
    if (newCfg.RINGCENTRAL) {
      const R = newCfg.RINGCENTRAL;
      if (R.CLIENT_SECRET === SECRET_MASK) R.CLIENT_SECRET = current.RINGCENTRAL.CLIENT_SECRET;
      if (R.JWT === SECRET_MASK) R.JWT = current.RINGCENTRAL.JWT;
    }
    if (newCfg.MOMENTUM && newCfg.MOMENTUM.API_TOKEN === SECRET_MASK) {
      newCfg.MOMENTUM.API_TOKEN = current.MOMENTUM.API_TOKEN;
    }

    // Clean IDs (a full URL pasted by mistake still works).
    if (newCfg.PARENT_FOLDER_ID) newCfg.PARENT_FOLDER_ID = extractFolderId_(newCfg.PARENT_FOLDER_ID);
    if (newCfg.FIRST_LOAD_SHEET && newCfg.FIRST_LOAD_SHEET.SPREADSHEET_ID) {
      newCfg.FIRST_LOAD_SHEET.SPREADSHEET_ID = extractSpreadsheetId_(newCfg.FIRST_LOAD_SHEET.SPREADSHEET_ID);
    }
    if (newCfg.MOMENTUM && newCfg.MOMENTUM.SHEET && newCfg.MOMENTUM.SHEET.SPREADSHEET_ID) {
      newCfg.MOMENTUM.SHEET.SPREADSHEET_ID = extractSpreadsheetId_(newCfg.MOMENTUM.SHEET.SPREADSHEET_ID);
    }

    // Light validation — warnings, not blockers.
    const warnings = [];
    const R = newCfg.RINGCENTRAL || {};
    if (!newCfg.PARENT_FOLDER_ID || String(newCfg.PARENT_FOLDER_ID).indexOf('PASTE') === 0) {
      warnings.push('Meetings folder ID is not set — the automation cannot create docs yet.');
    }
    if (!newCfg.NOTIFY_EMAIL) warnings.push('Notification email is empty — no morning report will be sent.');
    if (R.ENABLED && (!R.CLIENT_ID || !R.CLIENT_SECRET || !R.JWT)) {
      warnings.push('RingCentral is ON but its credentials are incomplete.');
    }
    // v2.22: Former agents — tidy the list, and never keep one of them as an
    // active agent (a name in both lists means "they left").
    if (newCfg.FORMER_AGENTS !== undefined) {
      newCfg.FORMER_AGENTS = normalizeNameList_(newCfg.FORMER_AGENTS);
      const formerNow = formerAgentSet_(newCfg);
      if (Array.isArray(newCfg.AGENTS) && newCfg.FORMER_AGENTS.length) {
        const keptAgents = [];
        newCfg.AGENTS.forEach(function (a) {
          if (a && formerNow[normalizeName_(a.name)]) {
            warnings.push(a.name + ' is listed under Former agents, so they were taken off the active agents.');
          } else {
            keptAgents.push(a);
          }
        });
        newCfg.AGENTS = keptAgents;
      }
    }
    if (!Array.isArray(newCfg.AGENTS) || !newCfg.AGENTS.length) {
      warnings.push('No agents configured.');
    } else {
      newCfg.AGENTS.forEach(function (a, i) {
        if (!a || !a.name) warnings.push('Agent row ' + (i + 1) + ' has no name.');
      });
    }
    if (newCfg.MOMENTUM && ['off', 'sheet', 'api'].indexOf(newCfg.MOMENTUM.MODE) === -1) {
      newCfg.MOMENTUM.MODE = 'off';
    }

    saveCfg_(deepMerge_(DEFAULT_CONFIG, newCfg));
    return { ok: true, warnings: warnings };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

/* ============================== ANALYTICS ============================== */

/**
 * p = { from:'yyyy-MM-dd', to:'yyyy-MM-dd', agents:[names] (empty = all),
 *       onlyAnswered:true|false }
 * Returns per-agent stats (RC + Momentum + First Load) for the chosen range,
 * including auto-calculated points. Cached 5 minutes (RC rate-limit safety).
 */
function apiFetchAnalytics(p) {
  const cfg = getCfg_();
  p = p || {};
  const now = new Date();
  const toYmd = p.to || Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const fromYmd = p.from || (Utilities.formatDate(now, TZ, 'yyyy-MM') + '-01');

  const days = (ymdToMs_(toYmd) - ymdToMs_(fromYmd)) / 86400000;
  if (isNaN(days) || days < 0 || days > 31) {
    return { ok: false, error: 'Date range must be between 1 and 31 days. For longer periods, pull month by month (RingCentral limits each request to about a month).' };
  }

  const cacheKey = 'an:' + fromYmd + ':' + toYmd + ':' +
    ((p.agents || []).join(',')) + ':' + String(!!p.onlyAnswered);
  const cache = CacheService.getScriptCache();
  const hit = cache.get(cacheKey);
  if (hit) {
    const r = JSON.parse(hit);
    r.cached = true;
    return r;
  }

  const range = etDayRangeToUtcIso_(fromYmd, toYmd);
  const chosen = (p.agents && p.agents.length)
    ? cfg.AGENTS.filter(function (a) { return p.agents.indexOf(a.name) > -1; })
    : cfg.AGENTS;

  const data = {};
  chosen.forEach(function (a) {
    data[a.name] = { outbound: null, inbound: null, handleSec: null, socialMedia: null,
                     firstLoad: null, cols: {}, daily: {} };
  });

  const notes = [], problems = [];
  if (!chosen.length) problems.push('No agents matched the filter.');

  if (cfg.RINGCENTRAL.ENABLED) {
    try {
      const token = rcToken_(cfg.RINGCENTRAL);
      const rc = Object.assign({}, cfg.RINGCENTRAL);

      // ---- PREFERRED: Analytics API — one request, matches the report ----
      try {
        const res = rcAnalyticsForAgents_(token, rc, range.fromIso, range.toIso, chosen);
        let okCount = 0;
        chosen.forEach(function (a) {
          const s = res.byAgent[a.name];
          if (s && data[a.name]) {
            data[a.name].outbound = s.outbound;
            data[a.name].inbound = s.inbound;
            data[a.name].handleSec = s.handleSec;
            data[a.name].socialMedia = s.social;
            data[a.name].daily = {};
            okCount++;
          }
        });
        if (res.noRecord.length) notes.push('No calls in this period for: ' + res.noRecord.join(', ') + ' (shown as 0).');
        if (res.socialNote) problems.push(res.socialNote);
        if (res.handleNote) problems.push(res.handleNote);
        if (res.debug) problems.push('DIAGNOSTIC: ' + res.debug);
        if (res.check) notes.push(res.check);
        notes.push('RingCentral (Analytics API): ' + okCount + ' of ' + chosen.length + ' agents updated.');
      } catch (e) {
        // ---- FALLBACK: per-agent call-log ----
        problems.push('Analytics API failed (' + (e && e.message ? e.message : e) +
          ') — using the call-log fallback. Add the "Analytics" scope to your RingCentral app to match the Analytics report.');
        if (typeof p.onlyAnswered === 'boolean') rc.ONLY_COUNT_ANSWERED = p.onlyAnswered;
        let okCount = 0;
        chosen.forEach(function (a) {
          if (!a.rcExtension) { problems.push(a.name + ': no RingCentral ID set'); return; }
          try {
            const s = rcStatsForExtension_(token, a.rcExtension, range.fromIso, rc, range.toIso);
            data[a.name].outbound = s.outbound;
            data[a.name].inbound = s.inbound;
            data[a.name].handleSec = s.handleSec;
            data[a.name].socialMedia = s.social;
            data[a.name].daily = s.daily || {};
            okCount++;
          } catch (e) {
            problems.push(a.name + ': ' + (e && e.message ? e.message : e));
          }
          Utilities.sleep(800);
        });
        notes.push('RingCentral (call-log fallback): ' + okCount + ' of ' + chosen.length + ' agents updated.');
      }
    } catch (e) {
      problems.push('RingCentral login failed: ' + (e && e.message ? e.message : e));
    }
  } else {
    notes.push('RingCentral is OFF — enable it in Settings (guide Part B) to see calls and handle time.');
  }

  const sink = { lines: notes, problems: problems };
  if (cfg.FIRST_LOAD_SHEET.ENABLED) fetchFirstLoadSheet_(data, sink, fromYmd, toYmd);
  if (cfg.MOMENTUM.MODE === 'sheet') fetchMomentumSheet_(data, sink);
  else if (cfg.MOMENTUM.MODE === 'api') fetchMomentumApi_(range.fromIso, range.toIso, data, sink);

  // Auto points for the dashboard: earned per agent, possible from working days
  if (cfg.POINTS && cfg.POINTS.AUTO) {
    const fromDate = new Date(ymdToMs_(fromYmd));
    const toDate = new Date(ymdToMs_(toYmd));
    const wd = countWorkingDays_(fromDate, toDate);
    const possible = wd * cfg.POINTS.DAILY_TARGET;
    Object.keys(data).forEach(function (name) {
      const a = data[name];
      if (a.outbound !== null && a.outbound !== undefined) {
        a.cols['Points Earned'] = Math.round(
          ((a.outbound || 0) * cfg.POINTS.PER_OUTBOUND_CALL +
           ((a.handleSec || 0) / 60) * cfg.POINTS.PER_TALK_MINUTE) * 100) / 100;
        a.cols['Points Possible (MTD)'] = possible;
      }
    });
    notes.push('Points: ' + possible + ' possible for ' + fromYmd + ' to ' + toYmd +
      ' (' + wd + ' working days x ' + cfg.POINTS.DAILY_TARGET + ').');
  }

  const result = {
    ok: true, from: fromYmd, to: toYmd, cached: false,
    generatedAt: Utilities.formatDate(now, TZ, 'EEE, MMM d yyyy h:mm a') + ' ET',
    agents: data, notes: notes, problems: problems
  };
  try { cache.put(cacheKey, JSON.stringify(result), 300); } catch (e) { /* too big — skip */ }
  return result;
}

function ymdToMs_(ymd) {
  const p = String(ymd).split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]).getTime();
}

/* ========================= MEETING DOC + SCHEDULE ========================= */

// Builds/refreshes the meeting doc — today by default, or any date (backfill).
function apiRunMeetingPack(forDateYmd) {
  let d;
  if (forDateYmd) {
    const p = String(forDateYmd).split('-').map(Number);
    d = new Date(p[0], p[1] - 1, p[2]);
  }
  return createMeetingPack(d);
}

function apiGetSchedule() {
  let count = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'createMeetingPack') count++;
  });
  return { count: count, installed: count >= 3 };
}

function apiInstallSchedule() { installSchedule(); return apiGetSchedule(); }
function apiRemoveSchedule() { removeSchedule(); return apiGetSchedule(); }

/*===============================================================================
  TOOLBOX — one-time helper functions. Run them from the editor dropdown.
  Safe to leave here; they never run on their own.
===============================================================================*/

/* Lists every RingCentral user: extension number | name | internal ID.
   The internal ID (the long number) is what goes in Settings -> Agents. */
function listRingCentralExtensions() {
  const CONFIG = getCfg_();
  const rc = CONFIG.RINGCENTRAL;
  const token = rcToken_(rc);
  let page = 1;
  while (page < 20) {
    const url = rc.SERVER + '/restapi/v1.0/account/~/extension?perPage=300&page=' + page;
    const resp = UrlFetchApp.fetch(url, {
      method: 'get', muteHttpExceptions: true,
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
    });
    if (resp.getResponseCode() !== 200) {
      Logger.log('HTTP ' + resp.getResponseCode() + ': ' + resp.getContentText());
      return;
    }
    const body = JSON.parse(resp.getContentText());
    (body.records || []).forEach(function (u) {
      Logger.log('ext ' + u.extensionNumber + ' | ' + u.name + ' | ID ' + u.id);
    });
    if (body.navigation && body.navigation.nextPage) page++; else break;
  }
  Logger.log('DONE — copy this list and send it to your assistant.');
}

/* Lists every RingCentral phone number and which extension owns it.
   Used to find the Social Media Lead line's number (ext 78). */
function listRingCentralPhoneNumbers() {
  const CONFIG = getCfg_();
  const rc = CONFIG.RINGCENTRAL;
  const token = rcToken_(rc);
  let page = 1;
  while (page < 20) {
    const url = rc.SERVER + '/restapi/v1.0/account/~/phone-number?perPage=300&page=' + page;
    const resp = UrlFetchApp.fetch(url, {
      method: 'get', muteHttpExceptions: true,
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
    });
    if (resp.getResponseCode() !== 200) {
      Logger.log('HTTP ' + resp.getResponseCode() + ': ' + resp.getContentText());
      return;
    }
    const body = JSON.parse(resp.getContentText());
    (body.records || []).forEach(function (p) {
      Logger.log(p.phoneNumber + ' | ' + (p.type || '') + ' | ext: ' +
        (p.extension ? p.extension.extensionNumber : '?') + ' | ' + (p.label || ''));
    });
    if (body.navigation && body.navigation.nextPage) page++; else break;
  }
  Logger.log('DONE — find the Social Media Lead (ext 78) number and paste it into Settings -> RingCentral -> Social media line number.');
}

/* Lists Momentum pipelines + stages, dumps RAW deals from the mapped stages
   (where the carrier/quote data + owner IDs live), tries the team list (with
   retry + per-user fallback) and one full contact. Run and send ALL output. */
function listMomentumStages() {
  const CONFIG = getCfg_();
  const m = CONFIG.MOMENTUM;
  if (!m.API_TOKEN) { Logger.log('No Momentum API token set (Settings -> Momentum).'); return; }

  // ---- Location ID: Settings first, then auto-detect (with logging) ----
  let locationId = sanitizeLocationId_(m.LOCATION_ID);
  if (locationId) {
    Logger.log('LOCATION ID (from Settings): ' + locationId);
  } else {
    Logger.log('Location ID not set in Settings — auto-detecting...');
    try {
      const cResp = ghlGet_(m, '/contacts/', '2021-07-28', { limit: 1 });
      Logger.log('contacts probe: HTTP ' + cResp.getResponseCode());
      if (cResp.getResponseCode() === 200) {
        const found = ghlFindLocationId_(JSON.parse(cResp.getContentText()));
        if (found) locationId = found;
        else Logger.log('token can read contacts, but the account has none yet');
      } else {
        Logger.log('   ' + ghlErrText_(cResp));
      }
    } catch (e) { Logger.log('contacts probe error: ' + e); }
    if (locationId) Logger.log('AUTO-DETECTED Location ID: ' + locationId);
  }
  if (!locationId) {
    Logger.log('Could not auto-detect the Location ID — set it by hand:');
    Logger.log('1. Open Momentum and click into your location (the main workspace).');
    Logger.log('2. The web ADDRESS bar shows something like .../location/AbC123xYz/... — the code after /location/ is the Location ID.');
    Logger.log('3. Copy the whole address (or just the code) into the Dashboard: Settings -> Momentum -> Location ID -> Save.');
    Logger.log('4. Run listMomentumStages again.');
    Logger.log('DONE (partial) — send ALL of this output to your assistant.');
    return;
  }

  // ---- pipelines + stages ----
  const pipeByKey = {};
  try {
    const pResp = ghlGet_(m, '/opportunities/pipelines', 'v3', { locationId: locationId });
    Logger.log('pipelines HTTP ' + pResp.getResponseCode());
    if (pResp.getResponseCode() !== 200) {
      Logger.log(ghlErrText_(pResp));
      return;
    }
    const pipelines = JSON.parse(pResp.getContentText()).pipelines || [];
    Logger.log(pipelines.length + ' pipeline(s):');
    pipelines.forEach(function (p) {
      pipeByKey[ghlNorm_(p.name)] = p;
      Logger.log('PIPELINE: ' + p.name + ' (id ' + p.id + ')');
      (p.stages || []).forEach(function (s) {
        Logger.log('   stage: ' + s.name + ' (id ' + s.id + ')');
      });
    });
  } catch (e) { Logger.log('pipelines failed: ' + e); return; }

  // ---- RAW deals from each mapped stage (quote data + owner IDs) ----
  const seenIds = {};
  let firstContactId = '', quoteContactId = '', quoteOpps = null;
  const map = m.PIPELINE_MAP || {};
  Object.keys(map).forEach(function (col) {
    const cfg = map[col];
    if (!cfg || !cfg.pipeline) return;
    const stageList = ghlMappingStages_(cfg).filter(Boolean);
    if (!stageList.length) return;
    const p = pipeByKey[ghlNorm_(cfg.pipeline)];
    if (!p) { Logger.log('MAP "' + col + '": pipeline "' + cfg.pipeline + '" NOT FOUND'); return; }
    stageList.forEach(function (stageName) {
      let stage = null;
      (p.stages || []).forEach(function (s) { if (ghlNorm_(s.name) === ghlNorm_(stageName)) stage = s; });
      if (!stage) { Logger.log('MAP "' + col + '": stage "' + stageName + '" NOT FOUND in ' + p.name); return; }
      try {
        const rResp = ghlGet_(m, '/opportunities/search', 'v3',
          { locationId: locationId, pipelineId: p.id, pipelineStageId: stage.id,
            status: cfg.status || 'all', limit: 100 });
        if (rResp.getResponseCode() !== 200) {
          Logger.log('MAP "' + col + '" (' + stageName + '): search HTTP ' + rResp.getResponseCode() + ' — ' + ghlErrText_(rResp));
          return;
        }
        const opps = JSON.parse(rResp.getContentText()).opportunities || [];
        if (col === 'Lead/Ins Quotes') quoteOpps = opps;
        Logger.log('MAP "' + col + '" = ' + p.name + ' / "' + String(stage.name).trim() + '" / status ' +
          (cfg.status || 'any') + ': ' + opps.length + ' deal(s)');
        const byOwner = {};
        opps.forEach(function (o) {
          const uid = o.assignedTo || '(none)';
          byOwner[uid] = (byOwner[uid] || 0) + 1;
          if (o.assignedTo) seenIds[o.assignedTo] = true;
          if (!firstContactId && o.contactId) firstContactId = o.contactId;
          if (col === 'Lead/Ins Quotes' && !quoteContactId && o.contactId) quoteContactId = o.contactId;
        });
        Object.keys(byOwner).forEach(function (uid) {
          Logger.log('   owner ' + uid + ': ' + byOwner[uid] + ' deal(s)');
        });
        opps.slice(0, 3).forEach(function (o, i) {
          Logger.log('   --- ' + col + ' sample ' + (i + 1) + ' RAW ---');
          Logger.log(JSON.stringify(o, null, 2).substring(0, 2500));
        });
      } catch (e) { Logger.log('MAP "' + col + '" (' + stageName + ') sample failed: ' + e); }
      Utilities.sleep(300);
    });
  });

  // ---- team users (retry + per-user fallback) ----
  const usersRes = ghlGetUsers_(m, Object.keys(seenIds), locationId);
  if (usersRes.err) Logger.log('users LIST failed: ' + usersRes.err);
  const userIds = Object.keys(usersRes.users);
  if (userIds.length) {
    Logger.log(userIds.length + ' user(s) resolved:');
    userIds.forEach(function (id) { Logger.log('USER: ' + usersRes.users[id] + ' | ID ' + id); });
  } else {
    Logger.log("No user names could be read — paste each agent's Momentum user ID (from the owner lines above) into Settings -> Agents.");
  }

  // ---- one full contact (quotes may live in contact custom fields) ----
  const contactProbe = quoteContactId || firstContactId;
  if (contactProbe) {
    const r = ghlFetchContact_(m, contactProbe);   // 2021-07-28, then v3
    Logger.log('contact detail (' + contactProbe + '): HTTP ' + r.code +
      (r.err ? ' — ' + r.err : '') +
      (r.code === 403 || r.code === 401
        ? '  <-- THE TOKEN CANNOT READ CONTACTS: Momentum -> Settings -> Private Integrations -> edit the QP integration -> select the Contacts / View scope -> Update. If this persists, Rotate the token (or create a new integration with ALL scopes) and paste the new token into Dashboard -> Settings -> Momentum.'
        : ''));
    if (r.contact) {
      Logger.log(JSON.stringify(r.contact, null, 2).substring(0, 2500));
    }
  }

  // ---- v2.15.2: every Lead/Ins Quotes lead, fully dissected — where do
  //      its quotes live? Opportunity fields, every contact custom field,
  //      and the conversation scan, one block per lead. This is the output
  //      that pins the exact field when counts and the CRM disagree. ----
  if (quoteOpps && quoteOpps.length) {
    const ctx = ghlRunCache_().contacts;
    Logger.log('=== LEAD/INS QUOTES LEADS: ' + quoteOpps.length +
      ' lead(s) — opportunity fields, contact fields, conversations ===');
    quoteOpps.slice(0, 15).forEach(function (o, i) {
      Logger.log('LEAD ' + (i + 1) + ': ' + (o.name || '(unnamed)') +
        ' | contact ' + (o.contactId || '(none)') +
        ' | value ' + (o.monetaryValue || 0) +
        ' | opp custom fields: ' +
        JSON.stringify(o.fields || o.customFields || o.custom_fields || []).substring(0, 300));
      const cid = o.contactId || o.contact_id || '';
      if (!cid) { Logger.log('   (no contact linked — quotes cannot attach to this lead)'); return; }
      const r = ghlFetchContact_(m, cid);
      if (!r.contact) {
        Logger.log('   contact read FAILED: HTTP ' + r.code + (r.err ? ' — ' + r.err.substring(0, 90) : ''));
        return;
      }
      const ct = r.contact;
      Logger.log('   contact: ' + (ct.name || '(no name)') + ' | ' + (ct.email || 'no email') +
        ' | ' + (ct.phone || 'no phone'));
      const cfs = ct.customFields || ct.custom_fields || [];
      if (!cfs.length) {
        Logger.log('   contact custom fields: NONE (no file-upload fields are set)');
      } else {
        cfs.forEach(function (f) {
          const key = f.key || f.name || f.id || '(field)';
          const val = f.field_value !== undefined ? f.field_value : f.value;
          Logger.log('   cf ' + key + ' = ' + JSON.stringify(val).substring(0, 160));
        });
      }
      // v2.20: the contact's Docs & Files panel — where quote PDFs live
      //      when Documents & Contracts is empty.
      const panel = ghlContactDocsFiles_(m, locationId, cid, ctx);
      if (panel.skipped) {
        Logger.log('   Docs & Files: SKIPPED (media lookup budget reached)');
      } else if (panel.fail) {
        Logger.log('   Docs & Files: read FAILED — code ' + panel.code +
          (panel.err ? ' — ' + String(panel.err).substring(0, 90) : '') +
          ((panel.code === 403 || panel.code === 401)
            ? '  <-- THE TOKEN CANNOT READ THE MEDIA STORAGE: edit the QP Private Integration -> tick Media Storage / View (medias.readonly) -> Update. If this persists, Rotate the token (or create a new integration with ALL scopes) and paste the new token into Dashboard -> Settings -> Momentum.'
            : ''));
      } else {
        Logger.log('   Docs & Files: ' + panel.total + ' file(s) in the panel, ' +
          panel.count + ' carrier/quote-named' +
          (panel.names.length ? ' — e.g. ' + panel.names.join(' | ').substring(0, 150) : '') +
          (panel.total === 0
            ? ' (empty panel — if the CRM UI shows files here, tell your assistant)'
            : ''));
      }
      const conv = ghlConversationAttachments_(m, locationId, cid, ctx);
      if (conv.skipped) {
        Logger.log('   conversations: SKIPPED (conversation lookup budget reached)');
      } else if (conv.fail) {
        Logger.log('   conversations: read FAILED — HTTP ' + conv.code +
          (conv.err ? ' — ' + String(conv.err).substring(0, 90) : '') +
          ((conv.code === 403 || conv.code === 401)
            ? '  <-- THE TOKEN CANNOT READ CONVERSATIONS: edit the QP Private Integration -> tick Conversations / View AND Conversation Messages / View -> Update. If this persists, Rotate the token (or create a new integration with ALL scopes) and paste the new token into Dashboard -> Settings -> Momentum.'
            : ''));
      } else {
        Logger.log('   conversations: ' + conv.threads + ' thread(s), ' + conv.messages +
          ' message(s) scanned, ' + conv.count + ' attachment(s) the agent sent' +
          (conv.received ? ' + ' + conv.received + ' customer-sent (not counted)' : '') +
          ((conv.names && conv.names.length) ? ' — ' + conv.names.join(' | ').substring(0, 150)
            : (conv.sample ? ' — e.g. ' + conv.sample.substring(0, 100) : '')) +
          (conv.shapeNote ? ' [unrecognized response: ' + conv.shapeNote + ']' : ''));
      }
      Utilities.sleep(150);
    });
    if (quoteOpps.length > 15) {
      Logger.log('(... ' + (quoteOpps.length - 15) + ' more lead(s) not dissected)');
    }
  }

  // ---- Documents & Contracts (quotes sent as documents live here).
  //      v2.16: probed under BOTH API versions, and an unrecognized body is
  //      dumped raw so the exact response can be wired up. ----
  ['v3', '2021-07-28'].forEach(function (ver) {
    try {
      const dResp = ghlGet_(m, '/proposals/document', ver,
        { locationId: locationId, limit: 20, skip: 0 });
      const code = dResp.getResponseCode();
      Logger.log('documents (Documents & Contracts, version ' + ver + ', first page): HTTP ' + code);
      if (code !== 200) {
        Logger.log('   ' + ghlErrText_(dResp));
        return;
      }
      const raw = dResp.getContentText();
      let dBody = null;
      try { dBody = JSON.parse(raw); } catch (eJ) { dBody = null; }
      const docs = dBody && (Array.isArray(dBody.documents) ? dBody.documents :
        Array.isArray(dBody.proposals) ? dBody.proposals :
        Array.isArray(dBody.data) ? dBody.data :
        Array.isArray(dBody.docs) ? dBody.docs : null);
      if (!docs) {
        Logger.log('   UNRECOGNIZED response shape — raw body (first 300 chars): ' +
          String(raw).substring(0, 300));
        return;
      }
      Logger.log('documents total: ' + (dBody.total !== undefined ? dBody.total : '?') +
        ', first page: ' + docs.length +
        (Number(dBody.total || 0) === 0 && docs.length === 0
          ? ' — the CRM reports NO Documents & Contracts records (if you can see quote PDFs there in the UI, tell your assistant: the token may lack document access).'
          : ''));
      docs.slice(0, 15).forEach(function (d) {
        Logger.log('DOC: ' + (d.name || '(unnamed)') + ' | type ' + (d.type || '?') +
          ' | status ' + (d.status || '?') + ' | created ' + (d.createdAt || '?') +
          ' | recipients ' + ((d.recipients || []).map(function (rr) {
            return rr.contactName || rr.email || rr.id;
          }).join(', ') || 'none'));
      });
    } catch (e) {
      Logger.log('documents dump (version ' + ver + ') failed: ' + e);
    }
    Utilities.sleep(200);
  });

  // ---- v2.20/21: media storage probe — the SAME location-wide /medias/files
  //      query the Docs & Files index uses (both versions), so the true
  //      shape of the response is on record; plus a type=image probe to
  //      learn whether image files (JPG/PNG quotes) need a separate read. ----
  ['v3', '2023-02-21'].forEach(function (ver) {
    try {
      const mResp = ghlGet_(m, '/medias/files', ver,
        { altType: 'location', altId: locationId, type: 'file',
          sortBy: 'updatedAt', sortOrder: 'desc', limit: '20' });
      const mCode = mResp.getResponseCode();
      Logger.log('media storage (location-wide, version ' + ver + '): HTTP ' + mCode);
      if (mCode !== 200) {
        Logger.log('   ' + ghlErrText_(mResp) +
          ((mCode === 403 || mCode === 401)
            ? '  <-- same fix: Media Storage / View (medias.readonly) scope.'
            : ''));
        return;
      }
      const mRaw = mResp.getContentText();
      let mBody = null;
      try { mBody = JSON.parse(mRaw); } catch (eJ) { mBody = null; }
      const mFiles = mBody && (Array.isArray(mBody.files) ? mBody.files :
        Array.isArray(mBody.data) ? mBody.data : null);
      if (!mFiles) {
        Logger.log('   UNRECOGNIZED response shape — raw body (first 300 chars): ' +
          String(mRaw).substring(0, 300));
        return;
      }
      Logger.log('media storage files (first 20): ' + mFiles.length +
        (mBody.total !== undefined ? ' of ' + mBody.total : ''));
      mFiles.slice(0, 20).forEach(function (f) {
        Logger.log('FILE: ' + (f.name || '(unnamed)') +
          ' | altType ' + (f.altType || '?') + ' | altId ' + (f.altId || '?') +
          ' | parent ' + (f.parentId || '-') +
          ' | url ' + String(f.url || f.path || '').split(/[?#]/)[0].substring(0, 90));
      });
    } catch (e) {
      Logger.log('media storage probe (version ' + ver + ') failed: ' + e);
    }
    Utilities.sleep(200);
  });
  // image-type probe: quote files uploaded as JPG/PNG may sit under a
  // different type than 'file' — one call shows whether that is so.
  try {
    const iResp = ghlGet_(m, '/medias/files', 'v3',
      { altType: 'location', altId: locationId, type: 'image',
        sortBy: 'updatedAt', sortOrder: 'desc', limit: '10' });
    const iCode = iResp.getResponseCode();
    Logger.log('media storage (type=image, v3): HTTP ' + iCode);
    if (iCode === 200) {
      const iRaw = iResp.getContentText();
      let iBody = null;
      try { iBody = JSON.parse(iRaw); } catch (eJ) { iBody = null; }
      const iFiles = iBody && (Array.isArray(iBody.files) ? iBody.files :
        Array.isArray(iBody.data) ? iBody.data : null);
      if (iFiles) {
        Logger.log('image files (first 10): ' + iFiles.length);
        iFiles.slice(0, 10).forEach(function (f) {
          Logger.log('IMG: ' + (f.name || '(unnamed)') +
            ' | altType ' + (f.altType || '?') + ' | altId ' + (f.altId || '?'));
        });
      } else {
        Logger.log('   UNRECOGNIZED image response — raw body (first 300 chars): ' +
          String(iRaw).substring(0, 300));
      }
    } else {
      Logger.log('   ' + ghlErrText_(iResp));
    }
  } catch (e) {
    Logger.log('image-type probe failed: ' + e);
  }
  Logger.log('DONE — send ALL of this output to your assistant.');
}

/* SOCIAL MEDIA QUEUE diagnostic — run this and send ALL of the output to
   your assistant. Lists every call queue, finds the Social Media Lead queue,
   tries every request format RingCentral accepts, and dumps the raw per-user
   records with answered counts. */
function testSocialQueue() {
  const CONFIG = getCfg_();
  const rc = CONFIG.RINGCENTRAL;
  if (!rc.CLIENT_ID || !rc.CLIENT_SECRET || !rc.JWT) {
    Logger.log('RingCentral credentials missing (Settings -> RingCentral).');
    return;
  }
  const token = rcToken_(rc);

  // ---- 1. every call queue on the account --------------------------------
  let social = null;
  try {
    const url = rc.SERVER + '/restapi/v1.0/account/~/extension?type=Department&perPage=300';
    const resp = UrlFetchApp.fetch(url, {
      method: 'get', muteHttpExceptions: true,
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/json' }
    });
    Logger.log('queue list HTTP ' + resp.getResponseCode());
    if (resp.getResponseCode() !== 200) {
      Logger.log(resp.getContentText().substring(0, 300));
      return;
    }
    const recs = (JSON.parse(resp.getContentText()).records) || [];
    recs.forEach(function (e) {
      Logger.log('QUEUE: ' + e.name + ' | ext ' + e.extensionNumber + ' | id ' + e.id);
      if (!social && /social/i.test(String(e.name || ''))) social = e;
    });
  } catch (e) { Logger.log('queue list failed: ' + e); return; }
  if (!social) {
    Logger.log('NO queue with "social" in its name — the Social Media Lead may not be set up as a call queue.');
    Logger.log('DONE (partial) — send ALL of this output to your assistant.');
    return;
  }
  Logger.log('SOCIAL QUEUE: ' + social.name + ' | ext ' + social.extensionNumber + ' | id ' + social.id);

  // ---- 2. month-to-date range --------------------------------------------
  const now = new Date();
  const fromYmd = Utilities.formatDate(now, TZ, 'yyyy-MM') + '-01';
  const toYmd = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const range = etDayRangeToUtcIso_(fromYmd, toYmd);
  let toIso = range.toIso;
  const nowIso = Utilities.formatDate(new Date(), 'UTC', "yyyy-MM-dd'T'HH:mm:ss'Z'");
  if (new Date(toIso).getTime() > Date.now()) toIso = nowIso;   // RC ANL-302: no future timeTo
  const baseBody = rcAnalyticsBody_(range.fromIso, toIso, null, false);

  // ---- 3. PRODUCTION source: the queue's own call log --------------------
  // Prints what the meeting doc will fill in, plus EVERY leg of EVERY call.
  // The leg detail will show how RingCentral credits missed calls (it gave
  // the missed Sep 14 call to Carol Fields — not the last member rung).
  try {
    const res = rcSocialQueueAnswered_(token, rc, social, range.fromIso, toIso);
    Logger.log('QUEUE CALLS THIS MONTH: ' + res.calls + ' (' + res.answered + ' answered)');
    Logger.log(res.parsed);
    (res.legs || []).forEach(function (line) { Logger.log(line); });
    Logger.log('PER-AGENT COUNTS: ' + JSON.stringify(res.map));
  } catch (e) {
    Logger.log('queue call log failed: ' + e);
  }
  Logger.log('DONE — send ALL of this output to your assistant.');
}

/* Prints 3 raw RingCentral call records for the first agent with an ID set —
   shows exactly what fields the API returns (result, duration, etc.).
   Run this and send the output to your assistant if numbers ever look off. */
function dumpSampleCalls() {
  const CONFIG = getCfg_();
  const rc = CONFIG.RINGCENTRAL;
  const token = rcToken_(rc);
  const agent = CONFIG.AGENTS.filter(function (a) { return a.rcExtension; })[0];
  if (!agent) { Logger.log('No agent has a RingCentral ID set.'); return; }
  const url = rc.SERVER + '/restapi/v1.0/account/~/extension/' + encodeURIComponent(agent.rcExtension) +
    '/call-log?view=Detailed&direction=Outbound&perPage=3&page=1' +
    '&dateFrom=' + monthStartUtcIso_(new Date());
  const resp = rcGet_(url, token);
  Logger.log('HTTP ' + resp.getResponseCode() + ' — agent: ' + agent.name);
  const body = JSON.parse(resp.getContentText());
  (body.records || []).forEach(function (r, i) {
    Logger.log('--- record ' + (i + 1) + ' ---');
    Logger.log('result: ' + r.result + ' | duration: ' + r.duration +
      ' | startTime: ' + r.startTime + ' | to: ' + (r.to ? r.to.phoneNumber : '?'));
    Logger.log(JSON.stringify(r).substring(0, 900));
  });
  Logger.log('DONE — send this to your assistant.');
}

/* Runs the RingCentral Analytics aggregate request MONTH-TO-DATE and logs
   the RAW responses: current endpoint, legacy endpoint (talk time), and the
   Social Media line. Shows exactly which fields the API returns.
   Run once and send ALL of the output to your assistant. */
function dumpAnalyticsResponse() {
  const CONFIG = getCfg_();
  const rc = CONFIG.RINGCENTRAL;
  if (!rc.CLIENT_ID || !rc.CLIENT_SECRET || !rc.JWT) { Logger.log('RingCentral credentials missing.'); return; }
  const now = new Date();
  const toYmd = Utilities.formatDate(now, TZ, 'yyyy-MM-dd');
  const fromYmd = Utilities.formatDate(now, TZ, 'yyyy-MM') + '-01';
  const range = etDayRangeToUtcIso_(fromYmd, toYmd);
  try {
    const token = rcToken_(rc);

    // ---- current Analytics endpoint ----
    const records = rcAnalyticsRecords_(token, rc, rcAnalyticsBody_(range.fromIso, range.toIso, null, true));
    Logger.log('=== ANALYTICS API (month to date ' + fromYmd + ' to ' + toYmd + '): ' +
      records.length + ' user record(s) ===');
    for (let i = 0; i < Math.min(3, records.length); i++) {
      Logger.log('--- RECORD ' + (i + 1) + ' RAW ---');
      Logger.log(JSON.stringify(records[i], null, 2));
    }
    if (records.length) {
      Logger.log('--- PARSED SUMMARY (all users) ---');
      records.map(rcParseAnalyticsRecord_).forEach(function (p) {
        Logger.log(p.name + ' | ext ' + p.ext + ' | id ' + p.id + ' | total ' + p.totalCalls +
          ' = ' + p.outbound + ' out + ' + p.inbound + ' in | answered ' + p.answered +
          ' | origin int/ext ' + p.originInternal + '/' + p.originExternal +
          ' | missed ' + p.resultMissed + ' | vm ' + p.resultVoicemail +
          ' | handle ' + secondsToHMS_(p.handleSec) + ' (out ' + secondsToHMS_(p.handleSecOut) + ')');
      });
    }

    // ---- legacy Analytics endpoint (older connection — may carry talk time) ----
    try {
      const legacy = rcAnalyticsRecords_(token, rc, rcLegacyAnalyticsBody_(range.fromIso, range.toIso),
        '/analytics/phone/performance/v1/accounts/~/calls/aggregate');
      Logger.log('=== LEGACY ANALYTICS ENDPOINT: ' + legacy.length + ' user record(s) ===');
      if (legacy.length) {
        Logger.log('--- LEGACY RECORD 1 RAW ---');
        Logger.log(JSON.stringify(legacy[0], null, 2));
        legacy.map(rcParseAnalyticsRecord_).forEach(function (p) {
          Logger.log(p.name + ' | total ' + p.totalCalls + ' = ' + p.outbound + ' + ' + p.inbound +
            ' | handle ' + secondsToHMS_(p.handleSec) + ' (out ' + secondsToHMS_(p.handleSecOut) + ')');
        });
      }
    } catch (e) {
      Logger.log('LEGACY ENDPOINT failed: ' + e);
    }

    // ---- Social Media line ----
    const socialNum = normalizePhone_(rc.SOCIAL_MEDIA_NUMBER);
    if (socialNum) {
      const sRecs = rcAnalyticsRecords_(token, rc,
        rcAnalyticsBody_(range.fromIso, range.toIso, { calledNumbers: [socialNum] }, false));
      Logger.log('=== SOCIAL LINE ' + socialNum + ': ' + sRecs.length + ' user record(s) ===');
      if (sRecs.length) {
        Logger.log('--- SOCIAL RECORD 1 RAW ---');
        Logger.log(JSON.stringify(sRecs[0], null, 2));
        sRecs.map(rcParseAnalyticsRecord_).forEach(function (p) {
          Logger.log(p.name + ' | total ' + p.totalCalls + ' | answered ' + p.answered);
        });
      }
    }
    // ---- all company numbers (shows the Social line's real volume) ----
    try {
      const cnRecs = rcAnalyticsRecords_(token, rc,
        rcAnalyticsBody_(range.fromIso, range.toIso, null, false, 'CompanyNumbers'));
      Logger.log('=== COMPANY NUMBERS: ' + cnRecs.length + ' number record(s) ===');
      if (cnRecs.length) {
        Logger.log('--- NUMBER RECORD 1 RAW ---');
        Logger.log(JSON.stringify(cnRecs[0], null, 2));
        cnRecs.map(rcParseAnalyticsRecord_).forEach(function (p) {
          Logger.log((p.name || p.ext || p.id) + ' | total ' + p.totalCalls +
            ' = ' + p.outbound + ' out + ' + p.inbound + ' in | answered ' + p.answered);
        });
      }
    } catch (e) {
      Logger.log('COMPANY NUMBERS failed: ' + e);
    }
    Logger.log('DONE — send ALL of this output to your assistant.');
  } catch (e) {
    Logger.log('FAILED: ' + e);
    Logger.log('If this is HTTP 403 / access denied: add the "Analytics" scope in the RingCentral Developer Console (your app -> Scopes), save, then run again.');
  }
}

/* Logs the layout of the First Load Factored Google Sheet — every tab name
   plus its first 20 rows x 10 columns — so the agent-name and value columns
   can be identified. Run once and send the output to your assistant. */
function dumpFirstLoadSheet() {
  const CONFIG = getCfg_();
  const fl = CONFIG.FIRST_LOAD_SHEET;
  if (!fl.SPREADSHEET_ID) { Logger.log('First Load sheet ID is not set in Settings.'); return; }
  const ss = SpreadsheetApp.openById(extractSpreadsheetId_(fl.SPREADSHEET_ID));
  Logger.log('Spreadsheet: "' + ss.getName() + '"');
  ss.getSheets().forEach(function (sheet) {
    Logger.log('');
    Logger.log('=== TAB "' + sheet.getName() + '" (' + sheet.getLastRow() + ' rows x ' +
      sheet.getLastColumn() + ' columns) ===');
    if (sheet.getLastRow() > 0 && sheet.getLastColumn() > 0) {
      const rows = Math.min(20, sheet.getLastRow());
      const cols = Math.min(10, sheet.getLastColumn());
      sheet.getRange(1, 1, rows, cols).getValues().forEach(function (row, i) {
        Logger.log('row ' + (i + 1) + ': ' +
          row.map(function (v) { return v === '' ? '·' : String(v); }).join(' | '));
      });
    }
  });
  Logger.log('DONE — send this output to your assistant.');
}
