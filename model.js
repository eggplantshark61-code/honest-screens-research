/* Honest Screens: the model portfolio dashboard (model.html, under Portfolio in the side menu).
   One page that reads the tracked research portfolio the way a fund fact sheet would: the largest holdings, the tracked
   gain beside the S&P 500, how the picks are made, how the book is split (by group, company size and sector), every
   open position, the closed ones, how the figures are worked out, and the risks.

   Nothing here is new data. It reads what the site already keeps:
     - the positions and the book's settings      HSData.portfolio()  (members only)
     - each company's sector, size and score      the weekly scan's saved lists (top_stocks, then the Screener if needed)
     - the tracked gain day by day and the totals the public track_curve() and track_record() functions
   No request goes to the price service from this page. */
(function () {
  'use strict';
  var COLORS = ['#1554d1', '#2f86e8', '#27a3d8', '#2bb7a0', '#63c076', '#e0a23b', '#a393dd', '#d97a9b', '#8a97ad', '#5b6fb5', '#7fb0a6'], CASH = '#c9d2e0', HSC = '#1554d1', BMC = '#6b7890';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var RANGES = [['3M', 92], ['6M', 183], ['YTD', 0], ['1Y', 366], ['All', -1]];
  var SIZES = [['Mega cap', 'over $200 billion', 200000], ['Large cap', '$10 to $200 billion', 10000], ['Mid cap', '$2 to $10 billion', 2000], ['Small cap', '$300 million to $2 billion', 300], ['Micro cap', 'under $300 million', 0]];
  var SORTS = [['w', 'Weight'], ['r', 'Return'], ['n', 'Name'], ['d', 'Newest first'], ['s', 'Score']];
  var S = { port: null, meta: null, metaDone: false, curve: null, rec: null, range: 'All', sort: 'w', allClosed: false, busy: false }, plot = null, body = null;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return v !== null && v !== undefined && v !== '' && isFinite(+v); }
  function money(v) { var n = +v; return (n < 0 ? '\u2212' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v, d) { var n = +v; return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n).toFixed(d == null ? 2 : d) + '%'; }
  function tone(v) { return v > 0 ? 'px-up' : v < 0 ? 'px-dn' : ''; }
  function toned(v, d) { return num(v) ? '<span class="' + tone(+v) + '">' + pct(v, d) + '</span>' : '<span class="mp-mut">&ndash;</span>'; }
  function day(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 && MON[+p[1] - 1] ? MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0] : ''; }
  function back(ymd, days) { return new Date(Date.parse(ymd + 'T12:00:00Z') - days * 86400000).toISOString().slice(0, 10); }
  function message(html) { if (body) body.innerHTML = '<p class="tr-msg">' + html + '</p>'; }

  // ------------------------------------------------------------------ reading
  function load() {
    body = document.getElementById('mpBody'); var A = window.HSAuth, D = window.HSData, box = document.getElementById('topContent');
    if (!body || S.busy || S.port || !A || !A.checked || !D || (box && box.style.display === 'none')) return;
    if (!(A.session && A.account && A.account.is_active && A.client)) {
      message(A.session ? 'The model portfolio opens once your membership is active. <a href="account.html">My account</a>' : 'The model portfolio is for members. <a href="login.html?next=model.html">Sign in to open it</a>'); return;
    }
    S.busy = true;
    D.portfolio().then(function (p) { S.busy = false; S.port = p; draw(); loadMeta(); loadRecord(); },
      function () { S.busy = false; message('The model portfolio could not be read just now. Please reload the page.'); });
  }
  function stocks() { return S.port.open.filter(function (r) { return !r.kind || r.kind === 'stock'; }); }
  // sector, market value (in $ millions) and Top ranked score of each company, from the weekly scan's saved lists
  function loadMeta() {
    var A = window.HSAuth, m = {};
    A.client.from('top_stocks').select('data').limit(1).then(function (r) {
      var d = r && !r.error && r.data && r.data[0] && r.data[0].data;
      if (d && Array.isArray(d.rows)) d.rows.forEach(function (x) { if (x && x.t) m[x.t] = { sec: x.sec ? String(x.sec) : '', mc: num(x.mc) && +x.mc > 0 ? +x.mc / 1e6 : null, s: num(x.s) ? +x.s : null }; });
      if (d && Array.isArray(d.heat)) d.heat.forEach(function (x) { if (!Array.isArray(x) || !x[0]) return; var o = m[x[0]] || (m[x[0]] = { sec: '', mc: null, s: null }); if (!o.sec && x[2]) o.sec = String(x[2]); if (o.mc === null && num(x[3]) && +x[3] > 0) o.mc = +x[3]; });
    }, function () {}).then(function () {
      S.meta = m;
      var need = stocks().some(function (r) { var o = m[r.ticker]; return !o || !o.sec || o.mc === null; });
      if (!need || !window.HSData.screener) { S.metaDone = true; draw(); return; }
      draw();
      // a holding the ranked lists do not have: the Screener's list covers every company scanned
      return window.HSData.screener().then(function (res) {
        var d = res && res.data, c = d && d.cols, ti = c ? c.indexOf('t') : -1, si = c ? c.indexOf('sec') : -1, mi = c ? c.indexOf('mc') : -1, sc = c ? c.indexOf('s') : -1;
        if (ti >= 0) d.rows.forEach(function (a) { var t = a[ti]; if (!t) return; var o = m[t] || (m[t] = { sec: '', mc: null, s: null });
          if (!o.sec && si >= 0 && a[si]) o.sec = String(a[si]); if (o.mc === null && mi >= 0 && num(a[mi]) && +a[mi] > 0) o.mc = +a[mi]; if (o.s === null && sc >= 0 && num(a[sc])) o.s = +a[sc]; });
      }, function () {}).then(function () { S.metaDone = true; draw(); });
    });
  }
  // the public totals and the day-by-day gain (dates and two percentages a day; no position is named in either)
  function rpc(name) {
    var cfg = window.HS_AUTH || {}; if (!cfg.url || !cfg.key) return Promise.resolve(null);
    return fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); }).catch(function () { return null; });
  }
  function loadRecord() {
    rpc('track_record').then(function (d) { S.rec = d && typeof d === 'object' ? d : {}; draw(); });
    rpc('track_curve').then(function (d) {
      var list = (d && Array.isArray(d.points) ? d.points : []).filter(function (p) { return Array.isArray(p) && /^\d{4}-\d{2}-\d{2}$/.test(String(p[0])) && num(p[1]) && num(p[2]); }).slice(0, 6000)
        .map(function (p) { return { d: String(p[0]), g: +p[1], b: +p[2] }; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
      S.curve = list; draw();
    });
  }

  // ------------------------------------------------------------------ figures
  // what a share is worth to the position at a price: with a covered call, no more than the strike, plus the premium kept
  function worth(r, price) { var stock = !r.kind || r.kind === 'stock', k = stock && r.cc_strike != null ? +r.cc_strike : 0, pr = stock && r.cc_premium != null ? +r.cc_premium : 0; return (k > 0 ? Math.min(+price, k) : +price) + (pr || 0); }
  function rows() {
    return S.port.open.map(function (r) {
      var cost = +(r.avg_cost || r.open_price), last = +r.last_price, stock = !r.kind || r.kind === 'stock', o = (S.meta && stock && S.meta[r.ticker]) || {};
      return { t: String(r.ticker || ''), name: String(r.name || ''), kind: stock ? '' : String(r.kind), group: String(r.group_name || 'Other'), w: num(r.weight) ? +r.weight : 0, open: cost, last: last, opened: String(r.opened_on || '').slice(0, 10),
        ret: cost > 0 && last > 0 ? (worth(r, last) / cost - 1) * 100 : null, cc: stock && (r.cc_strike != null || r.cc_premium != null), sec: stock ? (o.sec || '') : '', mc: stock && num(o.mc) ? +o.mc : null, s: stock && num(o.s) ? +o.s : null, color: r.color };
    });
  }
  function cashPct() { var s = S.port.settings; return s && num(s.cash_pct) ? +s.cash_pct : 0; }
  function groupBy(list, key, other) { var m = {}, order = []; list.forEach(function (x) { var k = key(x) || other; if (!m[k]) { m[k] = { name: k, w: 0, n: 0 }; order.push(m[k]); } m[k].w += x.w; m[k].n++; }); return order; }
  function sizeOf(x) { if (x.kind) return 'Options'; if (x.mc === null) return S.metaDone ? 'Not classified' : 'Loading\u2026'; for (var i = 0; i < SIZES.length; i++) if (x.mc >= SIZES[i][2]) return SIZES[i][0]; return 'Not classified'; }
  function sectorOf(x) { return x.kind ? 'Options' : (x.sec || (S.metaDone ? 'Not classified' : 'Loading\u2026')); }

  // ------------------------------------------------------------------ pieces
  function card(title, sub, inner, right) { return '<div class="px-card"><div class="px-head"><h3>' + title + '</h3>' + (right || '') + '</div>' + (sub ? '<p class="px-sub">' + sub + '</p>' : '') + inner + '</div>'; }
  function barList(items, fmt) { var max = items.reduce(function (a, b) { return Math.max(a, b.w); }, 0); if (!items.length) return '<p class="px-note">Nothing to show yet.</p>';
    return '<ul class="px-bars mp-named">' + items.map(function (x) { return '<li><span title="' + esc(x.name) + '">' + esc(x.name) + (x.sub ? ' <small>' + esc(x.sub) + '</small>' : '') + '</span><i style="width:' + (max > 0 ? Math.max(1, x.w / max * 100) : 0).toFixed(1) + '%"></i><b>' + (fmt ? fmt(x) : x.w.toFixed(1) + '%') + '</b></li>'; }).join('') + '</ul>'; }
  function donut(slices, label) {
    var R = 62, C = 2 * Math.PI * R, off = 0, arcs = '';
    slices.forEach(function (x) { var len = C * x.w / 100, seg = Math.max(0.1, len - 1.4); arcs += '<circle cx="90" cy="90" r="' + R + '" fill="none" stroke="' + x.c + '" stroke-width="30" stroke-dasharray="' + seg.toFixed(2) + ' ' + (C - seg).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 90 90)"/>'; off += len; });
    return '<div class="px-alloc"><svg viewBox="0 0 180 180" role="img" aria-label="' + esc(label) + '; the figures are in the list beside it">' + arcs + '<text x="90" y="86" text-anchor="middle" font-size="12" font-weight="700" fill="#111a2e">Model</text><text x="90" y="102" text-anchor="middle" font-size="12" font-weight="700" fill="#111a2e">portfolio</text></svg>' +
      '<ul class="px-leg">' + slices.map(function (x) { return '<li><i style="background:' + x.c + '"></i><span title="' + esc(x.name) + '">' + esc(x.name) + '</span><b>' + x.w.toFixed(1) + '%</b></li>'; }).join('') + '</ul></div>';
  }
  // the tracked gain and the S&P 500, two lines on one percentage scale
  function cut(points) {
    if (!points.length) return points; var end = points[points.length - 1].d, r = RANGES.filter(function (x) { return x[0] === S.range; })[0] || RANGES[RANGES.length - 1];
    var from = r[1] < 0 ? '' : r[1] === 0 ? end.slice(0, 4) + '-01-01' : back(end, r[1]), out = points.filter(function (p) { return p.d >= from; });
    return out.length >= 2 ? out : points.slice(-2);
  }
  // on a phone the chart is drawn to a narrower frame, so its labels stay readable when it is scaled to the screen
  function frame(wide) { var small = false; try { small = window.matchMedia('(max-width:600px)').matches; } catch (e) {} return small ? 420 : wide; }
  function curveSvg(pts) {
    var W = frame(620), H = 270, L = 46, R = 58, T = 14, B = 26, lo = Infinity, hi = -Infinity; pts.forEach(function (p) { lo = Math.min(lo, p.g, p.b); hi = Math.max(hi, p.g, p.b); });
    if (!(hi > lo)) { hi = lo + 1; lo -= 1; } var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    var n = pts.length, X = function (i) { return L + (n === 1 ? 0.5 : i / (n - 1)) * (W - L - R); }, Y = function (v) { return T + (1 - (v - lo) / (hi - lo)) * (H - T - B); };
    var path = function (k) { return pts.map(function (p, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[k]).toFixed(1); }).join(' '); }, g = '';
    for (var k = 0; k <= 4; k++) { var v = lo + (hi - lo) * k / 4, y = Y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#e3e8f1"/><text x="' + (L - 7) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#4a5777">' + (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(0) + '%</text>'; }
    if (lo < 0 && hi > 0) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0).toFixed(1) + '" y2="' + Y(0).toFixed(1) + '" stroke="#9aa6bd"/>';
    [0, Math.floor((n - 1) / 2), n - 1].filter(function (i, j, a) { return a.indexOf(i) === j; }).forEach(function (i) { g += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '" font-size="11" fill="#4a5777">' + day(pts[i].d) + '</text>'; });
    // the last value of each line is written at its end; when the two ends are close the labels are moved apart
    var e = pts[n - 1], yg = Y(e.g), yb = Y(e.b); if (Math.abs(yg - yb) < 13) { var midY = (yg + yb) / 2, up = e.g >= e.b ? -7 : 7; yg = midY + up; yb = midY - up; }
    var ends = '<text x="' + (W - R + 7) + '" y="' + (yg + 4).toFixed(1) + '" font-size="11.5" font-weight="700" fill="#111a2e">' + pct(e.g, 1) + '</text><text x="' + (W - R + 7) + '" y="' + (yb + 4).toFixed(1) + '" font-size="11.5" font-weight="700" fill="#4a5777">' + pct(e.b, 1) + '</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Line chart of the total tracked gain and the S&amp;P 500 from ' + day(pts[0].d) + ' to ' + day(e.d) + '" data-mp="curve">' + g +
      '<path d="' + path('b') + '" fill="none" stroke="' + BMC + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><path d="' + path('g') + '" fill="none" stroke="' + HSC + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + X(n - 1).toFixed(1) + '" cy="' + Y(e.b).toFixed(1) + '" r="4" fill="#fff" stroke="' + BMC + '" stroke-width="2"/><circle cx="' + X(n - 1).toFixed(1) + '" cy="' + Y(e.g).toFixed(1) + '" r="4" fill="#fff" stroke="' + HSC + '" stroke-width="2"/>' + ends +
      '<line data-cross x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" stroke="#111a2e" stroke-dasharray="3 3" opacity="0"/></svg><div class="px-tip" hidden></div>';
  }

  // ------------------------------------------------------------------ the page
  function draw() {
    if (!body || !S.port) return;
    var p = S.port, set = p.settings || {}, list = rows(), cash = cashPct(), invested = list.reduce(function (a, b) { return a + b.w; }, 0), rec = S.rec || {}, h = '';
    var asOf = document.getElementById('mpAsOf'); if (asOf && set.as_of) { asOf.style.display = ''; asOf.innerHTML = 'Prices as of <b>' + esc(day(set.as_of)) + '</b>'; }
    var byW = list.slice().sort(function (a, b) { return b.w - a.w; }), bench = rec.beat && num(rec.beat.benchmark) ? +rec.beat.benchmark : null;

    // the headline figures
    var tiles = [[list.length + '', 'Open positions'], [invested.toFixed(1) + '%', 'Of the book invested'], [cash.toFixed(1) + '%', 'Held in cash'],
      [num(set.total_gain) ? pct(set.total_gain) : '&ndash;', 'Total tracked gain', num(set.total_gain) ? tone(+set.total_gain) : ''],
      [bench === null ? '&ndash;' : pct(bench), 'S&amp;P 500 over the same time'],
      [num(rec.win_rate) ? Math.round(+rec.win_rate) + '%' : '&ndash;', 'Win rate' + (num(rec.trades) ? ', ' + rec.trades + ' closed trades' : ' on closed trades')]];
    h += '<div class="mp-tiles">' + tiles.map(function (t) { return '<div class="pp-tile"><b' + (t[2] ? ' class="' + t[2] + '"' : '') + '>' + t[0] + '</b><span>' + t[1] + '</span></div>'; }).join('') + '</div>';

    if (!list.length) h += '<p class="tr-msg">The model portfolio has no open positions right now. The record of closed positions is below.</p>';

    // top holdings, and the tracked gain beside the S&P 500
    var top = byW.slice(0, 10).map(function (x) { return { name: x.t + (x.kind ? ' ' + x.kind : ''), sub: x.name && x.name !== x.t ? x.name : '', w: x.w, ret: x.ret }; });
    var hold = card('Top holdings', 'The ' + (byW.length > 10 ? 'ten largest positions' : 'open positions') + ' by weight, with the return since each was opened.',
      top.length ? '<ul class="px-bars mp-hold">' + top.map(function (x, i) { var max = top[0].w; return '<li><span title="' + esc(x.name + (x.sub ? ' \u2013 ' + x.sub : '')) + '"><em>' + (i + 1) + '</em>' + esc(x.name) + (x.sub ? ' <small>' + esc(x.sub) + '</small>' : '') + '</span><i style="width:' + (max > 0 ? Math.max(1, x.w / max * 100) : 0).toFixed(1) + '%"></i><b>' + x.w.toFixed(1) + '%</b><b>' + toned(x.ret, 1) + '</b></li>'; }).join('') + '</ul>' : '<p class="px-note">No open positions.</p>');
    var perf;
    if (S.curve && S.curve.length >= 2) {
      var pts = cut(S.curve), e = pts[pts.length - 1], gap = e.g - e.b; plot = pts;
      perf = card('Performance', 'Total tracked gain, with the S&amp;P 500 measured over the same time. Both are counted from the start of tracking, whatever stretch is shown.',
        '<div class="mp-key"><span><i style="background:' + HSC + '"></i>Honest Screens</span><span><i style="background:' + BMC + '"></i>S&amp;P 500</span></div><div class="px-plot">' + curveSvg(pts) + '</div>' +
        '<div class="px-stats mp-four"><div><span>Total tracked gain</span><b class="' + tone(e.g) + '">' + pct(e.g) + '</b></div><div><span>S&amp;P 500</span><b>' + pct(e.b) + '</b></div><div><span>' + (gap >= 0 ? 'Ahead by' : 'Behind by') + '</span><b>' + Math.abs(gap).toFixed(2) + ' points</b></div><div><span>Tracked since</span><b>' + esc(day(S.curve[0].d)) + '</b></div></div>',
        '<div class="px-rng" role="group" aria-label="Time frame">' + RANGES.map(function (r) { return '<button type="button" data-mr="' + r[0] + '"' + (r[0] === S.range ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + r[0] + '</button>'; }).join('') + '</div>');
    } else {
      plot = null;
      perf = card('Performance', 'Total tracked gain, with the S&amp;P 500 measured over the same time.',
        '<dl class="px-rows"><div><dt>Total tracked gain</dt><dd>' + (num(set.total_gain) ? pct(set.total_gain) : '&ndash;') + '</dd></div><div><dt>S&amp;P 500 over the same time</dt><dd>' + (bench === null ? '&ndash;' : pct(bench)) + '</dd></div></dl><p class="px-note">' + (S.curve ? 'The day-by-day history could not be read just now.' : 'Reading the day-by-day history\u2026') + '</p>');
    }
    h += '<div class="px-two mp-top">' + hold + perf + '</div>';

    // how the picks are made
    h += card('Methodology', 'Every position comes out of the same three steps. <a href="method.html">The full method</a>',
      '<ol class="mp-steps"><li><b>Screen</b><span>Filter the market on transparent rules: analyst rating, size, liquidity, target upside, and trend against the 50- and 200-day moving averages.</span></li>' +
      '<li><b>Confirm and average</b><span>Take each price target from three independent sources, compare them, and average, so no single feed drives the number.</span></li>' +
      '<li><b>Chart and caveat</b><span>Read support, resistance and the wave structure, then write the risks plainly. A chart reading is one interpretation, never a guarantee.</span></li></ol>');

    if (list.length) {
      // allocation by the book's own groups, and how concentrated it is
      var groups = groupBy(byW, function (x) { return x.group; }, 'Other').sort(function (a, b) { return b.w - a.w; });
      var slices = groups.map(function (x, i) { return { name: x.name, w: x.w, c: COLORS[i % COLORS.length] }; }); if (groups.length > 9) { var keep = slices.slice(0, 8), rest = slices.slice(8).reduce(function (a, b) { return a + b.w; }, 0); keep.push({ name: 'Other groups', w: rest, c: COLORS[8] }); slices = keep; }
      if (cash > 0.05) slices.push({ name: 'Cash', w: cash, c: CASH });
      var sumTop = function (n) { return byW.slice(0, n).reduce(function (a, b) { return a + b.w; }, 0); }, top1 = byW[0], t3 = sumTop(3), level = top1.w >= 25 || t3 >= 60 ? 'High' : top1.w >= 12 || t3 >= 40 ? 'Moderate' : 'Low';
      h += '<div class="px-two">' + card('Allocation', 'Share of the book in each group of positions, and in cash.', donut(slices, 'Donut chart of the model portfolio by group')) +
        card('Concentration', 'How much of the book sits in its largest positions. Weights include cash.',
          '<dl class="px-rows"><div><dt>Largest position</dt><dd>' + esc(top1.t) + ' ' + top1.w.toFixed(1) + '%</dd></div><div><dt>Top 3 positions</dt><dd>' + t3.toFixed(1) + '%</dd></div><div><dt>Top 5 positions</dt><dd>' + sumTop(5).toFixed(1) + '%</dd></div><div><dt>Top 10 positions</dt><dd>' + sumTop(10).toFixed(1) + '%</dd></div><div><dt>Number of positions</dt><dd>' + list.length + '</dd></div><div><dt>Concentration</dt><dd>' + level + '</dd></div></dl>' +
          '<p class="px-note">Concentration is High when the largest position is 25% or more, or the top three are 60% or more; Moderate at 12% or 40%; otherwise Low. It is a plain rule of thumb, not advice.</p>') + '</div>';

      // by company size and by sector
      var order = SIZES.map(function (x) { return x[0]; }).concat(['Options', 'Not classified', 'Loading\u2026']), sizes = groupBy(byW, sizeOf, 'Not classified').sort(function (a, b) { return order.indexOf(a.name) - order.indexOf(b.name); });
      sizes.forEach(function (x) { var d = SIZES.filter(function (s) { return s[0] === x.name; })[0]; x.sub = d ? d[1] : ''; });
      var secs = groupBy(byW, sectorOf, 'Not classified').sort(function (a, b) { return b.w - a.w; }); secs.forEach(function (x) { x.sub = x.n + (x.n === 1 ? ' position' : ' positions'); });
      h += '<div class="px-two">' + card('Size exposure', 'Share of the book by company size, measured by market value.', barList(sizes) + (sizes.some(function (x) { return x.name === 'Not classified'; }) ? '<p class="px-note">Not classified: the weekly scan has no market value for the company.</p>' : '')) +
        card('Sector exposure', 'Share of the book in each sector.', barList(secs)) + '</div>';

      // every open position
      var sorted = list.slice().sort(function (a, b) {
        if (S.sort === 'n') return a.t < b.t ? -1 : a.t > b.t ? 1 : 0;
        if (S.sort === 'd') return a.opened < b.opened ? 1 : a.opened > b.opened ? -1 : b.w - a.w;
        var k = S.sort === 'r' ? 'ret' : S.sort === 's' ? 's' : 'w', x = a[k], y = b[k]; if (x === null && y === null) return b.w - a.w; if (x === null) return 1; if (y === null) return -1; return y - x || b.w - a.w; });
      h += '<div class="pp-h"><h3>Full holdings</h3><label class="px-pick">Sort by <select id="mpSort" aria-label="Sort the holdings">' + SORTS.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === S.sort ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select></label></div>' +
        '<div class="tcard mp-scroll"><table class="hs-t mp-t"><thead><tr><th>Investment</th><th>Group</th><th>Sector</th><th class="num">Opened</th><th class="num">Open price</th><th class="num">Recent price</th><th class="num">Weight</th><th class="num">Return</th><th class="num" title="Top ranked score, 0 to 100, from the weekly scan">Score</th></tr></thead><tbody>' +
        sorted.map(function (x) {
          var label = x.name && x.name !== x.t ? esc(x.name) + ' (' + esc(x.t) + ')' : esc(x.t);
          return '<tr><td class="inv">' + (x.kind ? label + ' <span class="rep-link">' + esc(x.kind === 'call' ? 'Call option' : x.kind === 'put' ? 'Put option' : x.kind) + '</span>' : '<a href="stock.html#' + encodeURIComponent(x.t) + '">' + label + '</a>') + (x.cc ? ' <span class="rep-link" title="A call option has been sold against this position">Covered call</span>' : '') + '</td>' +
            '<td>' + esc(x.group) + '</td><td>' + (x.kind ? '<span class="mp-mut">&ndash;</span>' : esc(x.sec || (S.metaDone ? 'Not classified' : '\u2026'))) + '</td><td class="num">' + esc(day(x.opened)) + '</td><td class="num">' + (x.open > 0 ? money(x.open) : '&ndash;') + '</td><td class="num">' + (x.last > 0 ? money(x.last) : '&ndash;') + '</td>' +
            '<td class="num">' + x.w.toFixed(2) + '%</td><td class="num">' + toned(x.ret) + '</td><td class="num">' + (x.s === null ? '<span class="mp-mut">&ndash;</span>' : Math.round(x.s)) + '</td></tr>';
        }).join('') + (cash > 0.005 ? '<tr><td class="inv">Cash</td><td colspan="5" class="mp-mut">Uninvested, held for new picks</td><td class="num">' + cash.toFixed(2) + '%</td><td></td><td></td></tr>' : '') + '</tbody></table></div>';
    }

    // closed positions
    var closed = p.closed || [], shown = S.allClosed ? closed : closed.slice(0, 10);
    h += '<div class="pp-h"><h3>Closed positions</h3><span>' + (num(rec.trades) ? rec.trades + ' closed trades in the record' + (num(rec.win_rate) ? ', ' + Math.round(+rec.win_rate) + '% ended higher' : '') + (num(rec.average) ? ', average result ' + pct(rec.average) : '') : '') + '</span></div>';
    if (closed.length) {
      h += '<div class="tcard mp-scroll"><table class="hs-t mp-t mp-c"><thead><tr><th>Investment</th><th class="num">Opened</th><th class="num">Open price</th><th class="num">Closed</th><th class="num">Close price</th><th class="num">Return</th></tr></thead><tbody>' +
        shown.map(function (r) { var cost = +(r.avg_cost || r.open_price), out = +r.close_price, t = String(r.ticker || ''), label = r.name && r.name !== t ? esc(r.name) + ' (' + esc(t) + ')' : esc(t);
          return '<tr><td class="inv">' + label + '</td><td class="num">' + esc(day(r.opened_on)) + '</td><td class="num">' + (cost > 0 ? money(cost) : '&ndash;') + '</td><td class="num">' + esc(day(r.closed_on)) + '</td><td class="num">' + (out > 0 ? money(out) : '&ndash;') + '</td><td class="num">' + toned(cost > 0 && out > 0 ? (worth(r, out) / cost - 1) * 100 : null) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<p class="px-note">' + (closed.length > 10 ? '<button type="button" class="pp-btn sm" id="mpMore">' + (S.allClosed ? 'Show the latest 10' : 'Show all ' + closed.length) + '</button> ' : '') + 'Positions closed before the daily record began are listed on the <a href="portfolio.html">Portfolio page</a>, and they are counted in the totals above.</p>';
    } else h += '<p class="tr-msg">Closed positions are listed on the <a href="portfolio.html">Portfolio page</a>.</p>';

    // how the figures are worked out, and the risks
    h += '<div class="px-two">' + card('How tracking is calculated', '',
      '<dl class="mp-defs"><div><dt>Weight</dt><dd>Each position&rsquo;s share of the whole book, cash included.</dd></div>' +
      '<div><dt>Return</dt><dd>The price change from the first open price to the latest price. Dividends are not included. Where a position was added to later, the add is listed in the notes on the Portfolio page and is not blended into the open price.</dd></div>' +
      '<div><dt>Covered calls</dt><dd>Where a call has been sold against a position, its value is counted no higher than the strike, plus the premium kept.</dd></div>' +
      '<div><dt>Total tracked gain</dt><dd>The gain of the whole tracked book since tracking began' + (S.curve && S.curve.length ? ' on ' + esc(day(S.curve[0].d)) : '') + ', in percentage points. Closed positions stay in the total at the result they closed at.</dd></div>' +
      '<div><dt>S&amp;P 500</dt><dd>The fund SPY, price only, measured over the same time and the same way.</dd></div>' +
      '<div><dt>Prices</dt><dd>The latest close on record' + (set.as_of ? ' (' + esc(day(set.as_of)) + ')' : '') + '. In market hours they are refreshed about every 15 minutes while a member is viewing.</dd></div>' +
      '<div><dt>Sector, size and score</dt><dd>From the site&rsquo;s weekly scan of company filings and prices.</dd></div></dl>') +
      card('Risk disclosures', '',
      '<ul class="mp-risks"><li>This is a model portfolio kept for research and learning. No money is managed and no orders are placed, so the results are not those of a real account. Trading costs, taxes and dividends are not counted.</li>' +
      '<li>Past results do not predict future results. Any position can fall suddenly and substantially, including to zero.</li>' +
      '<li>The book can be concentrated in a few positions or sectors, which makes its swings larger than the market&rsquo;s.</li>' +
      '<li>Smaller companies trade less and can move sharply. Options can lose their whole value, and a covered call limits the gain on its position.</li>' +
      '<li>Prices and company figures come from outside sources and can be late or wrong.</li>' +
      '<li>Nothing here is investment advice or a recommendation, and it is not personalized to your situation. I am not a registered investment adviser or broker-dealer.</li></ul>') + '</div>';

    body.innerHTML = h;
  }

  // ------------------------------------------------------------------ clicks and the chart's hover
  function tip(e) {
    var svg = e.target.closest ? e.target.closest('svg[data-mp="curve"]') : null; if (!svg || !plot || !plot.length) return hideTip();
    var r = svg.getBoundingClientRect(), W = (svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width) || 620, L = 46, R = 58, x = (e.clientX - r.left) / r.width * W, n = plot.length, i = Math.max(0, Math.min(n - 1, Math.round((x - L) / (W - L - R) * (n - 1)))), p = plot[i], cx = L + (n === 1 ? 0.5 : i / (n - 1)) * (W - L - R);
    var line = svg.querySelector('[data-cross]'), box = svg.parentNode.querySelector('.px-tip'); if (line) { line.setAttribute('x1', cx); line.setAttribute('x2', cx); line.setAttribute('opacity', '.55'); }
    if (box) { var gap = p.g - p.b; box.hidden = false; box.innerHTML = '<b>' + day(p.d) + '</b><br>Honest Screens ' + pct(p.g) + '<br>S&amp;P 500 ' + pct(p.b) + '<br>' + (gap >= 0 ? 'Ahead by ' : 'Behind by ') + Math.abs(gap).toFixed(2) + ' points';
      box.style.left = Math.max(12, Math.min(88, cx / W * 100)) + '%'; box.style.top = '34%'; }
  }
  function hideTip() { if (!body) return; var l = body.querySelector('[data-cross]'), b = body.querySelector('.px-tip'); if (l) l.setAttribute('opacity', '0'); if (b) b.hidden = true; }
  function wire() {
    var el = document.getElementById('mpBody'); if (!el || el.__mp) return; el.__mp = true;
    el.addEventListener('click', function (e) {
      var c = function (sel) { return e.target.closest ? e.target.closest(sel) : null; }, b = c('button[data-mr]');
      if (b) { S.range = b.getAttribute('data-mr'); draw(); return; }
      if (c('#mpMore')) { S.allClosed = !S.allClosed; draw(); }
    });
    el.addEventListener('change', function (e) { if (e.target && e.target.id === 'mpSort') { S.sort = e.target.value; draw(); var s = document.getElementById('mpSort'); if (s) s.focus(); } });
    el.addEventListener('pointermove', tip); el.addEventListener('pointerleave', hideTip);
  }
  // prices refreshed in the background (members.js says so): read the book again and redraw
  window.addEventListener('hs:prices', function () { if (!S.port || !window.HSData) return; window.HSData.portfolio().then(function (p) { S.port = p; draw(); }, function () {}); });
  document.addEventListener('hs-auth', function () { wire(); load(); });
  window.HSModel = { load: function () { wire(); load(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { wire(); load(); }); else { wire(); load(); }
})();
