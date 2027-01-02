/* Honest Screens: two research tools built on the weekly scan's saved figures (the same numbers as the Screener).
   Nothing new is fetched from outside and no model is involved: every result is a stated rule applied to a saved figure,
   and each page shows the rule beside the result.

     forensics.html   Financial forensics: ten accounting and balance-sheet checks run over every company, with the
                      companies that trip the most listed first. A flag is a reason to read the filings, not a finding.
     dna.html         Market DNA: a company's standing on ten measures drawn as one shape, up to four companies laid
                      over each other, and the companies whose shape is closest.

   The page says which tool it is with <body data-lab="forensics"> or <body data-lab="dna">. */
(function () {
  'use strict';
  if (typeof document === 'undefined' || window.HSLab) return;
  var MODE = document.body.getAttribute('data-lab') === 'dna' ? 'dna' : 'forensics';
  var S = { rows: null, by: {}, busy: false, date: '', open: '', q: '', sec: '', cap: 0, all: false, n: 50, list: [] }, body = null;
  function A() { return window.HSAuth; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function has(v) { return v !== null && v !== undefined && v !== '' && isFinite(v); }
  function tidy(n) { n = String(n || ''); return n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s.\-&\/(])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }) : n; }
  function message(h) { if (body) body.innerHTML = '<p class="tr-msg">' + h + '</p>'; }
  function cap(v) { var a = v * 1e6; return a >= 1e12 ? '$' + (a / 1e12).toFixed(2) + 'T' : a >= 1e9 ? '$' + (a / 1e9).toFixed(1) + 'B' : '$' + (a / 1e6).toFixed(0) + 'M'; }
  function median(v) { v = v.filter(has).sort(function (a, b) { return a - b; }); if (!v.length) return null; var m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }
  var css = document.createElement('style');
  css.textContent = '.lab-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:0 0 16px}.lab-bar input[type=search],.lab-bar select{font:inherit;font-size:.9rem;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text);min-width:0}.lab-bar input[type=search]{flex:1 1 220px;max-width:320px}' +
    '.lab-bar label{display:flex;align-items:center;gap:7px;font-size:.88rem;color:var(--muted)}.lab-note{font-size:.86rem;color:var(--muted);margin:0 0 14px;max-width:820px;line-height:1.55}' +
    '.lab-btn{font:inherit;font-size:.84rem;font-weight:700;padding:8px 14px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text);cursor:pointer}.lab-btn:hover{border-color:var(--cyan);color:var(--cyan)}' +
    '.fx-chip{display:inline-block;font-size:.72rem;font-weight:700;padding:2px 8px;border-radius:999px;margin:0 4px 4px 0;white-space:nowrap}.fx-red{color:var(--red);background:color-mix(in srgb,var(--red) 13%,transparent)}.fx-amb{color:var(--gold);background:color-mix(in srgb,var(--gold) 16%,transparent)}.fx-ok{color:var(--green);background:color-mix(in srgb,var(--green) 13%,transparent)}.fx-na{color:var(--muted);background:var(--soft)}' +
    '.fx-n{display:inline-block;min-width:26px;text-align:center;font-weight:800;border-radius:7px;padding:2px 6px}.pt.fx td{vertical-align:middle;padding:10px 14px}.pt.fx th{padding:10px 14px}.pt.fx tr[data-t]{cursor:pointer}.pt.fx td small{display:block;color:var(--muted);font-size:.76rem}' +
    '.fx-card{margin:0 0 18px;padding:18px 20px}.fx-card h3{font-size:1.15rem;font-weight:800;margin:0 0 4px}.fx-card h3 a{color:var(--cyan);font-size:.84rem;font-weight:700;margin-left:10px}.fx-test{display:grid;grid-template-columns:96px minmax(0,1fr) auto;gap:6px 14px;padding:11px 0;border-top:1px solid var(--line);align-items:start}.fx-test b{font-size:.93rem}.fx-test p{margin:3px 0 0;font-size:.82rem;color:var(--muted);line-height:1.5}.fx-test .v{text-align:right;font-variant-numeric:tabular-nums;font-weight:700;white-space:nowrap}.fx-test .v small{display:block;font-weight:500;color:var(--muted);font-size:.74rem}' +
    '.dna-lay{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:18px;align-items:start}.dna-box{padding:16px 18px}.dna-box h3{font-size:1rem;font-weight:800;margin:0 0 10px}.dna-leg{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 6px}.dna-leg span{display:inline-flex;align-items:center;gap:7px;font-size:.84rem;font-weight:700;padding:4px 6px 4px 10px;border:1px solid var(--line);border-radius:999px}.dna-leg i{width:11px;height:11px;border-radius:3px;flex:none}.dna-leg button{border:0;background:none;color:var(--muted);font-size:1rem;line-height:1;cursor:pointer;padding:0 4px}' +
    '.dna-svg{display:block;width:100%;height:auto;max-width:560px;margin:0 auto}.dna-svg text{font:600 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:var(--muted)}.pt.dna td,.pt.dna th{padding:8px 12px}.pt.dna td.num{text-align:right}.dna-sim{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line);font-size:.9rem}.dna-sim small{color:var(--muted)}' +
    '@media(max-width:900px){.dna-lay{grid-template-columns:1fr}.fx-test{grid-template-columns:1fr auto}.fx-test>span:first-child{grid-column:1/-1}}';
  document.head.appendChild(css);

  // ================================================================== Financial forensics
  // Each test reads saved figures and answers 'red', 'amb' (amber), 'ok' or null (no figure, or not meaningful for the company).
  function isFin(r) { return /financ|bank|insur|real estate|reit/i.test(String(r.sec || '') + ' ' + String(r.ind || '')); }
  var TESTS = [
    { k: 'ben', name: 'Beneish M-score', why: 'Eight ratios from two years of statements (receivables, margins, asset quality, sales growth, depreciation, costs, leverage and accruals) combined into one score. A score above -1.78 is outside the usual range, which the model reads as a sign the reported earnings deserve a closer look. It misfires on fast-growing companies.',
      run: function (r) { return !has(r.ben) || isFin(r) ? null : [r.ben > -1.78 ? 'red' : 'ok', r.ben.toFixed(2), 'red above -1.78']; } },
    { k: 'alt', name: 'Altman Z-score', why: 'Five balance-sheet and income ratios weighted into one score of financial stress. Below 1.81 is the distress zone, 1.81 to 2.99 the grey zone, above 2.99 the safe zone. It was built for industrial companies, so it is not run on banks, insurers or property companies.',
      run: function (r) { return !has(r.alt) || isFin(r) ? null : [r.alt < 1.81 ? 'red' : r.alt < 2.99 ? 'amb' : 'ok', r.alt.toFixed(1), 'red below 1.81, amber below 2.99']; } },
    { k: 'fs', name: 'Piotroski F-score', why: 'Nine yes-or-no tests of whether profit, cash flow, debt, liquidity, share count, margin and asset use improved on the year before. A low count means most of them got worse.',
      run: function (r) { return !has(r.fs) ? null : [r.fs <= 2 ? 'red' : r.fs <= 4 ? 'amb' : 'ok', Math.round(r.fs) + ' of 9', 'red at 2 or less, amber at 4 or less']; } },
    { k: 'cash', name: 'Profit turning into cash', why: 'Free cash flow margin set beside net margin. A company that reports a profit while free cash flow is negative, or far below the profit, is booking earnings that have not arrived as cash. Heavy investment in new plant can cause the same gap.',
      run: function (r) { if (!has(r.nm) || !has(r.fcfm) || isFin(r)) return null; var s = r.nm > 0 && r.fcfm < 0 ? 'red' : r.nm > 2 && r.fcfm < r.nm * 0.5 ? 'amb' : 'ok'; return [s, 'cash ' + r.fcfm.toFixed(1) + '%, profit ' + r.nm.toFixed(1) + '%', 'red when profit is positive and free cash flow negative; amber when free cash flow is under half of profit']; } },
    { k: 'dso', name: 'Days to collect from customers (DSO)', why: 'How many days of sales are still owed by customers, set against the middle company in the same sector. Far more than the sector can mean sales booked early or customers paying late.',
      run: function (r, M) { var m = M.dso[r.sec]; if (!has(r.dso) || !has(m) || m <= 0 || isFin(r)) return null; return [r.dso > 2 * m && r.dso > 60 ? 'red' : r.dso > 1.5 * m && r.dso > 45 ? 'amb' : 'ok', Math.round(r.dso) + ' days', 'sector middle ' + Math.round(m) + ' days; amber above 1.5 times it, red above 2 times']; } },
    { k: 'dio', name: 'Days of inventory (DIO)', why: 'How many days of stock the company is holding, set against the middle company in the same sector. Far more than the sector can mean goods that are not selling.',
      run: function (r, M) { var m = M.dio[r.sec]; if (!has(r.dio) || !has(m) || m <= 0 || isFin(r)) return null; return [r.dio > 2 * m && r.dio > 90 ? 'red' : r.dio > 1.5 * m && r.dio > 60 ? 'amb' : 'ok', Math.round(r.dio) + ' days', 'sector middle ' + Math.round(m) + ' days; amber above 1.5 times it, red above 2 times']; } },
    { k: 'ic', name: 'Interest cover', why: 'Operating profit divided by the interest bill. Under 1.5 times, a modest fall in profit would leave the interest uncovered.',
      run: function (r) { return !has(r.ic) || isFin(r) ? null : [r.ic < 1.5 ? 'red' : r.ic < 3 ? 'amb' : 'ok', r.ic.toFixed(1) + ' times', 'red below 1.5, amber below 3']; } },
    { k: 'dfcf', name: 'Debt against free cash flow', why: 'How many years of free cash flow it would take to repay the debt. A long payback leaves the company leaning on lenders to refinance.',
      run: function (r) { if (isFin(r)) return null; if (has(r.dfcf) && r.dfcf > 0) return [r.dfcf > 10 ? 'red' : r.dfcf > 6 ? 'amb' : 'ok', r.dfcf.toFixed(1) + ' years', 'red above 10 years, amber above 6']; if (has(r.fcfm) && r.fcfm < 0 && has(r.de) && r.de > 0.5) return ['red', 'no free cash flow', 'red when free cash flow is negative and debt is over half of equity']; return null; } },
    { k: 'cur', name: 'Current ratio', why: 'What the company can turn into cash within a year, divided by what it must pay within a year. Under 1, the short-term bills are larger than the short-term assets.',
      run: function (r) { return !has(r.cur) || isFin(r) ? null : [r.cur < 0.8 ? 'red' : r.cur < 1 ? 'amb' : 'ok', r.cur.toFixed(2), 'red below 0.8, amber below 1']; } },
    { k: 'sh1', name: 'New shares issued', why: 'The change in the share count over a year. A large rise means owners are being diluted, often because the business is paying its way with shares.',
      run: function (r) { return !has(r.sh1) ? null : [r.sh1 > 10 ? 'red' : r.sh1 > 4 ? 'amb' : 'ok', (r.sh1 > 0 ? '+' : '') + r.sh1.toFixed(1) + '%', 'red above 10% a year, amber above 4%']; } }
  ];
  function grade(r) { var out = { red: 0, amb: 0, ok: 0, done: 0, res: [] }; TESTS.forEach(function (t) { var x = null; try { x = t.run(r, S.med); } catch (e) { x = null; } out.res.push(x); if (x) { out.done++; out[x[0]]++; } }); return out; }
  function fxPrep() { S.med = { dso: {}, dio: {} }; var g = {}; S.rows.forEach(function (r) { (g[r.sec] = g[r.sec] || []).push(r); }); Object.keys(g).forEach(function (s) { S.med.dso[s] = median(g[s].map(function (r) { return r.dso; })); S.med.dio[s] = median(g[s].map(function (r) { return r.dio; })); }); S.rows.forEach(function (r) { r.g = grade(r); }); }
  function fxCard(r) {
    var g = r.g, word = { red: 'Red flag', amb: 'Amber', ok: 'Clear' };
    return '<div class="tcard fx-card" id="fxCard"><h3>' + esc(tidy(r.n)) + ' (' + esc(r.t) + ')<a href="stock.html?from=screen#' + esc(r.t) + '">Open the stock page &rarr;</a></h3><p class="lab-note" style="margin:0 0 8px">' + g.red + ' red, ' + g.amb + ' amber and ' + g.ok + ' clear out of ' + g.done + ' checks that could be run' + (g.done < TESTS.length ? ' (' + (TESTS.length - g.done) + ' had no figure or do not apply to this kind of company)' : '') + '.</p>' +
      TESTS.map(function (t, i) { var x = g.res[i]; return '<div class="fx-test"><span><span class="fx-chip ' + (x ? 'fx-' + x[0] : 'fx-na') + '">' + (x ? word[x[0]] : 'Not run') + '</span></span><div><b>' + esc(t.name) + '</b><p>' + esc(t.why) + '</p></div><div class="v">' + (x ? esc(x[1]) + '<small>' + esc(x[2]) + '</small>' : '&ndash;') + '</div></div>'; }).join('') + '</div>';
  }
  function fxDraw() {
    var secs = {}; S.rows.forEach(function (r) { if (r.sec) secs[r.sec] = 1; });
    var q = S.q.trim().toUpperCase(), list = S.rows.filter(function (r) { return r.g.done >= 4 && (!S.sec || r.sec === S.sec) && (!S.cap || (has(r.mc) && r.mc >= S.cap)) && (S.all || r.g.red > 0) && (!q || r.t.indexOf(q) === 0 || String(r.n).toUpperCase().indexOf(q) >= 0); });
    list.sort(function (a, b) { return b.g.red - a.g.red || b.g.amb - a.g.amb || (b.mc || 0) - (a.mc || 0); });
    var open = S.open && S.by[S.open] ? S.by[S.open] : null;
    var h = '<p class="lab-note">Ten checks are run on every company the weekly scan covers, using the figures saved on ' + esc(S.date) + '. A flag is a reason to read the company&rsquo;s filings, not a finding that anything is wrong: each check has ordinary explanations, given with it. Click a company to see all ten with the rule behind each. Banks, insurers and property companies are mostly left out, because most of these checks do not fit them.</p>' +
      '<div class="lab-bar"><input type="search" id="fxQ" placeholder="Ticker or company" maxlength="40" value="' + esc(S.q) + '" aria-label="Search"><select id="fxSec" aria-label="Sector"><option value="">All sectors</option>' + Object.keys(secs).sort().map(function (s) { return '<option' + (s === S.sec ? ' selected' : '') + '>' + esc(s) + '</option>'; }).join('') + '</select>' +
      '<select id="fxCap" aria-label="Smallest market value"><option value="0">Any size</option>' + [[300, '$300M and up'], [2000, '$2B and up'], [10000, '$10B and up']].map(function (c) { return '<option value="' + c[0] + '"' + (S.cap === c[0] ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select>' +
      '<label><input type="checkbox" id="fxAll"' + (S.all ? ' checked' : '') + '> Include companies with no red flag</label></div>' + (open ? fxCard(open) : '') +
      '<p class="lab-note"><b style="color:var(--text)">' + list.length.toLocaleString('en-US') + '</b> of ' + S.rows.length.toLocaleString('en-US') + ' companies shown, most red flags first.</p>';
    h += '<div class="tcard"><table class="pt fx"><thead><tr><th>Company</th><th class="num">Red</th><th class="num">Amber</th><th>Flagged checks</th></tr></thead><tbody>' +
      list.slice(0, S.n).map(function (r) { var chips = TESTS.map(function (t, i) { var x = r.g.res[i]; return x && x[0] !== 'ok' ? '<span class="fx-chip fx-' + x[0] + '" title="' + esc(x[1] + ' (' + x[2] + ')') + '">' + esc(t.name) + '</span>' : ''; }).join('');
        return '<tr data-t="' + esc(r.t) + '" tabindex="0"><td data-label="Company"><b>' + esc(tidy(r.n)) + ' (' + esc(r.t) + ')</b><small>' + (has(r.mc) ? cap(r.mc) + ' &middot; ' : '') + esc(r.sec || '') + '</small></td><td class="num" data-label="Red"><span class="fx-n fx-red">' + r.g.red + '</span></td><td class="num" data-label="Amber"><span class="fx-n fx-amb">' + r.g.amb + '</span></td><td data-label="Flagged checks">' + (chips || '<span class="fx-chip fx-ok">None</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      (list.length > S.n ? '<p style="margin-top:14px"><button type="button" class="lab-btn" id="fxMore">Show 50 more</button></p>' : '') + (list.length ? '' : '<p class="tr-msg">No company matches.</p>');
    var keep = document.activeElement && document.activeElement.id === 'fxQ', at = keep ? document.activeElement.selectionStart : 0;
    body.innerHTML = h; if (keep) { var f = document.getElementById('fxQ'); f.focus(); try { f.setSelectionRange(at, at); } catch (e) { /* not a text box */ } }
  }
  function fxWire() {
    body.addEventListener('input', function (e) { if (e.target.id === 'fxQ') { S.q = e.target.value; S.n = 50; fxDraw(); } });
    body.addEventListener('change', function (e) { var t = e.target; if (t.id === 'fxSec') S.sec = t.value; else if (t.id === 'fxCap') S.cap = +t.value; else if (t.id === 'fxAll') S.all = t.checked; else return; S.n = 50; fxDraw(); });
    var pick = function (e) { var t = e.target; if (t.id === 'fxMore') { S.n += 50; fxDraw(); return; } if (t.closest('a')) return; var tr = t.closest('tr[data-t]'); if (!tr) return; S.open = tr.getAttribute('data-t'); fxDraw(); var c = document.getElementById('fxCard'); if (c) c.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    body.addEventListener('click', pick); body.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.matches && e.target.matches('tr[data-t]')) pick(e); });
  }

  // ================================================================== Market DNA
  // Ten measures, each 0 to 100 where 100 is the strongest standing among the companies scanned.
  var AXES = [['Financial strength', function (r) { return has(r.rS) ? r.rS * 10 : null; }, 'The scan\'s financial strength rank, 1 to 10'], ['Profitability', function (r) { return has(r.rP) ? r.rP * 10 : null; }, 'Profitability rank, 1 to 10'], ['Growth', function (r) { return has(r.rG) ? r.rG * 10 : null; }, 'Growth rank, 1 to 10'],
    ['Valuation', function (r) { return has(r.rV) ? r.rV * 10 : null; }, 'Value rank, 1 to 10 (10 is the cheapest)'], ['Momentum', function (r) { return has(r.rM) ? r.rM * 10 : null; }, 'Momentum rank, 1 to 10'], ['Earnings consistency', function (r) { return has(r.pred) ? r.pred : null; }, 'Earnings predictability, 5 to 100'],
    ['Growth persistence', function (r) { return has(r.pers) ? r.pers : null; }, 'Growth persistence, 5 to 100'], ['Safety', function (r) { return has(r.saf) ? (6 - r.saf) * 20 : null; }, 'Safety grade, 1 safest to 5, turned round'], ['Size', function (r) { return has(r.pMc) ? r.pMc : null; }, 'Share of companies with a smaller market value'], ['Cash generation', function (r) { return has(r.pFc) ? r.pFc : null; }, 'Share of companies with a lower free cash flow margin']];
  var PAL = window.HSPro && window.HSPro.on ? ['#b8891a', '#4aa3e8', '#e0609a', '#7d8cf0'] : ['#1d4ed8', '#c2410c', '#0d9488', '#7a4fd0'], DKEY = 'hs.dna.list';
  function dnaPrep() {
    [['mc', 'pMc'], ['fcfm', 'pFc']].forEach(function (p) { var v = S.rows.filter(function (r) { return has(r[p[0]]); }).sort(function (a, b) { return a[p[0]] - b[p[0]]; }); v.forEach(function (r, i) { r[p[1]] = v.length > 1 ? i / (v.length - 1) * 100 : 50; }); });
    S.rows.forEach(function (r) { r.dna = AXES.map(function (a) { var x = a[1](r); return x === null ? null : Math.max(0, Math.min(100, x)); }); r.dn = r.dna.filter(function (x) { return x !== null; }).length; });
    try { var sv = JSON.parse(localStorage.getItem(DKEY) || '[]'); if (Array.isArray(sv)) S.list = sv.filter(function (x) { return x && S.by[x.t] && x.c >= 0 && x.c < 4; }).slice(0, 4); } catch (e) { S.list = []; }
    if (!S.list.length) { var top = S.rows.filter(function (r) { return r.dn >= 8; }).sort(function (a, b) { return (b.ov || 0) - (a.ov || 0); })[0]; if (top) S.list = [{ t: top.t, c: 0 }]; }
  }
  function dnaSave() { try { localStorage.setItem(DKEY, JSON.stringify(S.list)); } catch (e) { /* not remembered */ } }
  function dnaAdd(t) { t = String(t || '').toUpperCase().trim(); if (!S.by[t]) return 'No company with the symbol ' + t + ' is in the weekly scan.'; if (S.list.some(function (x) { return x.t === t; })) return ''; if (S.list.length >= 4) return 'Four companies is the most that can be laid over each other. Remove one first.'; if (S.by[t].dn < 6) return t + ' has too few of the ten figures to draw.'; var used = S.list.map(function (x) { return x.c; }), c = [0, 1, 2, 3].filter(function (k) { return used.indexOf(k) < 0; })[0]; S.list.push({ t: t, c: c }); dnaSave(); return ''; }
  // how alike two shapes are: 100 less the typical gap between them, in points, over the measures both have
  function alike(a, b) { var s = 0, n = 0; for (var i = 0; i < a.length; i++) if (a[i] !== null && b[i] !== null) { s += (a[i] - b[i]) * (a[i] - b[i]); n++; } return n >= 8 ? Math.max(0, 100 - Math.sqrt(s / n)) : null; }
  function radar() {
    var W = 560, H = 470, cx = W / 2, cy = H / 2 + 6, R = 158, n = AXES.length, pt = function (i, v) { var a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * v / 100, cy + Math.sin(a) * R * v / 100]; };
    var g = '<svg class="dna-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="The ten measures of each company drawn as one shape. The figures are in the table beside it.">';
    [25, 50, 75, 100].forEach(function (v) { g += '<polygon points="' + AXES.map(function (a, i) { return pt(i, v).map(function (x) { return x.toFixed(1); }).join(','); }).join(' ') + '" fill="none" stroke="var(--line)" stroke-width="1"/>'; });
    AXES.forEach(function (a, i) { var e = pt(i, 100), l = pt(i, 118), anchor = Math.abs(l[0] - cx) < 8 ? 'middle' : l[0] > cx ? 'start' : 'end'; g += '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '" stroke="var(--line)" stroke-width="1"/><text x="' + l[0].toFixed(1) + '" y="' + (l[1] + 4).toFixed(1) + '" text-anchor="' + anchor + '">' + esc(a[0]) + '</text>'; });
    S.list.forEach(function (x) { var r = S.by[x.t], col = PAL[x.c], pts = r.dna.map(function (v, i) { return pt(i, v === null ? 0 : v); });
      g += '<polygon points="' + pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + '" fill="' + col + '" fill-opacity=".12" stroke="' + col + '" stroke-width="2" stroke-linejoin="round"/>';
      pts.forEach(function (p, i) { if (r.dna[i] !== null) g += '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="4.5" fill="' + col + '" stroke="var(--card)" stroke-width="2"><title>' + esc(x.t + ' \u00b7 ' + AXES[i][0] + ': ' + Math.round(r.dna[i])) + '</title></circle>'; }); });
    return g + '</svg>';
  }
  function dnaDraw(msg) {
    var first = S.list[0] ? S.by[S.list[0].t] : null, sims = [];
    if (first) { S.rows.forEach(function (r) { if (r === first || S.list.some(function (x) { return x.t === r.t; })) return; var a = alike(first.dna, r.dna); if (a !== null) sims.push([a, r]); }); sims.sort(function (a, b) { return b[0] - a[0]; }); sims = sims.slice(0, 8); }
    var h = '<p class="lab-note">Each company&rsquo;s standing on ten measures, drawn as one shape: the further out a corner, the stronger the company stands on that measure among the ' + S.rows.length.toLocaleString('en-US') + ' scanned (figures saved ' + esc(S.date) + '). Lay up to four companies over each other. Ownership by institutions, price swings and competitive position are not in the weekly scan yet, so they are not drawn.</p>' +
      '<form class="lab-bar" id="dnaForm"><input type="search" id="dnaQ" placeholder="Add a ticker, e.g. MSFT" maxlength="8" autocapitalize="characters" spellcheck="false" aria-label="Add a ticker"><button type="submit" class="lab-btn">Add</button>' + (msg ? '<span class="lab-note" style="margin:0" role="status">' + esc(msg) + '</span>' : '') + '</form>' +
      '<div class="dna-lay"><div class="tcard dna-box"><div class="dna-leg">' + S.list.map(function (x) { return '<span><i style="background:' + PAL[x.c] + '"></i>' + esc(x.t) + '<button type="button" data-rm="' + esc(x.t) + '" aria-label="Remove ' + esc(x.t) + '">&times;</button></span>'; }).join('') + '</div>' + (S.list.length ? radar() : '<p class="tr-msg">Add a ticker to draw its shape.</p>') + '</div>' +
      '<div><div class="tcard" style="margin-bottom:18px"><table class="pt dna"><thead><tr><th>Measure (0 to 100)</th>' + S.list.map(function (x) { return '<th class="num"><a href="stock.html?from=screen#' + esc(x.t) + '" style="color:' + PAL[x.c] + '">' + esc(x.t) + '</a></th>'; }).join('') + '</tr></thead><tbody>' +
      AXES.map(function (a, i) { return '<tr><td title="' + esc(a[2]) + '">' + esc(a[0]) + '</td>' + S.list.map(function (x) { var v = S.by[x.t].dna[i]; return '<td class="num">' + (v === null ? '&ndash;' : Math.round(v)) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' +
      (first ? '<div class="tcard dna-box"><h3>Closest shapes to ' + esc(first.t) + '</h3><p class="lab-note" style="margin-bottom:6px">100 less the typical gap between the two shapes, in points. Alike on these ten measures only; the businesses may have nothing else in common.</p>' + sims.map(function (s) { return '<div class="dna-sim"><span><b>' + esc(s[1].t) + '</b> <small>' + esc(tidy(s[1].n)) + (s[1].sec ? ' &middot; ' + esc(s[1].sec) : '') + '</small></span><span><b>' + s[0].toFixed(0) + '</b> <button type="button" class="lab-btn" data-add="' + esc(s[1].t) + '" style="padding:4px 10px;margin-left:8px">Overlay</button></span></div>'; }).join('') + '</div>' : '') + '</div></div>';
    body.innerHTML = h;
  }
  function dnaWire() {
    body.addEventListener('submit', function (e) { if (e.target.id !== 'dnaForm') return; e.preventDefault(); var v = document.getElementById('dnaQ').value; if (v.trim()) dnaDraw(dnaAdd(v)); });
    body.addEventListener('click', function (e) { var t = e.target; if (t.hasAttribute && t.hasAttribute('data-rm')) { S.list = S.list.filter(function (x) { return x.t !== t.getAttribute('data-rm'); }); dnaSave(); dnaDraw(); } else if (t.hasAttribute && t.hasAttribute('data-add')) dnaDraw(dnaAdd(t.getAttribute('data-add'))); });
  }

  // ================================================================== loading
  var wired = false;
  function load() {
    body = document.getElementById('labBody'); var H = A(), box = document.getElementById('topContent');
    if (!body || S.busy || S.rows || !H || !H.checked || !window.HSData || (box && box.style.display === 'none')) return;
    if (!wired) { wired = true; if (MODE === 'dna') dnaWire(); else fxWire(); }
    var name = MODE === 'dna' ? 'Market DNA' : 'Financial forensics', page = MODE === 'dna' ? 'dna.html' : 'forensics.html';
    if (!(H.session && H.account && H.account.is_active)) { message(H.session ? name + ' opens once your membership is active. <a href="account.html">My account</a>' : name + ' is for members. <a href="login.html?next=' + page + '">Sign in to use it</a>'); return; }
    S.busy = true; message('Loading the figures&hellip;');
    window.HSData.screener().then(function (res) {
      S.busy = false; var d = res && res.data, c = d && d.cols; if (!c || !Array.isArray(d.rows)) { message('The figures are not ready yet. They arrive with the next weekly scan.'); return; }
      S.rows = []; S.by = {}; d.rows.forEach(function (a) { var o = {}; for (var i = 0; i < c.length; i++) o[c[i]] = a[i]; if (o.t && /^[A-Z][A-Z.\-]{0,7}$/.test(String(o.t))) { o.t = String(o.t); S.rows.push(o); S.by[o.t] = o; } });
      S.date = String(d.priceDate || '') || String(d.built || res.updated || '').slice(0, 10);
      if (MODE === 'dna') { dnaPrep(); dnaDraw(); } else { fxPrep(); fxDraw(); }
    }, function () { S.busy = false; message('The figures could not be read just now. Please try again later.'); });
  }
  document.addEventListener('hs-auth', load);
  window.HSLab = { load: load, tests: TESTS, grade: function (r, med) { S.med = med || { dso: {}, dio: {} }; return grade(r); }, alike: alike };
  load();
})();
