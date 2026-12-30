/* Honest Screens: the latest price for the rows on screen in the list tables (Top ranked stocks, the Screener and its
   ready-made screens, Neural 2.0). menu.js loads this on the list pages.

   The lists are built from closing prices by the scan. In market hours, for a signed-in member, the rows that are on
   screen right now get the stock's latest price, and the price and change columns are worked out again from it:

     Price                       the latest price
     1 day                       the latest price against the list's closing price, shown only when that close is the
                                 last trading day before today (so it really is one day's change)
     3 months, 6 months, 1 year  the list's own figure carried forward by the move since the list's close

   Nothing is asked for while the tab is hidden, the market is shut, or a row is off screen. A stock is asked about at
   most once every FRESH minutes in this browser (the answer is shared between the list pages), and no more than CAP
   stocks are asked about in any FRESH minutes. Sorting and filters keep using the list's closing figures.

   A page tells this file what its list holds by adding to window.HSLiveRows:
     { date: 'Dec 29, 2026' (the list's closing-price day), get: function (ticker) { return row or null; } }
   where row has p (the closing price) and, where known, m3, m6 and y1 (percent changes at that close). */
(function () {
  if (typeof document === 'undefined' || window.HSLive) return;
  var TABLES = 'table.pt.tr:not(.nnl), table.pt.sc, table.n2-tab:not(.n2-plain)', HOSTS = '#trBody, #scBody, #n2List, #n2Tables';
  var FRESH = 15, CAP = 200, LANES = 3, SPAN = FRESH * 60000, QKEY = 'hs.live.q', NKEY = 'hs.live.n', TICK = /^[A-Z][A-Z.\-]{0,7}$/;
  var KIND = { 'price': 'p', '1 day': 'd1', '3 months': 'm3', '6 months': 'm6', '1 year': 'y1' };
  var off = false, queue = [], pending = {}, running = 0, seen = typeof Set === 'function' ? new Set() : null, io = null, timer = null, stats = { asked: 0, painted: 0 };
  if (!seen || !window.IntersectionObserver) { window.HSLive = { on: false }; return; }

  function css() { if (document.getElementById('hsLvCss')) return; var s = document.createElement('style'); s.id = 'hsLvCss';
    s.textContent = '.lv-note{margin:8px 2px 0;font-size:.78rem;line-height:1.5;color:var(--muted,#5b6478)}.lv-note b{color:var(--text,#1b2233)}.lv-note i{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--green,#15803d);margin-right:6px;vertical-align:1px}';
    document.head.appendChild(s); }
  function read(key, empty) { try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : empty; } catch (e) { return empty; } }
  function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* kept for this page only */ } }
  var memQ = null;
  // the prices already asked for: { TICKER: [price or 0 for "none today", time asked] }, the old ones dropped
  function prices() { var now = Date.now(), all = memQ || read(QKEY, {}), out = {}; if (Array.isArray(all)) all = {};
    Object.keys(all).forEach(function (t) { var x = all[t]; if (Array.isArray(x) && +x[1] > 0 && now >= +x[1] && now - x[1] < SPAN) out[t] = [+x[0] || 0, +x[1]]; }); return out; }
  function keepPrice(t, p) { var all = prices(); all[t] = [p > 0 ? p : 0, Date.now()]; memQ = all; write(QKEY, all); }
  // how many stocks were asked about in the last FRESH minutes, in this browser
  function budget(take) { var now = Date.now(), n = read(NKEY, []), list = Array.isArray(n) ? n.filter(function (x) { return +x > 0 && now >= x && now - x < SPAN; }) : [];
    if (list.length >= CAP) return false; if (take) { list.push(now); write(NKEY, list); } return true; }

  function can() { var A = window.HSAuth, D = window.HSData;
    try { return !off && !!A && !!A.account && A.account.is_active === true && !!D && typeof D.quote === 'function' && typeof D.marketOpen === 'function' && D.marketOpen(new Date()) && document.visibilityState !== 'hidden'; } catch (e) { return false; } }
  function sources() { var s = window.HSLiveRows; return Array.isArray(s) ? s : []; }
  function baseOf(t) { var s = sources(); for (var i = s.length - 1; i >= 0; i--) { var r = null; try { r = s[i] && typeof s[i].get === 'function' ? s[i].get(t) : null; } catch (e) { r = null; } if (r && +r.p > 0) return { r: r, date: s[i].date }; } return null; }
  // is the list's closing-price day the last trading day before today (New York)?
  var dayMemo = {};
  function dayOk(date) {
    var key = String(date || ''); if (key in dayMemo) return dayMemo[key];
    var ok = false;
    try { var D = window.HSData, d = /^\d{4}-\d\d-\d\d/.test(key) ? new Date(key.slice(0, 10) + 'T12:00:00Z') : new Date(key + ' 12:00 UTC');
      if (!isNaN(d) && D && typeof D.tradingDay === 'function') { var mine = d.toISOString().slice(0, 10), today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), prev = '';
        for (var k = 1; k <= 12 && !prev; k++) { var x = new Date(Date.parse(today + 'T12:00:00Z') - k * 86400000).toISOString().slice(0, 10), td = D.tradingDay(x); if (td && td.open) prev = x; }
        ok = !!prev && prev === mine; } } catch (e) { ok = false; }
    dayMemo[key] = ok; return ok;
  }
  function tickerOf(tr) { var a = tr.querySelector('a[href*="stock.html"]'); if (!a) return ''; var h = ''; try { h = decodeURIComponent((a.getAttribute('href').split('#')[1] || '')).toUpperCase(); } catch (e) { h = ''; } return TICK.test(h) ? h : ''; }
  // which column holds what, from the heading row: { index: 'p' | 'd1' | 'm3' | 'm6' | 'y1' }
  function colsOf(table) { var head = table.tHead && table.tHead.rows[0], map = {}, any = false; if (!head) return null;
    [].forEach.call(head.cells, function (th, i) { var k = KIND[(th.textContent || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()]; if (k) { map[i] = k; any = true; } }); return any ? map : null; }
  var PLAIN = /^([+\u2212\-]?\$?[\d,]*\.?\d+%?|[\u2013\u2014\-])$/;
  function money(v) { return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function signed(v) { return (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toFixed(1) + '%'; }
  function hhmm(at) { try { return new Date(at).toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET'; } catch (e) { return ''; } }

  function paint(tr, t, price, at) {
    var table = tr.closest ? tr.closest('table') : null, map = table ? colsOf(table) : null, b = baseOf(t); if (!map || !b) return false;
    var ratio = price / (+b.r.p); if (!(ratio > 0.2 && ratio < 5)) return false;   // a split or a bad figure: leave the row as it is
    var n2 = table.classList.contains('n2-tab'), did = false, when = hhmm(at);
    Object.keys(map).forEach(function (i) {
      var cell = tr.cells[i], k = map[i], text = '', html = ''; if (!cell) return;
      if (k === 'p') { text = money(price); html = text; }
      else { var v = null, was = b.r[k];
        if (k === 'd1') { if (dayOk(b.date)) v = (ratio - 1) * 100; }
        else if (was !== null && was !== undefined && was !== '' && isFinite(+was)) v = ((1 + (+was) / 100) * ratio - 1) * 100;
        if (v === null || !isFinite(v)) return; v = Math.round(v * 10) / 10; text = signed(v);
        html = '<span class="' + (v > 0 ? (n2 ? 'n2-up' : 'up') : v < 0 ? (n2 ? 'n2-dn' : 'dn') : (n2 ? '' : 'flat')) + '">' + text + '</span>'; }
      if (cell.getAttribute('data-lv') === text && (cell.textContent || '').trim() === text) return;
      if (!cell.hasAttribute('data-lv') && !PLAIN.test((cell.textContent || '').trim())) return;   // not a plain figure: not ours to rewrite
      cell.innerHTML = html; cell.setAttribute('data-lv', text); cell.title = (k === 'p' ? 'Latest price' : 'Worked out from the latest price') + (when ? ', ' + when : ''); did = true;
    });
    if (did) { stats.painted++; note(table); }
    return did;
  }
  function note(table) { var holder = table.parentNode; if (!holder || !holder.parentNode) return; var next = holder.nextElementSibling; if (next && next.classList && next.classList.contains('lv-note')) return;
    css(); var p = document.createElement('p'); p.className = 'lv-note';
    p.innerHTML = '<i></i><b>Live.</b> In market hours the rows on screen show the latest price, checked at most every ' + FRESH + ' minutes for each stock, and their change columns follow it. Sorting and filters use the last close.';
    holder.parentNode.insertBefore(p, holder.nextSibling); }

  function ask() {
    while (running < LANES && queue.length) {
      var t = queue.shift(); if (pending[t]) continue; if (!can() || !budget(true)) { queue = []; return; }
      pending[t] = 1; running++; stats.asked++;
      (function (t) {
        var D = window.HSData, done = function (p) { keepPrice(t, p); running--; delete pending[t]; later(60); ask(); };
        var go; try { go = D.quote(t); } catch (e) { go = Promise.reject(e); }
        go.then(function (q) { done(q && q.live && +q.p > 0 ? +q.p : 0); }, function (e) { if (e && (e.message === 'signin' || e.code === 'signin' || e.code === 'off')) { off = true; queue = []; } done(0); });
      })(t);
    }
  }
  // the rows on screen: shown from the prices in hand, and those with none (or an old one) are asked about
  function pass() {
    timer = null; if (!can() || !sources().length) return;
    var have = prices(), want = [];
    seen.forEach(function (tr) {
      if (!tr.isConnected) { seen.delete(tr); return; }
      var t = tr.getAttribute('data-lv-t'); if (t === null) { t = tickerOf(tr); tr.setAttribute('data-lv-t', t); } if (!t || !baseOf(t)) return;
      var c = have[t]; if (c) { if (c[0] > 0) paint(tr, t, c[0], c[1]); return; }
      if (!pending[t] && want.indexOf(t) < 0) want.push(t);
    });
    queue = want; ask();
  }
  function later(ms) { if (timer) return; timer = setTimeout(pass, ms || 400); }
  function watch() {
    [].forEach.call(document.querySelectorAll(TABLES), function (table) { var body = table.tBodies[0]; if (!body) return;
      [].forEach.call(body.rows, function (tr) { if (!tr.__lv) { tr.__lv = 1; io.observe(tr); } }); });
  }
  function start() {
    io = new IntersectionObserver(function (list) { list.forEach(function (e) { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); }); later(450); });
    watch();
    if (window.MutationObserver) { var mo = new MutationObserver(function () { watch(); later(450); }), hosts = document.querySelectorAll(HOSTS);
      [].forEach.call(hosts.length ? hosts : [document.body], function (h) { mo.observe(h, { childList: true, subtree: true }); }); }
    document.addEventListener('visibilitychange', function () { if (document.visibilityState !== 'hidden') later(300); });
    document.addEventListener('hs-auth', function () { later(300); });
    setInterval(function () { watch(); later(50); }, 60000);   // rows left on screen are looked at again once their price is FRESH minutes old
  }
  window.HSLive = { on: true, stats: stats, pass: pass };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
