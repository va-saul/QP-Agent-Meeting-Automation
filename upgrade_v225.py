#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.25 — the meeting-doc column "Term Sheets" becomes "SIGNED FACTORING APP"
and it is mapped to the Factoring pipeline's "Signed Decipher App & Contracts"
stage.

What this patch does (all in Code.gs + the Node copy Code.gs.js):
  1. New canonical column name everywhere: 'Signed Factoring App'
     (SIGNED_FACTORING_APP_COL) with 'SIGNED_FACTORING_APP_LEGACY_COL'
     ('Term Sheets') kept as a migration key so an older saved Settings copy,
     a Google-Sheet Momentum tab or an older meeting doc still resolve.
  2. Doc column lookup accepts every spelling of the new header:
     "SIGNED FACTORING APP", "Signed Factoring Application", "Signed
     Factoring App & Contracts", "Factored App", and the old "Term Sheet(s)".
     The script also RENAMES the header cell in the meeting doc to
     "SIGNED FACTORING APP" so the doc matches the meeting's language.
  3. PIPELINE_MAP: Signed Factoring App <- pipeline 'Factoring Prospect',
     stages ['Signed Decipher App & Contracts'], window 'active' (worked in
     the month). The old Term Sheets mapping is migrated on load (its
     pipeline is reused, its stage/stages are replaced), so a saved Settings
     copy can never resurrect Follow up / Dead counting.
  4. Bonus metric 'termSheets' -> 'signedFactoringApp' (old value still
     accepted); the default bonus program row is renamed.
  5. Every morning-email line, the Momentum "not touched in the window"
     note and the dashboard now say "Signed Factoring App".
"""
import io, sys

PATHS = ['Code.gs', 'Code.gs.js']
src = io.open(PATHS[0], encoding='utf-8').read()
changes = []


def rep(old, new, label):
    global src
    n = src.count(old)
    if n != 1:
        print('ANCHOR %s: count=%d' % (label, n))
        sys.exit(1)
    src = src.replace(old, new, 1)
    changes.append(label)


# ---------------------------------------------------------------- 1) changelog
rep(
"""// v2.22 — FORMER AGENTS (Mark Brown, Todd Parker left). New setting""",
"""// v2.25 — TERM SHEETS -> SIGNED FACTORING APP. The meeting-doc column is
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
// v2.22 — FORMER AGENTS (Mark Brown, Todd Parker left). New setting""",
'1 changelog')

# ---------------------------------------------------------------- 2) metrics comment
rep(
"""  // metric types: outbound | handleTime | termSheets | firstLoad | leadIns |""",
"""  // metric types: outbound | handleTime | signedFactoringApp | firstLoad | leadIns |""",
'2 bonus metric list')

rep(
"""      { name: 'Highest Term Sheets Issued',     amount: '$200', type: 'termSheets' },""",
"""      { name: 'Highest Signed Factoring Apps',  amount: '$200', type: 'signedFactoringApp' },""",
'3 bonus program row')

# ---------------------------------------------------------------- 4) pipeline map default
rep(
"""      // v2.24: Follow up ONLY, worked in the window — the CRM's "Factoring
      // Opportunity Count Followup Stage" report (its range opens the day
      // before the 1st, hence graceDays: 1). User-confirmed 10/13/2026.
      'Term Sheets':     { pipeline: 'Factoring Prospect',     stages: ['Follow up'], status: '', window: 'active', graceDays: 1 },""",
"""      // v2.25: TERM SHEETS -> SIGNED FACTORING APP. The column is filled
      // from the Signed Decipher App & Contracts stage of the Factoring
      // pipeline (worked in the month, window 'active'). User-confirmed
      // 11/04/2026.
      'Signed Factoring App': { pipeline: 'Factoring Prospect', stages: ['Signed Decipher App & Contracts'], status: '', window: 'active' },""",
'4 pipeline map default')

# ---------------------------------------------------------------- 5) constants
rep(
"""const SHEET_FIELD_MATCHERS = [
  { field: 'Term Sheets',                test: /term\\s*sheet/i },""",
"""// v2.25: the meeting-doc column "Term Sheets" is now "Signed Factoring App".
// The old name is kept everywhere a saved Settings copy, a Google-Sheet tab
// or an older meeting doc may still carry it.
const SIGNED_FACTORING_APP_COL = 'Signed Factoring App';
const SIGNED_FACTORING_APP_LEGACY_COL = 'Term Sheets';

const SHEET_FIELD_MATCHERS = [
  { field: SIGNED_FACTORING_APP_COL,     test: /signed\\s*factor|factoring\\s*app|factored\\s*app|term\\s*sheet/i },""",
'5 sheet field matcher')

rep(
"""const FIELD_TO_COLKEY = {
  'Term Sheets': 'termSheets',""",
"""const FIELD_TO_COLKEY = {
  'Signed Factoring App': 'signedFactoringApp',""",
'6 field to colkey')

# ---------------------------------------------------------------- 7) getCfg_ migration
rep(
"""    fixMap_('Term Sheets', 'pipeline', 'Factoring', 'Factoring Prospect');
    fixMap_('Policies Bound', 'stage', 'Closed', 'Closed sale');
    fixMap_('Premium Written', 'stage', 'Closed', 'Closed sale');""",
"""    fixMap_(SIGNED_FACTORING_APP_COL, 'pipeline', 'Factoring', 'Factoring Prospect');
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
    }""",
'7 getCfg_ migration')

# ---- the v2.16/v2.19/v2.24 Term Sheets block is replaced by the v2.25 note
rep(
"""    // v2.16: stage-count columns count the WHOLE stage. The CRM's own
    // Follow-up reports include leads created in earlier months; a 'month'
    // window dropped 5 of 9 factoring and 4 of 8 insurance Follow-up leads
    // from the 092626 meeting. User-confirmed 092726. Policies/Premium stay
    // 'month' (won this month) — they matched the CRM Won report.
    // v2.19: Term Sheets = Follow up + Dead worked this month (the CRM's
    // Sep report counts a deal that was worked and then died — Twisted
    // Express). User-confirmed 092726: 1 Daisy, 4 Ella, 1 Mark, 3 Matthew,
    // 1 Todd.
    // v2.24: Follow up ONLY again — the CRM's Followup Stage report is the
    // agreed source (10/13: Ella 1, Matthew 1; the Dead rule gave 5 / 15).
    if (pm['Term Sheets']) {
      if (pm['Term Sheets'].window === 'month' || pm['Term Sheets'].window === 'all') {
        pm['Term Sheets'].window = 'active';
      }
      const tsStages = (pm['Term Sheets'].stages || []).filter(function (st) {
        return !/^dead/i.test(String(st || '').trim());
      });
      pm['Term Sheets'].stages = tsStages.length ? tsStages : ['Follow up'];
      if (pm['Term Sheets'].graceDays === undefined) pm['Term Sheets'].graceDays = 1;
    }""",
"""    // v2.25: the Signed Factoring App column counts the deals WORKED in the
    // window at the Signed Decipher App & Contracts stage (the CRM's own
    // stage reports include deals created earlier that were worked in the
    // period). A stored 'month' / 'all' window is lifted to 'active'.
    if (pm[SIGNED_FACTORING_APP_COL]) {
      const sf = pm[SIGNED_FACTORING_APP_COL];
      if (sf.window === 'month' || sf.window === 'all' || !sf.window) sf.window = 'active';
      sf.stages = [SIGNED_FACTORING_APP_DEFAULT_STAGE];
      sf.stage = SIGNED_FACTORING_APP_DEFAULT_STAGE;
      delete sf.graceDays;
    }""",
'8 getCfg_ window rule')

# ---------------------------------------------------------------- 9) default stage constant
rep(
"""const SIGNED_FACTORING_APP_LEGACY_COL = 'Term Sheets';""",
"""const SIGNED_FACTORING_APP_LEGACY_COL = 'Term Sheets';
const SIGNED_FACTORING_APP_DEFAULT_STAGE = 'Signed Decipher App & Contracts';
const SIGNED_FACTORING_APP_DEFAULT_PIPELINE = 'Factoring Prospect';""",
'9 default stage constants')

# ---------------------------------------------------------------- 10) doc header
rep(
"""    else if (h.indexOf('term sheet') > -1) col.termSheets = c;""",
"""    // v2.25: the column is "SIGNED FACTORING APP" in the doc; every spelling
    // (and the old "Term Sheets") resolves to it.
    else if (/term\\s*sheet|signed\\s*factor|factoring\\s*app|factored\\s*app/.test(h)) col.termSheets = c;""",
'10 doc header match')

# ---------------------------------------------------------------- 11) header rename in the doc
rep(
"""  // ---- v2.22: rows of agents who LEFT are removed. The new doc is a copy of""",
"""  // ---- v2.25: rename the column header to "SIGNED FACTORING APP" ---------
  // The doc is a copy of the previous meeting's doc, so its header still says
  // "Term Sheets". Rename it once per doc so the meeting table matches the
  // new wording; the Total row and formatting are untouched.
  if (col.termSheets !== undefined) {
    try {
      const hdrCell = headerRow.getCell(col.termSheets);
      const hdrText = String(hdrCell.getText() || '').trim();
      if (!/signed\\s*factor/i.test(hdrText)) {
        const et = hdrCell.editAsText();
        if (et) et.replaceText('(?i)term\\\\s*sheets?', 'SIGNED FACTORING APP');
        if (!/signed\\s*factor/i.test(String(hdrCell.getText() || ''))) {
          setCell_(table, 0, col.termSheets, 'SIGNED FACTORING APP');
        }
        summary.lines.push('Table: column header "' + (hdrText || '?') + '" renamed to "SIGNED FACTORING APP".');
      }
    } catch (eH2) {
      summary.problems.push('Table: could not rename the "Term Sheets" header to "SIGNED FACTORING APP" (' + eH2 + ').');
    }
  }

  // ---- v2.22: rows of agents who LEFT are removed. The new doc is a copy of""",
'11 header rename')

# ---------------------------------------------------------------- 12) momentum off line
rep(
"""    summary.lines.push('Momentum: OFF — Signed Factoring App, Quotes, Policies, Premium, Points kept from the previous doc (Part C / Settings).');""",
"""    summary.lines.push('Momentum: OFF — ' + SIGNED_FACTORING_APP_COL +
      ', Quotes, Policies, Premium, Points kept from the previous doc (Part C / Settings).');""",
'12 off line')

# ---------------------------------------------------------------- 13) window note
rep(
"""    Object.keys(windowSkipped).forEach(function (col) {
      if (col === 'Lead/Ins Quotes') {
        summary.lines.push('Momentum: ' + windowSkipped[col] + ' Follow-Up lead(s) not touched since ' +
          String(fromIso || '').substring(0, 10) + ' were EXCLUDED from Lead/Ins Quotes (stale leads). ' +
          'If one of them should count, it needs activity this month or tell your assistant.');
      } else {
        summary.lines.push('Momentum: ' + windowSkipped[col] + ' lead(s) not touched since ' +
          String(fromIso || '').substring(0, 10) + ' were EXCLUDED from ' + col + ' (stale leads).');
      }
    });""",
"""    Object.keys(windowSkipped).forEach(function (col) {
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
    }""",
'13 window note + stage line')

# ---------------------------------------------------------------- 14) bonus metric
rep(
"""    else if (type === 'termSheets') v = colNum(a, 'Term Sheets');""",
"""    // v2.25: 'termSheets' is the old name of this bonus metric — still read.
    else if (type === 'signedFactoringApp' || type === 'termSheets') v = colNum(a, SIGNED_FACTORING_APP_COL);""",
'14 bonus metric')

# ---------------------------------------------------------------- 15) colNum legacy fallback
rep(
"""  const colNum = function (a, col) {
    const v = (contest[a] && contest[a].cols) ? contest[a].cols[col] : null;
    if (v === null || v === undefined || v === '') return null;
    return parseNumber_(v);
  };""",
"""  const colNum = function (a, col) {
    const cols = (contest[a] && contest[a].cols) || {};
    const v = cols[col] !== undefined ? cols[col]
      : (col === SIGNED_FACTORING_APP_COL ? cols[SIGNED_FACTORING_APP_LEGACY_COL] : undefined);
    if (v === null || v === undefined || v === '') return null;
    return parseNumber_(v);
  };""",
'15 colNum legacy')

# ---------------------------------------------------------------- 16) bonus leaders label
rep(
"""    const fmtVal = function (v) {""",
"""    const fmtVal = function (v) {
      // v2.25: (kept generic — Signed Factoring App is a plain count)""",
'16 fmt note') if False else None

# ---------------------------------------------------------------- 16b) factoring cross-check uses the mapping
rep(
"""    try {
      const fp = pipeByKey[ghlNorm_('Factoring Prospect')];
      if (fp) {""",
"""    try {
      // v2.25: the cross-check follows the Signed Factoring App mapping's
      // pipeline rather than a hard-coded name.
      const sfCfg = map[SIGNED_FACTORING_APP_COL] || {};
      const fp = pipeByKey[ghlNorm_(sfCfg.pipeline || SIGNED_FACTORING_APP_DEFAULT_PIPELINE)];
      if (fp) {""",
'16b cross-check pipeline')

# ---------------------------------------------------------------- 17) doc-page footer wording (v2.19 comment in mapping loop)
rep(
"""      // which stage/status combos does the mapping need from this pipeline?
      // v2.19: a column may map to a LIST of stages (Term Sheets = Follow
      // up + Dead) — one combo per stage, de-duplicated across columns.""",
"""      // which stage/status combos does the mapping need from this pipeline?
      // v2.19: a column may map to a LIST of stages — one combo per stage,
      // de-duplicated across columns (v2.25: Signed Factoring App maps to
      // the single stage "Signed Decipher App & Contracts").""",
'17 combos comment')

# ---------------------------------------------------------------- 18) top-of-file summary line
rep(
""" *        - Term Sheets / Quotes / Policies / Premium         -> Momentum CRM""",
""" *        - Signed Factoring App / Quotes / Policies / Premium -> Momentum CRM""",
'18 summary list')

# ---------------------------------------------------------------- 19) former-agent table test hook kept
for p in PATHS:
    io.open(p, 'w', encoding='utf-8').write(src)
print('written to ' + ', '.join(PATHS))
for ch in changes:
    print(' - ' + ch)
