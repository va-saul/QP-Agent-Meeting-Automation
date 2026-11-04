#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Bring Code.gs up to the v2.24 body the user is running (NAME_ALIASES,
FORMER_AGENTS union, graceDays, BONUS auto-roll, First Load info line).

Idempotent-ish: every anchor must be present exactly once, otherwise the
script stops without writing.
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


# ---------------------------------------------------------------- 1) header
rep(
""" * v2.8 CHANGES (correction — agent rows STAY in the doc):""",
""" * v2.24 CHANGES (Term Sheets window + contest window + First Load polish):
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
 * v2.8 CHANGES (correction — agent rows STAY in the doc):""",
'changelog v2.24')

# ------------------------------------------------- 2) First Load NAME_ALIASES
rep(
"""  FIRST_LOAD_SHEET: {
    ENABLED: false,
    SPREADSHEET_ID: '',             // full URL also accepted (auto-cleaned)
    TAB_NAME: 'Sheet1',
    AGENT_COLUMN: 'A',
    VALUE_COLUMN: 'B'
    // If an agent appears more than once, the LAST row wins.
  },""",
"""  FIRST_LOAD_SHEET: {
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
  },""",
'I1 NAME_ALIASES default')

# ------------------------------------------------- 3) BONUS AUTO_ROLL_MONTH
rep(
"""    START: '2026-08-25',                       // contest window start (yyyy-MM-dd)
    END: '2026-09-30',                         // contest window end""",
"""    START: '2026-08-25',                       // contest window start (yyyy-MM-dd)
    END: '2026-09-30',                         // contest window end
    // v2.24: when the saved window has already ended, the next run rolls it
    // to the current calendar month (1st -> last day) automatically.
    AUTO_ROLL_MONTH: true,""",
'I2 BONUS AUTO_ROLL_MONTH')

# ------------------------------------------------- 4) PIPELINE_MAP defaults
rep(
"""    PIPELINE_MAP: {
      // v2.19: Follow up + Dead (a deal worked this month that then died
      // still earned its term sheet), window 'active' = worked this month.
      'Term Sheets':     { pipeline: 'Factoring Prospect',     stages: ['Follow up', 'Dead'], status: '', window: 'active' },""",
"""    PIPELINE_MAP: {
      // v2.24: Follow up ONLY, worked in the window — the CRM's "Factoring
      // Opportunity Count Followup Stage" report (its range opens the day
      // before the 1st, hence graceDays: 1). User-confirmed 10/13/2026.
      'Term Sheets':     { pipeline: 'Factoring Prospect',     stages: ['Follow up'], status: '', window: 'active', graceDays: 1 },""",
'I3 mapping default Term Sheets')

# ------------------------------------------------- 5) getCfg_ Term Sheets rule
rep(
"""    if (pm['Term Sheets']) {
      if (pm['Term Sheets'].window === 'month' || pm['Term Sheets'].window === 'all') {
        pm['Term Sheets'].window = 'active';
      }
      if (!pm['Term Sheets'].stages || !pm['Term Sheets'].stages.length) {
        pm['Term Sheets'].stages = ['Follow up', 'Dead'];
      }
    }""",
"""    // v2.24: Follow up ONLY again — the CRM's Followup Stage report is the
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
'I4 getCfg_ Term Sheets migration')

# ------------------------------------------------- 6) getCfg_ former union + bonus roll
rep(
"""  cfg.FORMER_AGENTS = normalizeNameList_(cfg.FORMER_AGENTS);
  const former = formerAgentSet_(cfg);""",
"""  // v2.24: contest window = the current calendar month once the saved one is over.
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
  const former = formerAgentSet_(cfg);""",
'I5 getCfg_ bonus roll + former union')

# ------------------------------------------------- 7) isFormerAgentName_ helper
rep(
"""function isFormerAgentName_(former, name) {""",
"""// v2.22: does a doc-table cell / CRM user name belong to an agent who left?
// "Mark Brown" and "Mark Brown (TL)" match; "Mark Brownlee" does not.
function isFormerAgentName_(former, name) {""",
'I6 isFormerAgentName_ comment') if False else None

# ------------------------------------------------- 8) fetchFirstLoadSheet_ body
rep(
"""    // ---- find the agent column: the one containing the most agent names ---
    let agentCol = -1, agentColHits = 0;
    for (let c = 0; c < values[0].length; c++) {
      if (c === flCol) continue;                     // the date column is not the agent column
      let hits = 0;
      for (let r = headerRow + 1; r < values.length; r++) {
        const cell = values[r][c];
        if (cell === '' || cell === null) continue;
        for (const name in data) {
          if (flMatchesAgent_(cell, name)) { hits++; break; }
        }
      }
      if (hits > agentColHits) { agentColHits = hits; agentCol = c; }
    }""",
"""    // ---- find the agent column: the one containing the most agent names ---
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
    }""",
'FL1 agent column aliases')

rep(
"""    // ---- count each agent's First Loads factored inside the date window ---
    const from = fromYmd || Utilities.formatDate(new Date(), TZ, 'yyyy-MM') + '-01';
    const to = toYmd || Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    for (const name in data) data[name].firstLoad = 0;
    let counted = 0, rowsWithAgent = 0;
    for (let r = headerRow + 1; r < values.length; r++) {
      const cell = values[r][agentCol];
      for (const name in data) {
        if (!flMatchesAgent_(cell, name)) continue;
        rowsWithAgent++;
        const key = flDateKey_(values[r][flCol]);
        if (key && key >= from && key <= to) { data[name].firstLoad++; counted++; }
        break;                                      // one row belongs to one agent
      }
    }
    const flParts = [];
    for (const name in data) {
      if (data[name].firstLoad) flParts.push(name.split(' ')[0] + ' ' + data[name].firstLoad);
    }
    summary.lines.push('First Load Factored: ' + counted + ' first load(s) factored ' + from + ' to ' + to +
      (flParts.length ? ' — ' + flParts.join(', ') : ' — no agents matched any rows') +
      ' (agent column: "' + String(values[headerRow][agentCol] || colIndexToLetter_(agentCol)) +
      '", date column: "' + String(values[headerRow][flCol] || 'First Load') + '", ' +
      rowsWithAgent + ' client rows have an agent).');""",
"""    // ---- count each agent's First Loads factored inside the date window ---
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
          const label = String(cell).replace(/\\s+/g, ' ').trim();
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
        badDates.push(hit.name.split(' ')[0] + ' "' + String(dateCell).replace(/\\s+/g, ' ').trim().substring(0, 40) + '"');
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
        ' — use the agent\\u2019s name as in Settings (e.g. "Matthew" or "Matthew Rademaker"), or add a nickname under' +
        ' Settings -> First Load Factored -> Name aliases (e.g. Matt = Matthew Rademaker).');
    }
    // v2.24: an info line, not a NEEDS ATTENTION item — such a row can never
    // change a count, and it is often not a date at all ("$795 ETF").
    if (badDates.length) {
      summary.lines.push('First Load: skipped ' + badDates.length + ' row(s) whose date cell is not a date — ' +
        badDates.join(', ') + ' (type a date there, e.g. ' + Utilities.formatDate(new Date(), TZ, 'M/d/yyyy') +
        ', if it should count).');
    }""",
'FL2 counting body')

# ------------------------------------------------- 9) flMatchesAgent_ + aliases + resolver
rep(
"""// Does this sheet cell belong to this agent? "Daisy", "Daisy May" and
// "Daisy May (Team Lead)" all match agent "Daisy May".
function flMatchesAgent_(cell, agentName) {
  const c = normalizeName_(String(cell || ''));
  if (!c) return false;
  const a = normalizeName_(agentName);
  if (c === a) return true;
  if (c.indexOf(a + ' ') === 0) return true;        // cell: "Daisy May (TL)"
  if (a.indexOf(c + ' ') === 0) return true;        // cell: "Daisy"
  return false;
}

// A sheet cell -> 'yyyy-MM-dd' (empty string when it is not a date)
function flDateKey_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  if (!s || /^(n\\/?a|no|none|-|tbd)$/i.test(s)) return '';
  const d = new Date(s);
  if (isNaN(d.getTime())) return '';
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}""",
"""// Does this sheet cell belong to this agent? "Daisy", "Daisy May" and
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
    raw.split(/[,;\\n]+/).forEach(function (part) {
      const m = part.split(/=|->|:/);
      if (m.length >= 2) pairs.push([m[0], m.slice(1).join('=')]);
    });
  }
  pairs.forEach(function (pr) {
    const nick = normalizeName_(String(pr[0] || ''));
    const target = String(pr[1] === null || pr[1] === undefined ? '' : pr[1]).replace(/\\s+/g, ' ').trim();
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
      return { name: k.replace(/\\b\\w/g, function (ch) { return ch.toUpperCase(); }), former: true };
    }
  }
  return null;
}

// A sheet cell -> 'yyyy-MM-dd' (empty string when it is not a date)
function flDateKey_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  if (!s || /^(n\\/?a|no|none|-|tbd)$/i.test(s)) return '';
  let d = new Date(s);
  if (isNaN(d.getTime())) {
    // v2.23: a date typed inside text ("9/30 $795 ETF", "paid 10/2/26")
    const m = s.match(/(\\d{1,2})[\\/\\-.](\\d{1,2})(?:[\\/\\-.](\\d{2,4}))?/);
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
  if (!s || /^(n\\/?a|no|none|-|tbd)$/i.test(s)) return false;
  return !flDateKey_(v);
}""",
'FL3 alias helpers + date key')

# ------------------------------------------------- 10) graceDays in the window check
rep(
"""        if (cfg.window === 'active' && monthStartIso && !ghlOppActiveInMonth_(o, monthStartIso, toIso)) {""",
"""        if (cfg.window === 'active' && monthStartIso && !ghlOppActiveInMonth_(o, ghlShiftIsoDays_(monthStartIso, -(Number(cfg.graceDays) || 0)), toIso)) {""",
'W1 graceDays in active window')

# ------------------------------------------------- 11) ghlShiftIsoDays_ helper
rep(
"""function ghlOppActiveInMonth_(o, fromIso, toIso) {""",
"""// v2.24: an ISO timestamp moved by N days ("graceDays" — the CRM's own
// month report opens the day before the 1st).
function ghlShiftIsoDays_(iso, days) {
  if (!days) return iso;
  const ms = new Date(iso).getTime();
  if (isNaN(ms)) return iso;
  return new Date(ms + days * 86400000).toISOString().replace(/\\.\\d{3}Z$/, 'Z');
}

function ghlOppActiveInMonth_(o, fromIso, toIso) {""",
'W2 ghlShiftIsoDays_')

# ------------------------------------------------- 12) welcome line
rep(
"""    summary.lines.push('Momentum: OFF — Term Sheets, Quotes, Policies, Premium, Points kept from the previous doc (Part C / Settings).');""",
"""    summary.lines.push('Momentum: OFF — Signed Factoring App, Quotes, Policies, Premium, Points kept from the previous doc (Part C / Settings).');""",
'L1 off line')

for p in PATHS:
    io.open(p, 'w', encoding='utf-8').write(src)
print('written to ' + ', '.join(PATHS))
for ch in changes:
    print(' - ' + ch)
