/* Honest Screens: Neural 2.0 on the page.
   This file only SHOWS what the lookup function has worked out: the week's ranking (read from the database by a signed-in
   member) and, on a stock's page, the network tried on a stretch of that stock's own past. The network itself, its inputs
   and its weights are not here. */
(function () {
  var CSS = '.n2{margin:0 0 34px}.n2 .group-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;margin:0 0 8px}.n2 .group-head>span{color:var(--muted);font-size:.84rem}.n2 .tcard{background:var(--card);border:1px solid var(--line);border-radius:16px}.n2 .tcard.pad{padding:18px 20px}.n2 h3{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
    '.n2 .n2-new{font-size:.68rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#fff!important;background:var(--blue,#2563eb);border-radius:999px;padding:3px 9px}' +
    '.n2-lead{color:var(--muted);max-width:820px;margin:8px 0 18px;line-height:1.6}' +
    '.n2-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:0 0 14px}' +
    '.n2-tile{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 16px}' +
    '.n2-tile b{display:block;font-size:1.5rem;font-weight:800;color:var(--text);line-height:1.2}.n2-tile span{display:block;color:var(--muted);font-size:.82rem;margin-top:4px;line-height:1.45}' +
    '.n2-note{color:var(--muted);font-size:.82rem;line-height:1.55;margin:10px 0 0;max-width:860px}' +
    '.n2-tab{width:100%;border-collapse:collapse;font-size:.9rem}.n2-tab th{color:var(--muted);font-weight:700;font-size:.74rem;text-transform:uppercase;letter-spacing:.05em;text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--card)}' +
    '.n2-tab td{padding:8px 10px;border-bottom:1px solid var(--line);color:var(--text)}.n2-tab td.r,.n2-tab th.r{text-align:right}.n2-tab a{color:var(--blue,#2563eb);font-weight:800;text-decoration:none}' +
    '.n2-up{color:var(--green,#15803d);font-weight:700}.n2-dn{color:var(--red,#dc2626);font-weight:700}.n2-dim{color:var(--muted)}' +
    '.n2-box{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:6px 8px;overflow:auto;max-height:440px}' +
    '.n2-one{margin:0 0 10px}.n2-tab .n2-pick{margin-left:4px;font-size:.7rem;padding:1px 8px}' +
    '.n2-more{margin:12px 0 0}.n2-more summary{cursor:pointer;color:var(--blue,#2563eb);font-weight:700;font-size:.9rem}' +
    '.n2-line{font-size:1rem;color:var(--text);margin:0 0 6px;line-height:1.6}.n2-line b{font-weight:800}' +
    '.n2-pick{display:inline-block;background:rgba(21,128,61,.12);color:var(--green,#15803d);font-weight:800;border-radius:999px;padding:2px 10px;font-size:.8rem}' +
    '.n2-try{border-top:1px solid var(--line);margin-top:16px;padding-top:16px}.n2-try h4{font-size:1rem;font-weight:800;margin:0 0 6px;color:var(--text)}' +
    '.n2-form{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin:12px 0}.n2-form label{display:flex;flex-direction:column;gap:4px;font-size:.78rem;font-weight:700;color:var(--muted)}' +
    '.n2-form input{font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text)}' +
    '.n2-form button{font:inherit;font-weight:800;padding:9px 16px;border-radius:10px;border:0;background:var(--blue,#2563eb);color:#fff;cursor:pointer}.n2-form button[disabled]{opacity:.6;cursor:default}' +
    '.n2-quick{display:flex;flex-wrap:wrap;gap:6px}.n2-quick button{font:inherit;font-size:.8rem;font-weight:700;padding:6px 11px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text);cursor:pointer}' +
    '.n2-cols{margin:0 0 12px}.n2-cols summary{display:inline-block;list-style:none;cursor:pointer;font-size:.84rem;font-weight:700;padding:7px 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--text)}' +
    '.n2-cols summary::-webkit-details-marker{display:none}.n2-cols summary:hover,.n2-cols[open] summary{border-color:var(--blue,#2563eb);color:var(--blue,#2563eb)}' +
    '.n2-cols-box{margin-top:10px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px 18px}.n2-cols-box p{font-size:.84rem;color:var(--muted);margin:0 0 12px;line-height:1.5}' +
    '.n2-cols-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:4px 22px}.n2-cols-grid label{display:flex;align-items:center;gap:8px;font-size:.86rem;padding:3px 0;cursor:pointer;color:var(--text)}' +
    '.n2-cols-chg{display:flex;flex-wrap:wrap;align-items:center;gap:4px 20px;margin-top:10px;padding-top:10px;border-top:1px solid var(--line);font-size:.86rem;color:var(--text)}.n2-cols-chg b{font-weight:700}.n2-cols-chg label{display:flex;align-items:center;gap:8px;padding:3px 0;cursor:pointer}.n2-cols-chg label.off{opacity:.5;cursor:default}' +
    '.n2-cols-grid label.off{opacity:.5;cursor:default}.n2-cols-reset{font:inherit;font-size:.8rem;font-weight:700;margin-top:12px;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text);cursor:pointer}' +
    '.n2-tab td.n2-news{max-width:280px}.n2-tab td.n2-news a{font-weight:700}.n2-tab td.n2-news small{display:block;color:var(--muted);font-size:.76rem}' +
    '.n2-cc{margin:18px 0 0}.n2-cc h4{font-size:1rem;font-weight:800;margin:0 0 4px;color:var(--text)}.n2-cc .n2-note{margin:0 0 10px}.n2-tag.ok{color:#fff;background:var(--green,#15803d);border-color:var(--green,#15803d)}' +
    '.n2-tag{display:inline-block;font-size:.72rem;font-weight:800;border-radius:999px;padding:1px 8px;border:1px solid var(--line);color:var(--muted);white-space:nowrap}.n2-tag.up{color:var(--green,#15803d)}.n2-tag.dn{color:var(--red,#dc2626)}' +
    '.n2-newslist{list-style:none;margin:0;padding:0}.n2-newslist li{display:flex;gap:14px;align-items:baseline;padding:10px 4px;border-bottom:1px solid var(--line)}.n2-newslist li:last-child{border-bottom:0}' +
    '.n2-newslist time{flex:0 0 96px;color:var(--muted);font-size:.84rem}.n2-newslist b{font-weight:800;color:var(--text)}.n2-newslist span{color:var(--muted);font-size:.86rem}.n2-newslist a{margin-left:auto;white-space:nowrap;color:var(--blue,#2563eb);font-weight:700;font-size:.84rem;text-decoration:none}' +
    '.n2-quick button:hover{border-color:var(--blue,#2563eb)}@media(max-width:640px){.n2-tab{font-size:.82rem}.n2-tab td,.n2-tab th{padding:7px 6px}}';
  function css() { if (document.getElementById('hsN2Css')) return; var s = document.createElement('style'); s.id = 'hsN2Css'; s.textContent = CSS; document.head.appendChild(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0] : ''; }
  function money(x) { return typeof x === 'number' && isFinite(x) ? '$' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
  function sc(s) { return typeof s === 'number' ? (s * 100).toFixed(1) : ''; }
  function ord(n) { var a = n % 100, b = n % 10; return n + (a >= 11 && a <= 13 ? 'th' : b === 1 ? 'st' : b === 2 ? 'nd' : b === 3 ? 'rd' : 'th'); }
  function pctOf(x) { return (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x).toFixed(1) + '%'; }

  // ---- company news: what each kind of 8-K report says, in plain words. An 8-K is the report a US company must file
  // with the SEC when something important happens. The codes say what kind of event it is, not whether it is good or bad.
  var NEWS = { '1.01': 'Signed a major agreement', '1.02': 'Ended a major agreement', '1.03': 'Bankruptcy or receivership', '1.05': 'Reported a cybersecurity incident', '2.01': 'Completed an acquisition or sale',
    '2.02': 'Reported results', '2.03': 'Took on new debt', '2.04': 'A debt came due early', '2.05': 'Announced restructuring costs', '2.06': 'Wrote down assets', '3.01': 'Got a listing notice from its exchange',
    '3.02': 'Sold shares privately', '3.03': 'Changed shareholders\' rights', '4.01': 'Changed its auditor', '4.02': 'Said earlier figures cannot be relied on', '5.01': 'Change of control',
    '5.02': 'Director or officer change', '5.03': 'Changed its bylaws or fiscal year', '5.07': 'Shareholder vote results', '7.01': 'Investor update', '8.01': 'Other announcement' };
  // when a report carries several codes, the one named first here is the headline
  var NEWS_ORDER = ['1.03', '4.02', '3.01', '2.04', '5.01', '2.01', '1.01', '2.02', '2.05', '2.06', '1.05', '4.01', '5.02', '1.02', '2.03', '3.02', '3.03', '5.03', '5.07', '7.01', '8.01'];
  function newsWords(items) {
    var have = String(items || '').split(',').map(function (x) { return x.trim(); }).filter(function (x) { return NEWS[x]; });
    have.sort(function (a, b) { return NEWS_ORDER.indexOf(a) - NEWS_ORDER.indexOf(b); });
    return { head: have.length ? NEWS[have[0]] : 'Company report', rest: have.slice(1).map(function (x) { return NEWS[x]; }) };
  }
  function safeUrl(u) { return /^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/\d+\/\d+\/[\w.\-]*$/.test(String(u || '')) ? String(u) : ''; }
  function shortDay(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? MON[+p[1] - 1] + ' ' + (+p[2]) : ''; }

  // ---- the list's columns are the reader's to choose. [key, heading, kind of figure]. The first four come with the
  // ranking itself; the rest are the Screener's figures for the same stock, read only when one of them is ticked.
  var COLS = [['co', 'Company', 'name'], ['pt', 'Price then', 'money'], ['sc', 'Score', 'score'], ['news', 'Latest company news', 'news'],
    ['sec', 'Sector', 'text'], ['mc', 'Market value', 'big'], ['ov', 'Scorecard (of 100)', 'n0'], ['rS', 'Strength rank', 'n0'], ['rP', 'Profit rank', 'n0'], ['rG', 'Growth rank', 'n0'], ['rV', 'Value rank', 'n0'], ['rM', 'Momentum rank', 'n0'],
    ['saf', 'Safety (1 safest)', 'n0'], ['pe', 'P/E', 'x'], ['ps', 'P/S', 'x'], ['yld', 'Dividend yield', 'pct2'], ['roic', 'Return on capital', 'pct'], ['fs', 'Piotroski (0 to 9)', 'n0'], ['d1', '1 day', 'chg'], ['m3', '3 months', 'chg'], ['m6', '6 months', 'chg'], ['y1', '1 year', 'chg'],
    ['d', 'Discount to projected price', 'chg'], ['ch', 'Chart reading', 'chart'], ['nu', 'Neural 1.0 bullish score', 'n0'], ['nd', 'Neural 1.0 bearish score', 'n0'],
    // more of the Screener's figures (research spending, and the rest of the stock page's own), once the scan has saved them
    ['rd', 'R&D share of sales', 'pct'], ['rdg', 'R&D growth a year, 3 years', 'chg'], ['evRev', 'EV to revenue', 'x'], ['ey', 'Earnings yield', 'pct'], ['eps', 'Earnings per share', 'usd'], ['dps', 'Dividend per share', 'usd'], ['fcf1', 'Free cash flow growth, 1 year', 'chg'], ['fcf3', 'Free cash flow growth, 3 years', 'chg'], ['ypp', 'Profitable years (share of last ten)', 'pct0'], ['sga', 'Selling costs, share of sales', 'pct'], ['cd', 'Cash to debt', 'x2'], ['ea', 'Equity, share of assets', 'pct0'], ['dEb', 'Debt to EBITDA', 'x'], ['qk', 'Quick ratio', 'x2'], ['cashr', 'Cash ratio', 'x2'], ['ben', 'Beneish M-score', 'x2'], ['dso', 'Days sales outstanding', 'n0'], ['dio', 'Days of inventory', 'n0'], ['dpo', 'Days payable', 'n0'], ['sh1', 'Share count change, 1 year', 'pct'], ['sh3', 'Share count change a year, 3 years', 'pct'], ['bby', 'Buyback yield', 'pct']];
  var CM = {}; COLS.forEach(function (c) { CM[c[0]] = c; });
  var CHG = { d1: 1, m3: 1, m6: 1, y1: 1 };   // the price changes sit together in the list to tick, under one "Change" heading
  var OWN = { co: 1, pt: 1, sc: 1, news: 1 }, DEF = ['co', 'pt', 'sc'], MAXC = 8, CKEY = 'hs.n2.cols', colsMem = null;
  function chosen() {
    if (colsMem) return colsMem.slice();
    try { var v = JSON.parse(localStorage.getItem(CKEY) || 'null'); if (Array.isArray(v)) { v = v.filter(function (k, i) { return CM[k] && v.indexOf(k) === i; }).slice(0, MAXC); if (v.length) return v; } } catch (e) { /* the usual columns */ }
    return DEF.slice();
  }
  function keepCols(list) { colsMem = list.slice(); try { localStorage.setItem(CKEY, JSON.stringify(list)); } catch (e) { /* kept for this visit only */ } }
  function needsScreener(list) { return list.some(function (k) { return !OWN[k]; }); }
  // the Screener's figures, by ticker, read once and only when asked for
  var scr = null;
  function screener() {
    if (scr) return scr; var HS = window.HSAuth; if (!HS || !HS.client) return Promise.resolve({});
    scr = HS.client.from('screener').select('data').limit(1).then(function (r) {
      var d = r && !r.error && r.data && r.data[0] && r.data[0].data, cols = d && Array.isArray(d.cols) ? d.cols : null, map = {};
      if (cols && Array.isArray(d.rows)) d.rows.forEach(function (row) { var o = {}; for (var i = 0; i < cols.length; i++) o[cols[i]] = row[i]; if (typeof o.t === 'string') map[o.t] = o; });
      // live-rows.js shows the latest price for the rows on screen in market hours: this is what it starts from
      try { if (cols) (window.HSLiveRows = window.HSLiveRows || []).push({ date: d.priceDate, get: function (t) { return map[t] || null; } }); } catch (e) { /* the list stays at its closing figures */ }
      return map; }, function () { return {}; });
    return scr;
  }
  function has(v) { return v !== null && v !== undefined && v !== '' && (typeof v !== 'number' || isFinite(v)); }
  function big(v) { return v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : '$' + Math.round(v / 1e6) + 'M'; }
  function tagOf(v, text) { return '<span class="n2-tag' + (v === 1 ? ' up' : v === -1 ? ' dn' : '') + '">' + esc(text) + '</span>'; }
  // one cell. x = { t, n: company, p: price then, s: score, f: the Screener's row or null, news: [date, codes, link] or null }
  function cell(k, x) {
    var kind = CM[k][2], f = x.f || {}, none = '<td class="r"><span class="n2-dim">&ndash;</span></td>', v;
    if (kind === 'name') { v = has(x.n) ? x.n : f.n; return '<td>' + (has(v) ? esc(v) : '<span class="n2-dim">&ndash;</span>') + '</td>'; }
    if (kind === 'money') return has(x.p) ? '<td class="r">' + money(x.p) + '</td>' : none;
    if (kind === 'score') return '<td class="r">' + sc(x.s) + '</td>';
    if (kind === 'news') { if (!x.news) return '<td class="n2-news"><span class="n2-dim">&ndash;</span></td>'; var w = newsWords(x.news[1]), u = safeUrl(x.news[2]);
      return '<td class="n2-news">' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(w.head) + '</a>' : esc(w.head)) + '<small>' + esc(day(x.news[0])) + '</small></td>'; }
    if (kind === 'text') return '<td>' + (has(f[k]) ? esc(f[k]) : '<span class="n2-dim">&ndash;</span>') + '</td>';
    if (kind === 'chart') { if (!has(f.ta) && !has(f.ew)) return none;
      return '<td class="r">' + (has(f.ta) ? tagOf(+f.ta, f.tan || (f.ta > 0 ? 'Bullish' : f.ta < 0 ? 'Bearish' : 'Neutral')) : '') + (has(f.ew) ? ' ' + tagOf(+f.ew, f.ewn ? 'Wave ' + f.ewn : (f.ew > 0 ? 'Wave up' : f.ew < 0 ? 'Wave down' : 'Wave unclear')) : '') + '</td>'; }
    v = f[k]; if (!has(v) || isNaN(+v)) return none; v = +v;
    return '<td class="r">' + (kind === 'n0' ? String(Math.round(v)) : kind === 'usd' ? '$' + v.toFixed(2) : kind === 'x2' ? v.toFixed(2) : kind === 'pct0' ? Math.round(v) + '%' : kind === 'x' ? v.toFixed(1) : kind === 'pct' ? v.toFixed(1) + '%' : kind === 'pct2' ? v.toFixed(2) + '%' : kind === 'big' ? big(v) : kind === 'chg' ? '<span class="' + (v > 0 ? 'n2-up' : v < 0 ? 'n2-dn' : '') + '">' + pctOf(v) + '</span>' : String(v)) + '</td>';
  }
  // ---- "Chart-confirmed": the network's best 24 of the week, put in a second order. A stock whose chart patterns AND
  // Elliott wave are both bullish (the Screener's chart reading) goes first; the others follow in the network's own order;
  // a stock with no chart reading goes last. The first eight are listed. This is the rule that was tested: it is not a
  // better list than the picks, and it is not counted in the live record.
  function chartConfirmed(d, S) {
    var top = d.rows.slice(0, 24).map(function (r, i) { var f = S[r[0]] || null, known = !!(f && has(f.ta));
      return { t: r[0], n: null, p: null, s: r[1], f: f, news: null, rank: i + 1, key: !known ? -1 : (+f.ta === 1 && has(f.ew) && +f.ew === 1 ? 1 : 0) }; });
    var both = top.filter(function (x) { return x.key === 1; }).length, read = top.filter(function (x) { return x.key >= 0; }).length;
    top.sort(function (a, b) { return b.key - a.key || a.rank - b.rank; });
    return { rows: top.slice(0, 8), both: both, read: read };
  }
  function chartHtml(d, S) {
    if (!S) return '<div class="n2-cc"><h4>Chart-confirmed</h4><p class="n2-note">Reading the charts&hellip;</p></div>';
    var c = chartConfirmed(d, S); if (!c.read) return '';
    var head = '<div class="n2-cc" id="n2Chart"><h4>Chart-confirmed</h4><p class="n2-note">The network\'s best 24 this week, put in a second order: stocks whose chart patterns and Elliott wave are both bullish come first, and the rest follow in the network\'s own order. ' +
      'In our tests this order was not better than the picks above: its first eight ended higher 58.2% of the time over 2020 to 2025 (the picks: 59.7%) and 59.9% over 2018 to 2019 (the picks: 58.5%). It is not counted in the live record. The chart reading is the Screener\'s, as of its last weekly update.</p>';
    if (!c.both) return head + '<p class="n2-note"><b style="color:var(--text)">None this week.</b> None of the network\'s best 24 has a bullish pattern and a bullish wave together, so this list would be the same as the picks.</p></div>';
    return head + '<div class="n2-box"><table class="n2-tab n2-plain"><thead><tr><th>#</th><th>Stock</th><th>Company</th><th class="r">Network rank</th><th class="r">Score</th><th class="r">Chart reading</th></tr></thead><tbody>' +
      c.rows.map(function (x, i) { return '<tr><td>' + (i + 1) + '</td><td><a data-x="1" href="stock.html?from=neural2#' + encodeURIComponent(x.t) + '">' + esc(x.t) + '</a></td>' + cell('co', x) + '<td class="r">' + x.rank + '</td>' + cell('sc', x) +
        (x.key === 1 ? cell('ch', x).replace('<td class="r">', '<td class="r"><span class="n2-tag ok">Both bullish</span> ') : cell('ch', x)) + '</tr>'; }).join('') +
      '</tbody></table></div><p class="n2-note">' + (c.both >= 8 ? 'All eight have both.' : 'The first ' + (c.both === 1 ? 'one has' : c.both + ' have') + ' both; the rest fill the list in the network\'s own order.') + '</p></div>';
  }
  function headCell(k) { var kind = CM[k][2]; return '<th' + (kind === 'name' || kind === 'text' || kind === 'news' ? '' : ' class="r"') + '>' + esc(CM[k][1]) + '</th>'; }

  // the week's ranking, read once
  var memo = null;
  function load() {
    if (memo) return memo; var HS = window.HSAuth; if (!HS || !HS.client) return Promise.resolve(null);
    memo = HS.client.from('neural2').select('data,updated_at').limit(1).then(function (r) { var row = r && !r.error && r.data && r.data[0]; return row && row.data && Array.isArray(row.data.rows) && Array.isArray(row.data.picks) ? row.data : null; }, function () { return null; });
    return memo;
  }
  function standing(d, t) { var rows = (d && d.rows) || []; for (var i = 0; i < rows.length; i++) if (rows[i][0] === t) return { rank: i + 1, n: rows.length, s: rows[i][1], pick: i < 8 }; return null; }

  // what the tests found. These are fixed facts about the frozen network, stated as they are.
  var TILES = '<div class="n2-tiles">' +
    '<div class="n2-tile"><b>59.7%</b><span>of its picks ended higher three months later across six test years, 2020 to 2025 (2,216 picks). All stocks: 53.1%.</span></div>' +
    '<div class="n2-tile"><b>73.0%</b><span>in the final test year, picks from October 2025 to September 2026 (392 picks). All stocks: 51.0%.</span></div>' +
    '<div class="n2-tile"><b>61.7%</b><span>over all seven test periods together (2,608 picks). Its weakest year was 2022, at 48%.</span></div></div>';
  var CAVEAT = '<p class="n2-note">Expect about 60% over time, with good years near 70% and bad years below 50%. One good year is not proof of more. Every test scored weeks the network had not been trained on, but the companies are today\'s survivors, which flatters the past, and no trading costs are counted. This describes a model. It is not advice, and a past result can stop holding.</p>';

  function mountList(el) {
    if (!el) return; css();
    load().then(function (d) {
      var band = el.closest ? el.closest('#n2Band') : null;
      if (!d) { el.innerHTML = ''; if (band) band.hidden = true; return; }
      if (band) band.hidden = false;
      var ownPage = !!document.querySelector('header.n2hero');   // on its own page the header above already introduces it
      el.innerHTML = '<div class="n2"><div class="group-head"><h3>' + (ownPage ? 'This week\'s picks' : 'Neural 2.0 Beta <span class="n2-new">New</span>') + '</h3><span>Ranking for the ' + esc(day(d.day)) + ' close &middot; ' + d.scored.toLocaleString('en-US') + ' stocks scored</span></div>' +
        (ownPage ? '<p class="n2-lead">Its eight highest scores are its picks. A pick counts as a win if it is higher three months later.</p>' : '<p class="n2-lead">One small network that reads the whole checklist at once: financial strength, value, uptrend, pullback, bullishness, crowding, research spending and market fear. Each week it scores the largest US companies that trade enough to buy, and its eight highest scores are its picks. A pick counts as a win if it is higher three months later.</p>') + TILES +
        '<div id="n2Tables"></div>' +
        '<p class="n2-note"><b style="color:var(--text)">Live record.</b> ' + (d.record && d.record.picks ? 'Since ' + esc(day(d.record.from)) + ', ' + d.record.picks + ' picks from ' + d.record.weeks + ' week' + (d.record.weeks === 1 ? '' : 's') + ' have reached three months: ' + d.record.win + '% ended higher, with an average change of ' + pctOf(d.record.avg) + (typeof d.record.spy === 'number' ? ' (the S&amp;P 500 fund averaged ' + pctOf(d.record.spy) + ' over the same stretches)' : '') + '. Each pick is counted from the next day\'s open to the close 63 trading days later.' : 'Every week\'s picks are saved with their prices. Each is counted once its three months are up, from the next day\'s open to the close 63 trading days later. The first week will be counted in late March 2027.') + '</p>' +
        CAVEAT + '<p class="n2-note">The score runs from 0 to 100. Scores sit close together, so the order matters more than the number. Open any stock to see its own standing and to try the network on a stretch of that stock\'s past.</p></div>';
      // the two tables, drawn from the chosen columns; drawn again whenever the choice changes
      var host = el.querySelector('#n2Tables'), open = false, moreOpen = false, turn = 0, news = d.cat && typeof d.cat === 'object' ? d.cat : {};
      var link = function (t) { return '<a href="stock.html?from=neural2#' + encodeURIComponent(t) + '">' + esc(t) + '</a>'; };
      var draw = function (S) {
        var cols = chosen(), rows = function (list, from, pick) { return list.map(function (x, i) { return '<tr><td>' + (from + i) + (pick ? ' <span class="n2-pick">Pick</span>' : '') + '</td><td>' + link(x.t) + '</td>' + cols.map(function (k) { return cell(k, x); }).join('') + '</tr>'; }).join(''); };
        var of = function (t, n, p, s2) { return { t: t, n: n, p: p, s: s2, f: S ? S[t] || null : null, news: news[t] || null }; };
        var picks = d.picks.map(function (p) { return of(p[0], p[1], p[2], p[3]); }), rest = d.rows.slice(8, 100).map(function (r) { return of(r[0], null, null, r[1]); });
        var headRow = function (list) { return '<thead><tr><th>#</th><th>Stock</th>' + list.map(headCell).join('') + '</tr></thead>'; };
        var full = cols.length >= MAXC, waiting = needsScreener(cols) && !S;
        var tick = function (c) { var on = cols.indexOf(c[0]) >= 0, off = !on && full; return '<label' + (off ? ' class="off"' : '') + '><input type="checkbox" data-col="' + c[0] + '"' + (on ? ' checked' : '') + (off ? ' disabled' : '') + '> ' + esc(c[1]) + '</label>'; };
        host.innerHTML = '<details class="n2-cols" id="n2Cols"' + (open ? ' open' : '') + '><summary>Edit columns</summary><div class="n2-cols-box"><p>Tick the figures you want in the heading row, up to ' + MAXC + '. # and Stock always show. ' +
          'The extra figures are the Screener\'s for the same stock, as of its last weekly update' + (d.cat ? '' : '; the latest company news arrives with the next weekly ranking') + '.</p><div class="n2-cols-grid">' +
          COLS.filter(function (c) { return !CHG[c[0]]; }).map(tick).join('') +
          '</div><div class="n2-cols-chg"><b>Change:</b>' + COLS.filter(function (c) { return CHG[c[0]]; }).map(tick).join('') +
          '</div><button type="button" class="n2-cols-reset">Back to the usual columns</button></div></details>' +
          (waiting ? '<p class="n2-note">Reading the extra figures&hellip;</p>' : '') +
          (rest.length ? '<p class="n2-note n2-one">One list of the ' + (picks.length + rest.length) + ' highest scores. The ' + picks.length + ' marked <span class="n2-pick">Pick</span> are this week\'s picks, and the rest are the next ' + rest.length + ' by score: they are not picks and are not counted in the record. "Price then" is kept for the picks only.</p>' : '') +
          '<div class="n2-box"><table class="n2-tab">' + headRow(cols) + '<tbody>' + rows(picks, 1, rest.length > 0) + rows(rest, picks.length + 1, false) + '</tbody></table></div>' +
          chartHtml(d, S);
      };
      var got = null, show = function () { var mine = ++turn; draw(got); if (!got) screener().then(function (S) { got = S; if (mine === turn) draw(S); }); };
      host.addEventListener('toggle', function (ev) { var t = ev.target; if (t && t.id === 'n2Cols') open = t.open; else if (t && t.classList && t.classList.contains('n2-more')) moreOpen = t.open; }, true);
      host.addEventListener('change', function (ev) { var b = ev.target; if (!b || !b.getAttribute || !b.getAttribute('data-col')) return; var k = b.getAttribute('data-col'), cols = chosen(), at = cols.indexOf(k);
        if (b.checked && at < 0 && cols.length < MAXC) cols.push(k); else if (!b.checked && at >= 0) cols.splice(at, 1);
        cols = COLS.map(function (c) { return c[0]; }).filter(function (x) { return cols.indexOf(x) >= 0; });   // always in the list's own order
        keepCols(cols.length ? cols : DEF); open = true; show(); });
      host.addEventListener('click', function (ev) { var b = ev.target && ev.target.closest ? ev.target.closest('.n2-cols-reset') : null; if (!b) return; keepCols(DEF); open = true; show(); });
      show();
    });
  }

  // opening a stock from the list: remember the list in its order, so the stock page's Previous and Next can walk it
  document.addEventListener('click', function (ev) { var a = ev.target && ev.target.closest ? ev.target.closest('#n2List a[href^="stock.html?from=neural2#"]') : null; if (!a) return;
    try { var list = [].map.call(document.querySelectorAll('#n2List a[href^="stock.html?from=neural2#"]:not([data-x])'), function (x) { return decodeURIComponent(x.getAttribute('href').split('#')[1] || ''); }).filter(function (t, i, arr) { return t && arr.indexOf(t) === i; });
      sessionStorage.setItem('hs.steps', JSON.stringify({ src: 'neural2', list: list })); } catch (e) { /* the buttons fall back to the usual ones */ } });
  function stand(p) { return p >= 50 ? 'Top ' + Math.max(1, 100 - p) + '%' : 'Bottom ' + Math.max(1, p) + '%'; }
  function showReplay(out, o) {
    if (!o || !o.ok || !o.ready) { out.innerHTML = '<p class="n2-note">' + (o && o.why === 'setup' ? 'This tool is not set up yet.' : o && o.why === 'dates' ? 'Choose a From date that is on or before the To date.' : 'The results could not be worked out just now. Try again in a minute.') + '</p>'; return; }
    if (!o.rows.length) { out.innerHTML = '<p class="n2-note">No weeks to show in that stretch. The first week available is in January 2020, and a stock is only scored once it has a year of price history, trades at $2 or more and turns over about $1 million a day.</p>'; return; }
    var s = o.sum, tile = function (big, small) { return '<div class="n2-tile"><b>' + big + '</b><span>' + small + '</span></div>'; }, w = function (g) { return g.n ? g.win + '%' : 'n/a'; };
    var h = '<div class="n2-tiles">' +
      tile(w(s.all), 'of ' + s.all.n + ' weeks, the stock was higher three months later' + (s.all.n ? ' (average ' + pctOf(s.all.avg) + ')' : '') + '. This is the stock by itself.') +
      tile(w(s.high), 'when Neural 2.0 had it in the top fifth of all stocks: ' + s.high.n + ' week' + (s.high.n === 1 ? '' : 's') + (s.high.n ? ', average ' + pctOf(s.high.avg) : '') + '.') +
      tile(w(s.low), 'when it had it in the bottom half: ' + s.low.n + ' week' + (s.low.n === 1 ? '' : 's') + (s.low.n ? ', average ' + pctOf(s.low.avg) : '') + '.') +
      tile(s.picked.n ? s.picked.n + (s.picked.n === 1 ? ' week' : ' weeks') : 'Never', s.picked.n ? 'it was one of the eight picks, and ' + s.picked.win + '% of those ended higher (average ' + pctOf(s.picked.avg) + ').' : 'one of the eight picks in this stretch.') + '</div>';
    h += '<div class="n2-box"><table class="n2-tab"><thead><tr><th>Week</th><th class="r">Price</th><th>Neural 2.0 standing</th><th></th><th class="r">Three months later</th></tr></thead><tbody>' + o.rows.slice().reverse().map(function (r) {
      return '<tr><td>' + esc(day(r[0])) + '</td><td class="r">' + money(r[1]) + '</td><td>' + stand(r[3]) + ' <span class="n2-dim">&middot; score ' + sc(r[2]) + '</span></td><td>' + (r[4] ? '<span class="n2-pick">Pick</span>' : '') + '</td><td class="r">' + (r[5] === null ? '<span class="n2-dim">not known yet</span>' : '<span class="' + (r[5] > 0 ? 'n2-up' : 'n2-dn') + '">' + pctOf(r[5]) + '</span>') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    h += '<p class="n2-note">' + esc(day(o.from)) + ' to ' + esc(day(o.to)) + ', ' + s.weeks + ' weeks' + (s.weeks > s.known ? ', ' + (s.weeks - s.known) + ' of them too recent to have a result' : '') + '. Each week is scored by the network as it stood then, trained only on results already known before that year began, so nothing here uses hindsight. Standings are close estimates, within a point or two. "Three months later" is the close 63 trading days on, against the next day\'s open. With one stock and a short stretch the counts are small, so read them as a look at how the network behaved, not as proof.</p>';
    out.innerHTML = h;
  }
  function mountStock(el, t) {
    if (!el || !t) return; css(); var T = String(t).toUpperCase();
    load().then(function (d) {
      if (!d) { el.innerHTML = ''; return; }
      var st = standing(d, T), today = new Date().toISOString().slice(0, 10), back = (Number(today.slice(0, 4)) - 2) + today.slice(4), first = '2020-01-01';
      var line = st ? '<p class="n2-line">Score <b>' + sc(st.s) + '</b> &middot; ranked <b>' + ord(st.rank) + '</b> of ' + st.n.toLocaleString('en-US') + ' stocks (' + (st.rank / st.n <= 0.5 ? 'top ' + Math.max(1, Math.ceil(st.rank / st.n * 100)) + '%' : 'bottom ' + Math.max(1, Math.ceil((st.n - st.rank + 1) / st.n * 100)) + '%') + ')' + (st.pick ? ' &middot; <span class="n2-pick">One of this week\'s eight picks</span>' : '') + '</p>'
        : '<p class="n2-line">Not scored this week. Neural 2.0 scores the 3,000 largest companies that have a year of price history, trade at $2 or more and turn over about $1 million a day.</p>';
      var years = ''; for (var y = 2020; y <= Number(today.slice(0, 4)); y++) years += '<button type="button" data-y="' + y + '">' + y + '</button>';
      el.innerHTML = '<div class="n2"><div class="group-head"><h3>Neural 2.0 Beta <span class="n2-new">New</span></h3><span>Ranking for the ' + esc(day(d.day)) + ' close</span></div><div class="tcard pad">' + line +
        '<p class="n2-note" style="margin-top:0">In tests its picks ended higher three months later about 60% of the time, against about 53% for all stocks. <a href="neural2.html">How it was tested</a></p>' +
        '<div class="n2-try"><h4>Try it on a past period</h4><p class="n2-note" style="margin-top:0">Pick a stretch of this stock\'s history. Each week in it is scored the way Neural 2.0 would have scored it then, and you see what the stock went on to do.</p>' +
        '<div class="n2-form"><label>From<input type="date" id="n2From" min="' + first + '" max="' + today + '" value="' + (back < first ? first : back) + '"></label><label>To<input type="date" id="n2To" min="' + first + '" max="' + today + '" value="' + today + '"></label><button type="button" id="n2Run">Show the results</button></div>' +
        '<div class="n2-quick">' + years + '<button type="button" data-y="all">All</button></div><div id="n2Out" style="margin-top:14px"></div></div></div></div>';
      var from = el.querySelector('#n2From'), to = el.querySelector('#n2To'), run = el.querySelector('#n2Run'), out = el.querySelector('#n2Out'), turn = 0;
      var go = function () {
        if (!window.HSData || !HSData.neural2Replay) { showReplay(out, null); return; }
        if (!from.value || !to.value || from.value > to.value) { showReplay(out, { ok: true, ready: false, why: 'dates' }); return; }
        var mine = ++turn; run.disabled = true; out.innerHTML = '<p class="n2-note">Working it out&hellip;</p>';
        HSData.neural2Replay(T, from.value, to.value).then(function (o) { if (mine !== turn) return; run.disabled = false; showReplay(out, o); }, function () { if (mine !== turn) return; run.disabled = false; showReplay(out, null); });
      };
      run.addEventListener('click', go);
      el.querySelector('.n2-quick').addEventListener('click', function (ev) { var b = ev.target && ev.target.closest ? ev.target.closest('button[data-y]') : null; if (!b) return; var y = b.getAttribute('data-y');
        from.value = y === 'all' ? first : y + '-01-01'; to.value = y === 'all' || y === today.slice(0, 4) ? today : y + '-12-31'; go(); });
    });
  }

  // ---- "Company news" on a stock's page: its newest 8-K reports, each with what kind of event it is and a link to the
  // report itself on sec.gov. Shown to signed-in members; says nothing when there is nothing to show.
  function mountNews(el, t) {
    if (!el || !t || !window.HSData || !HSData.catalysts) return; css(); var T = String(t).toUpperCase(); el.innerHTML = '';
    HSData.catalysts(T).then(function (o) {
      if (el.getAttribute('data-t') !== T) return;
      var list = (o && Array.isArray(o.cat) ? o.cat : []).filter(function (c) { return Array.isArray(c) && /^\d{4}-\d\d-\d\d$/.test(String(c[0])); });
      el.innerHTML = '<div class="n2"><div class="group-head"><h3>Company news</h3><span>From the company\'s own reports to the SEC' + (o && o.checked ? ' &middot; checked ' + esc(day(o.checked)) : '') + '</span></div><div class="n2-box" style="max-height:none;padding:6px 14px">' +
        (list.length ? '<ul class="n2-newslist">' + list.map(function (c) { var w = newsWords(c[1]), u = safeUrl(c[2]);
          return '<li><time datetime="' + esc(c[0]) + '">' + esc(day(c[0])) + '</time><div><b>' + esc(w.head) + '</b>' + (w.rest.length ? '<br><span>Also: ' + esc(w.rest.join(', ').toLowerCase()) + '</span>' : '') + '</div>' + (u ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">Read the report</a>' : '') + '</li>'; }).join('') + '</ul>'
          : '<p class="n2-note" style="margin:10px 0">The company has filed no news reports with the SEC in the last 13 months.</p>') +
        '</div><p class="n2-note">These are 8-K reports, which a US company must file when something important happens. The heading says what kind of event it is, not whether it is good or bad for the stock; open the report to read it. In our tests, knowing the kind of event did not make Neural 2.0\'s picks better.</p></div>';
    }, function () { el.innerHTML = ''; });
  }
  window.HSNeural2 = { load: load, standing: standing, mountList: mountList, mountStock: mountStock, mountNews: mountNews, newsWords: newsWords };
  // the neural page: show the list once a member is signed in
  function auto() { var el = document.getElementById('n2List'); if (!el) return; var tries = 0, t = setInterval(function () { var HS = window.HSAuth; if (HS && HS.client && HS.session) { clearInterval(t); mountList(el); } else if (++tries > 60) clearInterval(t); }, 500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})();
