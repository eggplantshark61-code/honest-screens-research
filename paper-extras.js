/* Honest Screens: the sections under the positions on My portfolio (the practice portfolio).

   paper.html draws the page; this file adds, from the same portfolio:
     - Portfolio value history: the portfolio's value day by day, worked back from today's holdings through the trades
       on record, priced at each day's close
     - Asset allocation (by sector, with cash) and a summary
     - One position in detail, with its price chart
     - "Cash after" for each trade (cashAfter)
     - Risk and concentration

   What it reads: the positions, trades and prices paper.html already has; each stock's sector from the ranked list
   (and the Screener's list if a holding is not in it); and each stock's daily closing prices from its saved page
   (HSData.lookup, the same request the stock page makes), once a stock for the visit, at most TICKERS stocks.
   Nothing here places an order or uses real money: it is the practice portfolio, as the page says. */
(function () {
  if (typeof document === 'undefined' || window.HSPaperExtras) return;
  var TICKERS = 15, MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var COLORS = ['#1554d1', '#2f86e8', '#27a3d8', '#2bb7a0', '#63c076', '#e0a23b', '#a393dd', '#d97a9b', '#8a97ad', '#5b6fb5', '#7fb0a6'], CASH = '#c9d2e0';
  var RANGES = [['1M', 31], ['3M', 92], ['6M', 183], ['YTD', 0], ['1Y', 366], ['All', -1]];
  var CSS = '.px-card{background:var(--card,#fff);border:1px solid var(--line,#d5deee);border-radius:18px;padding:18px 20px;margin:0 0 16px;min-width:0}' +
    '.px-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:8px 14px;margin:0 0 4px}.px-head h3{font-size:1.12rem;font-weight:800;margin:0}.px-sub{color:var(--muted,#4a5777);font-size:.84rem;margin:0 0 12px;max-width:820px}' +
    '.px-rng{display:inline-flex;border:1px solid var(--line,#d5deee);border-radius:10px;overflow:hidden}.px-rng button{border:0;border-left:1px solid var(--line,#d5deee);background:none;font:inherit;font-size:.78rem;font-weight:700;color:var(--muted,#4a5777);padding:6px 11px;cursor:pointer}.px-rng button:first-child{border-left:0}.px-rng button.on{background:var(--blue,#1d4ed8);color:#fff}' +
    '.px-plot{position:relative}.px-plot svg{display:block;width:100%;height:auto;font-family:inherit}.px-tip{position:absolute;pointer-events:none;background:#111a2e;color:#fff;font-size:12px;line-height:1.4;padding:6px 9px;border-radius:6px;white-space:nowrap;transform:translate(-50%,-115%)}.px-tip[hidden]{display:none}' +
    '.px-stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:12px;padding-top:12px;border-top:1px solid var(--line,#d5deee)}.px-stats div{min-width:0}.px-stats span{display:block;font-size:.76rem;font-weight:700;color:var(--muted,#4a5777)}.px-stats b{display:block;font-size:1.02rem;font-weight:800;font-variant-numeric:tabular-nums}' +
    '.px-two{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:16px}.px-two .px-card{margin-bottom:16px}' +
    '.px-alloc{display:flex;flex-wrap:wrap;align-items:center;gap:14px 22px}.px-alloc svg{flex:0 0 170px;width:170px;height:170px}.px-leg{flex:1 1 200px;min-width:0;list-style:none;margin:0;padding:0;font-size:.86rem}.px-leg li{display:flex;align-items:center;gap:8px;padding:3px 0}.px-leg i{flex:none;width:10px;height:10px;border-radius:3px}.px-leg span{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.px-leg b{font-variant-numeric:tabular-nums}' +
    '.px-rows{margin:0}.px-rows div{display:flex;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--line,#d5deee);font-size:.9rem}.px-rows div:first-child{border-top:0}.px-rows dt{color:var(--muted,#4a5777);font-weight:600}.px-rows dd{margin:0;font-weight:800;font-variant-numeric:tabular-nums;text-align:right}' +
    '.px-pick{display:inline-flex;align-items:center;gap:8px;font-size:.82rem;font-weight:700;color:var(--muted,#4a5777)}.px-pick select{font:inherit;font-weight:600;color:var(--text,#111a2e);padding:6px 9px;border:1px solid var(--line,#d5deee);border-radius:9px;background:var(--card,#fff);max-width:260px}' +
    '.px-pos{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.25fr);gap:16px}.px-box{border:1px solid var(--line,#d5deee);border-radius:14px;padding:14px 16px;min-width:0}.px-box h4{font-size:1.05rem;font-weight:800;margin:0 0 2px}.px-price{font-size:1.5rem;font-weight:800;font-variant-numeric:tabular-nums}.px-price small{font-size:.84rem;font-weight:700;margin-left:8px}' +
    '.px-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 12px;margin-top:12px}.px-grid span{display:block;font-size:.74rem;font-weight:700;color:var(--muted,#4a5777)}.px-grid b{display:block;font-size:.98rem;font-weight:800;font-variant-numeric:tabular-nums}' +
    '.px-bars{list-style:none;margin:0;padding:0;font-size:.86rem}.px-bars li{display:grid;grid-template-columns:minmax(90px,150px) minmax(0,1fr) 52px;align-items:center;gap:10px;padding:4px 0}.px-bars span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.px-bars i{display:block;height:10px;border-radius:5px;background:var(--blue,#1d4ed8);min-width:2px}.px-bars b{text-align:right;font-variant-numeric:tabular-nums}' +
    '.px-under{margin-top:16px}.px-note{color:var(--muted,#4a5777);font-size:.78rem;margin:10px 0 0}.px-up{color:var(--green,#0f7f52)}.px-dn{color:var(--red,#c5303d)}' +
    '@media(max-width:860px){.px-two,.px-pos{grid-template-columns:minmax(0,1fr)}.px-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}';
  function css() { if (document.getElementById('hsPxCss')) return; var s = document.createElement('style'); s.id = 'hsPxCss'; s.textContent = CSS; document.head.appendChild(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return v !== null && v !== undefined && v !== '' && isFinite(+v); }
  function money(v) { var n = +v; return (n < 0 ? '\u2212' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function signedMoney(v) { var n = +v; return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v, d) { var n = +v; return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n).toFixed(d == null ? 2 : d) + '%'; }
  function tone(v) { return v > 0 ? 'px-up' : v < 0 ? 'px-dn' : ''; }
  function nyDate(x) { try { return new Date(x).toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); } catch (e) { return String(x).slice(0, 10); } }
  function label(d) { var p = String(d).split('-'); return MON[+p[1] - 1] + ' ' + (+p[2]) + (p[0] !== String(new Date().getFullYear()) ? ', ' + p[0] : ''); }
  function back(d, days) { return new Date(Date.parse(d + 'T12:00:00Z') - days * 86400000).toISOString().slice(0, 10); }

  // ------------------------------------------------------------------ what is loaded for the visit
  var sector = null, sectorAsk = null, screenAsk = null, bars = {}, day = {}, asked = {}, onData = null, range = 'All', pick = '', plot = null;
  function ping() { if (onData) { clearTimeout(ping.t); ping.t = setTimeout(function () { try { onData(); } catch (e) { /* the page is busy: the next draw shows it */ } }, 120); } }
  function loadSectors(need) {
    var HS = window.HSAuth;
    if (!sectorAsk && HS && HS.client) sectorAsk = HS.client.from('top_stocks').select('data').limit(1).then(function (r) { var d = r && !r.error && r.data && r.data[0] && r.data[0].data, m = {};
      if (d && Array.isArray(d.rows)) d.rows.forEach(function (x) { if (x && x.t && x.sec) m[x.t] = String(x.sec); });
      if (d && Array.isArray(d.heat)) d.heat.forEach(function (x) { if (Array.isArray(x) && x[0] && x[2] && !m[x[0]]) m[x[0]] = String(x[2]); });
      sector = m; ping(); return m; }, function () { sector = sector || {}; ping(); return sector; });
    // a holding the ranked list does not have: the Screener's list covers every company scanned
    if (sector && !screenAsk && need.some(function (t) { return !sector[t]; }) && window.HSData && typeof window.HSData.screener === 'function') screenAsk = window.HSData.screener().then(function (res) { var d = res && res.data, c = d && d.cols, ti = c ? c.indexOf('t') : -1, si = c ? c.indexOf('sec') : -1;
      if (ti >= 0 && si >= 0) d.rows.forEach(function (a) { if (a[ti] && a[si] && !sector[a[ti]]) sector[a[ti]] = String(a[si]); }); ping(); }, function () {});
  }
  function loadBars(list) {
    var D = window.HSData; if (!D || typeof D.lookup !== 'function') return;
    var want = list.filter(function (t) { return !asked[t]; }).slice(0, Math.max(0, TICKERS - Object.keys(asked).length)); if (!want.length) return;
    want.forEach(function (t) { asked[t] = 1; });
    want.reduce(function (q, t) { return q.then(function () { return D.lookup(t).then(function (d) {
      var rows = Array.isArray(d && d.bars) ? d.bars.filter(function (b) { return Array.isArray(b) && +b[4] > 0; }).map(function (b) { return [String(b[0]).slice(0, 10), +b[4]]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; }) : [];
      bars[t] = rows; if (d && d.day && num(d.day.pct)) day[t] = +d.day.pct; ping(); }, function () { bars[t] = []; ping(); }); }); }, Promise.resolve());
  }
  function closeOn(t, d, fallback) { var rows = bars[t]; if (!rows || !rows.length) return fallback; var lo = 0, hi = rows.length - 1, at = -1; while (lo <= hi) { var mid = (lo + hi) >> 1; if (rows[mid][0] <= d) { at = mid; lo = mid + 1; } else hi = mid - 1; } return at >= 0 ? rows[at][1] : fallback; }

  // ------------------------------------------------------------------ the portfolio's value, day by day
  // Today's cash and holdings are known. Each trade on record is undone in turn, newest first, to find what was held
  // before it; then the days are walked forward again, valuing what was held at each day's close.
  function delta(tr) { var n = +tr.shares, amt = n * (+tr.price); return tr.side === 'buy' ? [n, -amt] : tr.side === 'sell' ? [-n, amt] : tr.side === 'short' ? [-n, amt] : [n, -amt]; }   // [shares, cash]
  function history(s) {
    var tr = (s.trades || []).slice().sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; }), cash = +s.cash, held = {}, last = {}, today = nyDate(new Date());
    (s.pos || []).forEach(function (p) { held[p.t] = +p.n; last[p.t] = (s.px[p.t] && s.px[p.t].price > 0) ? +s.px[p.t].price : +p.avg; });
    for (var i = tr.length - 1; i >= 0; i--) { var d = delta(tr[i]); held[tr[i].ticker] = (held[tr[i].ticker] || 0) - d[0]; cash -= d[1]; if (!(tr[i].ticker in last)) last[tr[i].ticker] = +tr[i].price; }
    var whole = tr.length < 100, start = whole && s.created ? nyDate(s.created) : (tr.length ? nyDate(tr[0].at) : today), set = {}; set[start] = 1;
    tr.forEach(function (x) { set[nyDate(x.at)] = 1; });
    Object.keys(held).forEach(function (t) { (bars[t] || []).forEach(function (b) { if (b[0] >= start && b[0] < today) set[b[0]] = 1; }); });
    var dates = Object.keys(set).filter(function (d) { return d >= start && d < today; }).sort(), out = [], k = 0, price = {};
    dates.forEach(function (d) {
      while (k < tr.length && nyDate(tr[k].at) <= d) { var x = delta(tr[k]); held[tr[k].ticker] = (held[tr[k].ticker] || 0) + x[0]; cash += x[1]; price[tr[k].ticker] = +tr[k].price; k++; }
      var v = cash; Object.keys(held).forEach(function (t) { if (Math.abs(held[t]) > 1e-9) v += held[t] * closeOn(t, d, price[t] || last[t] || 0); });
      out.push({ d: d, v: v });
    });
    out.push({ d: today, v: +s.total, now: true });
    return { points: out, whole: whole, waiting: Object.keys(held).filter(function (t) { return !bars[t]; }).length };
  }
  function cut(points) {
    var r = RANGES.filter(function (x) { return x[0] === range; })[0] || RANGES[5], today = points[points.length - 1].d, from = r[1] < 0 ? '' : r[1] === 0 ? today.slice(0, 4) + '-01-01' : back(today, r[1]);
    var out = points.filter(function (p) { return p.d >= from; }); return out.length >= 2 ? out : points.slice(-Math.max(2, out.length));
  }
  function lineSvg(points, id, color, aria, fmt, W, H) {
    W = W || 900; H = H || 250; var L = 64, R = 14, T = 12, B = 26, lo = Infinity, hi = -Infinity; points.forEach(function (p) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; });
    if (!(hi > lo)) { hi = lo + Math.max(1, Math.abs(lo) * 0.01); lo = lo - Math.max(1, Math.abs(lo) * 0.01); } var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    var n = points.length, X = function (i) { return L + (n === 1 ? 0.5 : i / (n - 1)) * (W - L - R); }, Y = function (v) { return T + (1 - (v - lo) / (hi - lo)) * (H - T - B); };
    var path = points.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.v).toFixed(1); }).join(' '), g = '', ticks = 4;
    for (var k = 0; k <= ticks; k++) { var v = lo + (hi - lo) * k / ticks, y = Y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#e3e8f1"/><text x="' + (L - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#4a5777">' + fmt(v) + '</text>'; }
    [0, Math.floor((n - 1) / 2), n - 1].filter(function (i, j, a) { return a.indexOf(i) === j; }).forEach(function (i) { g += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '" font-size="11" fill="#4a5777">' + label(points[i].d) + '</text>'; });
    var lastX = X(n - 1), lastY = Y(points[n - 1].v);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(aria) + '" data-px="' + id + '">' + g + '<path d="' + path + ' L' + lastX.toFixed(1) + ' ' + (H - B) + ' L' + X(0).toFixed(1) + ' ' + (H - B) + ' Z" fill="' + color + '" opacity=".12"/><path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + lastX.toFixed(1) + '" cy="' + lastY.toFixed(1) + '" r="4.5" fill="#fff" stroke="' + color + '" stroke-width="2"/><line data-cross x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" stroke="#111a2e" stroke-dasharray="3 3" opacity="0"/></svg><div class="px-tip" hidden></div>';
  }
  function spanOf(points) { var lo = Infinity, hi = -Infinity; points.forEach(function (p) { if (p.v < lo) lo = p.v; if (p.v > hi) hi = p.v; }); return hi - lo; }
  function short(v) { var a = Math.abs(v); return (v < 0 ? '\u2212' : '') + '$' + (a >= 1e6 ? (a / 1e6).toFixed(2) + 'M' : a >= 1e4 ? Math.round(a / 1e3) + 'K' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'K' : a.toFixed(a < 100 ? 2 : 0)); }

  // ------------------------------------------------------------------ the sections
  function weights(s) { var list = (s.pos || []).map(function (p) { var x = s.px[p.t] || {}, price = x.price > 0 ? +x.price : +p.avg, val = Math.abs(p.n) * price; return { t: p.t, name: x.name || p.t, n: +p.n, avg: +p.avg, price: price, val: val, long: p.n > 0, sec: sector ? (sector[p.t] || 'Not classified') : null }; });
    var gross = list.reduce(function (a, b) { return a + b.val; }, 0) + Math.max(0, +s.cash); list.forEach(function (x) { x.w = gross > 0 ? x.val / gross * 100 : 0; }); list.sort(function (a, b) { return b.val - a.val; }); return { list: list, gross: gross, cashW: gross > 0 ? Math.max(0, +s.cash) / gross * 100 : 0 }; }
  function bySector(W) { var m = {}; W.list.forEach(function (x) { var k = x.sec || 'Loading\u2026'; m[k] = (m[k] || 0) + x.w; }); return Object.keys(m).map(function (k) { return { name: k, w: m[k] }; }).sort(function (a, b) { return b.w - a.w; }); }
  function mid(s) {
    css(); if (!s || !(s.pos && s.pos.length) && !(s.trades && s.trades.length)) return '';
    var tickers = (s.pos || []).map(function (p) { return p.t; }); (s.trades || []).forEach(function (x) { if (tickers.indexOf(x.ticker) < 0) tickers.push(x.ticker); });
    loadSectors(tickers); loadBars(tickers);
    var H = history(s), pts = cut(H.points), a = pts[0].v, b = pts[pts.length - 1].v, peak = -Infinity, dd = 0; pts.forEach(function (p) { if (p.v > peak) peak = p.v; if (peak > 0 && p.v / peak - 1 < dd) dd = p.v / peak - 1; });
    plot = { value: pts };
    var h = '<div class="px-card"><div class="px-head"><h3>Portfolio value history</h3><div class="px-rng" role="group" aria-label="Time frame">' + RANGES.map(function (r) { return '<button type="button" data-xr="' + r[0] + '"' + (r[0] === range ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + r[0] + '</button>'; }).join('') + '</div></div>' +
      '<p class="px-sub">The practice portfolio\u2019s value at each day\u2019s close, including gains and losses on what it held' + (H.whole ? ', since it was started.' : ', since the oldest of its last 100 trades.') + (H.waiting ? ' Reading price history\u2026' : '') + '</p>' +
      '<div class="px-plot">' + lineSvg(pts, 'value', '#1d4ed8', 'Line chart of the practice portfolio\u2019s value from ' + label(pts[0].d) + ' to ' + label(pts[pts.length - 1].d), spanOf(pts) < 20000 ? function (v) { return (v < 0 ? '\u2212' : '') + '$' + Math.abs(Math.round(v)).toLocaleString('en-US'); } : short) + '</div>' +
      '<div class="px-stats"><div><span>Start value</span><b>' + money(a) + '</b></div><div><span>End value</span><b>' + money(b) + '</b></div><div><span>Change</span><b class="' + tone(b - a) + '">' + signedMoney(b - a) + '</b></div><div><span>Return</span><b class="' + tone(b - a) + '">' + (a > 0 ? pct((b / a - 1) * 100) : '\u2013') + '</b></div><div><span>Largest fall from a high</span><b class="' + tone(dd) + '">' + (dd < 0 ? pct(dd * 100) : '0.00%') + '</b></div></div></div>';
    // allocation and summary
    var W = weights(s), secs = bySector(W), slices = secs.map(function (x, i) { return { name: x.name, w: x.w, c: COLORS[i % COLORS.length] }; }); if (W.cashW > 0.05) slices.push({ name: 'Cash', w: W.cashW, c: CASH });
    var R = 62, C = 2 * Math.PI * R, off = 0, arcs = ''; slices.forEach(function (x) { var len = C * x.w / 100, seg = Math.max(0.1, len - 1.4); arcs += '<circle cx="90" cy="90" r="' + R + '" fill="none" stroke="' + x.c + '" stroke-width="30" stroke-dasharray="' + seg.toFixed(2) + ' ' + (C - seg).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 90 90)"/>'; off += len; });
    var first = H.points[0], yStart = H.points.filter(function (p) { return p.d < H.points[H.points.length - 1].d.slice(0, 4) + '-01-01'; }).pop(), y1 = H.points.filter(function (p) { return p.d <= back(H.points[H.points.length - 1].d, 365); }).pop();
    var ret = function (p) { return p && p.v > 0 ? '<span class="' + tone(s.total / p.v - 1) + '">' + pct((s.total / p.v - 1) * 100) + '</span>' : '\u2013'; };
    h += '<div class="px-two"><div class="px-card"><div class="px-head"><h3>Asset allocation</h3></div><p class="px-sub">Share of the portfolio in each sector, and in cash.</p><div class="px-alloc"><svg viewBox="0 0 180 180" role="img" aria-label="Donut chart of the portfolio by sector; the figures are in the list beside it">' + arcs + '<text x="90" y="86" text-anchor="middle" font-size="12" font-weight="700" fill="#111a2e">Portfolio</text><text x="90" y="102" text-anchor="middle" font-size="12" font-weight="700" fill="#111a2e">allocation</text></svg>' +
      '<ul class="px-leg">' + slices.map(function (x) { return '<li><i style="background:' + x.c + '"></i><span>' + esc(x.name) + '</span><b>' + x.w.toFixed(1) + '%</b></li>'; }).join('') + '</ul></div></div>' +
      '<div class="px-card"><div class="px-head"><h3>Portfolio summary</h3></div><dl class="px-rows"><div><dt>Number of positions</dt><dd>' + W.list.length + '</dd></div><div><dt>Invested amount</dt><dd>' + money(s.long) + '</dd></div>' + (s.short > 0 ? '<div><dt>Sold short</dt><dd>' + money(s.short) + '</dd></div>' : '') +
      '<div><dt>Cash balance</dt><dd>' + money(s.cash) + '</dd></div><div><dt>Portfolio value</dt><dd>' + money(s.total) + '</dd></div><div><dt>Return since the start</dt><dd class="' + tone(s.gain) + '">' + pct(s.pct) + '</dd></div><div><dt>Return this year</dt><dd>' + ret(yStart) + '</dd></div><div><dt>Return over 1 year</dt><dd>' + ret(y1) + '</dd></div></dl>' +
      (!yStart || !y1 ? '<p class="px-note">A dash means the portfolio is too new for that figure.</p>' : '') + '</div></div>';
    // one position in detail
    if (W.list.length) {
      if (!W.list.some(function (x) { return x.t === pick; })) pick = W.list[0].t;
      var p = W.list.filter(function (x) { return x.t === pick; })[0], gain = (p.long ? p.price - p.avg : p.avg - p.price) * Math.abs(p.n), gp = p.avg > 0 ? (p.long ? p.price / p.avg - 1 : 1 - p.price / p.avg) * 100 : 0, rows = bars[p.t] || [], from = back(nyDate(new Date()), 183), pp = rows.filter(function (b) { return b[0] >= from; }).map(function (b) { return { d: b[0], v: b[1] }; });
      if (pp.length && s.px[p.t] && s.px[p.t].live) pp.push({ d: nyDate(new Date()), v: p.price });
      plot.stock = pp;
      h += '<div class="px-card"><div class="px-head"><h3>Individual position detail</h3><label class="px-pick">Ticker <select id="pxPick" aria-label="Which position">' + W.list.map(function (x) { return '<option value="' + esc(x.t) + '"' + (x.t === pick ? ' selected' : '') + '>' + esc(x.t + ' \u2013 ' + x.name).slice(0, 60) + '</option>'; }).join('') + '</select></label></div><p class="px-sub">One position\u2019s price, return and share of the portfolio.</p>' +
        '<div class="px-pos"><div class="px-box"><h4><a href="stock.html#' + encodeURIComponent(p.t) + '">' + esc(p.name) + ' (' + esc(p.t) + ')</a></h4><div class="px-price">' + money(p.price) + (num(day[p.t]) ? '<small class="' + tone(day[p.t]) + '">' + pct(day[p.t]) + ' on the day</small>' : '') + '</div>' +
        '<div class="px-grid"><div><span>' + (p.long ? 'Shares' : 'Shares short') + '</span><b>' + Math.abs(p.n).toLocaleString('en-US') + '</b></div><div><span>Average cost</span><b>' + money(p.avg) + '</b></div><div><span>Market value</span><b>' + money(p.val) + '</b></div><div><span>Return</span><b class="' + tone(gp) + '">' + pct(gp) + '</b></div><div><span>Weight</span><b>' + p.w.toFixed(1) + '%</b></div><div><span>Gain or loss</span><b class="' + tone(gain) + '">' + signedMoney(gain) + '</b></div></div></div>' +
        '<div class="px-box"><h4 style="font-size:.9rem">' + esc(p.t) + ' \u2013 price, last 6 months</h4>' + (pp.length >= 2 ? '<div class="px-plot">' + lineSvg(pp, 'stock', gp >= 0 ? '#0f7f52' : '#c5303d', 'Line chart of ' + p.t + '\u2019s closing price over the last six months', function (v) { return '$' + (v >= 100 ? v.toFixed(0) : v.toFixed(2)); }, 560, 230) + '</div>' : '<p class="px-note">' + (bars[p.t] ? 'No price history is saved for this stock yet.' : 'Reading price history\u2026') + '</p>') + '</div></div></div>';
    }
    return h;
  }
  function risk(s) {
    if (!s || !(s.pos && s.pos.length)) return ''; css();
    var W = weights(s), secs = bySector(W), top = W.list[0], top3 = W.list.slice(0, 3).reduce(function (a, b) { return a + b.w; }, 0), level = top.w >= 25 || top3 >= 60 ? 'High' : top.w >= 12 || top3 >= 40 ? 'Moderate' : 'Low', max = secs.length ? secs[0].w : 0;
    return '<div class="px-card" style="margin-top:16px"><div class="px-head"><h3>Risk exposure summary</h3></div><p class="px-sub">How concentrated the practice portfolio is. Weights are shares of the portfolio\u2019s holdings and cash together.</p><div class="px-two" style="gap:22px"><dl class="px-rows">' +
      '<div><dt>Largest position</dt><dd>' + esc(top.t) + ' ' + top.w.toFixed(1) + '%</dd></div><div><dt>Top 3 positions</dt><dd>' + top3.toFixed(1) + '%</dd></div><div><dt>Top sector</dt><dd>' + (secs.length ? esc(secs[0].name) + ' ' + secs[0].w.toFixed(1) + '%' : '\u2013') + '</dd></div><div><dt>Cash</dt><dd>' + W.cashW.toFixed(1) + '%</dd></div><div><dt>Number of positions</dt><dd>' + W.list.length + '</dd></div><div><dt>Concentration</dt><dd>' + level + '</dd></div></dl>' +
      '<div><h4 style="font-size:.9rem;font-weight:800;margin:0 0 8px">Weight by sector</h4><ul class="px-bars">' + secs.map(function (x) { return '<li><span>' + esc(x.name) + '</span><i style="width:' + (max > 0 ? Math.max(1, x.w / max * 100) : 0).toFixed(1) + '%"></i><b>' + x.w.toFixed(1) + '%</b></li>'; }).join('') + '</ul></div></div>' +
      '<p class="px-note">Concentration is High when the largest position is 25% or more, or the top three are 60% or more; Moderate at 12% or 40%; otherwise Low. It is a plain rule of thumb, not advice.</p></div>';
  }
  // the cash balance after each trade, for the trades as listed (newest first): worked back from today's cash
  function cashAfter(s) { var out = [], cash = +s.cash; (s.trades || []).forEach(function (tr) { out.push(cash); cash -= delta(tr)[1]; }); return out; }

  function bind(body, redraw) {
    onData = redraw; if (!body || body.__px) return; body.__px = 1;
    body.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('button[data-xr]') : null; if (!b) return; range = b.getAttribute('data-xr'); redraw(); });
    body.addEventListener('change', function (e) { if (e.target && e.target.id === 'pxPick') { pick = e.target.value; redraw(); } });
    var hover = function (e) { var svg = e.target.closest ? e.target.closest('svg[data-px]') : null; if (!svg || !plot) return; var pts = plot[svg.getAttribute('data-px')], tip = svg.parentNode.querySelector('.px-tip'), cross = svg.querySelector('[data-cross]'); if (!pts || !pts.length || !tip) return;
      var r = svg.getBoundingClientRect(), W = (svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width) || 900, L = 64, R = 14, x = (e.clientX - r.left) / r.width * W, i = Math.max(0, Math.min(pts.length - 1, Math.round((x - L) / (W - L - R) * (pts.length - 1)))), px = L + (pts.length === 1 ? 0.5 : i / (pts.length - 1)) * (W - L - R);
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('opacity', '.45'); tip.hidden = false; tip.textContent = label(pts[i].d) + (pts[i].now ? ' (now)' : '') + ': ' + money(pts[i].v); tip.style.left = (px / W * r.width) + 'px'; tip.style.top = (r.height * 0.18) + 'px'; };
    body.addEventListener('pointermove', hover);
    body.addEventListener('pointerleave', function () { [].forEach.call(body.querySelectorAll('.px-tip'), function (t) { t.hidden = true; }); [].forEach.call(body.querySelectorAll('[data-cross]'), function (c) { c.setAttribute('opacity', '0'); }); });
  }
  window.HSPaperExtras = { mid: mid, risk: risk, cashAfter: cashAfter, bind: bind, history: history };
})();
