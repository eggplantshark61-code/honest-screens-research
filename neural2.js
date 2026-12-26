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
    '.n2-more{margin:12px 0 0}.n2-more summary{cursor:pointer;color:var(--blue,#2563eb);font-weight:700;font-size:.9rem}' +
    '.n2-line{font-size:1rem;color:var(--text);margin:0 0 6px;line-height:1.6}.n2-line b{font-weight:800}' +
    '.n2-pick{display:inline-block;background:rgba(21,128,61,.12);color:var(--green,#15803d);font-weight:800;border-radius:999px;padding:2px 10px;font-size:.8rem}' +
    '.n2-try{border-top:1px solid var(--line);margin-top:16px;padding-top:16px}.n2-try h4{font-size:1rem;font-weight:800;margin:0 0 6px;color:var(--text)}' +
    '.n2-form{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin:12px 0}.n2-form label{display:flex;flex-direction:column;gap:4px;font-size:.78rem;font-weight:700;color:var(--muted)}' +
    '.n2-form input{font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--text)}' +
    '.n2-form button{font:inherit;font-weight:800;padding:9px 16px;border-radius:10px;border:0;background:var(--blue,#2563eb);color:#fff;cursor:pointer}.n2-form button[disabled]{opacity:.6;cursor:default}' +
    '.n2-quick{display:flex;flex-wrap:wrap;gap:6px}.n2-quick button{font:inherit;font-size:.8rem;font-weight:700;padding:6px 11px;border-radius:999px;border:1px solid var(--line);background:transparent;color:var(--text);cursor:pointer}' +
    '.n2-quick button:hover{border-color:var(--blue,#2563eb)}@media(max-width:640px){.n2-tab{font-size:.82rem}.n2-tab td,.n2-tab th{padding:7px 6px}}';
  function css() { if (document.getElementById('hsN2Css')) return; var s = document.createElement('style'); s.id = 'hsN2Css'; s.textContent = CSS; document.head.appendChild(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 ? MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0] : ''; }
  function money(x) { return typeof x === 'number' && isFinite(x) ? '$' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''; }
  function sc(s) { return typeof s === 'number' ? (s * 100).toFixed(1) : ''; }
  function ord(n) { var a = n % 100, b = n % 10; return n + (a >= 11 && a <= 13 ? 'th' : b === 1 ? 'st' : b === 2 ? 'nd' : b === 3 ? 'rd' : 'th'); }
  function pctOf(x) { return (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x).toFixed(1) + '%'; }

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
      var pick = function (p, i) { return '<tr><td>' + (i + 1) + '</td><td><a href="stock.html?from=neural2#' + encodeURIComponent(p[0]) + '">' + esc(p[0]) + '</a></td><td>' + esc(p[1]) + '</td><td class="r">' + money(p[2]) + '</td><td class="r">' + sc(p[3]) + '</td></tr>'; };
      var rest = d.rows.slice(8, 100).map(function (r, i) { return '<tr><td>' + (i + 9) + '</td><td><a href="stock.html?from=neural2#' + encodeURIComponent(r[0]) + '">' + esc(r[0]) + '</a></td><td class="r">' + sc(r[1]) + '</td></tr>'; }).join('');
      var ownPage = !!document.querySelector('header.n2hero');   // on its own page the header above already introduces it
      el.innerHTML = '<div class="n2"><div class="group-head"><h3>' + (ownPage ? 'This week\'s picks' : 'Neural 2.0 Beta <span class="n2-new">New</span>') + '</h3><span>Ranking for the ' + esc(day(d.day)) + ' close &middot; ' + d.scored.toLocaleString('en-US') + ' stocks scored</span></div>' +
        (ownPage ? '<p class="n2-lead">Its eight highest scores are its picks. A pick counts as a win if it is higher three months later.</p>' : '<p class="n2-lead">One small network that reads the whole checklist at once: financial strength, value, uptrend, pullback, bullishness, crowding, research spending and market fear. Each week it scores the largest US companies that trade enough to buy, and its eight highest scores are its picks. A pick counts as a win if it is higher three months later.</p>') + TILES +
        '<div class="n2-box"><table class="n2-tab"><thead><tr><th>#</th><th>Stock</th><th>Company</th><th class="r">Price then</th><th class="r">Score</th></tr></thead><tbody>' + d.picks.map(pick).join('') + '</tbody></table></div>' +
        (rest ? '<details class="n2-more"><summary>The next ' + Math.min(92, d.rows.length - 8) + ' by score</summary><div class="n2-box" style="margin-top:10px"><table class="n2-tab"><thead><tr><th>#</th><th>Stock</th><th class="r">Score</th></tr></thead><tbody>' + rest + '</tbody></table></div></details>' : '') +
        '<p class="n2-note"><b style="color:var(--text)">Live record.</b> ' + (d.record && d.record.picks ? 'Since ' + esc(day(d.record.from)) + ', ' + d.record.picks + ' picks from ' + d.record.weeks + ' week' + (d.record.weeks === 1 ? '' : 's') + ' have reached three months: ' + d.record.win + '% ended higher, with an average change of ' + pctOf(d.record.avg) + (typeof d.record.spy === 'number' ? ' (the S&amp;P 500 fund averaged ' + pctOf(d.record.spy) + ' over the same stretches)' : '') + '. Each pick is counted from the next day\'s open to the close 63 trading days later.' : 'Every week\'s picks are saved with their prices. Each is counted once its three months are up, from the next day\'s open to the close 63 trading days later. The first week will be counted in late March 2027.') + '</p>' +
        CAVEAT + '<p class="n2-note">The score runs from 0 to 100. Scores sit close together, so the order matters more than the number. Open any stock to see its own standing and to try the network on a stretch of that stock\'s past.</p></div>';
    });
  }

  // opening a stock from the list: remember the list in its order, so the stock page's Previous and Next can walk it
  document.addEventListener('click', function (ev) { var a = ev.target && ev.target.closest ? ev.target.closest('#n2List a[href^="stock.html?from=neural2#"]') : null; if (!a) return;
    try { var list = [].map.call(document.querySelectorAll('#n2List a[href^="stock.html?from=neural2#"]'), function (x) { return decodeURIComponent(x.getAttribute('href').split('#')[1] || ''); }).filter(function (t, i, arr) { return t && arr.indexOf(t) === i; });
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

  window.HSNeural2 = { load: load, standing: standing, mountList: mountList, mountStock: mountStock };
  // the neural page: show the list once a member is signed in
  function auto() { var el = document.getElementById('n2List'); if (!el) return; var tries = 0, t = setInterval(function () { var HS = window.HSAuth; if (HS && HS.client && HS.session) { clearInterval(t); mountList(el); } else if (++tries > 60) clearInterval(t); }, 500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
})();
