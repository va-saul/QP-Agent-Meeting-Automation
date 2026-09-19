#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.10.1: self-verifying morning email — FL per-agent counts, Momentum
per-column totals, and a 'factoring deals won this month' CRM cross-check
(to compare with Nowcerts 'Factoring Won' and the First Load sheet)."""
import io, sys

PATH = 'Code.gs.js'
src = io.open(PATH, encoding='utf-8').read()
changes = []

def replace_once(old, new, label):
    global src
    if old not in src:
        print('ANCHOR NOT FOUND: ' + label); sys.exit(1)
    if src.count(old) != 1:
        print('ANCHOR NOT UNIQUE (%d): %s' % (src.count(old), label)); sys.exit(1)
    src = src.replace(old, new, 1)
    changes.append(label)

# 1) FL summary line: per-agent breakdown
replace_once("""    summary.lines.push('First Load Factored: ' + counted + ' first load(s) factored ' + from + ' to ' + to +
      ' (agent column: "' + String(values[headerRow][agentCol] || colIndexToLetter_(agentCol)) +
      '", date column: "' + String(values[headerRow][flCol] || 'First Load') + '", ' +
      rowsWithAgent + ' client rows have an agent).');""",
"""    const flParts = [];
    for (const name in data) {
      if (data[name].firstLoad) flParts.push(name.split(' ')[0] + ' ' + data[name].firstLoad);
    }
    summary.lines.push('First Load Factored: ' + counted + ' first load(s) factored ' + from + ' to ' + to +
      (flParts.length ? ' — ' + flParts.join(', ') : ' — no agents matched any rows') +
      ' (agent column: "' + String(values[headerRow][agentCol] || colIndexToLetter_(agentCol)) +
      '", date column: "' + String(values[headerRow][flCol] || 'First Load') + '", ' +
      rowsWithAgent + ' client rows have an agent).');""", 'FL per-agent line')

# 2) Momentum totals line + factoring-won cross-check
replace_once("""    summary.lines.push('Momentum (API): ' + filled + ' table cell(s) filled for ' +
      Object.keys(counts).length + ' agent(s).');""",
"""    summary.lines.push('Momentum (API): ' + filled + ' table cell(s) filled for ' +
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
    summary.lines.push('Momentum totals: ' + (totParts.join(' | ') || 'nothing counted') + '.');""",
'Momentum totals line')

# 3) factoring-won cross-check (compare with First Load sheet + Nowcerts)
replace_once("""    if (noQuoteSkipped) {
      summary.lines.push('Momentum: ' + noQuoteSkipped + ' Follow-Up lead(s) NOT counted in Lead/Ins Quotes ' +
        '— no carrier quote (Progressive, Geico, etc.) found on them.');
    }
  } catch (e) {
    summary.problems.push('Momentum API failed: ' + e);
  }
}""",
"""    if (noQuoteSkipped) {
      summary.lines.push('Momentum: ' + noQuoteSkipped + ' Follow-Up lead(s) NOT counted in Lead/Ins Quotes ' +
        '— no carrier quote (Progressive, Geico, etc.) found on them.');
    }

    // ---- cross-check: factoring deals WON this month (compare with the
    //      First Load sheet and the CRM's "Factoring Won" report) -----------
    try {
      const fp = pipeByKey[ghlNorm_('Factoring Prospect')];
      if (fp) {
        const wResp = ghlGet_(m, '/opportunities/search', 'v3',
          { locationId: locationId, pipelineId: fp.id, status: 'won', limit: 100, page: 1 });
        if (wResp.getResponseCode() === 200) {
          const wOpps = JSON.parse(wResp.getContentText()).opportunities || [];
          const wonBy = {};
          let wonMtd = 0;
          wOpps.forEach(function (o) {
            if (monthStartIso && !ghlOppInMonth_(o, monthStartIso)) return;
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
}""", 'factoring-won cross-check')

io.open(PATH, 'w', encoding='utf-8').write(src)
print('Code.gs.js: %d changes' % len(changes))
for c in changes: print('  - ' + c)
