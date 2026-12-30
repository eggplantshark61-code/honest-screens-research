/* Honest Screens: the research dashboard (dashboard.html).
   Loaded after auth-config.js, auth.js and members.js.

   Everything shown here is read from the database when the page opens. Nothing is kept in this file or in the page.
   - Research reports: public ones for everyone, the rest for signed-in members.
   - Markets, the chart, the scorecard, the ranked list, the watchlist and the research portfolio: signed-in members only.
     The database hands them to nobody else, so a visitor sees a "members only" note in their place.
   The page asks the price service for nothing: the charts come from the saved daily prices of the portfolio's holdings. */
(function () {
  'use strict';
  var HS = window.HSAuth, D = window.HSData, CFG = window.HS_AUTH || {};
  var TK = /^[A-Z][A-Z.\-]{0,7}$/, COVER = /^[a-z0-9][a-z0-9\-]{2,79}(-[0-9]{1,14})?\.(png|jpg|jpeg|webp)$/;
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var COLORS = ['#1554d1', '#2f86e8', '#27a3d8', '#2bb7a0', '#63c076', '#8fb5ee', '#a393dd'];
  var LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  var DOC = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8M15 7h6v6"/></svg>';

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return v !== null && v !== '' && v !== undefined && isFinite(+v); }
  function money(v) { if (!num(v)) return '<span class="mut">&ndash;</span>'; var n = +v; return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 }); }
  function pct(v, d) { if (!num(v)) return '<span class="mut">&ndash;</span>'; var n = +v, s = (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n).toFixed(d == null ? 2 : d) + '%'; return '<span class="' + (n < 0 ? 'dn' : n > 0 ? 'up' : 'mut') + '">' + s + '</span>'; }
  function dateOf(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 && MON[+p[1] - 1] ? MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0] : ''; }
  function active() { return !!(HS && HS.client && HS.session && HS.account && HS.account.is_active); }
  function stockHref(t) { return 'stock.html#' + encodeURIComponent(t); }
  function note(text) { return '<p class="note">' + text + '</p>'; }
  function failed() { return note('This could not be loaded just now. Please refresh the page in a moment.'); }
  function lock(big) {
    var signed = !!(HS && HS.session), text, btns;
    if (!signed) { text = big ? 'Sign in to see this section. New here? Sign up, pay by card, and your access starts right away.' : 'Members only. Sign in to see this section.'; btns = '<a class="btn pri" href="login.html?next=dashboard.html">Sign in</a>' + (big ? '<a class="btn" href="signup.html">Sign up now</a>' : ''); }
    else { text = HS.describe ? HS.describe(HS.account).text : 'This opens once your membership is active.'; btns = '<a class="btn pri" href="account.html">My account</a>'; }
    return '<div class="lock' + (big ? ' big' : '') + '">' + LOCK + (big ? '<h3>Members only</h3>' : '') + '<p>' + esc(text) + '</p><div class="lockbtns">' + btns + '</div></div>';
  }

  // ------------------------------------------------------------------ the two views (Overview, About Me)
  function showView() {
    var about = location.hash === '#about';
    $('viewOverview').hidden = about; $('viewAbout').hidden = !about;
    Array.prototype.forEach.call(document.querySelectorAll('.nav a[data-view]'), function (a) {
      var on = (a.getAttribute('data-view') === 'about') === about;
      a.className = on ? 'on' : ''; if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.title = (about ? 'About me' : 'Research dashboard') + ' \u2014 Honest Screens';
  }
  window.addEventListener('hashchange', function () { showView(); window.scrollTo(0, 0); });

  // ------------------------------------------------------------------ top bar
  $('dDate').textContent = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  $('dSearch').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var q = String($('dQ').value || '').toUpperCase().trim();
    if (TK.test(q)) location.href = stockHref(q); else $('dQ').focus();
  });
  $('dSignOut').addEventListener('click', function () { if (HS && HS.signOut) HS.signOut('dashboard.html'); });
  function drawTop() {
    var signed = !!(HS && HS.session);
    $('dSignIn').hidden = signed; $('dSignOut').hidden = !signed;
    $('dWho').textContent = active() ? 'Member' : signed ? 'Signed in' : '';
  }

  // ------------------------------------------------------------------ data
  var S = { top: null, topBy: {}, note: null, port: null, holdings: [], bars: {}, cur: null, range: '6M' };
  function loadTop() {
    return HS.client.from('top_stocks').select('data,updated_at').limit(1).then(function (res) {
      if (res.error) throw res.error;
      var d = res.data && res.data[0] ? res.data[0].data : null;
      var rows = d && Array.isArray(d.rows) ? d.rows.filter(function (x) { return x && TK.test(String(x.t || '')); }) : [];
      rows.sort(function (a, b) { return (num(a.r) ? +a.r : 1e9) - (num(b.r) ? +b.r : 1e9); });
      var by = {}; rows.forEach(function (x) { by[x.t] = x; });
      S.top = { rows: rows, priceDate: d ? String(d.priceDate || '') : '', heat: d && Array.isArray(d.heat) ? d.heat : null }; S.topBy = by;
      return S.top;
    });
  }
  function loadBars(t) {
    if (!S.bars[t]) {
      S.bars[t] = HS.client.from('price_charts').select('data').eq('ticker', t).limit(1).then(function (res) {
        var row = !res.error && res.data && res.data[0], rows = row && row.data && Array.isArray(row.data.rows) ? row.data.rows : [];
        return rows.filter(function (r) { return Array.isArray(r) && num(r[1]) && num(r[2]) && num(r[3]) && num(r[4]) && +r[4] > 0 && !(+r[5] === 0 && +r[2] === +r[3]); })   // days the market was shut are saved as flat rows
          .map(function (r) { return { d: String(r[0]).slice(0, 10), o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] || 0 }; });
      }, function () { return []; });
    }
    return S.bars[t];
  }
  function loadWatch() {
    var c = HS.client, uid = HS.session.user.id;
    return c.from('paper_portfolios').select('id,name,created_at').eq('user_id', uid).order('created_at', { ascending: true }).limit(1).then(function (res) {
      if (res.error) throw res.error;
      var pf = (res.data || [])[0]; if (!pf) return [];
      return c.from('paper_positions').select('ticker,shares,avg_price').eq('portfolio_id', pf.id).then(function (r2) {
        if (r2.error) throw r2.error;
        var rows = (r2.data || []).filter(function (x) { return x && TK.test(String(x.ticker || '')) && +x.shares > 0; });
        if (!rows.length) return [];
        var done = function (px) { return rows.map(function (x) { var p = px[x.ticker] || {}; return { t: x.ticker, name: p.name || '', price: p.price, shares: +x.shares, avg: +x.avg_price }; }); };
        return c.rpc('paper_prices', { p_tickers: rows.map(function (x) { return x.ticker; }) }).then(function (r3) {
          var px = {}; (r3.data || []).forEach(function (x) { px[x.ticker] = { name: x.name, price: num(x.live) ? +x.live : num(x.price) ? +x.price : null }; });
          return done(px);
        }, function () { return done({}); });
      });
    });
  }

  // ------------------------------------------------------------------ markets tiles
  function drawMarkets() {
    var box = $('dMarkets'), n = S.note, f = n && n.facts, list = f && Array.isArray(f.indexes) ? f.indexes.filter(function (x) { return x && x.name && num(x.dayPct); }).slice(0, 4) : [];
    if (!list.length) { box.innerHTML = '<div class="card">' + note('The Markets note has not been published yet. <a href="markets.html">Open Markets</a>') + '</div>'; return; }
    var day = esc(f.dayLong || dateOf(n.day));
    box.innerHTML = '<div class="row r-tiles">' + list.map(function (x) {
      return '<a class="card tile" href="markets.html" style="color:inherit"><div class="nm">' + esc(x.name) + '</div><div class="big">' + pct(x.dayPct) + ' <small>on the day</small></div><div class="t5"><span>5 days ' + pct(x.fiveDayPct) + '</span><span>This year ' + pct(x.ytdPct) + '</span></div></a>';
    }).join('') + '</div><p class="sub" style="margin:8px 2px 0;font-size:12.5px;color:var(--muted)">Index moves at the close on ' + day + ', from the <a href="markets.html">Markets note</a>.</p>';
  }

  // ------------------------------------------------------------------ the big chart
  var RANGES = ['1M', '3M', '6M', 'YTD', '1Y', '3Y', '5Y'], COUNT = { '1M': 21, '3M': 63, '6M': 126, '1Y': 252, '3Y': 756, '5Y': 1260 };
  function sma(B, k) { var out = [], sum = 0; for (var i = 0; i < B.length; i++) { sum += B[i].c; if (i >= k) sum -= B[i - k].c; out.push(i >= k - 1 ? sum / k : null); } return out; }
  function niceStep(span, want) { var raw = span / want, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
  function shown(B, range) {
    var a50 = sma(B, 50), a200 = sma(B, 200), from;
    if (range === 'YTD') { var y = B[B.length - 1].d.slice(0, 4); from = 0; for (var i = B.length - 1; i >= 0; i--) if (B[i].d.slice(0, 4) !== y) { from = i + 1; break; } from = Math.min(from, B.length - 2); }
    else from = Math.max(0, B.length - COUNT[range]);
    var out = [], weekly = range === '3Y' || range === '5Y', last = null, lastKey = null;
    for (var k = from; k < B.length; k++) {
      var b = B[k], key = weekly ? Math.floor((Date.parse(b.d + 'T00:00:00Z') / 864e5 + 3) / 7) : k;
      if (last && key === lastKey) { last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v; last.d = b.d; last.s50 = a50[k]; last.s200 = a200[k]; }
      else { last = { d: b.d, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v, s50: a50[k], s200: a200[k] }; lastKey = key; out.push(last); }
    }
    return { bars: out, weekly: weekly };
  }
  function drawCandles(B, range) {
    var box = $('dChart'), tip = $('dTip'); if (!box) return;
    if (!B || B.length < 5) { box.innerHTML = note('There are no saved prices for this stock yet.'); return; }
    var sh = shown(B, range), X = sh.bars, n = X.length;
    var VW = 760, VH = 340, x0 = 6, x1 = 700, y0 = 10, y1 = 248, v0 = 262, v1 = 308;
    var lo = Infinity, hi = -Infinity, vmax = 0;
    X.forEach(function (b) { lo = Math.min(lo, b.l, b.s50 == null ? Infinity : b.s50, b.s200 == null ? Infinity : b.s200); hi = Math.max(hi, b.h, b.s50 == null ? -Infinity : b.s50, b.s200 == null ? -Infinity : b.s200); vmax = Math.max(vmax, b.v); });
    var padY = (hi - lo) * 0.05 || hi * 0.02; lo -= padY; hi += padY;
    var px = function (k) { return x0 + (x1 - x0) * (k + 0.5) / n; }, py = function (p) { return y1 - (y1 - y0) * (p - lo) / (hi - lo); };
    var bw = Math.max(1, (x1 - x0) / n * 0.62), step = niceStep(hi - lo, 5), g = '', dec = step < 1 ? 2 : step < 10 ? 1 : 0;
    for (var t = Math.ceil(lo / step) * step; t <= hi; t += step) g += '<line x1="' + x0 + '" x2="' + x1 + '" y1="' + py(t).toFixed(1) + '" y2="' + py(t).toFixed(1) + '" stroke="#e8ecf3"/><text x="' + (x1 + 9) + '" y="' + (py(t) + 4).toFixed(1) + '" font-size="11" fill="#55607a">' + t.toFixed(dec) + '</text>';
    // dates along the bottom: the first bar of a month (or of a year on the long views), thinned to a handful
    var marks = [], k, prev = '';
    for (k = 0; k < n; k++) { var key = range === '1M' ? (k % 5 === 0 ? X[k].d : prev) : sh.weekly ? X[k].d.slice(0, 4) : X[k].d.slice(0, 7); if (key !== prev) { if (k > 0 || range === '1M') marks.push(k); prev = key; } }
    if (!marks.length || marks[0] > n * 0.12) marks.unshift(0);
    var every = Math.ceil(marks.length / 7);
    marks.forEach(function (m, i) {
      if (i % every) return; var d = X[m].d, lab = range === '1M' ? MON[+d.slice(5, 7) - 1] + ' ' + (+d.slice(8, 10)) : sh.weekly ? d.slice(0, 4) : MON[+d.slice(5, 7) - 1] + " '" + d.slice(2, 4);
      g += '<text x="' + px(m).toFixed(1) + '" y="' + (VH - 8) + '" font-size="11" fill="#55607a" text-anchor="' + (m < 3 ? 'start' : 'middle') + '">' + lab + '</text>';
    });
    var wick = ['', ''], body = ['', ''], vol = ['', ''], l50 = '', l200 = '';
    X.forEach(function (b, i) {
      var up = b.c >= b.o ? 1 : 0, x = px(i), top = py(Math.max(b.o, b.c)), ht = Math.max(1, Math.abs(py(b.o) - py(b.c)));
      wick[up] += 'M' + x.toFixed(1) + ' ' + py(b.h).toFixed(1) + 'V' + py(b.l).toFixed(1);
      body[up] += 'M' + (x - bw / 2).toFixed(1) + ' ' + top.toFixed(1) + 'h' + bw.toFixed(1) + 'v' + ht.toFixed(1) + 'h-' + bw.toFixed(1) + 'z';
      if (vmax > 0) vol[up] += 'M' + (x - bw / 2).toFixed(1) + ' ' + v1 + 'h' + bw.toFixed(1) + 'v-' + ((v1 - v0) * b.v / vmax).toFixed(1) + 'h-' + bw.toFixed(1) + 'z';
      if (b.s50 != null) l50 += (l50 ? 'L' : 'M') + x.toFixed(1) + ' ' + py(b.s50).toFixed(1);
      if (b.s200 != null) l200 += (l200 ? 'L' : 'M') + x.toFixed(1) + ' ' + py(b.s200).toFixed(1);
    });
    var UP = '#12996a', DN = '#d6333f';
    box.innerHTML = '<svg viewBox="0 0 ' + VW + ' ' + VH + '" role="img" aria-label="' + esc(S.cur) + ' price chart, ' + (sh.weekly ? 'weekly' : 'daily') + ' candles with the 50-day and 200-day averages and volume">' + g +
      '<path d="' + vol[1] + '" fill="' + UP + '" opacity=".45"/><path d="' + vol[0] + '" fill="' + DN + '" opacity=".45"/>' +
      '<path d="' + wick[1] + '" stroke="' + UP + '" fill="none"/><path d="' + wick[0] + '" stroke="' + DN + '" fill="none"/>' +
      '<path d="' + body[1] + '" fill="' + UP + '"/><path d="' + body[0] + '" fill="' + DN + '"/>' +
      (l200 ? '<path d="' + l200 + '" stroke="#8a4fd3" stroke-width="1.6" fill="none"/>' : '') + (l50 ? '<path d="' + l50 + '" stroke="#1d5fe0" stroke-width="1.6" fill="none"/>' : '') +
      '<line id="dCross" x1="0" x2="0" y1="' + y0 + '" y2="' + v1 + '" stroke="#7f8aa3" stroke-dasharray="3 3" visibility="hidden"/></svg>';
    var svg = box.querySelector('svg'), cross = svg.querySelector('#dCross');
    function move(ev) {
      var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * VW, i = Math.floor((x - x0) / (x1 - x0) * n);
      if (i < 0 || i >= n) return leave();
      var b = X[i]; cross.setAttribute('x1', px(i)); cross.setAttribute('x2', px(i)); cross.setAttribute('visibility', 'visible');
      tip.innerHTML = '<b>' + (sh.weekly ? 'Week ending ' : '') + dateOf(b.d) + '</b><div><span>Open</span><span>' + money(b.o) + '</span></div><div><span>High</span><span>' + money(b.h) + '</span></div><div><span>Low</span><span>' + money(b.l) + '</span></div><div><span>Close</span><span>' + money(b.c) + '</span></div><div><span>Volume</span><span>' + Math.round(b.v).toLocaleString('en-US') + '</span></div>';
      tip.style.display = 'block';
      var wrap = box.parentNode.getBoundingClientRect(), left = ev.clientX - wrap.left + 14, topPx = ev.clientY - wrap.top + 14;
      if (left + tip.offsetWidth > wrap.width) left = Math.max(0, ev.clientX - wrap.left - tip.offsetWidth - 14);
      if (topPx + tip.offsetHeight > wrap.height) topPx = Math.max(0, wrap.height - tip.offsetHeight);
      tip.style.left = left + 'px'; tip.style.top = topPx + 'px';
    }
    function leave() { cross.setAttribute('visibility', 'hidden'); tip.style.display = 'none'; }
    svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', leave);
  }
  function drawChartCard() {
    var card = $('dChartCard'), H = S.holdings;
    if (!H.length) { card.innerHTML = '<h2>Stock Chart</h2>' + note('The research portfolio has no stock holdings to chart yet.'); return; }
    if (!S.cur || !H.some(function (h) { return h.ticker === S.cur; })) S.cur = H[0].ticker;
    card.innerHTML = '<div class="ctop"><div><h2 id="dTitle"></h2><div class="ex" id="dAsOf"></div></div><div><div class="px" id="dPx"></div><div id="dChg" style="font-size:13px"></div></div>' +
      '<label class="pick">Holding <select id="dPick">' + H.map(function (h) { return '<option value="' + esc(h.ticker) + '"' + (h.ticker === S.cur ? ' selected' : '') + '>' + esc(h.ticker) + ' \u2013 ' + esc(h.name || '') + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="cbar"><div class="rng" role="group" aria-label="Chart range">' + RANGES.map(function (r) { return '<button type="button" data-r="' + r + '" aria-pressed="' + (r === S.range) + '">' + r + '</button>'; }).join('') + '</div>' +
      '<div class="leg"><span><i style="background:#1d5fe0"></i>SMA (50)</span><span><i style="background:#8a4fd3"></i>SMA (200)</span></div></div>' +
      '<div class="chartbox"><div id="dChart">' + note('Loading the chart&hellip;') + '</div><div class="tip" id="dTip"></div></div>' +
      '<p style="margin:8px 0 0;font-size:12.5px"><a id="dFull" href="#">Open the full analysis for this stock &rarr;</a></p>';
    $('dPick').addEventListener('change', function () { S.cur = this.value; pickStock(); });
    Array.prototype.forEach.call(card.querySelectorAll('.rng button'), function (b) {
      b.addEventListener('click', function () {
        S.range = b.getAttribute('data-r');
        Array.prototype.forEach.call(card.querySelectorAll('.rng button'), function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
        loadBars(S.cur).then(function (B) { drawCandles(B, S.range); });
      });
    });
    pickStock();
  }
  function pickStock() {
    var t = S.cur, h = S.holdings.filter(function (x) { return x.ticker === t; })[0] || {};
    $('dTitle').textContent = t + ' \u2013 ' + (h.name || '');
    $('dFull').href = stockHref(t);
    $('dPx').innerHTML = ''; $('dChg').innerHTML = ''; $('dAsOf').textContent = '';
    drawScore();
    loadBars(t).then(function (B) {
      if (S.cur !== t) return;
      if (B.length > 1) { var a = B[B.length - 1], b = B[B.length - 2], ch = a.c - b.c; $('dPx').innerHTML = money(a.c); $('dChg').innerHTML = pct(ch / b.c * 100).replace('>', '>' + (ch > 0 ? '+' : ch < 0 ? '\u2212' : '') + Math.abs(ch).toFixed(2) + ' ('). replace('</span>', ')</span>'); $('dAsOf').textContent = 'At the ' + dateOf(a.d) + ' close'; }
      drawCandles(B, S.range);
    });
  }

  // ------------------------------------------------------------------ scorecard (from this week's ranked list)
  function drawScore() {
    var box = $('dScoreBody'), t = S.cur, head = $('dScore').querySelector('h2');
    head.textContent = (t ? t + ' \u2013 ' : '') + 'Stock Scorecard';
    if (!t) { box.innerHTML = ''; return; }
    if (!S.top) { box.innerHTML = note(S.topFailed ? 'The ranked list could not be loaded just now.' : 'Loading&hellip;'); return; }
    var x = S.topBy[t], more = '<p style="margin:14px 0 0;font-size:12.5px"><a href="' + stockHref(t) + '">Open the full stock page &rarr;</a></p>';
    if (!x) { box.innerHTML = note(esc(t) + ' is not in this week\u2019s ranked list, so it has no scorecard here. Its own page has the full reading.') + more; return; }
    var parts = [['Strength', x.rS], ['Profit', x.rP], ['Growth', x.rG], ['Value', x.rV], ['Momentum', x.rM]].filter(function (p) { return num(p[1]); });
    var facts = [];
    if (num(x.o)) facts.push(['Rank (of 100)', Math.round(+x.o)]);
    if (x.tan) facts.push(['Chart reading', esc(x.tan)]);
    if (x.ewn) facts.push(['Elliott Wave', 'Wave ' + esc(x.ewn)]);
    if (num(x.nu)) facts.push(['Neural bullish score', Math.round(+x.nu)]);
    box.innerHTML = (num(x.s) ? '<div class="overall"><span>Overall Score</span><span class="n"><b>' + Math.round(+x.s) + '</b> / 100</span></div>' : '') +
      '<div class="bars">' + parts.map(function (p) { var v = Math.max(0, Math.min(10, +p[1])); return '<div class="bar"><span class="l">' + p[0] + '</span><span class="t"><i style="width:' + v * 10 + '%"></i></span><span class="v">' + v + ' / 10</span></div>'; }).join('') + '</div>' +
      (facts.length ? '<dl class="facts">' + facts.map(function (f) { return '<dt>' + f[0] + '</dt><dd>' + f[1] + '</dd>'; }).join('') + '</dl>' : '') +
      '<p style="margin:12px 0 0;font-size:12.5px;line-height:1.5;color:var(--muted)">From this week\u2019s ranked list' + (S.top.priceDate ? ', with prices at the ' + esc(S.top.priceDate) + ' close' : '') + '. Each part is a rank from 1 to 10, and 10 is best.</p>' + more;
  }

  // ------------------------------------------------------------------ ranked list, sectors
  function drawScreen() {
    var rows = S.top.rows;
    if (!rows.length) { $('dScreen').innerHTML = note('The list has not been built yet. It is worked out every Friday after the market closes.'); return; }
    $('dScreenSub').textContent = 'The top 5 of ' + rows.length.toLocaleString('en-US') + ' ranked stocks' + (S.top.priceDate ? ', with prices at the ' + S.top.priceDate + ' close.' : '.');
    $('dScreen').innerHTML = '<div class="scroll"><table style="min-width:520px"><thead><tr><th>Ticker</th><th class="l">Company</th><th class="l">Sector</th><th>Price</th><th>6 Months</th><th>Score</th></tr></thead><tbody>' +
      rows.slice(0, 5).map(function (x) { return '<tr><td class="tk"><a href="stock.html?from=top#' + encodeURIComponent(x.t) + '">' + esc(x.t) + '</a></td><td class="l">' + esc(x.n || '') + '</td><td class="l">' + esc(x.sec || '') + '</td><td>' + money(x.p) + '</td><td>' + pct(x.m6, 1) + '</td><td>' + (num(x.s) ? Math.round(+x.s) : '&ndash;') + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function secKey(s) { return String(s || '').toLowerCase().replace('information technology', 'technology').replace('communication services', 'communication').replace(/[^a-z]/g, ''); }
  function drawSectors() {
    var box = $('dSectors'), rows = S.top ? S.top.rows : [], count = {}, total = 0;
    rows.forEach(function (x) { if (!x.sec) return; count[x.sec] = (count[x.sec] || 0) + 1; total++; });
    var list = Object.keys(count).map(function (k) { return { name: k, w: count[k] / total * 100 }; }).sort(function (a, b) { return b.w - a.w; });
    if (!list.length) { box.innerHTML = note('The sector split appears once the ranked list has been built.'); return; }
    var day = {}, f = S.note && S.note.facts;
    if (f && Array.isArray(f.sectors)) f.sectors.forEach(function (s) { if (s && s.name && num(s.dayPct)) day[secKey(s.name)] = +s.dayPct; });
    if (list.length > 7) { var rest = list.slice(6).reduce(function (a, b) { return a + b.w; }, 0); list = list.slice(0, 6); list.push({ name: 'Others', w: rest, other: true }); }
    var R = 62, C = 2 * Math.PI * R, off = 0, arcs = '';
    list.forEach(function (s, i) { var len = C * s.w / 100, seg = Math.max(0.1, len - 1.6); arcs += '<circle cx="90" cy="90" r="' + R + '" fill="none" stroke="' + COLORS[i % COLORS.length] + '" stroke-width="30" stroke-dasharray="' + seg.toFixed(2) + ' ' + (C - seg).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 90 90)"/>'; off += len; });
    var hasDay = Object.keys(day).length > 0;
    $('dSectSub').textContent = 'How our ' + total.toLocaleString('en-US') + ' ranked stocks split by sector' + (hasDay ? ', and how each sector moved on ' + (f.dayLong || dateOf(S.note.day)) + '.' : '.');
    box.innerHTML = '<div class="sect"><div class="dn-wrap"><svg viewBox="0 0 180 180" role="img" aria-label="Donut chart of the ranked list by sector; the figures are in the table" style="display:block;width:100%;height:auto;font-family:inherit">' + arcs + '<text x="90" y="86" text-anchor="middle" font-size="13" font-weight="700" fill="#111a2e">Ranked</text><text x="90" y="103" text-anchor="middle" font-size="13" font-weight="700" fill="#111a2e">stocks</text></svg></div>' +
      '<div class="scroll"><table><thead><tr><th>Sector</th><th>Share</th>' + (hasDay ? '<th>Day</th>' : '') + '</tr></thead><tbody>' + list.map(function (s, i) { return '<tr><td><span class="dot" style="background:' + COLORS[i % COLORS.length] + '"></span>' + esc(s.name) + '</td><td>' + s.w.toFixed(1) + '%</td>' + (hasDay ? '<td>' + (s.other ? '' : pct(day[secKey(s.name)])) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div></div>';
  }

  // ------------------------------------------------------------------ heat map: the largest companies of the ranked list
  // A treemap. Each box is one stock: its area is the company's market value and its color is the price change the
  // reader picks (1 day, 3 months, 6 months or 1 year, as saved with the ranked list at its last close). Boxes are
  // grouped by sector. Red is a fall, green a rise and gray no change; the change is also written on the box and in
  // the note that follows the pointer, so the color is never the only way to read it.
  // TOO_BIG: no company is worth this much, so a row above it is a mistake in the saved figures and is not drawn.
  // SKIP: rows the scan of Dec 30, 2026 saved with market values that are not real (a share count or a price that was
  // wrong at the source). The scan now leaves such rows out by itself, so this list only matters until the next scan.
  var HM = { m: '', MAX: 240, BIG: 500, TOO_BIG: 8e12, SKIP: { MDTK: 1, STTK: 1, RPAY: 1, TOVX: 1, KFFB: 1, EVFM: 1, ONC: 1, IAU: 1, SLV: 1 }, MET: [['d1', '1 day', 3], ['m3', '3 months', 20], ['m6', '6 months', 30], ['y1', '1 year', 50]], cells: [], timer: null };
  // squarified treemap: items [{ v: size, ... }] largest first, laid into the rectangle x, y, w, h; each gets x, y, w, h
  function squarify(items, x, y, w, h) {
    var total = items.reduce(function (a, b) { return a + b.v; }, 0); if (!(total > 0) || !(w > 0) || !(h > 0)) return;
    var k = w * h / total, rest = items.slice(), row = [], sum = 0;
    var worst = function (list, s, side) { if (!list.length) return Infinity; var mx = 0, mn = Infinity; list.forEach(function (it) { var a = it.v * k; if (a > mx) mx = a; if (a < mn) mn = a; }); return Math.max(side * side * mx / (s * s), s * s / (side * side * mn)); };
    var lay = function () { if (!row.length) return;
      if (w >= h) { var cw = sum / h, yy = y; row.forEach(function (it) { var hh = it.v * k / cw; it.x = x; it.y = yy; it.w = cw; it.h = hh; yy += hh; }); x += cw; w -= cw; }
      else { var rh = sum / w, xx = x; row.forEach(function (it) { var ww = it.v * k / rh; it.x = xx; it.y = y; it.w = ww; it.h = rh; xx += ww; }); y += rh; h -= rh; }
      row = []; sum = 0; };
    while (rest.length) { var it = rest[0], a = it.v * k, side = Math.min(w, h);
      if (!row.length || worst(row.concat([it]), sum + a, side) <= worst(row, sum, side)) { row.push(it); sum += a; rest.shift(); } else lay(); }
    lay();
  }
  function heatColor(v, clamp) {
    if (!num(v)) return { fill: '#f4f6fa', ink: '#4a5777', none: true };
    var t = Math.max(-1, Math.min(1, +v / clamp)), a = Math.abs(t), N = [233, 237, 243], P = t >= 0 ? [22, 128, 61] : [200, 40, 40], c = [0, 1, 2].map(function (i) { return Math.round(N[i] + (P[i] - N[i]) * a); });
    return { fill: 'rgb(' + c.join(',') + ')', ink: a > 0.5 ? '#ffffff' : '#111a2e' };
  }
  function signedPct(v) { return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1) + '%'; }
  function capOf(v) { return v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : v >= 1e9 ? '$' + (v / 1e9).toFixed(1) + 'B' : '$' + Math.round(v / 1e6) + 'M'; }
  function drawHeat() {
    var box = $('dHeat'), pick = $('dHeatM'); if (!box || !pick) return;
    // The scan saves the 500 largest companies it read, by market value, for this map (close to the S&P 500, not its exact
    // membership): [ticker, name, sector, market value in $ millions, 1 day, 3 months, 6 months, 1 year]. A ranked list
    // saved before that was added has none, and the map then shows the largest companies of the ranked list instead.
    var big = S.top && Array.isArray(S.top.heat) ? S.top.heat.filter(function (r) { return Array.isArray(r) && TK.test(String(r[0] || '')) && num(r[3]) && +r[3] > 0 && +r[3] * 1e6 < HM.TOO_BIG && !HM.SKIP[r[0]] && r[2]; }).map(function (r) { return { t: String(r[0]), n: r[1] || '', sec: String(r[2]), mc: +r[3] * 1e6, d1: r[4], m3: r[5], m6: r[6], y1: r[7] }; }) : [];
    var wide = big.length >= 100, rows = wide ? big : (S.top ? S.top.rows.filter(function (x) { return num(x.mc) && +x.mc > 0 && +x.mc < HM.TOO_BIG && x.sec; }) : []);
    var head = $('dHeatH'), more = $('dHeatMore');
    if (head) head.textContent = wide ? 'Heat Map \u2013 The ' + Math.min(HM.BIG, rows.length) + ' Largest Companies' : 'Heat Map \u2013 The Ranked List';
    if (more) { more.setAttribute('href', wide ? 'screener.html' : 'top.html'); }
    if (!rows.length) { pick.innerHTML = ''; box.innerHTML = note('The heat map appears once the ranked list has been built.'); return; }
    rows = rows.slice().sort(function (a, b) { return b.mc - a.mc; }).slice(0, wide ? HM.BIG : HM.MAX);
    // which changes the list holds: one saved for fewer than three stocks in ten cannot be drawn
    var have = {}; HM.MET.forEach(function (m) { have[m[0]] = rows.filter(function (x) { return num(x[m[0]]); }).length >= rows.length * 0.3; });
    if (!HM.m || !have[HM.m]) HM.m = (HM.MET.filter(function (m) { return have[m[0]]; })[0] || [''])[0];
    pick.innerHTML = HM.MET.map(function (m) { return '<option value="' + m[0] + '"' + (m[0] === HM.m ? ' selected' : '') + (have[m[0]] ? '' : ' disabled') + '>' + m[1] + (have[m[0]] ? '' : ' (after the next scan)') + '</option>'; }).join('');
    var met = HM.MET.filter(function (m) { return m[0] === HM.m; })[0];
    $('dHeatSub').textContent = (wide ? 'The ' + rows.length + ' largest US-listed companies by market value, grouped by sector. That is close to the S&P 500, though not its exact membership. ' : 'The ' + rows.length + ' largest companies in our ranked list, grouped by sector. ') + 'Each box is sized by market value' + (met ? ' and colored by its ' + met[1] + ' price change' : '') + (S.top.priceDate ? ', at the ' + S.top.priceDate + ' close.' : '.');
    if (!met) { box.innerHTML = note('The price changes have not been saved with the ranked list yet. They arrive with the next scan.'); return; }
    var W = Math.max(280, Math.round(box.clientWidth || 900)), H = W < 560 ? 540 : Math.round(Math.max(380, Math.min(520, W * 0.42))), HEAD = 15;
    var groups = {}; rows.forEach(function (x) { (groups[x.sec] = groups[x.sec] || { name: x.sec, v: 0, list: [] }).list.push({ v: +x.mc, r: x }); groups[x.sec].v += +x.mc; });
    var secs = Object.keys(groups).map(function (k2) { return groups[k2]; }).sort(function (a, b) { return b.v - a.v; });
    squarify(secs, 0, 0, W, H);
    var svg = '', cells = [];
    secs.forEach(function (g) {
      var named = g.w >= 64 && g.h >= 46, top = named ? HEAD : 0;
      svg += '<rect x="' + g.x.toFixed(1) + '" y="' + g.y.toFixed(1) + '" width="' + g.w.toFixed(1) + '" height="' + g.h.toFixed(1) + '" fill="#ffffff" stroke="#c3ccdc"/>';
      if (named) svg += '<text x="' + (g.x + 5).toFixed(1) + '" y="' + (g.y + 11).toFixed(1) + '" font-size="9.5" font-weight="700" letter-spacing=".5" fill="#4a5777">' + esc(String(g.name).toUpperCase().slice(0, Math.max(3, Math.floor((g.w - 8) / 6.4)))) + '</text>';
      squarify(g.list, g.x + 1, g.y + top + 1, Math.max(1, g.w - 2), Math.max(1, g.h - top - 2));
      g.list.forEach(function (c) { if (!(c.w > 0) || !(c.h > 0)) return;
        var x = c.r, v = num(x[met[0]]) ? +x[met[0]] : null, col = heatColor(v, met[2]), i = cells.length, t = String(x.t), w = c.w - 1, h = c.h - 1;
        cells.push({ t: t, n: x.n || '', sec: g.name, mc: +x.mc, v: v });
        var fs = Math.max(8, Math.min(20, w / (t.length * 0.68), h / 2.5)), showT = w >= t.length * 5.6 + 4 && h >= 12, fs2 = Math.max(7.5, fs * 0.62), showV = showT && v !== null && h >= fs * 2.35 && w >= signedPct(v).length * fs2 * 0.62 + 5;
        svg += '<a href="' + stockHref(t) + '" data-i="' + i + '" aria-label="' + esc(t + ', ' + (v === null ? 'no figure' : signedPct(v))) + '"><rect x="' + (c.x + 0.5).toFixed(1) + '" y="' + (c.y + 0.5).toFixed(1) + '" width="' + Math.max(0.5, w).toFixed(1) + '" height="' + Math.max(0.5, h).toFixed(1) + '" rx="1.5" fill="' + col.fill + '" stroke="#ffffff" stroke-width=".6"/>' +
          (showT ? '<text x="' + (c.x + c.w / 2).toFixed(1) + '" y="' + (c.y + c.h / 2 + (showV ? -fs2 * 0.35 : fs * 0.35)).toFixed(1) + '" text-anchor="middle" font-size="' + fs.toFixed(1) + '" font-weight="700" fill="' + col.ink + '">' + esc(t) + '</text>' : '') +
          (showV ? '<text x="' + (c.x + c.w / 2).toFixed(1) + '" y="' + (c.y + c.h / 2 + fs2 * 0.95).toFixed(1) + '" text-anchor="middle" font-size="' + fs2.toFixed(1) + '" font-weight="600" fill="' + col.ink + '">' + signedPct(v) + '</text>' : '') + '</a>'; });
    });
    HM.cells = cells;
    var lo = heatColor(-met[2], met[2]).fill, mid = heatColor(0, met[2]).fill, hi = heatColor(met[2], met[2]).fill, missing = cells.filter(function (c) { return c.v === null; }).length;
    box.innerHTML = '<div class="hm"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Heat map of the ' + cells.length + ' largest companies' + (wide ? '' : ' in the ranked list') + ' by ' + met[1] + ' price change. Each box links to the stock\u2019s page; the figures are in the ' + (wide ? 'Screener' : 'Top Ranked Stocks page') + '.">' + svg + '</svg><div class="hm-tip" id="dHeatTip" hidden></div></div>' +
      '<div class="hm-leg"><span>\u2212' + met[2] + '% or more</span><span class="bar" style="background:linear-gradient(90deg,' + lo + ',' + mid + ',' + hi + ')"></span><span>+' + met[2] + '% or more</span>' + (missing ? '<span class="gap">Pale boxes: no figure saved (' + missing + ')</span>' : '') + '</div>';
  }
  (function () {
    var box = $('dHeat'), pick = $('dHeatM'); if (!box || !pick) return;
    pick.addEventListener('change', function () { HM.m = pick.value; drawHeat(); });
    var tipFor = function (ev) { var tip = $('dHeatTip'), a = ev.target && ev.target.closest ? ev.target.closest('a[data-i]') : null, c = a ? HM.cells[+a.getAttribute('data-i')] : null; if (!tip) return; if (!c) { tip.hidden = true; return; }
      var met = HM.MET.filter(function (m) { return m[0] === HM.m; })[0];
      tip.innerHTML = '<b>' + esc(c.t) + (c.n ? ' \u00b7 ' + esc(c.n) : '') + '</b><i>' + esc(c.sec) + ' \u00b7 ' + capOf(c.mc) + '</i><br>' + (met ? met[1] + ': ' : '') + (c.v === null ? 'no figure saved' : signedPct(c.v));
      tip.hidden = false; var wrap = tip.parentNode.getBoundingClientRect(), x = ev.clientX - wrap.left + 14, y = ev.clientY - wrap.top + 14;
      if (x + tip.offsetWidth > wrap.width) x = Math.max(0, ev.clientX - wrap.left - tip.offsetWidth - 10); if (y + tip.offsetHeight > wrap.height) y = Math.max(0, ev.clientY - wrap.top - tip.offsetHeight - 10);
      tip.style.left = x + 'px'; tip.style.top = y + 'px'; };
    box.addEventListener('pointermove', tipFor); box.addEventListener('focusin', function (ev) { var a = ev.target && ev.target.closest ? ev.target.closest('a[data-i]') : null; if (!a) return; var r = a.getBoundingClientRect(); tipFor({ target: a, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); });
    box.addEventListener('pointerleave', function () { var tip = $('dHeatTip'); if (tip) tip.hidden = true; }); box.addEventListener('focusout', function () { var tip = $('dHeatTip'); if (tip) tip.hidden = true; });
    // the map is drawn to the width it has: when that changes (the window, or the panes being moved), it is drawn again
    var again = function () { clearTimeout(HM.timer); HM.timer = setTimeout(function () { if (S.top && active() && box.querySelector('svg') && Math.abs((box.clientWidth || 0) - (+box.getAttribute('data-w') || 0)) > 8) { drawHeat(); box.setAttribute('data-w', box.clientWidth || 0); } }, 180); };
    window.addEventListener('resize', again); window.addEventListener('hs-panes', again);
  })();

  // ------------------------------------------------------------------ reports (public ones for everyone)
  function drawReports(list) {
    var box = $('dReports');
    if (!list || !list.length) { box.innerHTML = note('No reports have been published yet.'); return; }
    var base = String(CFG.url || '').replace(/\/$/, '');
    box.innerHTML = list.slice(0, 3).map(function (r) {
      var cover = r.cover_path && COVER.test(r.cover_path) && base ? base + '/storage/v1/object/public/report-covers/' + r.cover_path : '';
      return '<a class="rep" href="report.html#' + esc(r.slug) + '"><span class="th">' + (cover ? '<img src="' + esc(cover) + '" alt="" loading="lazy" decoding="async">' : DOC) + '</span><span><b>' + (r.ticker ? esc(r.ticker) + ': ' : '') + esc(r.title || '') + '</b><small>' + dateOf(r.report_date) + ' &nbsp;|&nbsp; ' + esc(r.kind || 'Research Report') + '</small></span></a>';
    }).join('') + (active() ? '' : '<p style="margin:10px 0 0;font-size:12.5px;color:var(--muted)">Members see every report. <a href="login.html?next=dashboard.html">Sign in</a></p>');
    Array.prototype.forEach.call(box.querySelectorAll('.th img'), function (img) { img.addEventListener('error', function () { img.parentNode.innerHTML = DOC; }); });
  }

  // ------------------------------------------------------------------ small charts of the four largest holdings
  function miniSvg(B, t) {
    var X = B.slice(-126), n = X.length, VW = 300, VH = 112, x0 = 36, x1 = 294, y0 = 6, y1 = 86, lo = Infinity, hi = -Infinity;
    X.forEach(function (b) { lo = Math.min(lo, b.c); hi = Math.max(hi, b.c); });
    var step = niceStep((hi - lo) || hi * 0.1, 3), a = Math.floor(lo / step) * step, z = Math.ceil(hi / step) * step, dec = step < 1 ? 2 : step < 10 ? 1 : 0; if (z === a) z = a + step;
    var px = function (i) { return x0 + (x1 - x0) * i / (n - 1); }, py = function (v) { return y1 - (y1 - y0) * (v - a) / (z - a); }, g = '', d = '', prev = '', marks = [];
    for (var v = a; v <= z + step / 2; v += step) g += '<line x1="' + x0 + '" x2="' + x1 + '" y1="' + py(v).toFixed(1) + '" y2="' + py(v).toFixed(1) + '" stroke="#e8ecf3"/><text x="' + (x0 - 6) + '" y="' + (py(v) + 3.5).toFixed(1) + '" font-size="10" text-anchor="end" fill="#55607a">' + v.toFixed(dec) + '</text>';
    X.forEach(function (b, i) { d += (i ? 'L' : 'M') + px(i).toFixed(1) + ' ' + py(b.c).toFixed(1); var m = b.d.slice(0, 7); if (m !== prev) { if (i > 0) marks.push(i); prev = m; } });
    marks.forEach(function (m, i) { if (i % 2) return; var dd = X[m].d; g += '<text x="' + px(m).toFixed(1) + '" y="' + (VH - 8) + '" font-size="9.5" text-anchor="middle" fill="#55607a">' + MON[+dd.slice(5, 7) - 1] + " '" + dd.slice(2, 4) + '</text>'; });
    return '<svg viewBox="0 0 ' + VW + ' ' + VH + '" role="img" aria-label="' + esc(t) + ' closing price over six months">' + g + '<path d="' + d + 'L' + x1 + ' ' + y1 + 'L' + x0 + ' ' + y1 + 'z" fill="rgba(29,95,224,.14)"/><path d="' + d + '" fill="none" stroke="#1d5fe0" stroke-width="1.6" stroke-linejoin="round"/></svg>';
  }
  function drawCompare() {
    var box = $('dCompare'), four = S.holdings.slice(0, 4);
    if (!four.length) { box.innerHTML = note('The research portfolio has no stock holdings to chart yet.'); return; }
    box.innerHTML = '<div class="minis">' + four.map(function (h, i) { return '<a class="mini" id="dMini' + i + '" href="' + stockHref(h.ticker) + '"><div class="mh"><b>' + esc(h.ticker) + ' \u2013 ' + esc(h.name || '') + '</b><span></span></div>' + note('Loading&hellip;') + '</a>'; }).join('') + '</div>';
    four.forEach(function (h, i) {
      loadBars(h.ticker).then(function (B) {
        var el = $('dMini' + i); if (!el) return;
        if (B.length < 5) { el.querySelector('.note').textContent = 'No saved prices yet.'; return; }
        var a = B[B.length - 1], b = B[B.length - 2];
        el.querySelector('.mh span').innerHTML = '<b>' + money(a.c) + '</b> &nbsp;' + pct((a.c - b.c) / b.c * 100);
        el.querySelector('.note').outerHTML = miniSvg(B, h.ticker);
      });
    });
  }

  // ------------------------------------------------------------------ watchlist, model portfolio
  function drawWatch(rows) {
    var box = $('dWatch');
    if (!rows.length) { box.innerHTML = note('You are not tracking any stocks yet. <a href="paper.html">Add some on My portfolio</a>'); return; }
    rows.sort(function (a, b) { return (b.shares * (num(b.price) ? b.price : b.avg)) - (a.shares * (num(a.price) ? a.price : a.avg)); });
    box.innerHTML = '<div class="scroll"><table style="min-width:400px"><thead><tr><th>Ticker</th><th class="l">Company</th><th>Price</th><th>Since Bought</th><th>Score</th></tr></thead><tbody>' + rows.slice(0, 8).map(function (x) {
      var top = S.topBy[x.t];
      return '<tr><td class="tk"><a href="' + stockHref(x.t) + '">' + esc(x.t) + '</a></td><td class="l">' + esc(x.name || (top && top.n) || '') + '</td><td>' + money(x.price) + '</td><td>' + (num(x.price) && x.avg > 0 ? pct((x.price / x.avg - 1) * 100) : '<span class="mut">&ndash;</span>') + '</td><td>' + (top && num(top.s) ? Math.round(+top.s) : '<span class="mut">&ndash;</span>') + '</td></tr>';
    }).join('') + '</tbody></table></div>' + (rows.length > 8 ? '<p style="margin:10px 0 0;font-size:12.5px"><a href="paper.html">See all ' + rows.length + ' &rarr;</a></p>' : '');
  }
  function drawModel() {
    var p = S.port, box = $('dModel'), rows = p.open.slice().sort(function (a, b) { return (+b.weight || 0) - (+a.weight || 0); }), sum = 0;
    if (!rows.length) { box.innerHTML = note('The research portfolio has no open positions right now.'); return; }
    var cash = p.settings && num(p.settings.cash_pct) ? +p.settings.cash_pct : 0;
    if (p.settings && p.settings.as_of) $('dModelSub').textContent = 'The research portfolio, for analysis and learning. Prices as of ' + dateOf(p.settings.as_of) + '.';
    var body = rows.map(function (r) {
      var plain = (!r.kind || r.kind === 'stock') && r.cc_strike == null, cost = +(r.avg_cost || r.open_price); sum += +r.weight || 0;
      return '<tr><td class="tk">' + (plain || !r.kind || r.kind === 'stock' ? '<a href="' + stockHref(r.ticker) + '">' + esc(r.ticker) + '</a>' : esc(r.ticker)) + '</td><td class="l">' + esc(r.name || '') + (r.kind && r.kind !== 'stock' ? ' <span class="mut">(' + esc(r.kind) + ')</span>' : '') + '</td><td>' + (num(r.weight) ? (+r.weight).toFixed(1) + '%' : '') + '</td><td>' + money(r.last_price) + '</td><td>' + (plain && cost > 0 && num(r.last_price) ? pct((+r.last_price / cost - 1) * 100, 1) : '<span class="mut">&ndash;</span>') + '</td></tr>';
    }).join('');
    if (cash > 0) body += '<tr><td class="tk">Cash</td><td class="l">Held in cash</td><td>' + cash.toFixed(1) + '%</td><td></td><td></td></tr>';
    box.innerHTML = '<div class="scroll"><table style="min-width:440px"><thead><tr><th>Ticker</th><th class="l">Company</th><th>Weight</th><th>Price</th><th>Gain</th></tr></thead><tbody>' + body + '</tbody><tfoot><tr><td>Total</td><td class="l"></td><td>' + (sum + cash).toFixed(1) + '%</td><td></td><td>' + (p.settings && num(p.settings.total_gain) ? pct(p.settings.total_gain) : '') + '</td></tr></tfoot></table></div>' +
      '<p style="margin:10px 0 0;font-size:12px;color:var(--muted)">Gain is the price against the average cost of the position. The total is the tracked gain of the whole portfolio.</p>';
  }

  // ------------------------------------------------------------------ putting it together
  var drawnFor = null;
  function render() {
    var key = (HS && HS.session ? HS.session.user.id : 'anon') + '|' + (active() ? 1 : 0);
    drawTop();
    if (key === drawnFor) return; drawnFor = key;
    if (D && D.reports) D.reports().then(drawReports, function () { $('dReports').innerHTML = failed(); }); else $('dReports').innerHTML = failed();
    if (!active()) {
      $('dMarkets').innerHTML = '<div class="card">' + lock(false) + '</div>';
      $('dChartCard').innerHTML = '<h2>Stock Chart and Scorecard</h2><p class="sub">A chart of each holding with its moving averages, and the stock\u2019s scorecard beside it.</p>' + lock(true);
      $('dScore').querySelector('h2').textContent = 'Stock Scorecard'; $('dScoreBody').innerHTML = '<div style="margin-top:12px">' + lock(false) + '</div>';
      ['dScreen', 'dCompare', 'dSectors', 'dWatch', 'dModel'].forEach(function (id) { $(id).innerHTML = lock(false); });
      if ($('dHeat')) { $('dHeat').innerHTML = lock(false); if ($('dHeatM')) $('dHeatM').innerHTML = ''; }
      return;
    }
    S.top = null; S.topBy = {}; S.topFailed = false; S.note = null; S.port = null; S.holdings = []; S.bars = {};
    ['dScreen', 'dCompare', 'dSectors', 'dWatch', 'dModel'].forEach(function (id) { $(id).innerHTML = note('Loading&hellip;'); });
    if ($('dHeat')) $('dHeat').innerHTML = note('Loading&hellip;');
    $('dMarkets').innerHTML = ''; $('dChartCard').innerHTML = '<h2>Stock Chart</h2>' + note('Loading&hellip;'); $('dScoreBody').innerHTML = note('Loading&hellip;');
    var mine = key, still = function () { return drawnFor === mine; };
    var notes = D.marketNotes(1).then(function (r) { var list = Array.isArray(r) ? r : (r && r.data) || []; S.note = list[0] || null; }, function () { S.note = null; }).then(function () { if (still()) drawMarkets(); });
    var top = loadTop().then(function () { if (!still()) return; drawScreen(); drawScore(); drawHeat(); if ($('dHeat')) $('dHeat').setAttribute('data-w', $('dHeat').clientWidth || 0); }, function () { if (!still()) return; S.topFailed = true; $('dScreen').innerHTML = failed(); if ($('dHeat')) $('dHeat').innerHTML = failed(); drawScore(); });
    Promise.all([notes, top]).then(function () { if (still()) drawSectors(); });
    D.portfolio().then(function (p) {
      if (!still()) return;
      S.port = p; S.holdings = p.open.filter(function (r) { return (!r.kind || r.kind === 'stock') && TK.test(String(r.ticker || '')); }).sort(function (a, b) { return (+b.weight || 0) - (+a.weight || 0); });
      drawModel(); drawChartCard(); drawCompare();
    }, function () { if (!still()) return; $('dModel').innerHTML = failed(); $('dCompare').innerHTML = failed(); $('dChartCard').innerHTML = '<h2>Stock Chart</h2>' + failed(); $('dScoreBody').innerHTML = ''; });
    top.then(function () { return loadWatch(); }).then(function (rows) { if (still()) drawWatch(rows); }, function () { if (still()) $('dWatch').innerHTML = failed(); });
  }
  // fresher prices arrived for the portfolio while the page was open
  window.addEventListener('hs:prices', function () { if (active() && D) D.portfolio().then(function (p) { S.port = p; drawModel(); }, function () {}); });
  document.addEventListener('hs-auth', function () { render(); });

  showView();
  if (HS && HS.ready && typeof HS.ready.then === 'function') HS.ready.then(render, render); else render();
})();
