/* Honest Screens: a member's watchlists (watchlist.html, in the side menu).
   A member keeps up to 5 lists of up to 50 stocks each. For every stock the page shows the latest price on record, the
   day's move, the change since it was added, and the site's own scores; price levels and other alerts the member set;
   a chart comparing up to four of the stocks; research that covers them; and the member's notes.

   Where things live
     - the lists, their stocks, notes and alert settings   the database (supabase-step35-watchlist.sql); a member sees only their own
     - prices                                               the same saved prices My portfolio uses (paper_prices), today's price in market hours
     - scores (rank, strength, profit, growth, value, momentum)   the weekly scan's Screener list
     - charts                                               the price history already saved for each stock (nothing is fetched from the price service)
   Adding a stock looks it up once (the request its stock page makes). In market hours, prices older than 15 minutes are
   asked for once while the page is open, one stock at a time, the same as on My portfolio.

   Alerts are worked out on this page when it is opened. Nothing is emailed or sent anywhere. */
(function () {
  'use strict';
  var LINES = ['#1554d1', '#d9730d', '#0f8a6a', '#8a4fd3'], MAXSEL = 4, MAXLISTS = 5, MAXITEMS = 50, FRESH = 15, ASKED = 'hs.pp.asked', CUR = 'hs.watch.cur';
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], RANGES = [['1M', 31], ['3M', 92], ['6M', 183], ['1Y', 366]], TICKER = /^[A-Z][A-Z.\-]{0,7}$/;
  var FACTORS = [['rS', 'Strength', 'Financial strength rank, 1 to 10'], ['rP', 'Profit', 'Profitability rank, 1 to 10'], ['rG', 'Growth', 'Growth rank, 1 to 10'], ['rV', 'Value', 'Value rank, 1 to 10'], ['rM', 'Momentum', 'Momentum rank, 1 to 10']];
  var S = { lists: null, cur: null, items: [], px: {}, scr: null, scrDate: '', charts: {}, missing: {}, reps: null, sel: null, slot: {}, range: '6M', edit: '', form: '', sure: false, busy: false, adding: false, err: '', ok: '', saved: '' };
  var body = null, plot = null, autoing = Promise.resolve(), updating = false;

  function A() { return window.HSAuth; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return v !== null && v !== undefined && v !== '' && isFinite(+v); }
  function money(v) { var n = +v; return (n < 0 ? '\u2212' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v, d) { var n = +v; return (n > 0 ? '+' : n < 0 ? '\u2212' : '') + Math.abs(n).toFixed(d == null ? 2 : d) + '%'; }
  function tone(v) { return v > 0 ? 'px-up' : v < 0 ? 'px-dn' : ''; }
  function toned(v, d) { return num(v) ? '<span class="' + tone(+v) + '">' + pct(v, d) + '</span>' : '<span class="wl-mut">&ndash;</span>'; }
  function day(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 && MON[+p[1] - 1] ? MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0] : ''; }
  function back(ymd, days) { return new Date(Date.parse(ymd + 'T12:00:00Z') - days * 86400000).toISOString().slice(0, 10); }
  function nyDate(d) { try { return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); } catch (e) { return d.toISOString().slice(0, 10); } }
  function fail(e) { return e && e.message ? String(e.message).slice(0, 200) : 'That did not go through. Please try again.'; }
  function message(html) { if (body) body.innerHTML = '<p class="tr-msg">' + html + '</p>'; }
  function list() { return (S.lists || []).filter(function (l) { return l.id === S.cur; })[0] || null; }
  function prefs() { var l = list(), p = l && l.prefs && typeof l.prefs === 'object' ? l.prefs : {}; return { day: num(p.day) && +p.day > 0 ? +p.day : null, rank: num(p.rank) && +p.rank > 0 ? +p.rank : null, first: p.first !== false }; }
  function tidy(n) { n = String(n || ''); return n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\s.\-&\/(])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }).replace(/\b(Lp|Llc|Plc|Adr|Nv|Sa|Ag|Se|Ii|Iii|Usa|Us)\b/g, function (m) { return m.toUpperCase(); }) : n; }

  // ------------------------------------------------------------------ reading
  function load() {
    body = document.getElementById('wlBody'); var H = A(), box = document.getElementById('topContent');
    if (!body || S.busy || S.lists || !H || !H.checked || !window.HSData || (box && box.style.display === 'none')) return;
    if (!(H.session && H.account && H.account.is_active && H.client)) {
      message(H.session ? 'Watchlists open once your membership is active. <a href="account.html">My account</a>' : 'Watchlists are for members. <a href="login.html?next=watchlist.html">Sign in to open yours</a>'); return;
    }
    S.busy = true;
    H.client.from('watchlists').select('id,name,note,prefs,created_at').order('created_at', { ascending: true }).then(function (r) {
      S.busy = false;
      if (r.error) { message('Watchlists are not switched on yet. They need one more setup step by the site owner.'); return; }
      S.lists = r.data || []; var saved = ''; try { saved = localStorage.getItem(CUR) || ''; } catch (e) {}
      S.cur = (S.lists.filter(function (l) { return l.id === saved; })[0] || S.lists[0] || {}).id || null;
      open1(); loadScreener(); loadReports();
    }, function () { S.busy = false; message('Your watchlists could not be read just now. Please try again later.'); });
  }
  function open1() {
    var id = S.cur; S.items = []; S.edit = ''; S.sel = null; S.slot = {}; S.err = ''; S.ok = ''; S.sure = false;
    if (!id) { draw(); return Promise.resolve(); }
    try { localStorage.setItem(CUR, id); } catch (e) {}
    draw();
    return A().client.from('watchlist_items').select('ticker,note,above,below,move,added_price,added_at').eq('list_id', id).order('added_at', { ascending: true }).then(function (r) {
      if (S.cur !== id) return;
      S.items = (r.data || []).map(function (x) { return { t: String(x.ticker), note: x.note || '', above: num(x.above) ? +x.above : null, below: num(x.below) ? +x.below : null, move: num(x.move) ? +x.move : null, addP: num(x.added_price) ? +x.added_price : null, at: x.added_at }; });
      draw(); loadCharts();
      return prices().then(function () { if (S.cur === id) { draw(); return auto(id); } });
    }, function () { if (S.cur === id) { S.err = 'This list could not be read just now. Please reload the page.'; draw(); } });
  }
  function tickers() { return S.items.map(function (x) { return x.t; }); }
  function prices() {
    var want = tickers(); if (!want.length) return Promise.resolve();
    return A().client.rpc('paper_prices', { p_tickers: want }).then(function (r) { (r.data || []).forEach(function (x) {
      var live = num(x.live); S.px[x.ticker] = { name: x.name, price: live ? +x.live : (num(x.price) ? +x.price : null), close: num(x.price) ? +x.price : null, live: live, date: live ? 'today' : x.price_date, at: live && x.live_at ? Date.parse(x.live_at) || 0 : 0 }; }); }, function () {});
  }
  // In market hours a price more than FRESH minutes old is asked for once (the stock page's "quote" request), one stock
  // at a time, and not again within FRESH minutes, here, on My portfolio or on the stock's own page.
  function askedAt() { try { var v = JSON.parse(localStorage.getItem(ASKED) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } }
  function auto(id) { autoing = autoing.then(function () { return auto1(id); }, function () { return auto1(id); }); return autoing; }
  function auto1(id) {
    var D = window.HSData; if (S.cur !== id || updating || !D || !D.quote || !D.marketOpen || !D.marketOpen(new Date())) return false;
    var now = Date.now(), span = FRESH * 60000, old = askedAt();
    var want = tickers().filter(function (t) { var x = S.px[t]; return !!x && !(x.at > 0 && now - x.at < span) && !(+old[t] > 0 && now - old[t] < span && now >= old[t]); }).slice(0, 40);
    if (!want.length) return false;
    var kept = {}; Object.keys(old).forEach(function (t) { if (+old[t] > 0 && now - old[t] < span && now >= old[t]) kept[t] = +old[t]; }); want.forEach(function (t) { kept[t] = now; });
    try { localStorage.setItem(ASKED, JSON.stringify(kept)); } catch (e) {}
    updating = true; redraw();
    var done = function () { updating = false; if (S.cur === id) redraw(); return true; };
    return want.reduce(function (q, t) { return q.then(function () { return S.cur === id ? D.quote(t).then(function () {}, function () {}) : null; }); }, Promise.resolve())
      .then(function () { return S.cur === id ? prices() : null; }).then(done, done);
  }
  // the saved price history of each stock, 20 at a time: for the comparison chart and the day's move
  function keepChart(t, bars, d) {
    var rows = (Array.isArray(bars) ? bars : []).filter(function (b) { return Array.isArray(b) && +b[4] > 0; }).map(function (b) { return [String(b[0]).slice(0, 10), +b[4]]; }).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
    if (rows.length < 2) { S.missing[t] = 1; return; }
    delete S.missing[t]; S.charts[t] = { rows: rows, day: d && num(d.pct) ? +d.pct : (rows[rows.length - 1][1] / rows[rows.length - 2][1] - 1) * 100 };
  }
  function loadCharts() {
    var D = window.HSData, id = S.cur, want = tickers().filter(function (t) { return !S.charts[t] && !S.missing[t]; }); if (!D || !D.recentCharts || !want.length) return;
    var parts = []; for (var i = 0; i < want.length; i += 20) parts.push(want.slice(i, i + 20));
    parts.reduce(function (q, part) { return q.then(function () { return D.recentCharts(part).then(function (j) {
      (j && j.list || []).forEach(function (g) { keepChart(String(g.t), g.b, g.day); }); (j && j.missing || []).forEach(function (t) { S.missing[t] = 1; }); if (S.cur === id) redraw(); }, function () {}); }); }, Promise.resolve());
  }
  function loadScreener() {
    var D = window.HSData; if (!D || !D.screener) return;
    D.screener().then(function (res) {
      var d = res && res.data, c = d && d.cols, m = {}; if (!c) { S.scr = {}; redraw(); return; }
      var ix = {}; ['t', 'n', 'p', 'ov', 's', 'd1', 'm3', 'rS', 'rP', 'rG', 'rV', 'rM'].forEach(function (k) { ix[k] = c.indexOf(k); });
      if (ix.t >= 0) d.rows.forEach(function (a) { var o = {}; Object.keys(ix).forEach(function (k) { if (ix[k] >= 0) o[k] = a[ix[k]]; }); if (o.t) m[o.t] = o; });
      S.scr = m; S.scrDate = String(d.priceDate || '').slice(0, 10); redraw();
    }, function () { S.scr = {}; redraw(); });
  }
  function loadReports() { var D = window.HSData; if (!D || !D.reports) return; D.reports().then(function (r) { S.reps = r || []; redraw(); }, function () { S.reps = []; redraw(); }); }

  // ------------------------------------------------------------------ figures for one stock
  function fig(it) {
    var x = S.px[it.t] || {}, sc = (S.scr && S.scr[it.t]) || {}, ch = S.charts[it.t], price = x.price > 0 ? +x.price : (num(sc.p) && +sc.p > 0 ? +sc.p : null), dayPct = null, live = !!x.live;
    if (live && x.close > 0) { var lastBar = ch ? ch.rows[ch.rows.length - 1] : null; dayPct = (price / (lastBar && lastBar[0] < nyDate(new Date()) ? lastBar[1] : x.close) - 1) * 100; }
    else if (ch) dayPct = ch.day; else if (num(sc.d1)) dayPct = +sc.d1;
    return { t: it.t, name: tidy(x.name || sc.n || ''), price: price, live: live, date: x.date || '', day: dayPct, since: price > 0 && it.addP > 0 ? (price / it.addP - 1) * 100 : null,
      rank: num(sc.ov) ? +sc.ov : null, score: num(sc.s) ? +sc.s : null, m3: num(sc.m3) ? +sc.m3 : null, sc: sc };
  }
  // the alerts that have been reached for one stock, in words
  function hits(it, f) {
    var P = prefs(), out = [], mv = it.move !== null ? it.move : P.day;
    if (f.price > 0 && it.above !== null && f.price >= it.above) out.push('At or above your ' + money(it.above) + ' level, now ' + money(f.price));
    if (f.price > 0 && it.below !== null && f.price <= it.below) out.push('At or below your ' + money(it.below) + ' level, now ' + money(f.price));
    if (mv !== null && num(f.day) && Math.abs(f.day) >= mv) out.push('Moved ' + pct(f.day) + (f.live ? ' today' : ' at the last close') + ', past your ' + mv + '% mark');
    if (P.rank !== null && f.rank !== null && f.rank < P.rank) out.push('Rank ' + Math.round(f.rank) + ' of 100, below your mark of ' + P.rank);
    return out;
  }
  function setText(it) { var a = []; if (it.above !== null) a.push('Above ' + money(it.above)); if (it.below !== null) a.push('Below ' + money(it.below)); if (it.move !== null) a.push('Day move ' + it.move + '%'); return a; }

  // ------------------------------------------------------------------ the comparison chart
  function selected() {
    var have = tickers().filter(function (t) { return S.charts[t]; });
    if (S.sel === null) { if (!have.length) return []; S.sel = have.slice(0, 3); } else S.sel = S.sel.filter(function (t) { return have.indexOf(t) >= 0; });   // the first three, once any history has arrived
    // a colour belongs to a stock for as long as it is ticked; a newly ticked stock takes the first colour not in use
    Object.keys(S.slot).forEach(function (t) { if (S.sel.indexOf(t) < 0) delete S.slot[t]; });
    S.sel.forEach(function (t) { if (S.slot[t] === undefined) { var used = Object.keys(S.slot).map(function (k) { return S.slot[k]; }); for (var i = 0; i < MAXSEL; i++) if (used.indexOf(i) < 0) { S.slot[t] = i; break; } } });
    return S.sel;
  }
  function series() {
    var sel = selected(); if (!sel.length) return null;
    var r = RANGES.filter(function (x) { return x[0] === S.range; })[0] || RANGES[2], end = sel.reduce(function (a, t) { var rows = S.charts[t].rows, d = rows[rows.length - 1][0]; return d > a ? d : a; }, ''), from = back(end, r[1]);
    var dates = {}, lines = sel.map(function (t) { var rows = S.charts[t].rows.filter(function (b) { return b[0] >= from; }), base = rows.length ? rows[0][1] : 0, by = {};
      rows.forEach(function (b) { by[b[0]] = (b[1] / base - 1) * 100; dates[b[0]] = 1; }); return { t: t, c: LINES[S.slot[t]], by: by, last: rows.length ? (rows[rows.length - 1][1] / base - 1) * 100 : null }; });
    var ds = Object.keys(dates).sort(); return ds.length >= 2 ? { dates: ds, lines: lines } : null;
  }
  // on a phone the chart is drawn to a narrower frame, so its labels stay readable when it is scaled to the screen
  function frame(wide) { var small = false; try { small = window.matchMedia('(max-width:600px)').matches; } catch (e) {} return small ? 420 : wide; }
  function compareSvg(P) {
    var W = frame(900), H = 290, L = 48, R = W < 500 ? 96 : 70, T = 14, B = 26, lo = 0, hi = 0, n = P.dates.length;
    P.lines.forEach(function (l) { P.dates.forEach(function (d) { var v = l.by[d]; if (v === undefined) return; if (v < lo) lo = v; if (v > hi) hi = v; }); });
    if (!(hi > lo)) { hi = 1; lo = -1; } var pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    var X = function (i) { return L + i / (n - 1) * (W - L - R); }, Y = function (v) { return T + (1 - (v - lo) / (hi - lo)) * (H - T - B); }, g = '';
    for (var k = 0; k <= 4; k++) { var v = lo + (hi - lo) * k / 4, y = Y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="#e3e8f1"/><text x="' + (L - 7) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#4a5777">' + (v > 0.5 ? '+' : v < -0.5 ? '\u2212' : '') + Math.abs(v).toFixed(0) + '%</text>'; }
    g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(0).toFixed(1) + '" y2="' + Y(0).toFixed(1) + '" stroke="#9aa6bd"/>';
    [0, Math.floor((n - 1) / 2), n - 1].forEach(function (i) { g += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '" font-size="11" fill="#4a5777">' + day(P.dates[i]) + '</text>'; });
    // each line is named at its end; names that would sit on top of one another are spread out
    var ends = P.lines.filter(function (l) { return l.last !== null; }).map(function (l) { return { l: l, y: Y(l.last) }; }).sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    var over = ends.length ? ends[ends.length - 1].y - (H - B) : 0; if (over > 0) ends.forEach(function (e) { e.y -= over; });
    var paths = P.lines.map(function (l) { var d = '', pen = false; P.dates.forEach(function (dt, i) { var v = l.by[dt]; if (v === undefined) return; d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1) + ' '; pen = true; });
      return '<path d="' + d + '" fill="none" stroke="' + l.c + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'; }).join('');
    var labels = ends.map(function (e) { return '<circle cx="' + X(n - 1).toFixed(1) + '" cy="' + Y(e.l.last).toFixed(1) + '" r="4" fill="#fff" stroke="' + e.l.c + '" stroke-width="2"/><text x="' + (W - R + 8) + '" y="' + (e.y + 4).toFixed(1) + '" font-size="11.5" font-weight="700" fill="#111a2e">' + esc(e.l.t) + ' ' + pct(e.l.last, Math.abs(e.l.last) < 10 ? 1 : 0) + '</text>'; }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Line chart comparing the price change of ' + esc(P.lines.map(function (l) { return l.t; }).join(', ')) + ' from ' + day(P.dates[0]) + ' to ' + day(P.dates[n - 1]) + '" data-wl="cmp">' + g + paths + labels +
      '<line data-cross x1="0" x2="0" y1="' + T + '" y2="' + (H - B) + '" stroke="#111a2e" stroke-dasharray="3 3" opacity="0"/></svg><div class="px-tip" hidden></div>';
  }

  // ------------------------------------------------------------------ the page
  function card(title, sub, inner, right) { return '<div class="px-card"><div class="px-head"><h3>' + title + '</h3>' + (right || '') + '</div>' + (sub ? '<p class="px-sub">' + sub + '</p>' : '') + inner + '</div>'; }
  function meter(v) { return v === null || v === undefined || !num(v) ? '<span class="wl-mut">&ndash;</span>' : '<span class="wl-meter" title="' + Math.round(+v) + ' of 10"><b>' + Math.round(+v) + '</b><i><u style="width:' + Math.max(0, Math.min(100, +v * 10)) + '%"></u></i></span>'; }
  // The sections under the list's controls become panes the reader can put in their own order ("Arrange", panes.js).
  // They are set two to a row and kept small, so that most of the page fits on one screen.
  function panes() {
    var box = document.createElement('div'), first = null, n = 0, two = body.querySelector('.px-two');
    var cards = [].slice.call(body.children).concat(two ? [].slice.call(two.children) : []);
    box.id = 'wlPanes'; box.className = 'wl-panes'; box.setAttribute('data-panes-key', 'hs.panes.watchlist'); box.setAttribute('data-panes-host', '#wlArrange');
    function byTitle(t) { return cards.filter(function (c) { var h3 = c.classList && c.classList.contains('px-card') ? c.querySelector('.px-head h3') : null; return h3 && h3.textContent === t; })[0]; }
    function add(key, title, full, els) { els = els.filter(Boolean); if (!els.length) return; if (!first) { first = els[0]; first.parentNode.insertBefore(box, first); }
      var p = document.createElement('div'); p.className = 'wl-pane' + (full ? ' full' : ''); p.setAttribute('data-pane', key); p.setAttribute('data-pane-title', title); els.forEach(function (e) { p.appendChild(e); }); box.appendChild(p); n++; }
    var head = body.querySelector('.pp-h');
    add('alerts', 'Alerts reached', true, [byTitle('Alerts reached')]);
    add('list', 'The watchlist', true, head ? [head, head.nextElementSibling] : []);
    add('chart', 'Chart comparison', false, [byTitle('Chart comparison')]);
    add('research', 'Recent research', false, [byTitle('Recent research')]);
    add('prefs', 'Alert preferences', false, [byTitle('Alert preferences')]);
    add('notes', 'Notes', false, [byTitle('Notes')]);
    if (two && !two.children.length && two.parentNode) two.parentNode.removeChild(two);
    var host = document.getElementById('wlArrange'); if (host) host.style.display = n > 1 ? '' : 'none';
    if (n && window.HSPanes) try { window.HSPanes.mount(box); } catch (e) {}
  }
  function draw() {
    if (!body || !S.lists) return;
    var L = list(), h = '', asOf = document.getElementById('wlAsOf');
    // the lists
    h += '<div class="pp-bar">' + (S.lists.length ? '<label class="px-pick">List <select id="wlPick" aria-label="Which watchlist">' + S.lists.map(function (l) { return '<option value="' + esc(l.id) + '"' + (l.id === S.cur ? ' selected' : '') + '>' + esc(l.name) + '</option>'; }).join('') + '</select></label>' : '') +
      (S.lists.length < MAXLISTS ? '<button type="button" class="pp-btn" id="wlNew">New list</button>' : '') + (L ? '<button type="button" class="pp-btn" id="wlRen">Rename</button><button type="button" class="pp-btn warn' + (S.sure ? ' sure' : '') + '" id="wlDel">' + (S.sure ? 'Click again to delete this list' : 'Delete this list') + '</button>' : '') +
      (updating ? '<span class="wl-mut" role="status">Updating prices&hellip;</span>' : '') + '</div>';
    if (S.form === 'new' || S.form === 'ren') h += '<div class="pp-form"><h3>' + (S.form === 'new' ? 'New watchlist' : 'Rename this list') + '</h3><div class="pp-row"><label>Name<input type="text" id="wlName" maxlength="40" autocomplete="off" value="' + (S.form === 'ren' && L ? esc(L.name) : '') + '" placeholder="For example, Chip makers"></label><button type="button" class="pp-btn go" id="wlSaveName">' + (S.form === 'new' ? 'Create list' : 'Save name') + '</button><button type="button" class="pp-btn" id="wlCancel">Cancel</button></div></div>';
    // adding a stock
    h += '<div class="pp-form"><h3>Add a stock</h3><div class="pp-row"><label>Ticker<input type="text" id="wlT" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="AAPL" style="text-transform:uppercase;width:130px"></label>' +
      '<button type="button" class="pp-btn go" id="wlAdd"' + (S.adding ? ' disabled' : '') + '>' + (S.adding ? 'Adding\u2026' : 'Add to watchlist') + '</button></div>' +
      '<p class="pp-quote" role="status">' + (S.err ? '<span class="pp-err">' + esc(S.err) + '</span>' : S.ok ? '<span class="pp-okmsg">' + esc(S.ok) + '</span>' : (L ? S.items.length + ' of ' + MAXITEMS + ' stocks on this list.' : 'Your first stock starts a list called My watchlist.')) + '</p></div>';

    var figs = S.items.map(function (it) { var f = fig(it); f.it = it; f.hits = hits(it, f); return f; }), P = prefs();
    if (asOf) { var live = figs.some(function (f) { return f.live; }), d0 = figs.map(function (f) { return f.live ? '' : f.date; }).filter(Boolean)[0]; asOf.style.display = figs.length && (live || d0) ? '' : 'none'; asOf.innerHTML = live ? 'Prices from <b>today&rsquo;s market</b>' : 'Prices as of <b>' + esc(d0 || '') + '</b>'; }

    if (L && !S.items.length) h += '<p class="tr-msg">This list is empty. Add a ticker above, or press &ldquo;+ Watchlist&rdquo; on any stock page.</p>';
    if (S.items.length) {
      // alerts that have been reached
      var reached = figs.filter(function (f) { return f.hits.length; });
      if (reached.length) h += '<div class="px-card wl-alerts" role="status"><div class="px-head"><h3>Alerts reached</h3><span class="wl-mut">' + reached.length + (reached.length === 1 ? ' stock' : ' stocks') + '</span></div><ul>' +
        reached.map(function (f) { return f.hits.map(function (t) { return '<li><a href="stock.html#' + encodeURIComponent(f.t) + '">' + esc(f.t) + '</a><span>' + esc(t) + '</span></li>'; }).join(''); }).join('') + '</ul></div>';

      // the table
      var order = figs.slice(); if (P.first) order.sort(function (a, b) { return (b.hits.length ? 1 : 0) - (a.hits.length ? 1 : 0); });
      h += '<div class="pp-h"><h3>' + esc(L.name) + '</h3><span>' + (S.scrDate ? 'Scores from the scan of ' + esc(day(S.scrDate)) + '. ' : '') + 'Ranks run from 1 to 10; 10 is best.</span></div>' +
        '<div class="tcard wl-scroll"><table class="hs-t wl-t"><thead><tr><th>Stock</th><th class="num">Price</th><th class="num">1 day</th><th class="num">3 months</th><th class="num" title="Change in price since you added the stock">Since added</th><th class="num" title="Overall rank, 1 to 100; 100 is best">Rank</th>' +
        FACTORS.map(function (c) { return '<th class="num" title="' + c[2] + '">' + c[1] + '</th>'; }).join('') + '<th>Alerts</th><th aria-label="Change"></th></tr></thead><tbody>' +
        order.map(function (f) {
          var it = f.it, set = setText(it), ed = S.edit === f.t;
          var row = '<tr' + (f.hits.length ? ' class="wl-hit"' : '') + '><td class="inv"><a href="stock.html#' + encodeURIComponent(f.t) + '">' + esc(f.t) + '</a>' + (f.name ? '<small>' + esc(f.name) + '</small>' : '') + (it.note ? '<small class="wl-note" title="' + esc(it.note) + '">' + esc(it.note) + '</small>' : '') + '</td>' +
            '<td class="num">' + (f.price > 0 ? money(f.price) + (f.live ? '<small class="wl-live">today</small>' : '') : '<span class="wl-mut">&ndash;</span>') + '</td><td class="num">' + toned(f.day) + '</td><td class="num">' + toned(f.m3, 1) + '</td><td class="num">' + toned(f.since, 1) + '</td>' +
            '<td class="num">' + (f.rank === null ? '<span class="wl-mut">&ndash;</span>' : Math.round(f.rank)) + '</td>' + FACTORS.map(function (c) { return '<td class="num">' + meter(f.sc[c[0]]) + '</td>'; }).join('') +
            '<td class="wl-al">' + (f.hits.length ? '<span class="wl-pill">Reached</span>' : '') + (set.length ? '<small>' + esc(set.join(' \u00b7 ')) + '</small>' : (f.hits.length ? '' : '<span class="wl-mut">None set</span>')) + '</td>' +
            '<td class="num"><button type="button" class="pp-btn sm" data-edit="' + esc(f.t) + '" aria-expanded="' + (ed ? 'true' : 'false') + '">' + (ed ? 'Close' : 'Edit') + '</button></td></tr>';
          if (ed) row += '<tr class="wl-ed"><td colspan="' + (8 + FACTORS.length) + '"><div class="pp-row"><label>Alert at or above ($)<input type="text" inputmode="decimal" id="wlAbove" value="' + (it.above === null ? '' : it.above) + '" placeholder="None"></label><label>Alert at or below ($)<input type="text" inputmode="decimal" id="wlBelow" value="' + (it.below === null ? '' : it.below) + '" placeholder="None"></label>' +
            '<label>Day move of (%)<input type="text" inputmode="decimal" id="wlMove" value="' + (it.move === null ? '' : it.move) + '" placeholder="' + (P.day !== null ? 'List setting, ' + P.day : 'None') + '"></label><label class="wl-grow">Note<input type="text" id="wlNote" maxlength="300" value="' + esc(it.note) + '" placeholder="Why it is on the list"></label>' +
            '<button type="button" class="pp-btn go" id="wlSaveRow">Save</button><button type="button" class="pp-btn warn" id="wlRemove">Remove from list</button></div>' + (S.saved === 'row:' + f.t ? '<p class="pp-quote"><span class="pp-err">' + esc(S.rowErr || '') + '</span></p>' : '') + '</td></tr>';
          return row;
        }).join('') + '</tbody></table></div>' +
        (function () { var none = tickers().filter(function (t) { return S.missing[t]; }); return none.length ? '<p class="px-note wl-under">No price history is saved yet for ' + esc(none.slice(0, 8).join(', ')) + (none.length > 8 ? ' and ' + (none.length - 8) + ' more' : '') + ', so ' + (none.length === 1 ? 'it' : 'they') + ' cannot be charted here. Opening a stock\u2019s page once saves its history.</p>' : ''; })();

      // the comparison chart
      var have = tickers().filter(function (t) { return S.charts[t]; }), Pl = series(), sel = S.sel || []; plot = Pl;
      var chips = '<div class="wl-chips" role="group" aria-label="Stocks to compare">' + have.map(function (t) { var on = sel.indexOf(t) >= 0, full = !on && sel.length >= MAXSEL; return '<button type="button" data-cmp="' + esc(t) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' + (on ? ' class="on"' : '') + (full ? ' disabled title="Up to ' + MAXSEL + ' at a time"' : '') + '>' + (on ? '<i style="background:' + LINES[S.slot[t]] + '"></i>' : '') + esc(t) + '</button>'; }).join('') + '</div>';
      h += card('Chart comparison', 'Price change of up to ' + MAXSEL + ' stocks over the same stretch, each measured from its first day in view.',
        (have.length ? chips : '') + (Pl ? '<div class="px-plot">' + compareSvg(Pl) + '</div>' : '<p class="px-note">' + (have.length ? 'Tick a stock above to draw it.' : tickers().some(function (t) { return !S.missing[t]; }) ? 'Reading price history\u2026' : 'No price history is saved for these stocks yet.') + '</p>'),
        '<div class="px-rng" role="group" aria-label="Time frame">' + RANGES.map(function (r) { return '<button type="button" data-wr="' + r[0] + '"' + (r[0] === S.range ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + r[0] + '</button>'; }).join('') + '</div>');
    }

    if (L) {
      // research that covers the list, and the list's alert settings
      var mine = tickers(), reps = S.reps || [], match = reps.filter(function (r) { return mine.indexOf(String(r.ticker || '')) >= 0; }).slice(0, 6), show = match.length ? match : reps.slice(0, 5);
      var research = card('Recent research', match.length ? 'Reports on stocks in this list.' : 'No report covers a stock on this list yet. These are the newest reports.',
        S.reps === null ? '<p class="px-note">Reading the reports\u2026</p>' : show.length ? '<ul class="wl-reps">' + show.map(function (r) { return '<li><a href="report.html#' + encodeURIComponent(r.slug) + '">' + esc(r.title || r.slug) + '</a><span>' + (r.ticker ? esc(r.ticker) + ' \u00b7 ' : '') + esc(day(r.report_date)) + '</span></li>'; }).join('') + '</ul><p class="px-note"><a href="research.html">All research</a></p>' : '<p class="px-note">No reports are published yet.</p>');
      var alerts = card('Alert preferences', 'These apply to every stock on this list. Price levels are set for each stock with its Edit button.',
        '<div class="wl-prefs"><label>Flag a day move of (%)<input type="text" inputmode="decimal" id="wlPDay" value="' + (P.day === null ? '' : P.day) + '" placeholder="Off"></label><label>Flag a rank below (1 to 100)<input type="text" inputmode="numeric" id="wlPRank" value="' + (P.rank === null ? '' : P.rank) + '" placeholder="Off"></label>' +
        '<label class="wl-check"><input type="checkbox" id="wlPFirst"' + (P.first ? ' checked' : '') + '> Put stocks with a reached alert first</label></div>' +
        '<p class="pp-quote"><button type="button" class="pp-btn go sm" id="wlSavePrefs">Save preferences</button> ' + (S.saved === 'prefs' ? '<span class="pp-okmsg" role="status">Saved.</span>' : S.saved === 'prefs!' ? '<span class="pp-err" role="status">' + esc(S.rowErr || 'Not saved.') + '</span>' : '') + '</p>' +
        '<p class="px-note">Alerts are checked when you open this page and are shown here. Nothing is emailed or sent.</p>');
      h += '<div class="px-two">' + research + alerts + '</div>';
      // notes
      h += card('Notes', 'Your own notes on this list. Only you can see them.',
        '<textarea id="wlNotes" class="wl-notes" maxlength="4000" rows="5" placeholder="What you are watching for, levels that matter, dates to remember">' + esc(L.note || '') + '</textarea>' +
        '<p class="pp-quote"><button type="button" class="pp-btn go sm" id="wlSaveNotes">Save notes</button> ' + (S.saved === 'notes' ? '<span class="pp-okmsg" role="status">Saved.</span>' : S.saved === 'notes!' ? '<span class="pp-err" role="status">' + esc(S.rowErr || 'Not saved.') + '</span>' : '') + '</p>');
    }
    h += '<p class="tr-foot">A watchlist is a list for your own research. It is not a recommendation, and nothing on this page is investment advice. Prices can be late.</p>';
    body.innerHTML = h;
    panes();
  }
  // drawing again while someone is typing: what they typed, and where the cursor was, are put back
  function redraw() {
    if (!body) return; var a = document.activeElement, fid = a && body.contains(a) && a.id ? a.id : '', s0 = null, s1 = null, vals = {};
    try { if (fid && a.setSelectionRange) { s0 = a.selectionStart; s1 = a.selectionEnd; } } catch (e) {}
    Array.prototype.forEach.call(body.querySelectorAll('input[id],textarea[id]'), function (e) { vals[e.id] = e.type === 'checkbox' ? e.checked : e.value; });
    draw();
    Object.keys(vals).forEach(function (k) { var e = document.getElementById(k); if (!e) return; if (e.type === 'checkbox') e.checked = vals[k]; else if (e.value !== vals[k]) e.value = vals[k]; });
    if (fid) { var b = document.getElementById(fid); if (b) { b.focus(); try { if (s0 !== null) b.setSelectionRange(s0, s1); } catch (e) {} } }
  }

  // ------------------------------------------------------------------ changes
  function val(id) { var e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; }
  function amount(s, lo, hi) { if (s === '') return null; var n = +String(s).replace(/[$,%\s]/g, ''); return isFinite(n) && n >= lo && n <= hi ? n : NaN; }
  function newList(name) {
    return A().client.from('watchlists').insert({ name: name }).select('id,name,note,prefs,created_at').then(function (r) { if (r.error) throw r.error; var row = (r.data || [])[0]; if (!row) throw new Error('The list was not saved.'); S.lists.push(row); return row; });
  }
  function add() {
    var t = val('wlT').toUpperCase(), D = window.HSData; S.err = ''; S.ok = '';
    if (S.adding) return;
    if (!TICKER.test(t)) { S.err = 'Type a ticker, such as AAPL.'; draw(); return; }
    if (tickers().indexOf(t) >= 0) { S.err = t + ' is already on this list.'; draw(); return; }
    if (S.items.length >= MAXITEMS) { S.err = 'A list holds up to ' + MAXITEMS + ' stocks. Remove one to make room, or start another list.'; draw(); return; }
    if (!D || !D.lookup) { S.err = 'Prices are not available just now.'; draw(); return; }
    S.adding = true; redraw();
    D.lookup(t).then(function (d) {
      var price = d && d.price > 0 ? +d.price : null;
      return (S.cur ? Promise.resolve(list()) : newList('My watchlist').then(function (row) { S.cur = row.id; try { localStorage.setItem(CUR, row.id); } catch (e) {} return row; })).then(function (L) {
        return A().client.from('watchlist_items').insert({ list_id: L.id, ticker: t, added_price: price }).then(function (r) {
          if (r.error) throw r.error;
          S.items.push({ t: t, note: '', above: null, below: null, move: null, addP: price, at: new Date().toISOString() });
          if (price) S.px[t] = { name: d.name, price: price, close: price, live: / ET$/.test(d.priceDate || ''), date: d.priceDate, at: 0 };
          keepChart(t, d.bars, d.day);
          S.adding = false; S.ok = t + ' was added' + (price ? ' at ' + money(price) : '') + '.'; draw(); var el = document.getElementById('wlT'); if (el) { el.value = ''; el.focus(); }
        });
      });
    }).then(null, function (e) { S.adding = false; S.err = e && e.code === 'none' ? t + ' is not in the SEC list of US-listed companies.' : e && e.code ? 'The price for ' + t + ' could not be read just now.' : fail(e); redraw(); });
  }
  function saveRow() {
    var t = S.edit, it = S.items.filter(function (x) { return x.t === t; })[0]; if (!it) return;
    var above = amount(val('wlAbove'), 0.01, 1e7), below = amount(val('wlBelow'), 0.01, 1e7), move = amount(val('wlMove'), 0.1, 100), note = val('wlNote').slice(0, 300), bad = '';
    if (above !== above || below !== below) bad = 'A price level must be a number above zero.'; else if (move !== move) bad = 'A day move must be between 0.1 and 100.'; else if (above !== null && below !== null && below >= above) bad = 'The lower level must be under the upper level.';
    if (bad) { S.saved = 'row:' + t; S.rowErr = bad; redraw(); return; }
    A().client.from('watchlist_items').update({ above: above, below: below, move: move, note: note }).eq('list_id', S.cur).eq('ticker', t).then(function (r) {
      if (r.error) { S.saved = 'row:' + t; S.rowErr = fail(r.error); redraw(); return; }
      it.above = above; it.below = below; it.move = move; it.note = note; S.edit = ''; S.saved = ''; S.rowErr = ''; draw();
    }, function (e) { S.saved = 'row:' + t; S.rowErr = fail(e); redraw(); });
  }
  function remove() {
    var t = S.edit; if (!t) return;
    A().client.from('watchlist_items').delete().eq('list_id', S.cur).eq('ticker', t).then(function (r) {
      if (r.error) { S.saved = 'row:' + t; S.rowErr = fail(r.error); redraw(); return; }
      S.items = S.items.filter(function (x) { return x.t !== t; }); S.edit = ''; S.ok = t + ' was removed.'; S.err = ''; draw();
    }, function (e) { S.saved = 'row:' + t; S.rowErr = fail(e); redraw(); });
  }
  function saveList(patch, tag) {
    var L = list(); if (!L) return;
    A().client.from('watchlists').update(patch).eq('id', L.id).then(function (r) {
      if (r.error) { S.saved = tag + '!'; S.rowErr = fail(r.error); redraw(); return; }
      Object.keys(patch).forEach(function (k) { L[k] = patch[k]; }); S.saved = tag; S.rowErr = ''; if (tag === 'name') { S.form = ''; S.saved = ''; } draw();
    }, function (e) { S.saved = tag + '!'; S.rowErr = fail(e); redraw(); });
  }

  // ------------------------------------------------------------------ clicks, keys and the chart's hover
  function tip(e) {
    var svg = e.target.closest ? e.target.closest('svg[data-wl="cmp"]') : null; if (!svg || !plot) return hideTip();
    var r = svg.getBoundingClientRect(), W = (svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width) || 900, L = 48, R = W < 500 ? 96 : 70, n = plot.dates.length, x = (e.clientX - r.left) / r.width * W, i = Math.max(0, Math.min(n - 1, Math.round((x - L) / (W - L - R) * (n - 1)))), d = plot.dates[i], cx = L + i / (n - 1) * (W - L - R);
    var line = svg.querySelector('[data-cross]'), box = svg.parentNode.querySelector('.px-tip'); if (line) { line.setAttribute('x1', cx); line.setAttribute('x2', cx); line.setAttribute('opacity', '.55'); }
    if (box) { box.hidden = false; box.innerHTML = '<b>' + day(d) + '</b>' + plot.lines.map(function (l) { return '<br><i style="background:' + l.c + '"></i>' + esc(l.t) + ' ' + (l.by[d] === undefined ? '\u2013' : pct(l.by[d], 1)); }).join('');
      box.style.left = Math.max(10, Math.min(90, cx / W * 100)) + '%'; box.style.top = '30%'; }
  }
  function hideTip() { if (!body) return; var l = body.querySelector('svg[data-wl] [data-cross]'), b = body.querySelector('.px-plot .px-tip'); if (l) l.setAttribute('opacity', '0'); if (b) b.hidden = true; }
  function wire() {
    var el = document.getElementById('wlBody'); if (!el || el.__wl) return; el.__wl = true;
    el.addEventListener('click', function (e) {
      var c = function (sel) { return e.target.closest ? e.target.closest(sel) : null; }, b;
      if (!c('#wlDel') && S.sure) { S.sure = false; var dl = document.getElementById('wlDel'); if (dl) { dl.classList.remove('sure'); dl.textContent = 'Delete this list'; } }
      if (c('#wlNew')) { S.form = S.form === 'new' ? '' : 'new'; redraw(); var n1 = document.getElementById('wlName'); if (n1) { n1.value = ''; n1.focus(); } return; }
      if (c('#wlRen')) { S.form = S.form === 'ren' ? '' : 'ren'; draw(); var n2 = document.getElementById('wlName'); if (n2) n2.focus(); return; }
      if (c('#wlCancel')) { S.form = ''; redraw(); return; }
      if (c('#wlSaveName')) { var name = val('wlName').slice(0, 40); if (!name) { S.err = 'Give the list a name.'; S.ok = ''; redraw(); return; }
        if (S.form === 'ren') { saveList({ name: name }, 'name'); return; }
        newList(name).then(function (row) { S.cur = row.id; S.form = ''; return open1(); }, function (er) { S.err = fail(er); S.ok = ''; redraw(); }); return; }
      if (c('#wlDel')) { if (!S.sure) { S.sure = true; redraw(); return; } var id = S.cur; S.sure = false;
        A().client.from('watchlists').delete().eq('id', id).then(function (r) { if (r.error) { S.err = fail(r.error); redraw(); return; }
          S.lists = S.lists.filter(function (l) { return l.id !== id; }); S.cur = (S.lists[0] || {}).id || null; if (!S.cur) { try { localStorage.removeItem(CUR); } catch (er) {} } open1(); }, function (er) { S.err = fail(er); redraw(); }); return; }
      if (c('#wlAdd')) { add(); return; }
      if ((b = c('button[data-edit]'))) { var t = b.getAttribute('data-edit'); S.edit = S.edit === t ? '' : t; S.saved = ''; S.rowErr = ''; draw(); var f = document.getElementById('wlAbove'); if (f) f.focus(); return; }
      if (c('#wlSaveRow')) { saveRow(); return; }
      if (c('#wlRemove')) { remove(); return; }
      if ((b = c('button[data-cmp]'))) { if (!S.sel) S.sel = []; var k = b.getAttribute('data-cmp'), at = S.sel.indexOf(k); if (at >= 0) S.sel.splice(at, 1); else if (S.sel.length < MAXSEL) S.sel.push(k); redraw(); var again = body.querySelector('button[data-cmp="' + k + '"]'); if (again) again.focus(); return; }
      if ((b = c('button[data-wr]'))) { S.range = b.getAttribute('data-wr'); redraw(); return; }
      if (c('#wlSavePrefs')) { var dm = amount(val('wlPDay'), 0.1, 100), rk = amount(val('wlPRank'), 1, 100), first = !!(document.getElementById('wlPFirst') || {}).checked;
        if (dm !== dm || rk !== rk) { S.saved = 'prefs!'; S.rowErr = 'A day move must be between 0.1 and 100, and a rank between 1 and 100.'; redraw(); return; }
        saveList({ prefs: { day: dm, rank: rk === null ? null : Math.round(rk), first: first } }, 'prefs'); return; }
      if (c('#wlSaveNotes')) { saveList({ note: (document.getElementById('wlNotes') || {}).value || '' }, 'notes'); return; }
    });
    el.addEventListener('change', function (e) { if (e.target && e.target.id === 'wlPick') { S.cur = e.target.value; S.form = ''; open1().then(function () { var s = document.getElementById('wlPick'); if (s) s.focus(); }); } });
    el.addEventListener('keydown', function (e) { if (e.key !== 'Enter' || !e.target) return; var id = e.target.id, go = id === 'wlT' ? 'wlAdd' : id === 'wlName' ? 'wlSaveName' : /^wl(Above|Below|Move|Note)$/.test(id) ? 'wlSaveRow' : /^wlP(Day|Rank)$/.test(id) ? 'wlSavePrefs' : ''; if (go) { e.preventDefault(); var b = document.getElementById(go); if (b) b.click(); } });
    el.addEventListener('input', function (e) { if (e.target && (e.target.id === 'wlNotes' || /^wlP/.test(e.target.id)) && S.saved) { S.saved = ''; var s = e.target.closest('.px-card'); s = s && s.querySelector('.pp-okmsg'); if (s) s.textContent = ''; } });
    el.addEventListener('pointermove', tip); el.addEventListener('pointerleave', hideTip);
  }
  // arriving from a stock page's "+ Watchlist" button (watchlist.html?add=TICKER): the ticker is filled in, ready to add
  function arrive() {
    var m = /[?&]add=([A-Za-z][A-Za-z.\-]{0,7})(&|$)/.exec(location.search); if (!m) return; var t = m[1].toUpperCase(), tries = 0, iv = setInterval(function () {
      var el = document.getElementById('wlT'); if (el && S.lists && !S.busy) { clearInterval(iv); el.value = t; el.focus(); try { history.replaceState(null, '', location.pathname); } catch (e) {} } else if (++tries > 120) clearInterval(iv); }, 250);
  }
  document.addEventListener('hs-auth', function () { wire(); load(); });
  window.HSWatch = { load: function () { wire(); load(); } };
  var start = function () { wire(); load(); arrive(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
