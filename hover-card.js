/* Honest Screens: a card that opens when the pointer rests on a stock's name in a list.

   The card shows the stock's price chart with the chart reading (trendlines and patterns) and the Elliott wave count
   drawn on it, the same reading in words, and under it a few lines about the company. menu.js loads this on the list
   pages. It is for signed-in members and for a mouse or trackpad only: on a phone a tap goes to the stock page as before.

   What it costs: the card needs the stock's saved page (what the stock page itself reads). If nobody has opened that
   stock since the last close, the page is built then, as it would be on a click. So the pointer has to rest on a name
   for WAIT milliseconds first, a stock already shown is kept in hand for the rest of the visit, and no more than CAP
   stocks are looked up in any SPAN minutes in this browser. */
(function () {
  if (typeof document === 'undefined' || window.HSHover) return;
  var WAIT = 650, HIDE = 220, CAP = 30, SPAN = 15 * 60000, NKEY = 'hs.hover.n', KEEP = 12, TICK = /^[A-Z][A-Z.\-]{0,7}$/;
  var CSS = '.hv-card{position:fixed;z-index:90;width:440px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;background:var(--card,#fff);color:var(--text,#111a2e);border:1px solid var(--line,#d5deee);border-radius:12px;box-shadow:0 22px 48px -20px rgba(17,26,46,.5);padding:12px 14px 12px;font-size:13px;line-height:1.45;text-align:left}' +
    '.hv-card[hidden]{display:none}.hv-top{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;margin-bottom:6px}.hv-t{font-size:16px;font-weight:800}.hv-n{flex:1 1 140px;min-width:0;color:var(--muted,#4a5777);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.hv-p{font-weight:800;font-variant-numeric:tabular-nums}.hv-p small{font-weight:600;margin-left:6px}.hv-up{color:var(--green,#0f7f52)}.hv-dn{color:var(--red,#c5303d)}.hv-asof{flex:1 0 100%;font-size:11px;color:var(--muted,#4a5777)}' +
    '.hv-msg{margin:10px 0 4px;color:var(--muted,#4a5777)}.hv-co{margin-top:10px;padding-top:10px;border-top:1px solid var(--line,#d5deee)}.hv-co h4{margin:0 0 3px;font-size:12px;font-weight:800}.hv-co p{margin:0;color:var(--muted,#4a5777)}.hv-co p+p{margin-top:4px}' +
    '.hv-co .hv-about{color:var(--text,#111a2e);display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}' +
    '.hv-foot{display:flex;justify-content:space-between;align-items:baseline;gap:10px;margin-top:10px;font-size:11px;color:var(--muted,#4a5777)}.hv-foot a{flex:none;font-size:12.5px;font-weight:700;color:var(--blue,#1d4ed8);text-decoration:none}' +
    /* the chart, in its small form: no tool bar, no hints, the reading kept to its headings and tags */
    '.hv-card .hc-bar,.hv-card .hc-hint,.hv-card .hc-tip,.hv-card .hc-n2row{display:none!important}' +
    '.hv-card .hc-legend{display:flex;flex-wrap:wrap;gap:2px 10px;font-size:11px;color:var(--muted,#4a5777);font-variant-numeric:tabular-nums;min-height:1.5em;margin-bottom:4px}.hv-card .hc-legend b{color:var(--text,#111a2e)}' +
    '.hv-card .hc-legend .hc-ma{display:inline-flex;align-items:center;gap:5px}.hv-card .hc-legend .hc-ma i{width:12px;height:3px;border-radius:2px;display:inline-block}' +
    '.hv-card .hc-plot{position:relative}.hv-card .hc-plot canvas{display:block;width:100%;border-radius:6px;pointer-events:none}.hv-card .hc-none{color:var(--muted,#4a5777);margin:8px 0}' +
    '.hv-card .hc-read{margin-top:6px}.hv-card .hc-read h4{font-size:12px;font-weight:800;margin:8px 0 2px;display:flex;flex-wrap:wrap;gap:2px 8px;align-items:baseline}.hv-card .hc-read h4 span{font-size:11px;font-weight:400;color:var(--muted,#4a5777)}' +
    '.hv-card .hc-read ul{list-style:none;margin:0;padding:0}.hv-card .hc-read li{padding:2px 0}.hv-card .hc-read li div{display:flex;flex-wrap:wrap;gap:3px 8px;align-items:center;font-size:12.5px}' +
    '.hv-card .hc-read li em{font-style:normal;color:var(--muted,#4a5777);font-size:11px}.hv-card .hc-read li p{display:none}.hv-card .hc-read .hc-ew-h+ul li p:first-of-type{display:block;margin:2px 0 0;color:var(--muted,#4a5777);font-size:12px}' +
    '.hv-card .hc-note{display:none;margin:2px 0 0;color:var(--muted,#4a5777);font-size:12px}.hv-card .hc-read h4+.hc-note{display:block}' +
    '.hv-card .hc-tag{font-size:10.5px;font-weight:700;padding:1px 8px;border-radius:999px;white-space:nowrap}.hv-card .hc-tag.bullish{color:var(--green,#0f7f52);background:rgba(15,127,82,.12)}.hv-card .hc-tag.bearish{color:var(--red,#c5303d);background:rgba(197,48,61,.11)}.hv-card .hc-tag.neutral{color:var(--muted,#4a5777);background:var(--soft,#f1f4f9)}' +
    '.hv-card .hc-sw{width:14px;height:3px;border-radius:2px;display:inline-block}';
  function css() { if (document.getElementById('hsHvCss')) return; var s = document.createElement('style'); s.id = 'hsHvCss'; s.textContent = CSS; document.head.appendChild(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { return v !== null && v !== undefined && v !== '' && isFinite(+v); }
  function money(v) { return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function member() { var A = window.HSAuth, D = window.HSData; return !!(A && A.account && A.account.is_active === true && D && typeof D.lookup === 'function'); }
  function tickerOf(a) { var h = ''; try { h = decodeURIComponent((a.getAttribute('href').split('#')[1] || '')).toUpperCase(); } catch (e) { h = ''; } return TICK.test(h) ? h : ''; }
  function budget(take) { var now = Date.now(), list = []; try { var v = JSON.parse(localStorage.getItem(NKEY) || '[]'); if (Array.isArray(v)) list = v.filter(function (x) { return +x > 0 && now >= x && now - x < SPAN; }); } catch (e) { list = []; }
    if (list.length >= CAP) return false; if (take) { list.push(now); try { localStorage.setItem(NKEY, JSON.stringify(list)); } catch (e) { /* counted for this page only */ } } return true; }

  var card = null, shownFor = '', overCard = false, overLink = null, waitT = null, hideT = null, data = {}, made = {}, order = [], chartJs = null, stats = { looked: 0, shown: 0 };
  function chart() { if (window.HSChart) return Promise.resolve(); if (chartJs) return chartJs;
    chartJs = new Promise(function (res, rej) { var s = document.createElement('script'); s.src = 'chart.js'; s.onload = function () { res(); }; s.onerror = function () { chartJs = null; rej(new Error('chart')); }; document.head.appendChild(s); }); return chartJs; }
  function lookup(t) { if (data[t]) return data[t]; if (!budget(true)) return Promise.reject(new Error('limit')); stats.looked++;
    data[t] = window.HSData.lookup(t).then(function (d) { return d; }, function (e) { delete data[t]; throw e; }); return data[t]; }
  function place(a) { if (!card || card.hidden) return; var r = a.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
    var x = r.right + 12; if (x + w > vw - 8) x = r.left - w - 12; if (x < 8) x = Math.max(8, Math.min(vw - w - 8, r.left));
    var y = Math.max(8, Math.min(vh - h - 8, r.top - 40)); if (x >= r.left - 4 && x <= r.right) y = r.bottom + 8 + h > vh - 8 ? Math.max(8, r.top - h - 8) : r.bottom + 8;   // no room beside the name: go under or over it
    card.style.left = Math.round(x) + 'px'; card.style.top = Math.round(y) + 'px'; }
  function hide() { clearTimeout(waitT); clearTimeout(hideT); waitT = hideT = null; shownFor = ''; overLink = null; overCard = false; if (card) card.hidden = true; }
  function hideSoon() { clearTimeout(hideT); hideT = setTimeout(function () { if (!overCard && !overLink) hide(); }, HIDE); }
  // what is known about the company. A written description is shown when the saved page has one; until then, the facts from its SEC record.
  function company(d) {
    var co = d.co || {}, about = typeof d.about === 'string' && d.about.trim().length > 20 ? d.about.trim().slice(0, 900) : '', facts = [];
    if (d.sic) facts.push('Industry: ' + esc(d.sic)); if (d.exch) facts.push('Listed on ' + esc(d.exch)); if (co.place) facts.push('Based in ' + esc(co.place)); if (d.state) facts.push('Incorporated in ' + esc(d.state));
    if (!about && !facts.length) return '';
    return '<div class="hv-co"><h4>About the company</h4>' + (about ? '<p class="hv-about">' + esc(about) + '</p>' : '') + (facts.length ? '<p>' + facts.join(' \u00b7 ') + '</p>' : '') + '</div>';
  }
  function build(t, d) {
    var box = document.createElement('div'), day = d.day && num(d.day.pct) ? +d.day.pct : null;
    box.innerHTML = '<div class="hv-top"><span class="hv-t">' + esc(t) + '</span><span class="hv-n">' + esc(d.name || '') + '</span>' + (num(d.price) ? '<span class="hv-p">' + money(d.price) + (day !== null ? '<small class="' + (day > 0 ? 'hv-up' : day < 0 ? 'hv-dn' : '') + '">' + (day > 0 ? '+' : day < 0 ? '\u2212' : '') + Math.abs(day).toFixed(2) + '%</small>' : '') + '</span>' : '') +
      (d.priceDate ? '<span class="hv-asof">Price as of ' + esc(d.priceDate) + '</span>' : '') + '</div><div class="hv-chart"></div>' + company(d) +
      '<div class="hv-foot"><span>Read by fixed rules. A description of the chart, not a signal or advice.</span><a href="stock.html#' + encodeURIComponent(t) + '">Open the stock page &rarr;</a></div>';
    return box;
  }
  function show(a, t) {
    if (!member()) return; css();
    if (!card) { card = document.createElement('div'); card.className = 'hv-card'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Stock preview'); card.hidden = true; document.body.appendChild(card);
      card.addEventListener('mouseenter', function () { overCard = true; clearTimeout(hideT); }); card.addEventListener('mouseleave', function () { overCard = false; hideSoon(); }); }
    shownFor = t; card.hidden = false; stats.shown++;
    var fill = function (el) { card.textContent = ''; card.appendChild(el); place(a); };
    if (made[t]) { fill(made[t]); return; }
    var wait = document.createElement('div'); wait.innerHTML = '<div class="hv-top"><span class="hv-t">' + esc(t) + '</span></div><p class="hv-msg">Loading the chart&hellip;</p>'; fill(wait);
    var got; try { got = lookup(t); } catch (e) { got = Promise.reject(e); }
    Promise.all([got, chart().catch(function () { return null; })]).then(function (r) {
      var d = r[0]; if (shownFor !== t) return;
      var el = build(t, d); fill(el);
      var host = el.querySelector('.hv-chart'), bars = Array.isArray(d.bars) ? d.bars : [];
      if (window.HSChart && bars.length) { try { window.HSChart.mount(host, bars, { height: 200, range: '6M', compact: true, show: { lines: true, patterns: true, ma: false, waves: true } }); } catch (e) { host.innerHTML = '<p class="hc-none">The chart could not be drawn.</p>'; } }
      else host.innerHTML = '<p class="hc-none">' + (bars.length ? 'The chart could not be loaded.' : 'No price history is saved for this stock yet.') + '</p>';
      made[t] = el; order.push(t); if (order.length > KEEP) delete made[order.shift()];
      place(a);
    }, function (e) {
      if (shownFor !== t) return; var why = e && e.message === 'limit' ? 'Many stocks were previewed in the last few minutes. Open the stock page to see this one, or try again shortly.' : e && e.code === 'none' ? 'There is no page for this stock.' : 'The preview could not be loaded just now.';
      var el = document.createElement('div'); el.innerHTML = '<div class="hv-top"><span class="hv-t">' + esc(t) + '</span></div><p class="hv-msg">' + why + '</p><div class="hv-foot"><span></span><a href="stock.html#' + encodeURIComponent(t) + '">Open the stock page &rarr;</a></div>'; fill(el);
    });
  }
  function linkOf(e) { var a = e.target && e.target.closest ? e.target.closest('a[href*="stock.html"]') : null; if (!a || !a.closest('table') || (card && card.contains(a))) return null; return tickerOf(a) ? a : null; }
  document.addEventListener('mouseover', function (e) {
    var a = linkOf(e); if (!a || a === overLink) return; overLink = a; clearTimeout(hideT); clearTimeout(waitT);
    var t = tickerOf(a); if (t === shownFor && card && !card.hidden) { place(a); return; }
    waitT = setTimeout(function () { if (overLink === a && document.contains(a)) show(a, t); }, made[t] ? 250 : WAIT);
  });
  document.addEventListener('mouseout', function (e) { if (!overLink) return; var to = e.relatedTarget; if (to && (overLink.contains(to) || (card && card.contains(to)))) { if (card && card.contains(to)) { overLink = null; } return; }
    if (e.target && e.target.closest && e.target.closest('a') === overLink) { overLink = null; clearTimeout(waitT); hideSoon(); } });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && card && !card.hidden) hide(); });
  window.addEventListener('scroll', function (e) { if (card && !card.hidden && !(e.target && card.contains && e.target.nodeType === 1 && card.contains(e.target)) && e.target !== card) hide(); }, true);
  document.addEventListener('touchstart', function () { if (card && !card.hidden && !overCard) hide(); }, { passive: true });
  window.HSHover = { stats: stats, hide: hide };
})();
