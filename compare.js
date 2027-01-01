/* Honest Screens: Compare stocks (compare.html, under Research in the side menu).
   A member puts up to four companies side by side: price, the day's move, a six-month price line, and the figures the
   weekly scan works out for each (rank, P/E, return on equity, Piotroski F-score, growth, debt, and our projected price).
   The best figure in each row is marked.

   Where things come from
     - every figure     the weekly scan's Screener list (HSData.screener), the same numbers as the Screener and stock pages
     - the price lines  the price history already saved for each stock (HSData.recentCharts); nothing new is asked of the price service
     - the shortlist    kept in this browser (localStorage), so it is there on the next visit; nothing is saved to the account */
(function () {
  if (typeof document === 'undefined' || window.HSCompare) return;
  var KEY = 'hs.compare.list', MAX = 4, body = null;
  var S = { rows: null, by: {}, date: '', list: [], charts: {}, missing: {}, asking: {}, q: '', err: '', busy: false, failed: false };
  function A() { return window.HSAuth; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return v !== null && v !== undefined && v !== '' && isFinite(v); }
  function tidy(n) { n = String(n || ''); return n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s.\-&\/(])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\b(Lp|Llc|Plc|Adr|Nv|Sa|Ag|Se|Ii|Iii|Usa|Us)\b/g, function (m) { return m.toUpperCase(); }) : n; }
  function money(v) { return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function signed(v, d) { return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(d === undefined ? 1 : d) + '%'; }
  function tone(v) { return v > 0 ? 'cx-up' : v < 0 ? 'cx-dn' : 'cx-mut'; }
  function cap(v) { v = v * 1e6; var a = Math.abs(v); return a >= 1e12 ? '$' + (a / 1e12).toFixed(2) + 'T' : a >= 1e9 ? '$' + (a / 1e9).toFixed(1) + 'B' : '$' + (a / 1e6).toFixed(0) + 'M'; }
  function dash() { return '<span class="cx-mut">&ndash;</span>'; }
  function message(html) { if (body) body.innerHTML = '<p class="tr-msg">' + html + '</p>'; }
  function day(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1] : String(d || ''); }
  var AV = ['#475569', '#1d4ed8', '#0f766e', '#b45309', '#0e7490', '#4338ca', '#be123c', '#15803d', '#7c3aed', '#a16207'];
  // the company's logo, when auth-config.js names a logo service (its "logos" line, a web address with {T} where the ticker goes);
  // the coloured letter stays underneath and shows when there is no service, or no logo for that company
  function logoUrl(t) { var u = String((window.HS_AUTH && window.HS_AUTH.logos) || ''); return /^https:\/\/[^\s"'<>]*\{T\}[^\s"'<>]*$/.test(u) ? u.replace('{T}', encodeURIComponent(t)) : ''; }
  function avatar(t) { var n = 0; for (var i = 0; i < t.length; i++) n = (n * 31 + t.charCodeAt(i)) % 9973; var u = logoUrl(t); return '<i class="cx-av" aria-hidden="true" style="background:' + AV[n % AV.length] + '">' + esc(t.charAt(0)) + (u ? '<img src="' + esc(u) + '" alt="" width="34" height="34" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</i>'; }

  // the rows under the prices: [key, label, how to show it, which way is better (1 higher, -1 lower, 0 neither)]
  var ROWS = [
    ['ov', 'Rank / 100', function (v) { return '<span class="cx-rank ' + (v >= 70 ? 'good' : v >= 40 ? 'fair' : 'weak') + '">' + Math.round(v) + '</span>'; }, 1],
    ['pe', 'P/E multiple', function (v) { return v.toFixed(1) + '\u00d7'; }, -1],
    ['roe', 'Return on equity', function (v) { return v.toFixed(1) + '%'; }, 1],
    ['fs', 'Piotroski F-score', function (v) { return Math.round(v) + ' / 9'; }, 1],
    ['rev3', 'Sales growth, 3 years', function (v) { return '<span class="' + tone(v) + '">' + signed(v) + '</span>'; }, 1],
    ['de', 'Debt to equity', function (v) { return v.toFixed(2); }, -1],
    ['mc', 'Market value', function (v) { return cap(v); }, 0],
    ['m6', 'Price change, 6 months', function (v) { return '<span class="' + tone(v) + '">' + signed(v) + '</span>'; }, 1],
    ['tp', 'Our projected price', function (v) { return money(v); }, 0],
    ['fu', 'Upside to projected price', function (v) { return '<span class="' + tone(v) + '">' + signed(v, 0) + '</span>'; }, 1]
  ];
  function val(r, k) { if (k === 'tp') return num(r.p) && num(r.fu) && r.p > 0 ? r.p * (1 + r.fu / 100) : null; if (k === 'pe') return num(r.pe) && r.pe > 0 ? +r.pe : null; return num(r[k]) ? +r[k] : null; }

  function save() { try { localStorage.setItem(KEY, JSON.stringify(S.list)); } catch (e) {} }
  function restore() { try { var v = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(v)) S.list = v.filter(function (t) { return typeof t === 'string' && /^[A-Z][A-Z.\-]{0,7}$/.test(t); }).slice(0, MAX); } catch (e) { S.list = []; } }

  // the saved price history of the shortlist, for the small price lines
  function loadCharts() {
    var D = window.HSData, want = S.list.filter(function (t) { return !S.charts[t] && !S.missing[t] && !S.asking[t]; }); if (!D || !D.recentCharts || !want.length) return;
    want.forEach(function (t) { S.asking[t] = 1; });
    D.recentCharts(want).then(function (j) {
      (j && j.list || []).forEach(function (g) { var rows = (Array.isArray(g.b) ? g.b : []).filter(function (b) { return Array.isArray(b) && +b[4] > 0; }).map(function (b) { return [String(b[0]).slice(0, 10), +b[4]]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }); if (rows.length >= 2) S.charts[String(g.t)] = rows.slice(-126); else S.missing[String(g.t)] = 1; });
      want.forEach(function (t) { delete S.asking[t]; if (!S.charts[t]) S.missing[t] = 1; }); draw();
    }, function () { want.forEach(function (t) { delete S.asking[t]; S.missing[t] = 1; }); draw(); });
  }
  function spark(t) {
    var rows = S.charts[t]; if (!rows) return '<div class="cx-nochart">' + (S.missing[t] ? 'No price history is saved for this stock yet. Opening its page once saves it.' : 'Reading price history\u2026') + '</div>';
    var W = 220, H = 70, lo = Infinity, hi = -Infinity; rows.forEach(function (b) { lo = Math.min(lo, b[1]); hi = Math.max(hi, b[1]); }); if (hi === lo) { hi += 1; lo -= 1; }
    var up = rows[rows.length - 1][1] >= rows[0][1], c = up ? '#0f8a5f' : '#c5303d', pts = rows.map(function (b, i) { return (i / (rows.length - 1) * W).toFixed(1) + ',' + (4 + (1 - (b[1] - lo) / (hi - lo)) * (H - 10)).toFixed(1); });
    var chg = (rows[rows.length - 1][1] / rows[0][1] - 1) * 100;
    return '<svg class="cx-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(t) + ' price from ' + esc(day(rows[0][0])) + ' to ' + esc(day(rows[rows.length - 1][0])) + ': ' + signed(chg) + '"><path d="M0,' + H + ' L' + pts.join(' L') + ' L' + W + ',' + H + ' Z" fill="' + c + '" opacity=".12"/><path d="M' + pts.join(' L') + '" fill="none" stroke="' + c + '" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>' +
      '<small class="cx-span">' + esc(day(rows[0][0])) + ' to ' + esc(day(rows[rows.length - 1][0])) + '</small>';
  }
  function matches(q) {
    q = String(q || '').trim().toUpperCase(); if (!q || !S.rows) return [];
    var a = [], b = []; for (var i = 0; i < S.rows.length && a.length < 6; i++) { var r = S.rows[i]; if (S.list.indexOf(r.t) >= 0) continue; if (r.t.indexOf(q) === 0) a.push(r); else if (b.length < 6 && String(r.n).toUpperCase().indexOf(q) >= 0) b.push(r); }
    a.sort(function (x, y) { return x.t.length - y.t.length || (y.mc || 0) - (x.mc || 0); }); return a.concat(b).slice(0, 6);
  }
  function add(t) {
    t = String(t || '').trim().toUpperCase(); S.err = '';
    if (!t) return;
    if (S.list.indexOf(t) >= 0) { S.err = esc(t) + ' is already in the comparison.'; draw(); return; }
    if (S.list.length >= MAX) { S.err = 'The comparison holds ' + MAX + ' stocks. Remove one to add another.'; draw(); return; }
    if (!S.by[t]) { S.err = esc(t) + ' is not among the companies the weekly scan covers.'; draw(); return; }
    S.list.push(t); S.q = ''; save(); draw(); loadCharts();
  }
  function draw() {
    if (!body || !S.rows) return;
    var list = S.list.filter(function (t) { return S.by[t]; }), full = list.length >= MAX, sug = matches(S.q), asOf = document.getElementById('cmpAsOf');
    if (asOf) { asOf.style.display = S.date ? '' : 'none'; asOf.innerHTML = 'Figures and prices from the weekly scan of <b>' + esc(day(S.date)) + '</b>'; }
    var addBox = '<div class="cx-add"><label class="cx-vh" for="cmpQ">Add a stock by ticker or name</label><input type="search" id="cmpQ" maxlength="40" autocomplete="off" spellcheck="false" placeholder="' + (full ? 'Remove one to add another' : 'Ticker or company') + '" value="' + esc(S.q) + '"' + (full ? ' disabled' : '') + '>' +
      '<button type="button" class="cx-btn" id="cmpAdd"' + (full ? ' disabled' : '') + '>+ Add stock</button>' +
      (sug.length ? '<ul class="cx-sug" id="cmpSug">' + sug.map(function (r) { return '<li><button type="button" data-pick="' + esc(r.t) + '"><b>' + esc(r.t) + '</b><span>' + esc(tidy(r.n)) + '</span></button></li>'; }).join('') + '</ul>' : '') +
      (S.err ? '<p class="cx-err" role="alert">' + S.err + '</p>' : '') + '</div>';
    var h = '<div class="cx-card"><div class="cx-scroll"><table class="cx-t" style="min-width:' + (230 + Math.max(list.length, 1) * 190) + 'px"><thead><tr><th class="cx-side"><span class="cx-k">Shortlist</span><b class="cx-n">' + list.length + (list.length === 1 ? ' company' : ' companies') + '</b>' + addBox +
      (list.length ? '<button type="button" class="cx-link" id="cmpClear">Clear all</button>' : '') + '</th>';
    if (!list.length) h += '<th class="cx-empty"><p>Add up to ' + MAX + ' stocks to see them side by side. Type a ticker or a company name at the left.</p><button type="button" class="cx-btn" id="cmpTop">Start with the ' + MAX + ' top ranked</button></th>';
    list.forEach(function (t) { var r = S.by[t];
      h += '<th class="cx-co"><div class="cx-hd">' + avatar(t) + '<div><a href="stock.html#' + encodeURIComponent(t) + '">' + esc(t) + '</a><span>' + esc(tidy(r.n)) + '</span></div><button type="button" class="cx-x" data-drop="' + esc(t) + '" aria-label="Remove ' + esc(t) + '" title="Remove ' + esc(t) + '">&times;</button></div>' +
        '<div class="cx-px"><b>' + (num(r.p) ? money(r.p) : '&ndash;') + '</b>' + (num(r.d1) ? '<span class="' + tone(+r.d1) + '">' + signed(+r.d1, 2) + '</span>' : '') + '</div>' + spark(t) + '</th>'; });
    h += '</tr></thead><tbody>';
    if (list.length) ROWS.forEach(function (row) {
      var vals = list.map(function (t) { return val(S.by[t], row[0]); }), have = vals.filter(function (v) { return v !== null; }), best = null;
      if (row[3] && have.length > 1) { best = row[3] > 0 ? Math.max.apply(null, have) : Math.min.apply(null, have); if (have.every(function (v) { return v === best; })) best = null; }
      h += '<tr><th scope="row">' + row[1] + '</th>' + vals.map(function (v) { return '<td' + (v !== null && v === best ? ' class="cx-best" title="Best of the ' + have.length + ' on this figure"' : '') + '>' + (v === null ? dash() : row[2](v)) + '</td>'; }).join('') + '</tr>'; });
    h += '</tbody></table></div></div>';
    h += '<p class="tr-foot">Figures come from each company\'s SEC filings and its closing price at the last weekly scan; they are not live. The price lines cover about six months of saved daily closes. A shaded figure is the best of the stocks shown on that row; for P/E and debt, lower is counted as better. Our projected price is the site\'s own estimate, not an analyst\'s target, and it is often wrong. The shortlist is kept in this browser only. This is a research tool, not a recommendation.</p>';
    var had = document.activeElement && document.activeElement.id === 'cmpQ', at = had ? document.activeElement.selectionStart : 0;
    body.innerHTML = h;
    if (had) { var q = document.getElementById('cmpQ'); if (q && !q.disabled) { q.focus(); try { q.setSelectionRange(at, at); } catch (e) {} } }
  }
  function wire() {
    if (!body || body.__cx) return; body.__cx = 1;
    body.addEventListener('input', function (e) { if (e.target && e.target.id === 'cmpQ') { S.q = e.target.value; S.err = ''; draw(); } });
    body.addEventListener('keydown', function (e) { if (e.target && e.target.id === 'cmpQ' && e.key === 'Enter') { e.preventDefault(); var m = matches(S.q); add(S.by[String(S.q).trim().toUpperCase()] ? S.q : m.length ? m[0].t : S.q); } });
    body.addEventListener('click', function (e) {
      var c = function (sel) { return e.target.closest ? e.target.closest(sel) : null; }, b;
      if ((b = c('[data-pick]'))) { add(b.getAttribute('data-pick')); return; }
      if (c('#cmpAdd')) { var m = matches(S.q); add(S.by[String(S.q).trim().toUpperCase()] ? S.q : m.length ? m[0].t : S.q); return; }
      if ((b = c('[data-drop]'))) { var t = b.getAttribute('data-drop'); S.list = S.list.filter(function (x) { return x !== t; }); S.err = ''; save(); draw(); return; }
      if (c('#cmpClear')) { S.list = []; S.err = ''; save(); draw(); return; }
      if (c('#cmpTop')) { S.list = S.rows.filter(function (r) { return num(r.ov) && !r.q; }).sort(function (a, b) { return b.ov - a.ov || (b.mc || 0) - (a.mc || 0); }).slice(0, MAX).map(function (r) { return r.t; }); save(); draw(); loadCharts(); }
    });
  }
  function load() {
    body = document.getElementById('cmpBody'); var H = A(), box = document.getElementById('topContent');
    if (!body || S.busy || S.rows || !H || !H.checked || !window.HSData || (box && box.style.display === 'none')) return;
    wire();
    if (!(H.session && H.account && H.account.is_active)) { message(H.session ? 'Comparing stocks opens once your membership is active. <a href="account.html">My account</a>' : 'Comparing stocks is for members. <a href="login.html?next=compare.html">Sign in to use it</a>'); return; }
    S.busy = true; message('Loading the figures&hellip;');
    window.HSData.screener().then(function (res) {
      S.busy = false; var d = res && res.data, c = d && d.cols; if (!c || !Array.isArray(d.rows)) { message('The figures are not ready yet. They arrive with the next weekly scan.'); return; }
      var keys = ['t', 'n', 'p', 'd1', 'ov', 'pe', 'roe', 'fs', 'rev3', 'de', 'mc', 'm6', 'fu', 'q'], ix = {}; keys.forEach(function (k) { ix[k] = c.indexOf(k); });
      S.rows = []; S.by = {}; d.rows.forEach(function (a) { var o = {}; keys.forEach(function (k) { o[k] = ix[k] >= 0 ? a[ix[k]] : null; }); if (o.t) { o.t = String(o.t); S.rows.push(o); S.by[o.t] = o; } });
      S.date = String(d.priceDate || res.updated || '').slice(0, 10) || String(d.built || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(S.date)) S.date = String(d.built || res.updated || '').slice(0, 10);
      restore(); S.list = S.list.filter(function (t) { return S.by[t]; }); draw(); loadCharts();
    }, function () { S.busy = false; message('The figures could not be read just now. Please try again later.'); });
  }
  document.addEventListener('hs-auth', load);
  window.HSCompare = { load: load };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
