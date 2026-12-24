/* Honest Screens: the neural reading.

   Two small neural networks (one for rises, one for falls) look at how a stock has been trading and say how closely
   today's picture resembles past ones that were followed by a move of 8% or more within 21 trading days. This file is
   the part every user of the model shares, so the training job, the Friday scan and the stock page all work the
   inputs out the same way:

     prepare(bars)                     daily bars, oldest first, as [day, open, high, low, close, volume]
     inputs(model, P, i, M, E, S, o)   the model's inputs for bar i of a prepared stock (null without a year of bars)
     probs(model, x)                   what the two networks make of those inputs: { up, dn }, each 0 to 1
     score(table, p)                   where a probability stands among every company at the last scan, 0 to 100
     read(model, star, bars, ...)      all of the above for the latest bar

   The inputs come in groups. "price" (the stock's own price and volume) and "market" (the S&P 500 fund SPY, and the
   stock against it) are always there. "events" (how recently the company filed news with the SEC) and "short" (the
   share of off-exchange volume sold short, from FINRA's daily files) are there only when the saved model says it was
   trained with them. Nothing here fetches anything.

   It loads in a browser as window.HSNeural and in Node with require(). */
(function (root) {
  'use strict';
  var HORIZON = 21, MOVE = 0.08, YEAR = 252;
  var PRICE = ['r1', 'r5', 'r10', 'r21', 'r63', 'r126', 'r252', 'vol21', 'vol63', 'volr', 'rsi14', 'd20', 'd50', 'd200', 's50_200', 'pos52', 'dd52', 'vr5', 'vr21', 'upv21', 'atr14', 'maxdn21', 'maxup21'];
  var MARKET = ['m_r5', 'm_r21', 'm_r63', 'm_vol21', 'm_d200', 'm_dd52', 'x_r21', 'x_r63'];
  var EVENTS = ['e_known', 'e_8k30', 'e_8kdays', 'e_erdays', 'e_f4_30'];
  var SHORT = ['s_known', 's_5', 's_21', 's_chg'];
  function names(groups) { groups = groups || {}; return PRICE.concat(MARKET, groups.events ? EVENTS : [], groups.short ? SHORT : []); }
  function dayNum(iso) { return Math.round(Date.parse(String(iso).slice(0, 10) + 'T00:00:00Z') / 86400000); }
  function pos(v) { return typeof v === 'number' && isFinite(v) && v > 0; }

  // Daily bars, oldest first. Sums are kept running so that an average or a spread over any stretch is two look-ups.
  function prepare(bars) {
    var rows = (bars || []).filter(function (b) { return b && pos(+b[4]) && b[0]; }).slice().sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
    var n = rows.length, P = { n: n, day: new Array(n), c: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), v: new Float64Array(n), lr: new Float64Array(n),
      cs: new Float64Array(n + 1), vs: new Float64Array(n + 1), ls: new Float64Array(n + 1), l2: new Float64Array(n + 1) };
    for (var i = 0; i < n; i++) {
      var b = rows[i], c = +b[4]; P.day[i] = String(b[0]).slice(0, 10); P.c[i] = c;
      P.h[i] = pos(+b[2]) && +b[2] >= c ? +b[2] : c; P.l[i] = pos(+b[3]) && +b[3] <= c ? +b[3] : c; P.v[i] = pos(+b[5]) ? +b[5] : 0;
      P.lr[i] = i ? Math.log(c / P.c[i - 1]) : 0;
      P.cs[i + 1] = P.cs[i] + c; P.vs[i + 1] = P.vs[i] + P.v[i]; P.ls[i + 1] = P.ls[i] + P.lr[i]; P.l2[i + 1] = P.l2[i] + P.lr[i] * P.lr[i];
    }
    return P;
  }
  function ret(P, i, k) { return Math.log(P.c[i] / P.c[i - k]); }
  function sma(P, i, k) { return (P.cs[i + 1] - P.cs[i + 1 - k]) / k; }
  function vol(P, i, k) { var m = (P.ls[i + 1] - P.ls[i + 1 - k]) / k, q = (P.l2[i + 1] - P.l2[i + 1 - k]) / k - m * m; return Math.sqrt(Math.max(0, q) * YEAR); }
  function range(P, i, k) { var hi = 0, lo = Infinity; for (var j = i - k + 1; j <= i; j++) { if (P.h[j] > hi) hi = P.h[j]; if (P.l[j] < lo) lo = P.l[j]; } return [hi, lo]; }
  function clip(v, a) { return v > a ? a : v < -a ? -a : v; }

  // The stock's own picture at bar i. With live set, bar i is today, still trading: its volume is not final, so the
  // volume inputs stop at the day before.
  function priceInputs(P, i, live) {
    if (!P || i < YEAR || i >= P.n) return null;
    var c = P.c[i], out = [], j, e = live ? i - 1 : i;
    out.push(P.lr[i], ret(P, i, 5), ret(P, i, 10), ret(P, i, 21), ret(P, i, 63), ret(P, i, 126), ret(P, i, YEAR));
    var v21 = vol(P, i, 21), v63 = vol(P, i, 63); out.push(v21, v63, v21 > 0 && v63 > 0 ? clip(Math.log(v21 / v63), 3) : 0);
    var up = 0, dn = 0; for (j = i - 13; j <= i; j++) { if (P.lr[j] > 0) up += P.lr[j]; else dn -= P.lr[j]; } out.push(up + dn > 0 ? up / (up + dn) : 0.5);
    var s50 = sma(P, i, 50), s200 = sma(P, i, 200); out.push(c / sma(P, i, 20) - 1, c / s50 - 1, c / s200 - 1, s50 / s200 - 1);
    var hl = range(P, i, YEAR); out.push(hl[0] > hl[1] ? (c - hl[1]) / (hl[0] - hl[1]) : 0.5, c / hl[0] - 1);
    var av = function (k) { return (P.vs[e + 1] - P.vs[e + 1 - k]) / k; }, a5 = av(5), a21 = av(21), a63 = av(63), a126 = av(126);
    out.push(a5 > 0 && a63 > 0 ? clip(Math.log(a5 / a63), 3) : 0, a21 > 0 && a126 > 0 ? clip(Math.log(a21 / a126), 3) : 0);
    var uv = 0, tv = 0; for (j = e - 20; j <= e; j++) { tv += P.v[j]; if (P.lr[j] > 0) uv += P.v[j]; } out.push(tv > 0 ? uv / tv : 0.5);
    var tr = 0; for (j = i - 13; j <= i; j++) { var pc = P.c[j - 1]; tr += Math.max(P.h[j] - P.l[j], Math.abs(P.h[j] - pc), Math.abs(P.l[j] - pc)); } out.push(tr / 14 / c);
    var mn = 0, mx = 0; for (j = i - 20; j <= i; j++) { if (P.lr[j] < mn) mn = P.lr[j]; if (P.lr[j] > mx) mx = P.lr[j]; } out.push(mn, mx);
    return out;
  }
  // The market's picture on the same day, from SPY's bars: the last one on or before that day.
  function at(P, day) { var lo = 0, hi = P.n - 1, ans = -1; while (lo <= hi) { var mid = (lo + hi) >> 1; if (P.day[mid] <= day) { ans = mid; lo = mid + 1; } else hi = mid - 1; } return ans; }
  function marketInputs(M, j) {
    if (!M || j < YEAR || j >= M.n) return null;
    var c = M.c[j], hl = range(M, j, YEAR);
    return [ret(M, j, 5), ret(M, j, 21), ret(M, j, 63), vol(M, j, 21), c / sma(M, j, 200) - 1, c / hl[0] - 1];
  }
  // News the company filed with the SEC. E holds day numbers: { first, k8: [...], er: [...], f4: [...] } (8-K reports, the
  // 8-Ks that announce results, and insiders' Form 4s), each list oldest first. "first" is the earliest day the list covers.
  function eventsOf(filings) {
    var E = { first: null, k8: [], er: [], f4: [] };
    (filings || []).forEach(function (f) { if (!f || !f.d) return; var d = dayNum(f.d); if (!isFinite(d)) return; if (E.first === null || d < E.first) E.first = d;
      var form = String(f.f || '').toUpperCase(); if (form === '8-K') { E.k8.push(d); if (/(^|,)\s*2\.02/.test(String(f.it || ''))) E.er.push(d); } else if (form === '4') E.f4.push(d); });
    ['k8', 'er', 'f4'].forEach(function (k) { E[k].sort(function (a, b) { return a - b; }); });
    return E;
  }
  // The filings that count, from the SEC's list of a company's recent filings (data.sec.gov/submissions).
  function filingsOf(subs) {
    var r = subs && subs.filings && subs.filings.recent, out = []; if (!r || !Array.isArray(r.form) || !Array.isArray(r.filingDate)) return out;
    for (var i = 0; i < r.form.length; i++) { var f = String(r.form[i] || '').toUpperCase(); if (f === '8-K' || f === '4') out.push({ d: String(r.filingDate[i] || '').slice(0, 10), f: f, it: Array.isArray(r.items) ? String(r.items[i] || '') : '' }); }
    // the list is as long as the SEC keeps it; the oldest filing of any kind says how far back it reaches
    var first = null; for (var k = 0; k < r.filingDate.length; k++) { var d = String(r.filingDate[k] || '').slice(0, 10); if (d && (first === null || d < first)) first = d; }
    if (first) out.push({ d: first, f: '', it: '' });
    return out;
  }
  function eventInputs(E, d) {
    if (!E || E.first === null || !(E.first <= d - 120)) return [0, 0, 1, 1, 0];
    var count = function (list, days) { var n = 0; for (var i = list.length - 1; i >= 0; i--) { if (list[i] > d) continue; if (list[i] <= d - days) break; n++; } return n; };
    var since = function (list, cap) { for (var i = list.length - 1; i >= 0; i--) if (list[i] <= d) return Math.min(cap, d - list[i]) / cap; return 1; };
    return [1, Math.min(6, count(E.k8, 30)) / 6, since(E.k8, 90), since(E.er, 120), Math.min(20, count(E.f4, 30)) / 20];
  }
  // Short selling off the exchanges. S holds { d: [day numbers], r: [short volume / total volume] }, oldest first.
  function shortInputs(S, d) {
    if (!S || !S.d || !S.d.length) return [0, 0.45, 0.45, 0];
    var e = S.d.length - 1; while (e >= 0 && S.d[e] > d) e--;
    if (e < 39 || d - S.d[e] > 7) return [0, 0.45, 0.45, 0];
    var mean = function (k) { var s = 0, n = 0; for (var i = Math.max(0, e - k + 1); i <= e; i++) { s += S.r[i]; n++; } return s / n; };
    var s5 = mean(5), s21 = mean(21), s63 = mean(63);
    return [1, s5, s21, s5 - s63];
  }
  // Every input the saved model was trained with, in its order. opts.live: bar i is today and still trading.
  function inputs(model, P, i, M, E, S, opts) {
    var g = (model && model.groups) || {}, p = priceInputs(P, i, opts && opts.live); if (!p) return null;
    var j = M ? at(M, P.day[i]) : -1, m = marketInputs(M, j); if (!m) return null;
    if (dayNum(P.day[i]) - dayNum(M.day[j]) > 7) return null;   // the market's bars do not reach this day
    var x = p.concat(m, [p[3] - m[1], p[4] - m[2]]), d = dayNum(P.day[i]);
    if (g.events) x = x.concat(eventInputs(E, d));
    if (g.short) x = x.concat(shortInputs(S, d));
    return x;
  }

  // ---- the networks: each layer is { w: [[...], ...], b: [...] }; tanh inside, a 0-to-1 answer at the end
  function forward(net, x) {
    var a = x, L = net.layers;
    for (var k = 0; k < L.length; k++) {
      var w = L[k].w, b = L[k].b, out = new Array(w.length), last = k === L.length - 1;
      for (var r = 0; r < w.length; r++) { var s = b[r], row = w[r]; for (var q = 0; q < row.length; q++) s += row[q] * a[q]; out[r] = last ? 1 / (1 + Math.exp(-s)) : Math.tanh(s); }
      a = out;
    }
    return a[0];
  }
  function scale(model, x) { var out = new Array(x.length); for (var i = 0; i < x.length; i++) { var s = model.std[i] > 0 ? (x[i] - model.mean[i]) / model.std[i] : 0; out[i] = isFinite(s) ? clip(s, 5) : 0; } return out; }
  function usable(model) { return !!(model && model.nets && model.nets.up && model.nets.dn && Array.isArray(model.mean) && model.mean.length === names(model.groups).length); }
  function probs(model, x) { if (!usable(model) || !x || x.length !== model.mean.length) return null; var z = scale(model, x); return { up: forward(model.nets.up, z), dn: forward(model.nets.dn, z) }; }
  // Where a probability stands among every company at the last scan: table is 101 probabilities, lowest to highest.
  function score(table, p) {
    if (!Array.isArray(table) || table.length < 2 || !(p >= 0)) return null;
    var lo = 0, hi = table.length; while (lo < hi) { var mid = (lo + hi) >> 1; if (table[mid] <= p) lo = mid + 1; else hi = mid; }
    return Math.max(0, Math.min(100, Math.round((lo - 0.5) * 100 / (table.length - 1))));
  }
  // The table itself, from every company's probability.
  function table(values) { var v = values.filter(function (x) { return x >= 0; }).sort(function (a, b) { return a - b; }), n = v.length, out = []; if (n < 20) return null; for (var k = 0; k <= 100; k++) out.push(v[Math.min(n - 1, Math.floor(k * (n - 1) / 100))]); return out; }   // kept exact: a rounded table would put a company below its own probability

  // The reading for the latest bar. star: what the last scan saved for every stock ({ q: { up, dn } }).
  function read(model, star, bars, marketBars, E, S, opts) {
    if (!usable(model)) return null;
    var P = bars && bars.c ? bars : prepare(bars), M = marketBars && marketBars.c ? marketBars : prepare(marketBars);
    var x = inputs(model, P, P.n - 1, M, E, S, opts); if (!x) return null;
    var p = probs(model, x); if (!p) return null;
    var q = star && star.q ? star.q : null;
    return { up: p.up, dn: p.dn, upScore: q ? score(q.up, p.up) : null, dnScore: q ? score(q.dn, p.dn) : null, day: P.day[P.n - 1], price: P.c[P.n - 1] };
  }

  var api = { HORIZON: HORIZON, MOVE: MOVE, YEAR: YEAR, names: names, dayNum: dayNum, prepare: prepare, priceInputs: priceInputs, marketInputs: marketInputs, at: at,
    filingsOf: filingsOf, eventsOf: eventsOf, eventInputs: eventInputs, shortInputs: shortInputs, inputs: inputs, forward: forward, scale: scale, usable: usable, probs: probs, score: score, table: table, read: read };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HSNeural = api;
})(typeof window !== 'undefined' ? window : this);
