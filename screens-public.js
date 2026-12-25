/* Honest Screens: the public screen pages.
   One file, used in two places:
     - the Friday scan (scripts/build-top-stocks.mjs) calls teasersOf() to work out, from the Screener's saved figures,
       how many companies pass each public screen and which are the largest few of them. That small summary is all a visitor who is not
       signed in can read; the full lists stay in the members' Screener.
     - the public pages (screens.html and screen-*.html) load it to draw that summary.
   The rules here are the same ones the Screener's ready-made buttons use (screener.html, PRESETS). If one changes,
   change the other. Share prices are left out of the summary on purpose: only ratios and scores are shown in public. */
(function (root) {
  'use strict';
  function has(v) { return v !== null && v !== undefined && v === v; }

  // id, name, the rules [figure, least, most], the figure it is sorted by, the direction (1 smallest first), the figures shown
  var SCREENS = [
    { id: 'piotroski', page: 'screen-piotroski.html', name: 'High Piotroski', rules: [['fs', 8, null]], sort: 'fs', dir: -1, show: ['fs', 'roic', 'de'] },
    { id: 'cash-cows', page: 'screen-free-cash-flow.html', name: 'Free cash flow cows', rules: [['evfcf', 0.1, 10], ['fcfup', 3, null], ['fcfm', 5, null], ['dfcfdn', 1, null]], sort: 'evfcf', dir: 1, show: ['evfcf', 'fcfm', 'fcfup'] },
    { id: 'net-nets', page: 'screen-graham-net-nets.html', name: 'Graham net-nets', rules: [['ncav', 0.1, 67]], sort: 'ncav', dir: 1, show: ['ncav', 'cur'] },
    { id: 'deep-value', page: 'screen-graham-deep-value.html', name: 'Graham deep value', rules: [['ptb', 0.01, 0.67], ['cur', 2, null], ['de', null, 1], ['pe5', 0.1, 40]], sort: 'ptb', dir: 1, show: ['ptb', 'cur', 'de'] },
    { id: 'schloss', page: 'screen-walter-schloss.html', name: 'Walter Schloss', rules: [['l52', null, 10], ['pb', 0.01, 1], ['de', null, 0.1]], sort: 'l52', dir: 1, show: ['l52', 'pb', 'de'] },
    { id: 'kirkpatrick', page: 'screen-kirkpatrick.html', name: 'Kirkpatrick bargain', rules: [['psp', null, 10], ['m6p', 70, null]], sort: 'm6p', dir: -1, show: ['psp', 'm6p'] }
  ];
  // heading and number style for each figure a public page may show
  var FIGURES = {
    fs: ['Piotroski score', 'of9'], roic: ['Return on capital', 'pct'], de: ['Debt to equity', 'x2'],
    evfcf: ['EV to free cash flow', 'x1'], fcfm: ['Free cash flow margin', 'pct'], fcfup: ['Years of rising free cash flow', 'n0'],
    ncav: ['Market value vs net current assets', 'pct0'], cur: ['Current ratio', 'x2'], ptb: ['Price to tangible book', 'x2'],
    l52: ['Above 52-week low', 'pct'], pb: ['Price to book', 'x2'], psp: ['Price-to-sales rank', 'rank'], m6p: ['6-month strength', 'rank']
  };

  // The Screener's own two rankings: the share of companies with a lower price to sales, and the share a company has
  // outrun over six months. Same arithmetic as screener.html.
  function rank(objs, src, dst, positive) {
    var v = objs.filter(function (o) { return has(o[src]) && (!positive || o[src] > 0); }).map(function (o) { return o[src]; }).sort(function (a, b) { return a - b; }), n = v.length;
    objs.forEach(function (o) {
      if (!has(o[src]) || (positive && !(o[src] > 0)) || n < 20) { o[dst] = null; return; }
      var lo = 0, hi = n; while (lo < hi) { var mid = (lo + hi) >> 1; if (v[mid] < o[src]) lo = mid + 1; else hi = mid; }
      o[dst] = Math.round(lo / n * 100);
    });
  }

  function passes(o, rules) {
    for (var i = 0; i < rules.length; i++) { var r = rules[i], v = o[r[0]]; if (!has(v)) return false; if (has(r[1]) && v < r[1]) return false; if (has(r[2]) && v > r[2]) return false; }
    return true;
  }

  // cols: the Screener's column names; rows: one array per company in that order. Returns { screens: { id: { total, top } } },
  // where top holds the largest few companies that pass.
  // Companies whose figures "need a second look" (the Screener hides them unless asked) are left out, as there.
  function teasersOf(cols, rows, keep) {
    keep = keep || 5;
    var need = { t: 1, n: 1, sec: 1, mc: 1, q: 1, ps: 1, m6: 1 };
    SCREENS.forEach(function (s) { s.rules.forEach(function (r) { need[r[0]] = 1; }); s.show.forEach(function (k) { need[k] = 1; }); need[s.sort] = 1; });
    var at = {}; (cols || []).forEach(function (k, i) { if (need[k]) at[k] = i; });
    var objs = (rows || []).map(function (r) { var o = {}; for (var k in at) o[k] = r[at[k]]; return o; }).filter(function (o) { return o.t; });
    rank(objs, 'ps', 'psp', true); rank(objs, 'm6', 'm6p', false);
    var out = {};
    SCREENS.forEach(function (s) {
      var list = objs.filter(function (o) { return !o.q && passes(o, s.rules); });
      // the companies named in public are the largest that pass, by market value: better known, and less likely to be
      // a tiny company with an odd figure than the most extreme reading would be. Members sort the full list any way they like.
      list.sort(function (a, b) { return ((b.mc || 0) - (a.mc || 0)) || (a.t < b.t ? -1 : 1); });
      out[s.id] = {
        total: list.length,
        top: list.slice(0, keep).map(function (o) { var v = {}; s.show.forEach(function (k) { v[k] = has(o[k]) ? o[k] : null; }); return { t: o.t, n: String(o.n || o.t).slice(0, 80), sec: o.sec || '', v: v }; })
      };
    });
    return { screens: out, scanned: objs.length };
  }

  // ---- drawing, in a visitor's browser
  function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(v, kind) {
    if (!has(v)) return '&ndash;';
    if (kind === 'of9') return Math.round(v) + ' of 9';
    if (kind === 'n0') return String(Math.round(v));
    if (kind === 'pct0') return Math.round(v) + '%';
    if (kind === 'pct') return (Math.round(v * 10) / 10).toFixed(1) + '%';
    if (kind === 'x1') return (Math.round(v * 10) / 10).toFixed(1) + 'x';
    if (kind === 'x2') return (Math.round(v * 100) / 100).toFixed(2) + 'x';
    if (kind === 'rank') return Math.round(v) + '%';
    return String(v);
  }
  function tidy(n) { return String(n || '').replace(/\s+/g, ' ').trim(); }
  // the scan saves the price day as words ("Dec 24, 2026"); an ISO date is read too
  function day(v) {
    var t = String(v || ''), d = /^\d{4}-\d\d-\d\d/.test(t) ? new Date(t.slice(0, 10) + 'T12:00:00Z') : new Date(t + ' 12:00 UTC');
    return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  }

  function drawScreen(el, s, data) {
    var one = data && data.screens && data.screens[s.id];
    if (!one) { el.innerHTML = '<p class="ps-note">This week\'s results are being prepared. They appear here after the next weekly scan, and members can run this screen any time in the Screener.</p>'; return; }
    var when = day(data.priceDate || data.built), scanned = has(data.scanned) ? Number(data.scanned).toLocaleString('en-US') : '';
    var h = '<p class="ps-when"><b>' + one.total.toLocaleString('en-US') + '</b> of ' + (scanned || 'the') + ' companies scanned ' + (one.total === 1 ? 'passes' : 'pass') + ' this screen' + (when ? ', using closing prices from ' + esc(when) : '') + '.</p>';
    if (!one.total) { el.innerHTML = h + '<p class="ps-note">No company passed every rule this week. That happens with strict screens, and it is a result in itself.</p>'; return; }
    h += '<div class="ps-tablewrap"><table class="ps-table"><thead><tr><th scope="col">Company</th><th scope="col">Sector</th>' + s.show.map(function (k) { return '<th scope="col" class="num">' + esc(FIGURES[k][0]) + '</th>'; }).join('') + '</tr></thead><tbody>';
    one.top.forEach(function (r) {
      h += '<tr><td data-label="Company"><b>' + esc(tidy(r.n)) + '</b> <span class="ps-t">' + esc(r.t) + '</span></td><td data-label="Sector">' + (esc(r.sec) || '&ndash;') + '</td>' +
        s.show.map(function (k) { return '<td class="num" data-label="' + esc(FIGURES[k][0]) + '">' + fmt(r.v ? r.v[k] : null, FIGURES[k][1]) + '</td>'; }).join('') + '</tr>';
    });
    h += '</tbody></table></div>';
    h += '<p class="ps-note" style="font-size:.85rem;margin-top:10px">' + (one.top.length < one.total ? 'Shown: the ' + one.top.length + ' largest companies that pass, by market value.' : 'Shown: every company that passes, largest first.') + '</p>';
    var more = one.total - one.top.length;
    h += '<div class="ps-lock">' + (more > 0 ? '<b>' + more.toLocaleString('en-US') + ' more ' + (more === 1 ? 'company passes' : 'companies pass') + ' this screen this week.</b> ' : '') +
      'Members see the full list, can sort it by any figure, add their own rules, and open each company\'s scorecard and charts.' +
      '<div class="ps-cta"><a class="btn btn-p" href="signup.html">Sign up to see the full list</a><a class="ps-link" href="screener.html">Already a member? Open the Screener &rarr;</a></div></div>';
    el.innerHTML = h;
  }

  function drawHub(el, data) {
    var h = '';
    SCREENS.forEach(function (s) {
      var one = data && data.screens && data.screens[s.id], blurb = el.getAttribute('data-' + s.id) || '';
      h += '<a class="ps-card" href="' + s.page + '"><h3>' + esc(s.name) + '</h3><p>' + esc(blurb) + '</p><span class="ps-count">' +
        (one ? '<b>' + one.total.toLocaleString('en-US') + '</b> ' + (one.total === 1 ? 'company passes' : 'companies pass') + ' this week' : 'See how it works') + ' &rarr;</span></a>';
    });
    el.innerHTML = h;
  }

  function load(cfg) {
    if (!cfg || !cfg.url || !cfg.key || typeof fetch !== 'function') return Promise.resolve(null);
    return fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/rpc/public_screens', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { return d && typeof d === 'object' && d.screens ? d : null; }).catch(function () { return null; });
  }

  function start() {
    var one = document.getElementById('psResults'), hub = document.getElementById('psHub');
    if (!one && !hub) return;
    var s = one ? SCREENS.filter(function (x) { return x.id === one.getAttribute('data-screen'); })[0] : null;
    if (hub) drawHub(hub, null);
    load(root.HS_AUTH).then(function (data) { if (one && s) drawScreen(one, s, data); if (hub) drawHub(hub, data); });
  }

  var api = { SCREENS: SCREENS, FIGURES: FIGURES, teasersOf: teasersOf, rank: rank, passes: passes, fmt: fmt, drawScreen: drawScreen, drawHub: drawHub, load: load };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { root.HSPublicScreens = api; if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); } }
})(typeof window !== 'undefined' ? window : this);
