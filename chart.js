/* Honest Screens price chart: candlesticks with zoom, scroll and time frames, plus chart reading done by plain rules.
   Bars are a day, a week or a month long; where the page can supply them, the 1D and 5D time frames show one-minute and
   five-minute candles, with the time of day along the bottom.

   HSChart.mount(element, bars)   draws the chart. bars = [[date 'YYYY-MM-DD', open, high, low, close, volume], ...], oldest first.
                                  open, high and low may be missing (null); the chart then draws a line of closing prices.
   HSChart.analyse(series, a, b)  the chart reading on bars a..b of a series: trendlines, the shape they make, and patterns.

   The chart reading is our own, worked out in the browser from the bars in view. It looks for swing highs and lows,
   fits a resistance line over the highs and a support line under the lows, and tests the swings against the textbook
   definitions of a few well known patterns. All of it is done on the logarithm of the price, so a pattern and its
   upside-down twin (double top and double bottom, bull flag and bear flag) are found by the same rule. */
(function (root) {
  'use strict';
  var DAY = 86400000;
  function num(v) { return typeof v === 'number' && isFinite(v); }
  function T(d) { return Date.parse(d + 'T00:00:00Z'); }

  // ------------------------------------------------------------------ the data
  // rows -> { d, t, o, h, l, c, v } per bar; candles: whether real highs and lows are present
  function prepare(rows) {
    var out = [], candles = 0;
    (rows || []).forEach(function (r) {
      var d = String(r[0] || '').slice(0, 10), c = +r[4]; if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !(c > 0)) return;
      var o = num(r[1]) && r[1] > 0 ? r[1] : null, h = num(r[2]) && r[2] > 0 ? r[2] : null, l = num(r[3]) && r[3] > 0 ? r[3] : null, full = o !== null && h !== null && l !== null;
      if (full) candles++;
      out.push({ d: d, t: T(d), o: full ? o : c, h: full ? Math.max(h, o, c) : c, l: full ? Math.min(l, o, c) : c, c: c, v: num(r[5]) && r[5] > 0 ? r[5] : 0 });
    });
    out.sort(function (a, b) { return a.t - b.t; });
    return { bars: out, candles: out.length > 0 && candles >= out.length * 0.9 };
  }
  // bars within the day: rows of [ 'YYYY-MM-DDTHH:MM' (New York time), open, high, low, close, volume ] -> the same bar
  // shape as above, each with its time of day (tm). Bars come out oldest first, one per minute stamp.
  function prepareIntra(rows) {
    var by = {}, full = 0;
    (rows || []).forEach(function (r) {
      var m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(String(r[0] || '')), c = +r[4]; if (!m || !(c > 0)) return;
      var o = num(r[1]) && r[1] > 0 ? r[1] : null, h = num(r[2]) && r[2] > 0 ? r[2] : null, l = num(r[3]) && r[3] > 0 ? r[3] : null, ok = o !== null && h !== null && l !== null;
      by[m[1] + m[2] + m[3]] = { d: m[1], tm: m[2] + ':' + m[3], t: T(m[1]) + (+m[2] * 60 + +m[3]) * 60000, o: ok ? o : c, h: ok ? Math.max(h, o, c) : c, l: ok ? Math.min(l, o, c) : c, c: c, v: num(r[5]) && r[5] > 0 ? r[5] : 0, full: ok };
    });
    var out = Object.keys(by).sort().map(function (k) { var b = by[k]; if (b.full) full++; delete b.full; return b; });
    return { bars: out, candles: out.length > 0 && full >= out.length * 0.9 };
  }
  // daily bars -> weekly ('W') or monthly ('M') bars
  function aggregate(bars, unit) {
    if (unit === 'D') return bars;
    var out = [], key = null;
    bars.forEach(function (b) {
      var k = unit === 'W' ? Math.floor((b.t / DAY + 3) / 7) : b.d.slice(0, 7);
      if (k !== key) { out.push({ d: b.d, t: b.t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }); key = k; }
      else { var x = out[out.length - 1]; x.d = b.d; x.t = b.t; x.h = Math.max(x.h, b.h); x.l = Math.min(x.l, b.l); x.c = b.c; x.v += b.v; }
    });
    return out;
  }
  function sma(bars, n) { var out = new Array(bars.length), s = 0; for (var i = 0; i < bars.length; i++) { s += bars[i].c; if (i >= n) s -= bars[i - n].c; out[i] = i >= n - 1 ? s / n : null; } return out; }
  // the series the chart reading works on: logarithms of high, low and close
  function series(bars) { return { hi: bars.map(function (b) { return Math.log(b.h); }), lo: bars.map(function (b) { return Math.log(b.l); }), cl: bars.map(function (b) { return Math.log(b.c); }), n: bars.length }; }
  function mirror(S) { return { hi: S.lo.map(function (v) { return -v; }), lo: S.hi.map(function (v) { return -v; }), cl: S.cl.map(function (v) { return -v; }), n: S.n, flip: true }; }

  // ------------------------------------------------------------------ swings
  // A swing high is a bar whose high is the highest of the w bars on each side; a swing low the same with lows.
  // Runs of highs (or lows) with no opposite swing between them are reduced to the most extreme one.
  function pivots(S, a, b, w) {
    var raw = [], i, j;
    for (i = a + 1; i <= b - 1; i++) {
      var isH = true, isL = true;
      for (j = Math.max(a, i - w); j <= Math.min(b, i + w); j++) {
        if (j === i) continue;
        if (S.hi[j] > S.hi[i] || (S.hi[j] === S.hi[i] && j < i)) isH = false;
        if (S.lo[j] < S.lo[i] || (S.lo[j] === S.lo[i] && j < i)) isL = false;
      }
      if (isH) raw.push({ i: i, y: S.hi[i], k: 'H' });
      if (isL) raw.push({ i: i, y: S.lo[i], k: 'L' });
    }
    var out = [];
    raw.forEach(function (p) {
      var last = out[out.length - 1];
      if (last && last.k === p.k) { if ((p.k === 'H' && p.y > last.y) || (p.k === 'L' && p.y < last.y)) out[out.length - 1] = p; }
      else out.push(p);
    });
    return out;
  }
  function median(a) { var v = a.slice().sort(function (x, y) { return x - y; }); return v.length ? v[Math.floor(v.length / 2)] : 0; }
  // how far apart two prices may be and still count as "the same level": about one and a half typical bars
  function tolerance(S, a, b) {
    var r = []; for (var i = Math.max(a, 1); i <= b; i++) r.push(Math.max(S.hi[i] - S.lo[i], Math.abs(S.cl[i] - S.cl[i - 1])));
    return Math.max(0.012, Math.min(0.05, 1.5 * median(r)));
  }

  // ------------------------------------------------------------------ trendlines
  // The best line through two swings of one kind that no later bar pokes through.
  // sign +1: resistance over the highs; sign -1: support under the lows.
  function fitLine(P, ext, a, b, sign, tol) {
    var best = null, n = b - a, minSpan = Math.max(5, Math.round(n * 0.15));
    for (var x = 0; x < P.length - 1; x++) for (var y = x + 1; y < P.length; y++) {
      var p = P[x], q = P[y]; if (q.i - p.i < minSpan) continue;
      var m = (q.y - p.y) / (q.i - p.i), ok = true, i;
      for (i = p.i; i <= b; i++) if (sign * (ext[i] - (p.y + m * (i - p.i))) > tol * 0.6) { ok = false; break; }
      if (!ok) continue;
      var touches = 0, near = 0, recent = 0; P.forEach(function (r) { if (r.i < p.i) return; var gap = Math.abs(r.y - (p.y + m * (r.i - p.i))); if (gap <= tol * 2.5) near++; if (gap <= tol * 0.6) { touches++; recent = r.i; } });
      if (near < 3) continue;               // two swings always make a line; it means something only when a third comes close to it
      if (recent < a + n * 0.5) continue;   // a line the price has not come back to in the later half of the view says nothing about now
      if (Math.abs(p.y + m * (b - p.i) - ext[b]) > Math.max(0.1, 4 * tol)) continue;   // nor does one the price has since left far behind
      var score = touches * 3 + 2 * (b - p.i) / n + 2 * (q.i - a) / n;
      if (!best || score > best.score) best = { i0: p.i, y0: p.y, m: m, touches: touches, score: score, last: q.i };
    }
    return best;
  }
  function at(line, i) { return line.y0 + line.m * (i - line.i0); }
  // what the two lines make together
  function shape(res, sup, a, b, tol) {
    var n = b - a, flat = Math.max(0.035, 1.5 * tol), dr = res.m * n, ds = sup.m * n;
    var kr = Math.abs(dr) < flat ? 0 : dr > 0 ? 1 : -1, ks = Math.abs(ds) < flat ? 0 : ds > 0 ? 1 : -1;
    var from = Math.max(res.i0, sup.i0), g0 = at(res, from) - at(sup, from), g1 = at(res, b) - at(sup, b);
    if (!(g0 > 0) || !(g1 > 0)) return null;
    var closing = g1 < g0 * 0.65, widening = g1 > g0 * 1.5;
    if (kr === 0 && ks === 1 && closing) return { name: 'Ascending triangle', bias: 'bullish', note: 'A flat ceiling with rising lows under it. Buyers are stepping in at higher prices each time; a close above the ceiling would confirm it.' };
    if (kr === -1 && ks === 0 && closing) return { name: 'Descending triangle', bias: 'bearish', note: 'A flat floor with falling highs above it. Sellers are stepping in at lower prices each time; a close below the floor would confirm it.' };
    if (kr === -1 && ks === 1) return { name: 'Symmetrical triangle', bias: 'neutral', note: 'Falling highs and rising lows squeezing the price into a point. It usually resolves in the direction of the move that led into it.' };
    if (kr === 1 && ks === 1) return closing ? { name: 'Rising wedge', bias: 'bearish', note: 'Highs and lows are both rising, but the lows are rising faster, so the advance is narrowing. Often breaks down.' }
      : widening ? null : { name: 'Rising channel', bias: 'bullish', note: 'Highs and lows are rising at about the same pace. The trend is up while the price holds above the lower line.' };
    if (kr === -1 && ks === -1) return closing ? { name: 'Falling wedge', bias: 'bullish', note: 'Highs and lows are both falling, but the highs are falling faster, so the decline is narrowing. Often breaks up.' }
      : widening ? null : { name: 'Falling channel', bias: 'bearish', note: 'Highs and lows are falling at about the same pace. The trend is down while the price stays under the upper line.' };
    if (kr === 0 && ks === 0) return { name: 'Trading range', bias: 'neutral', note: 'The price is moving sideways between a flat ceiling and a flat floor.' };
    return null;
  }

  // ------------------------------------------------------------------ patterns (each written once, for the version that tops out or breaks up)
  function lowest(S, a, b) { var m = a; for (var i = a; i <= b; i++) if (S.lo[i] < S.lo[m]) m = i; return m; }
  function highest(S, a, b) { var m = a; for (var i = a; i <= b; i++) if (S.hi[i] > S.hi[m]) m = i; return m; }
  // double top, triple top, head and shoulders
  function tops(S, PV, a, b, tol) {
    var out = [], minGap = Math.max(4, Math.round((b - a) * 0.04));
    function rose(k, floor) {   // the price climbed into the pattern from clearly below its neckline
      var first = PV[k], prev = PV[k - 1], from = Math.max(a, first.i - Math.max(10, Math.round((b - a) * 0.25)));
      return (prev && prev.k === 'L' && prev.y < floor - tol) || S.lo[lowest(S, from, first.i)] < floor - tol;
    }
    function after(last, peak, neck) {   // null if the price has since climbed back over the peaks; else whether it has closed below the neckline
      var broke = false;
      for (var i = last.i + 1; i <= b; i++) { if (S.hi[i] > peak + tol * 0.5) return null; if (S.cl[i] < neck(i)) broke = true; }
      return { broke: broke };
    }
    for (var k = 0; k < PV.length; k++) {
      if (PV[k].k !== 'H') continue;
      var h1 = PV[k], l1 = PV[k + 1], h2 = PV[k + 2], l2 = PV[k + 3], h3 = PV[k + 4], st, neck;
      if (h1 && l1 && h2 && l2 && h3) {
        var hs = [h1.y, h2.y, h3.y], top = Math.max.apply(null, hs), low = Math.min.apply(null, hs), floor = Math.min(l1.y, l2.y);
        if (h2.i - h1.i >= minGap && h3.i - h2.i >= minGap && Math.abs(l1.y - l2.y) <= 3 * tol && rose(k, floor)) {
          if (top - low <= 1.3 * tol && low - Math.max(l1.y, l2.y) >= 2 * tol) {
            st = after(h3, top, function () { return floor; });
            if (st) { out.push({ type: 'triple', pts: [h1, l1, h2, l2, h3], neck: [l1.i, floor, b, floor], peak: top, floor: floor, broke: st.broke, i0: h1.i, i1: h3.i }); continue; }
          }
          if (h2.y - Math.max(h1.y, h3.y) >= 1.2 * tol && Math.abs(h1.y - h3.y) <= 2.5 * tol && Math.min(h1.y, h3.y) - Math.max(l1.y, l2.y) >= tol) {
            var m = (l2.y - l1.y) / (l2.i - l1.i); neck = function (i) { return l1.y + m * (i - l1.i); };
            st = after(h3, h2.y, neck);
            if (st) { out.push({ type: 'hs', pts: [h1, l1, h2, l2, h3], neck: [l1.i, l1.y, b, neck(b)], peak: h2.y, floor: neck(b), broke: st.broke, i0: h1.i, i1: h3.i }); continue; }
          }
        }
      }
      if (h1 && l1 && h2 && h2.i - h1.i >= minGap && Math.abs(h1.y - h2.y) <= tol && Math.min(h1.y, h2.y) - l1.y >= 2.2 * tol && rose(k, l1.y)) {
        st = after(h2, Math.max(h1.y, h2.y), function () { return l1.y; });
        if (st) out.push({ type: 'double', pts: [h1, l1, h2], neck: [l1.i, l1.y, b, l1.y], peak: Math.max(h1.y, h2.y), floor: l1.y, broke: st.broke, i0: h1.i, i1: h2.i });
      }
    }
    return out;
  }
  // bull flag: a sharp run up (the pole), then a short, shallow drift sideways or down (the flag), ending at the last bar in view
  function flag(S, a, b, tol) {
    var best = null, n = b - a;
    for (var f = 5; f <= Math.min(25, Math.floor(n / 3)); f++) {
      var top = highest(S, b - f - 2, b - f + 1); if (top < a + 3) continue;
      for (var p = 3; p <= Math.min(20, top - a); p++) {
        var start = top - p, rise = S.hi[top] - S.lo[start];
        if (rise < Math.max(0.07, 4 * tol) || lowest(S, start, top) !== start) continue;
        var fl = lowest(S, top + 1, b), fh = highest(S, top + 1, b), range = S.hi[fh] - S.lo[fl];
        if (b - top < 4 || S.hi[fh] > S.hi[top] + 0.3 * tol || S.lo[fl] < S.hi[top] - 0.5 * rise || range > 0.45 * rise) continue;
        // drift of the closes inside the flag (least-squares slope): flat or down, never steeply up
        var cnt = b - top, sx = 0, sy = 0, sxx = 0, sxy = 0; for (var i = top + 1; i <= b; i++) { var x = i - top; sx += x; sy += S.cl[i]; sxx += x * x; sxy += x * S.cl[i]; }
        var slope = (cnt * sxy - sx * sy) / (cnt * sxx - sx * sx);
        if (slope * cnt > 0.15 * rise || slope * cnt < -0.5 * rise) continue;
        var score = rise - range - 0.002 * p;
        if (!best || score > best.score) { var up = -Infinity, dn = Infinity; for (i = top + 1; i <= b; i++) { up = Math.max(up, S.hi[i] - slope * (i - top)); dn = Math.min(dn, S.lo[i] - slope * (i - top)); }
          best = { type: 'flag', score: score, pole: [start, S.lo[start], top, S.hi[top]], upper: [top + 1, up + slope, b, up + slope * cnt], lower: [top + 1, dn + slope, b, dn + slope * cnt], peak: S.hi[top], rise: rise, i0: start, i1: b }; }
      }
    }
    return best;
  }
  // cup with handle: two rims at about the same price with a rounded dip between them, then a small dip (the handle) that is still going on
  function cup(S, PV, a, b, tol) {
    var best = null, H = PV.filter(function (p) { return p.k === 'H'; });
    H.forEach(function (R) {
      var hl = b - R.i; if (hl < 3 || hl > 40) return;
      var hm = lowest(S, R.i + 1, b), hh = highest(S, R.i + 1, b);
      if (S.hi[hh] > R.y + 0.5 * tol) return;
      H.forEach(function (Lr) {
        var len = R.i - Lr.i; if (len < 20 || hl > len * 0.6) return;
        if (Math.abs(Lr.y - R.y) > 2.5 * tol) return;
        var bi = lowest(S, Lr.i + 1, R.i - 1), rim = Math.min(Lr.y, R.y), depth = rim - S.lo[bi], pos = (bi - Lr.i) / len;
        if (depth < Math.max(0.1, 4 * tol) || depth > 0.6 || pos < 0.25 || pos > 0.75) return;
        if (S.hi[highest(S, Lr.i + 1, R.i - 1)] > Math.max(Lr.y, R.y) + 0.3 * tol) return;
        var under = 0; for (var i = Lr.i + 1; i < R.i; i++) if (S.cl[i] < rim - 0.5 * depth) under++;
        if (under / (len - 1) < 0.3) return;                                   // a rounded base spends time near the bottom; a V does not
        var hd = R.y - S.lo[hm]; if (hd < 0.4 * tol || hd > 0.5 * depth) return;   // the handle is a small dip, in the upper half of the cup
        if (!best || len > best.len) best = { type: 'cup', len: len, left: Lr, right: R, bottom: { i: bi, y: S.lo[bi] }, handle: [R.i, R.y, hm, S.lo[hm], b], rim: Math.max(Lr.y, R.y), depth: depth, i0: Lr.i, i1: b };
      });
    });
    return best;
  }

  // ------------------------------------------------------------------ the whole reading for bars a..b
  var NAMES = {
    double: [['Double top', 'bearish', 'Two peaks at about the same price with a dip between them.'], ['Double bottom', 'bullish', 'Two lows at about the same price with a bounce between them.']],
    triple: [['Triple top', 'bearish', 'Three peaks at about the same price.'], ['Triple bottom', 'bullish', 'Three lows at about the same price.']],
    hs: [['Head and shoulders', 'bearish', 'A high peak (the head) between two lower peaks (the shoulders).'], ['Inverted head and shoulders', 'bullish', 'A deep low (the head) between two shallower lows (the shoulders).']],
    flag: [['Bull flag', 'bullish', 'A sharp run up, then a short, shallow drift. The run often resumes if the price closes above the top of the flag.'], ['Bear flag', 'bearish', 'A sharp drop, then a short, shallow drift. The drop often resumes if the price closes below the bottom of the flag.']],
    cup: [['Cup with handle', 'bullish', 'A rounded dip back to the earlier high, then a small pullback. A close above the rim would confirm it.'], ['Inverted cup with handle', 'bearish', 'A rounded rise back down to the earlier low, then a small bounce. A close below the rim would confirm it.']]
  };
  function analyse(S0, a, b) {
    var n = b - a + 1, out = { patterns: [], lines: [], shape: null, pivots: [] };
    if (!S0 || !(n >= 30)) return out;
    var w = Math.max(2, Math.round(n / 40)), tol = tolerance(S0, a, b), price = function (y, flip) { return Math.exp(flip ? -y : y); };
    var PV = pivots(S0, a, b, w); out.pivots = PV; out.tol = tol;
    // trendlines and the shape they make
    var res = fitLine(PV.filter(function (p) { return p.k === 'H'; }), S0.hi, a, b, 1, tol), sup = fitLine(PV.filter(function (p) { return p.k === 'L'; }), S0.lo, a, b, -1, tol);
    [[res, 'resistance'], [sup, 'support']].forEach(function (x) { if (x[0]) out.lines.push({ kind: x[1], i0: x[0].i0, p0: Math.exp(x[0].y0), i1: b, p1: Math.exp(at(x[0], b)), touches: x[0].touches, dir: Math.abs(x[0].m * (b - a)) < Math.max(0.035, 1.5 * tol) ? 'flat' : x[0].m > 0 ? 'rising' : 'falling' }); });
    if (res && sup && S0.cl[b] <= at(res, b) + tol && S0.cl[b] >= at(sup, b) - tol) out.shape = shape(res, sup, a, b, tol);
    // patterns, on the series as it is and upside down
    [S0, mirror(S0)].forEach(function (S) {
      var flip = !!S.flip, P = flip ? pivots(S, a, b, w) : PV, pt = function (p) { return { i: p.i, p: price(p.y, flip) }; }, ln = function (l) { return { i0: l[0], p0: price(l[1], flip), i1: l[2], p1: price(l[3], flip) }; };
      tops(S, P, a, b, tol).forEach(function (t) {
        var nm = NAMES[t.type][flip ? 1 : 0], neck = price(t.floor, flip);
        out.patterns.push({ type: t.type, name: nm[0], bias: nm[1], state: t.broke ? 'confirmed' : 'forming', i0: t.i0, i1: t.i1, path: t.pts.map(pt), neck: ln(t.neck), marks: t.type === 'hs' ? ['S', 'H', 'S'] : t.type === 'triple' ? ['1', '2', '3'] : ['1', '2'], level: neck,
          note: nm[2] + (t.broke ? ' The price has closed ' + (flip ? 'above' : 'below') + ' the neckline, which confirms it.' : ' It is confirmed only if the price closes ' + (flip ? 'above' : 'below') + ' the neckline, near ' + money(neck) + '.') });
      });
      var f = flag(S, a, b, tol);
      if (f) { var fn = NAMES.flag[flip ? 1 : 0]; out.patterns.push({ type: 'flag', name: fn[0], bias: fn[1], state: 'forming', i0: f.i0, i1: f.i1, segs: [ln(f.pole), ln(f.upper), ln(f.lower)], level: price(f.peak, flip), note: fn[2] }); }
      var c = cup(S, P, a, b, tol);
      if (c) { var cn = NAMES.cup[flip ? 1 : 0], curve = [], steps = 24;
        // a smooth bowl through the two rims and the bottom, for drawing
        for (var s = 0; s <= steps; s++) { var u = s / steps, i = c.left.i + u * (c.right.i - c.left.i), ub = (c.bottom.i - c.left.i) / (c.right.i - c.left.i), rimY = c.left.y + u * (c.right.y - c.left.y);
          var dip = u <= ub ? u / ub : (1 - u) / (1 - ub); curve.push({ i: i, p: price(rimY - (rimY - c.bottom.y) * Math.sin(dip * Math.PI / 2), flip) }); }
        out.patterns.push({ type: 'cup', name: cn[0], bias: cn[1], state: 'forming', i0: c.i0, i1: c.i1, path: curve, smooth: true, segs: [{ i0: c.handle[0], p0: price(c.handle[1], flip), i1: c.handle[2], p1: price(c.handle[3], flip) }, { i0: c.handle[2], p0: price(c.handle[3], flip), i1: c.handle[4], p1: price(S.cl[c.handle[4]], flip) }],
          neck: { i0: c.left.i, p0: price(c.rim, flip), i1: b, p1: price(c.rim, flip) }, level: price(c.rim, flip), note: cn[2] }); }
    });
    // Where two patterns cover the same stretch, the fuller one wins (a head and shoulders over a flag made of its right shoulder),
    // and between equals the one that ends later. At most three are kept, shown newest first.
    var RANK = { hs: 5, triple: 4, cup: 3, double: 2, flag: 1 };
    out.patterns.sort(function (x, y) { return RANK[y.type] - RANK[x.type] || y.i1 - x.i1 || x.i0 - y.i0; });
    var kept = []; out.patterns.forEach(function (p) { var clash = kept.some(function (k) { var ov = Math.min(k.i1, p.i1) - Math.max(k.i0, p.i0); return ov > 0.5 * Math.min(k.i1 - k.i0, p.i1 - p.i0); }); if (!clash && kept.length < 3) kept.push(p); });
    out.patterns = kept.sort(function (x, y) { return y.i1 - x.i1; });
    return out;
  }

  // ------------------------------------------------------------------ Elliott waves
  // A wave count on the bars in view: a five-wave move (1-2-3-4-5) in the direction of the trend, and the three-wave
  // correction (A-B-C) that follows it. The count has to obey the three hard rules of the method:
  //   wave 2 never goes back past the start of wave 1; wave 3 is never the shortest of waves 1, 3 and 5; and wave 4
  //   never enters the price range of wave 1.
  // Among the counts that obey them and run up to the latest bar, the one that best fits the usual proportions
  // (how deep waves 2 and 4 pull back, how far waves 3 and 5 reach) and covers most of the view is shown.
  // Everything is measured on a percentage (log) scale, like the rest of the chart reading.

  // Alternating swing highs and lows that reverse by at least th. The last one is the running extreme (not yet confirmed).
  function zigzag(S, a, b, th) {
    var out = [], up = null, eH = a, eL = a, cur = a, i;
    for (i = a + 1; i <= b; i++) {
      if (up === null) {
        if (S.hi[i] > S.hi[eH]) eH = i;
        if (S.lo[i] < S.lo[eL]) eL = i;
        if (S.hi[eH] - S.lo[eL] >= th && eH !== eL) {
          if (eL < eH) { out.push({ i: eL, y: S.lo[eL], k: 'L' }); up = true; cur = eH; } else { out.push({ i: eH, y: S.hi[eH], k: 'H' }); up = false; cur = eL; }
        }
      } else if (up) {
        if (S.hi[i] > S.hi[cur]) cur = i; else if (S.hi[cur] - S.lo[i] >= th) { out.push({ i: cur, y: S.hi[cur], k: 'H' }); up = false; cur = i; }
      } else {
        if (S.lo[i] < S.lo[cur]) cur = i; else if (S.hi[i] - S.lo[cur] >= th) { out.push({ i: cur, y: S.lo[cur], k: 'L' }); up = true; cur = i; }
      }
    }
    if (up !== null) out.push({ i: cur, y: up ? S.hi[cur] : S.lo[cur], k: up ? 'H' : 'L', live: true });
    return out;
  }
  // 0 below a, rising to 1 at b, 1 up to c, falling to 0 at d
  function tri(x, a, b, c, d) { return x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x <= c ? 1 : (d - x) / (d - c); }
  // Every wave runs from one extreme to the other: nothing between its two ends goes beyond either of them.
  function clean(V, u, w) { var lo = Math.min(V[u], V[w]), hi = Math.max(V[u], V[w]); for (var j = u + 1; j < w; j++) if (V[j] <= lo || V[j] >= hi) return false; return true; }
  // How well a count fits the usual proportions, 0 to 1. v: the wave ends on a scale where the five-wave move rises; t: their bars.
  function fitScore(v, t, live) {
    var n = v.length - 1, s = [], w1 = v[1] - v[0], w2 = v[1] - v[2], w3 = v[3] - v[2], done = function (k) { return !(live && k === n); };
    s.push(tri(w2 / w1, 0.14, 0.382, 0.72, 0.98));
    if (done(3)) s.push(tri(w3 / w1, 0.95, 1.3, 2.8, 5)); else s.push(w3 >= w1 ? 0.8 : 0.45);
    if (n >= 4) { var w4 = v[3] - v[4]; if (done(4)) { s.push(tri(w4 / w3, 0.08, 0.2, 0.46, 0.7)); s.push(Math.abs(w2 / w1 - w4 / w3) >= 0.1 ? 1 : 0.6); } else s.push(w4 / w3 <= 0.5 ? 0.8 : 0.5); }
    if (n >= 5) { var w5 = v[5] - v[4]; if (done(5)) s.push(tri(w5 / w1, 0.25, 0.5, 1.75, 3)); else s.push(0.7); }
    if (n >= 6) { var whole = v[5] - v[0], wA = v[5] - v[6]; if (done(6)) s.push(tri(wA / whole, 0.07, 0.18, 0.5, 0.85)); else s.push(0.7);
      if (n >= 7) { var wB = v[7] - v[6]; if (done(7)) s.push(tri(wB / wA, 0.18, 0.36, 0.82, 0.99)); else s.push(0.7);
        if (n >= 8) { var wC = v[7] - v[8]; if (done(8)) { s.push(tri(wC / wA, 0.5, 0.8, 1.75, 2.9)); s.push(tri((v[5] - v[8]) / whole, 0.2, 0.36, 0.68, 0.98)); } else s.push(0.7); } } }
    // no wave a small fraction of the time its neighbours take
    var d = [], k; for (k = 1; k <= n; k++) d.push(Math.max(1, t[k] - t[k - 1])); var dl = d.slice(0, live ? d.length - 1 : d.length);
    if (dl.length > 1) s.push(Math.max.apply(null, dl) / Math.min.apply(null, dl) <= 12 ? 1 : 0.55);
    return s.reduce(function (x, y) { return x + y; }, 0) / s.length;
  }
  // All counts on the swings Z that obey the hard rules. sign +1: a rising five-wave move; -1: a falling one.
  //   open  (the main count): any start, must end on the last swing, which may be any wave from 3 onwards
  //   fixed (a wave inside a wave): from the first swing to the last, complete; kind 5 = five waves, 3 = three waves
  function counts(Z, sign, fixed, kind) {
    var n = Z.length, V = Z.map(function (p) { return sign * p.y; }), low = function (j) { return Z[j].k === (sign > 0 ? 'L' : 'H'); }, last = n - 1, out = [];
    var keep = function (ix, live) { out.push({ ix: ix.slice(), live: live }); };
    // the swings that could end the wave starting at "from"; once a swing goes back past that start, no later one can
    var nexts = function (from, wantLow, test) { var r = []; for (var j = from + 1; j < n; j++) { if (wantLow ? V[j] >= V[from] : V[j] <= V[from]) break; if (low(j) !== wantLow || !clean(V, from, j)) continue; if (test(j)) r.push(j); } return r; };
    if (fixed && kind === 3) {
      // a three-wave move from the first swing up to the last: a up, b part of the way back, c beyond the end of a
      if (n < 4 || !low(0) || low(last)) return out;
      nexts(0, false, function (j) { return j < last && V[j] < V[last]; }).forEach(function (pa) {
        nexts(pa, true, function (j) { return j < last && V[j] > V[0]; }).forEach(function (pb) { if (clean(V, pb, last)) keep([0, pa, pb, last], false); }); });
      return out;
    }
    var starts = []; if (fixed) { if (n >= 6 && low(0) && !low(last)) starts.push(0); } else for (var s0 = 0; s0 < n - 3; s0++) if (low(s0)) starts.push(s0);
    starts.forEach(function (p0) {
      nexts(p0, false, function () { return true; }).forEach(function (p1) {
        nexts(p1, true, function (j) { return V[j] > V[p0]; }).forEach(function (p2) {                       // rule: wave 2 holds above the start of wave 1
          nexts(p2, false, function (j) { return V[j] > V[p1]; }).forEach(function (p3) {
            if (!fixed && p3 === last) { keep([p0, p1, p2, p3], true); return; }
            nexts(p3, true, function (j) { return V[j] > V[p1]; }).forEach(function (p4) {                   // rule: wave 4 stays out of wave 1
              if (!fixed && p4 === last) { keep([p0, p1, p2, p3, p4], true); return; }
              nexts(p4, false, function () { return true; }).forEach(function (p5) {
                var w1 = V[p1] - V[p0], w3 = V[p3] - V[p2], w5 = V[p5] - V[p4], live5 = !fixed && p5 === last;
                if (!live5 && V[p5] <= V[p3]) return;                                                       // a finished fifth wave ends beyond the third
                if (!live5 && w3 < w1 && w3 < w5) return;                                                   // rule: wave 3 is never the shortest
                if (live5 && w3 < w1 && w3 < w5) return;
                if (fixed) { if (p5 === last) keep([p0, p1, p2, p3, p4, p5], false); return; }
                if (live5) { keep([p0, p1, p2, p3, p4, p5], true); return; }
                nexts(p5, true, function (j) { return V[j] > V[p0]; }).forEach(function (pa) {              // the correction does not undo the whole move
                  if (pa === last) { keep([p0, p1, p2, p3, p4, p5, pa], true); return; }
                  nexts(pa, false, function (j) { return V[j] < V[p5]; }).forEach(function (pb) {
                    if (pb === last) { keep([p0, p1, p2, p3, p4, p5, pa, pb], true); return; }
                    nexts(pb, true, function (j) { return V[j] > V[p0] && j === last; }).forEach(function (pc) { keep([p0, p1, p2, p3, p4, p5, pa, pb, pc], true); });
                  });
                });
              });
            });
          });
        });
      });
    });
    return out;
  }
  var EW_LABELS = ['0', '1', '2', '3', '4', '5', 'A', 'B', 'C'], EW_SUB5 = ['', 'i', 'ii', 'iii', 'iv', 'v'], EW_SUB3 = ['', 'a', 'b', 'c'], EW_STAGE = [0, 0, 0, 0.6, 0.8, 0.95, 1, 1, 1.05];
  function waves(S, a, b) {
    var n = b - a + 1, none = { ok: false, points: [], sub: [], levels: [] };
    if (!S || !(n >= 40)) return none;
    var tol = tolerance(S, a, b), best = null;
    [1.5, 2.2, 3.2, 4.6, 6.6, 9.5, 14, 20].forEach(function (m) {
      var Z = zigzag(S, a, b, tol * m); if (Z.length < 4 || Z.length > 44) return;
      [1, -1].forEach(function (sign) {
        counts(Z, sign, false).forEach(function (c) {
          var v = c.ix.map(function (j) { return sign * Z[j].y; }), t = c.ix.map(function (j) { return Z[j].i; }), fit = fitScore(v, t, true);
          if (fit < 0.42) return;
          var cover = Math.min(1, (t[t.length - 1] - t[0]) / (n - 1)), score = fit * (0.4 + 0.6 * cover) * EW_STAGE[c.ix.length - 1];
          if (!best || score > best.score) best = { score: score, fit: fit, sign: sign, th: tol * m, pts: c.ix.map(function (j) { return Z[j]; }) };
        });
      });
    });
    if (!best) return none;
    var P = best.pts, sign = best.sign, k = P.length - 1, price = function (y) { return Math.exp(y); }, up = sign > 0;
    var out = { ok: true, dir: up ? 'up' : 'down', stage: EW_LABELS[k], fit: best.fit, points: P.map(function (p, j) { return { i: p.i, p: price(p.y), k: p.k, label: EW_LABELS[j], live: j === k }; }), sub: [], subPaths: [], levels: [] };
    // one level down: five waves inside each wave that moves with its larger wave, three inside each that moves against it
    for (var j = 1; j <= k; j++) {
      var u = P[j - 1], w = P[j]; if (w.i - u.i < 12 || (j === k)) continue;
      var rising = w.y > u.y, motive = j === 1 || j === 3 || j === 5 || j === 6 || j === 8, found = null;
      [0.5, 0.36, 0.26, 0.18, 0.12, 0.08].some(function (f) {
        var Zs = zigzag(S, u.i, w.i, Math.max(tol * 0.8, Math.abs(w.y - u.y) * f)); if (Zs.length < (motive ? 6 : 4) || Zs.length > 30 || Zs[0].i !== u.i || Zs[Zs.length - 1].i !== w.i) return false;
        var sg = rising ? 1 : -1, cs = counts(Zs, sg, true, motive ? 5 : 3), top = null;
        cs.forEach(function (c) { var v = c.ix.map(function (q) { return sg * Zs[q].y; }), t = c.ix.map(function (q) { return Zs[q].i; }), f2;
          if (motive) f2 = fitScore(v, t, false); else { var wa = v[1] - v[0], wb = v[1] - v[2], wc = v[3] - v[2]; f2 = (tri(wb / wa, 0.18, 0.36, 0.82, 0.99) + tri(wc / wa, 0.5, 0.8, 1.75, 2.9)) / 2; }
          if (f2 >= 0.5 && (!top || f2 > top.f)) top = { f: f2, pts: c.ix.map(function (q) { return Zs[q]; }) }; });
        if (top) { found = top; return true; } return false;
      });
      if (found) { var names = motive ? EW_SUB5 : EW_SUB3; out.subPaths.push(found.pts.map(function (q) { return { i: q.i, p: price(q.y) }; }));
        found.pts.forEach(function (q, x) { if (x > 0 && x < found.pts.length - 1) out.sub.push({ i: q.i, p: price(q.y), k: q.k, label: names[x], of: EW_LABELS[j] }); }); }
    }
    // where the wave under way usually ends, and the price at which this count stops being valid
    var y = P.map(function (p) { return p.y; }), L = function (yy, text, kind) { out.levels.push({ p: price(yy), text: text, kind: kind || 'target' }); }, d = up ? 1 : -1;
    var W1 = Math.abs(y[1] - y[0]), W3 = k >= 3 ? Math.abs(y[3] - y[2]) : 0;
    if (k === 3) { [1, 1.618, 2.618].forEach(function (r) { L(y[2] + d * r * W1, r + ' \u00d7 wave 1'); }); L(y[0], 'start of wave 1', 'invalid'); }
    if (k === 4) { [0.236, 0.382, 0.5].forEach(function (r) { L(y[3] - d * r * W3, Math.round(r * 1000) / 10 + '% of wave 3'); }); L(y[1], 'end of wave 1', 'invalid'); }
    if (k === 5) { [0.618, 1].forEach(function (r) { L(y[4] + d * r * W1, r + ' \u00d7 wave 1'); }); L(y[4] + d * 0.618 * Math.abs(y[3] - y[0]), '0.618 \u00d7 waves 1 to 3'); L(y[1], 'end of wave 1', 'invalid'); }
    if (k >= 6) { var whole = Math.abs(y[5] - y[0]);
      if (k === 6) { [0.382, 0.5, 0.618].forEach(function (r) { L(y[5] - d * r * whole, Math.round(r * 1000) / 10 + '% of the move'); }); L(y[0], 'start of wave 1', 'invalid'); }
      if (k === 7) { var WA = Math.abs(y[6] - y[5]); [0.5, 0.618, 0.786].forEach(function (r) { L(y[6] + d * r * WA, Math.round(r * 1000) / 10 + '% of wave A'); }); L(y[5], 'end of wave 5', 'invalid'); }
      if (k === 8) { var WA2 = Math.abs(y[6] - y[5]); [1, 1.618].forEach(function (r) { L(y[7] - d * r * WA2, r + ' \u00d7 wave A'); }); L(y[5] - d * 0.618 * whole, '61.8% of the move'); L(y[0], 'start of wave 1', 'invalid'); } }
    // in words
    var pct = function (r) { return Math.round(r * 100) + '%'; }, times = function (r) { return (Math.round(r * 10) / 10) + ' times'; }, facts = [];
    facts.push('Wave 2 gave back ' + pct((Math.abs(y[1] - y[2])) / W1) + ' of wave 1.');
    if (k >= 4) facts.push('Wave 3 was ' + times(W3 / W1) + ' wave 1.');
    if (k >= 5) facts.push('Wave 4 gave back ' + pct(Math.abs(y[3] - y[4]) / W3) + ' of wave 3.');
    if (k >= 7) facts.push('Wave A gave back ' + pct(Math.abs(y[5] - y[6]) / Math.abs(y[5] - y[0])) + ' of the five-wave move.');
    var now = ['', '', '', 'Wave 3, usually the strongest, is under way.', 'Wave 4, a pause against the move, is under way.', 'Wave 5, the last leg of the move, is under way.',
      'The five waves look complete, and wave A of an A-B-C correction is under way.', 'Wave B, a partial recovery inside the correction, is under way.', 'Wave C, the last leg of the correction, is under way.'][k];
    out.name = (up ? 'Rising' : 'Falling') + ' five-wave move' + (k >= 6 ? ', then a correction' : '');
    // which way the wave under way points: waves 3 and 5 with the move, A and C against it; 4 and B are pauses
    out.bias = k === 3 || k === 5 ? (up ? 'bullish' : 'bearish') : k === 6 || k === 8 ? (up ? 'bearish' : 'bullish') : 'neutral';
    out.now = now; out.facts = facts.join(' '); out.quality = best.fit >= 0.75 ? 'close' : best.fit >= 0.58 ? 'fair' : 'loose';
    return out;
  }

  // ------------------------------------------------------------------ words and numbers
  function money(v) { return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function vol(v) { return v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : String(Math.round(v)); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(d) { var p = d.split('-'); return MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
  function clock(tm) { var h = +tm.slice(0, 2), m = tm.slice(3, 5); return (h % 12 || 12) + ':' + m + (h < 12 ? ' AM' : ' PM'); }   // '14:05' -> '2:05 PM'
  // a bar's date, with its time of day when the bar is shorter than a day
  function stamp(b) { return day(b.d) + (b.tm ? ', ' + clock(b.tm) : ''); }
  var WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var INTRA = { '1D': ['1m', 'one-minute'], '5D': ['5m', 'five-minute'] };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ------------------------------------------------------------------ the chart on the page
  var RANGES = [['1M', 31], ['3M', 92], ['6M', 183], ['YTD', 0], ['1Y', 366], ['2Y', 731], ['5Y', 1827], ['Max', -1]];
  var UNITS = [['D', 'Day'], ['W', 'Week'], ['M', 'Month']];
  var COL = { up: '#0f7f52', dn: '#c5303d', ma: ['#d98300', '#1d4ed8', '#7a4fd0'], bb: '#0d9488', rsi: '#334155', ema: ['#c2410c', '#0369a1'], vwap: '#7a4fd0', area: '#1d4ed8', areaFill: 'rgba(29,78,216,.22)', upSoft: 'rgba(15,127,82,.6)', dnSoft: 'rgba(197,48,61,.6)', band: 'rgba(51,65,85,.06)', res: '#c5303d', sup: '#0f7f52', pat: '#172a6e', ew: '#b8257a' };
  // on the dark professional look the same marks are drawn in brighter inks
  if (root.HSPro && root.HSPro.on) { COL.up = '#52d8ab'; COL.dn = '#ff8175'; COL.ma = ['#f1cb58', '#7fb4ff', '#c4a7ff']; COL.res = '#ff8175'; COL.sup = '#52d8ab'; COL.pat = '#f4f6fd'; COL.ew = '#f08cc4'; COL.bb = '#5eead4'; COL.rsi = '#d9d8cd'; COL.ema = ['#fb923c', '#38bdf8']; COL.vwap = '#c4a7ff'; COL.area = '#f1cb58'; COL.areaFill = 'rgba(241,203,88,.25)'; COL.upSoft = 'rgba(82,216,171,.7)'; COL.dnSoft = 'rgba(255,129,117,.7)'; COL.band = 'rgba(244,246,253,.05)'; }
  var EW_KEY = 'hs.chart.waves';   // whether the Elliott wave count is switched on is remembered in this browser
  var MA = [20, 50, 200];
  // Professional mode (the switch in the bar across the top) adds to the page's own chart: a choice of how the price
  // is drawn, a set of studies, and the stock's symbol over the chart. The reader's choices are kept in this browser.
  //   how the price is drawn   candles, Heikin-Ashi candles, open-high-low-close bars, a line, or a filled line
  //   over the price           exponential averages (9 and 21 bars), Bollinger bands (20 bars, 2 standard deviations),
  //                            and on the 1D and 5D charts the volume-weighted average price of each day
  //   in strips under it       RSI (Wilder, 14), MACD (12, 26, 9), stochastic (14, 3), velocity (the first derivative:
  //                            the smoothed percent change a bar), acceleration (the second derivative: the change in
  //                            velocity from bar to bar), average true range (Wilder, 14) and on-balance volume
  var PRO_KEY = 'hs.chart.pro', RSI_N = 14, BB_N = 20, BB_K = 2, STRIP_H = 84;
  var TYPES = [['candles', 'Candles'], ['heikin', 'Heikin-Ashi'], ['bars', 'OHLC bars'], ['line', 'Line'], ['area', 'Area']];
  var OVERS = [['ema', 'EMA 9 and 21'], ['bb', 'Bollinger bands 20, 2'], ['vwap', 'VWAP (1D and 5D charts)']];
  var STRIPS = [['rsi', 'RSI 14'], ['macd', 'MACD 12, 26, 9'], ['stoch', 'Stochastic 14, 3'], ['vel', 'Velocity (1st derivative)'], ['accel', 'Acceleration (2nd derivative)'], ['atr', 'ATR 14'], ['obv', 'On-balance volume']];
  function rsi(bars, n) {
    var out = new Array(bars.length), g = 0, l = 0;
    for (var i = 0; i < bars.length; i++) { out[i] = null; if (i === 0) continue;
      var ch = bars[i].c - bars[i - 1].c, u = ch > 0 ? ch : 0, dn = ch < 0 ? -ch : 0;
      if (i <= n) { g += u; l += dn; if (i < n) continue; g /= n; l /= n; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + dn) / n; }
      out[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); }
    return out;
  }
  function boll(bars, n, k) {
    var out = new Array(bars.length), sum = 0, sq = 0;
    for (var i = 0; i < bars.length; i++) { var c = bars[i].c; sum += c; sq += c * c; if (i >= n) { var o = bars[i - n].c; sum -= o; sq -= o * o; }
      if (i >= n - 1) { var m = sum / n, sd = Math.sqrt(Math.max(0, sq / n - m * m)); out[i] = [m - k * sd, m, m + k * sd]; } else out[i] = null; }
    return out;
  }
  // an exponential average of a list of numbers (gaps at the start are skipped); it starts from the plain average of the first n
  function emaOf(v, n) {
    var out = new Array(v.length), k = 2 / (n + 1), e = null, sum = 0, cnt = 0;
    for (var i = 0; i < v.length; i++) { var x = v[i]; out[i] = null; if (x === null || x === undefined || !isFinite(x)) continue;
      if (e === null) { sum += x; cnt++; if (cnt === n) { e = sum / n; out[i] = e; } } else { e = x * k + e * (1 - k); out[i] = e; } }
    return out;
  }
  function closes(bars) { return bars.map(function (q) { return q.c; }); }
  function macd(bars) {
    var c = closes(bars), f = emaOf(c, 12), sl = emaOf(c, 26), line = c.map(function (x, i) { return f[i] === null || sl[i] === null ? null : f[i] - sl[i]; }), sig = emaOf(line, 9);
    return bars.map(function (q, i) { return line[i] === null ? null : [line[i], sig[i], sig[i] === null ? null : line[i] - sig[i]]; });
  }
  function stoch(bars, n, m) {
    var k = new Array(bars.length);
    for (var i = 0; i < bars.length; i++) { k[i] = null; if (i < n - 1) continue; var hi = -Infinity, lo = Infinity; for (var j = i - n + 1; j <= i; j++) { hi = Math.max(hi, bars[j].h); lo = Math.min(lo, bars[j].l); } k[i] = hi > lo ? (bars[i].c - lo) / (hi - lo) * 100 : 50; }
    return k.map(function (x, i) { if (x === null) return null; if (i < n - 1 + m - 1) return [x, null]; var sum = 0; for (var j = i - m + 1; j <= i; j++) sum += k[j]; return [x, sum / m]; });
  }
  // velocity: the percent change from one bar to the next, smoothed over five bars. acceleration: how much the velocity
  // changed from the bar before, smoothed over three bars
  function motion(bars) {
    var ch = bars.map(function (q, i) { return i ? (q.c / bars[i - 1].c - 1) * 100 : null; }), vel = emaOf(ch, 5), dv = vel.map(function (x, i) { return i && x !== null && vel[i - 1] !== null ? x - vel[i - 1] : null; });
    return { vel: vel, accel: emaOf(dv, 3) };
  }
  function atr(bars, n) {
    var out = new Array(bars.length), a = 0;
    for (var i = 0; i < bars.length; i++) { out[i] = null; if (i === 0) continue; var tr = Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
      if (i <= n) { a += tr; if (i < n) continue; a /= n; } else a = (a * (n - 1) + tr) / n; out[i] = a; }
    return out;
  }
  function obv(bars) { var v = 0; return bars.map(function (q, i) { if (i) v += q.c > bars[i - 1].c ? q.v : q.c < bars[i - 1].c ? -q.v : 0; return v; }); }
  // the volume-weighted average price, started again each day (for bars within the day)
  function vwap(bars) { var pv = 0, vol = 0, day = ''; return bars.map(function (q) { if (q.d !== day) { day = q.d; pv = 0; vol = 0; } pv += (q.h + q.l + q.c) / 3 * q.v; vol += q.v; return vol > 0 ? pv / vol : null; }); }
  // Heikin-Ashi bars: each is the average of its own four prices, opened at the middle of the one before
  function heikin(bars) {
    var out = new Array(bars.length), po = null, pc = null;
    for (var i = 0; i < bars.length; i++) { var q = bars[i], c = (q.o + q.h + q.l + q.c) / 4, o = po === null ? (q.o + q.c) / 2 : (po + pc) / 2; out[i] = { o: o, c: c, h: Math.max(q.h, o, c), l: Math.min(q.l, o, c) }; po = o; pc = c; }
    return out;
  }
  var proCss = false;
  function proStyles() {
    if (proCss || typeof document === 'undefined') return; proCss = true; var st = document.createElement('style');
    st.textContent = '.hc-title{display:flex;align-items:baseline;gap:10px;margin:0 0 10px;font-size:1.05rem;font-weight:800}.hc-title span{font-size:.78rem;font-weight:600;color:var(--muted)}' +
      '.hc-type select{border:0;background:none;color:var(--text);font:inherit;font-size:.8rem;font-weight:700;padding:7px 8px;cursor:pointer}' +
      '.hc-ind{position:relative}.hc-ind summary{list-style:none;cursor:pointer;font-size:.8rem;font-weight:700;padding:7px 12px;border:1px solid var(--line);border-radius:10px;color:var(--text);background:var(--card)}.hc-ind summary::-webkit-details-marker{display:none}' +
      '.hc-ind[open] summary,.hc-ind summary:hover{border-color:var(--cyan);color:var(--cyan)}' +
      '.hc-ind-box{position:absolute;z-index:6;right:0;top:calc(100% + 6px);width:270px;max-width:80vw;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px;box-shadow:0 18px 40px -18px rgba(0,0,0,.45)}' +
      '.hc-ind-box b{display:block;font-size:.7rem;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:6px 0 4px}.hc-ind-box b:first-child{margin-top:0}' +
      '.hc-ind-box label{display:flex;align-items:center;gap:8px;font-size:.84rem;padding:3px 0;cursor:pointer}.hc-ind-box button{margin-top:8px;font:inherit;font-size:.78rem;font-weight:700;color:var(--cyan);background:none;border:0;padding:0;cursor:pointer;text-decoration:underline}';
    document.head.appendChild(st);
  }

  // opts (all optional, used by the Recent page, which draws many charts under one set of buttons):
  //   height   the height of the plot in pixels        unit, range   what to show first ('D', 'W', 'M'; '6M', '1Y', ...)
  //   show     { lines, patterns, ma, waves } to begin with, instead of the reader's saved choice for the Elliott wave
  //   compact  true for short labels in the line of figures above the chart
  //   intraday a function (kind) that returns a promise of rows for bars within the day: '1D' asks for one-minute bars of
  //            the latest trading day, '5D' for five-minute bars of the last five. With it the chart offers 1D and 5D.
  function mount(el, rows, opts) {
    opts = opts || {};
    var data = prepare(rows), daily = data.bars;
    if (daily.length < 30) { el.innerHTML = '<p class="hc-none">Not enough price history yet to draw a chart.</p>'; return null; }
    var st = { unit: 'D', range: '6M', bars: daily, ma: [], S: null, v0: 0, v1: 0, show: { lines: true, patterns: true, ma: true, waves: false }, type: 'candles', hover: null, read: null, readKey: '', ew: null, intra: null, candles: data.candles };
    var loader = typeof opts.intraday === 'function' ? opts.intraday : null, dayUnit = 'D', dayRange = '6M', asked = 0, intraAt = 0, again2 = null;
    var own = !opts.show;   // the page's own chart remembers the Elliott wave choice; a chart set from outside does not
    if (own) { try { st.show.waves = root.localStorage.getItem(EW_KEY) === '1'; } catch (e) { /* not remembered */ } }
    else ['lines', 'patterns', 'ma', 'waves'].forEach(function (k) { if (k in opts.show) st.show[k] = !!opts.show[k]; });
    // Professional mode: the reader's way of drawing the price and the studies chosen, as they were last left
    var PRO = own && !!(root.HSPro && root.HSPro.on), EXTRA = OVERS.concat(STRIPS).map(function (x) { return x[0]; });
    EXTRA.forEach(function (k) { st.show[k] = false; });
    var strips = function () { return STRIPS.map(function (x) { return x[0]; }).filter(function (k) { return st.show[k]; }); };
    var studies = function () { if (st.studyBars === st.bars) return; st.studyBars = st.bars; var bs = st.bars, m = motion(bs), c = closes(bs);
      st.ind = { rsi: rsi(bs, RSI_N), bb: boll(bs, BB_N, BB_K), ema: [emaOf(c, 9), emaOf(c, 21)], macd: macd(bs), stoch: stoch(bs, 14, 3), vel: m.vel, accel: m.accel, atr: atr(bs, 14), obv: obv(bs), vwap: vwap(bs), ha: heikin(bs) }; };
    var keep = function () { if (!PRO) return; try { root.localStorage.setItem(PRO_KEY, JSON.stringify({ type: st.type, on: EXTRA.filter(function (k) { return st.show[k]; }) })); } catch (e) { /* not remembered */ } };
    if (PRO) {
      proStyles();
      try { var pv = JSON.parse(root.localStorage.getItem(PRO_KEY) || 'null'); if (pv && typeof pv === 'object') { if (TYPES.some(function (t) { return t[0] === pv.type; })) st.type = pv.type; (Array.isArray(pv.on) ? pv.on : []).forEach(function (k) { if (EXTRA.indexOf(k) >= 0) st.show[k] = true; }); } } catch (e) { /* not remembered */ }
    }
    var symbol = PRO ? String(opts.title || (/(^|\/)stock(\.html)?$/.test(root.location ? root.location.pathname : '') ? (root.location.hash || '').replace(/^#/, '') : '')).toUpperCase().replace(/[^A-Z0-9.\- ]/g, '').slice(0, 24) : '';
    if (opts.range && RANGES.some(function (r) { return r[0] === opts.range; })) st.range = opts.range;
    el.innerHTML = (PRO && symbol ? '<div class="hc-title"><b></b><span></span></div>' : '') + '<div class="hc-bar"><div class="hc-group" role="group" aria-label="Bar length">' + UNITS.map(function (u) { return '<button type="button" data-unit="' + u[0] + '">' + u[1] + '</button>'; }).join('') + '</div>' +
      '<div class="hc-group" role="group" aria-label="Time frame">' + (loader ? '<button type="button" data-range="1D" title="One-minute candles for the latest trading day">1D</button><button type="button" data-range="5D" title="Five-minute candles for the last five trading days">5D</button>' : '') + RANGES.map(function (r) { return '<button type="button" data-range="' + r[0] + '">' + r[0] + '</button>'; }).join('') + '</div>' +
      '<div class="hc-group" role="group" aria-label="Zoom"><button type="button" data-zoom="out" aria-label="Zoom out">&minus;</button><button type="button" data-zoom="in" aria-label="Zoom in">+</button></div>' +
      '<div class="hc-group hc-toggles" role="group" aria-label="Show on the chart"><button type="button" data-show="lines" aria-pressed="true">Trendlines</button><button type="button" data-show="patterns" aria-pressed="true">Patterns</button><button type="button" data-show="ma" aria-pressed="true">Averages</button></div>' +
      (PRO ? '<div class="hc-group hc-type"><select data-type aria-label="How the price is drawn">' + TYPES.map(function (t) { return '<option value="' + t[0] + '">' + t[1] + '</option>'; }).join('') + '</select></div>' +
        '<details class="hc-ind"><summary>Indicators</summary><div class="hc-ind-box"><b>Over the price</b>' + OVERS.map(function (x) { return '<label><input type="checkbox" data-ind="' + x[0] + '"> ' + x[1] + '</label>'; }).join('') +
        '<b>In strips under it</b>' + STRIPS.map(function (x) { return '<label><input type="checkbox" data-ind="' + x[0] + '"> ' + x[1] + '</label>'; }).join('') + '<button type="button" data-ind-clear>Clear all</button></div></details>' : '') +
      '<div class="hc-group hc-ew"><button type="button" data-show="waves" aria-pressed="false" title="Show or hide an Elliott wave count on the bars in view: waves 1 to 5, then A, B, C"><svg viewBox="0 0 20 12" width="18" height="11" aria-hidden="true"><path d="M1 11 5 5l3 3 5-7 3 5 3-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Elliott wave</button></div></div>' +
      (typeof opts.score === 'function' ? '<div class="hc-n2row"><button type="button" class="hc-n2btn" title="Neural 2.0 reads the stock as it stood on the last day in view">Calculate Neural 2.0 reading</button><div class="hc-n2out" role="status" aria-live="polite"></div></div>' : '') + '<div class="hc-legend"></div><div class="hc-plot"><canvas tabindex="0" aria-label="Price chart. Drag or use the arrow keys to scroll, and the plus and minus keys to zoom."></canvas><div class="hc-tip" hidden></div></div>' +
      '<p class="hc-hint">Drag to scroll. Pinch, hold Ctrl and turn the wheel, or use + and &minus; to zoom.' + (data.candles ? '' : ' Daily highs and lows are not saved for this stock yet, so it is drawn as a line of closing prices.') + '</p><p class="hc-hint hc-msg" role="status" hidden></p><div class="hc-read" aria-live="polite"></div>';
    var msgEl = el.querySelector('.hc-msg');
    function say(text) { msgEl.textContent = text || ''; msgEl.hidden = !text; }
    // ---- "Calculate buy or sell score": Neural 2.0's reading for the last day in view (the page hands over opts.score,
    // which asks the lookup function). The day read is marked on the chart, and so is the day three months on with what
    // the stock had done by then, so scrolling forward shows what happened.
    var scorer = typeof opts.score === 'function' ? opts.score : null, n2btn = el.querySelector('.hc-n2btn'), n2out = el.querySelector('.hc-n2out'), n2busy = false; st.marks = [];
    if (scorer && !document.getElementById('hcN2Css')) { var n2css = document.createElement('style'); n2css.id = 'hcN2Css';
      n2css.textContent = '.hc-n2row{display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px 14px;margin:10px 0 2px}.hc-n2btn{font:inherit;font-size:.86rem;font-weight:800;padding:8px 14px;border-radius:10px;border:0;background:var(--blue,#2563eb);color:#fff;cursor:pointer;white-space:nowrap}.hc-n2btn[disabled]{opacity:.6;cursor:default}' +
        '.hc-n2out{flex:1 1 320px;min-width:0;font-size:.86rem;line-height:1.55;color:var(--muted,#4a5777)}.hc-n2out:empty{display:none}.hc-n2out b{color:var(--text,#212531)}' +
        '.hc-n2tag{display:inline-block;font-weight:800;font-size:.74rem;letter-spacing:.06em;border-radius:999px;padding:2px 9px;margin-right:6px;color:#fff;background:#5c6e99}.hc-n2tag.buy{background:#0f7f52}.hc-n2tag.sell{background:#c5303d}' +
        '.hc-n2up{color:#0f7f52;font-weight:800}.hc-n2dn{color:#c5303d;font-weight:800}.hc-n2show{font:inherit;color:var(--blue,#2563eb);font-weight:700;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline}';
      document.head.appendChild(n2css); }
    var N2MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    function n2day(d) { var p = String(d).slice(0, 10).split('-'); return N2MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
    function n2pct(x) { return (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x).toFixed(1) + '%'; }
    // the last calendar day shown: for week and month bars, the last trading day inside the last bar in view
    function viewDate() { var last = daily[daily.length - 1].d; if (st.intra) return last; var b = B(), nx = st.bars[b + 1]; if (st.unit === 'D') return st.bars[b].d; if (!nx) return last; for (var k = daily.length - 1; k >= 0; k--) if (daily[k].d < nx.d) return daily[k].d; return st.bars[b].d; }
    // the bar on show that holds a given day (-1 with minute bars on show)
    function barOf(d) { if (st.intra) return -1; var bars = st.bars, lo = 0, hi = bars.length - 1, at = -1; while (lo <= hi) { var m = (lo + hi) >> 1; if (String(bars[m].d).slice(0, 10) <= d) { at = m; lo = m + 1; } else hi = m - 1; } return at; }
    function n2text() {
      if (!n2out) return; var m = st.marks[st.marks.length - 1]; if (!m) { n2out.innerHTML = ''; return; }
      // what the tests found for each band of rank, over every tested week: share that ended higher, and the average change.
      // The words Buy and Sell are not used: high-ranked stocks ended higher more often, low-ranked ones gained more on average,
      // and for timing one stock neither held up.
      var FOUND = { buy: ['the top fifth', 55.7, 2.1], hold: ['the middle', 52.8, 3.1], sell: ['the bottom fifth', 48.8, 5.4] }, F = FOUND[m.say] || FOUND.hold;
      var where = m.pct >= 50 ? 'top ' + Math.max(1, 100 - m.pct) + '%' : 'bottom ' + Math.max(1, m.pct) + '%', tag = m.say === 'buy' ? 'TOP FIFTH' : m.say === 'sell' ? 'BOTTOM FIFTH' : 'MIDDLE';
      var h = '<span class="hc-n2tag">' + tag + '</span>Neural 2.0 reading for <b>' + n2day(m.d) + '</b> at $' + m.p.toFixed(2) + ': it ranked the stock in the <b>' + where + '</b> of all stocks that week (score ' + (m.s * 100).toFixed(1) + ')' + (m.picked ? ', one of its eight picks' : '') + '. ' +
        'In tests, stocks ranked in ' + F[0] + ' ended higher three months later ' + F[1] + '% of the time, with an average change of +' + F[2] + '% (all stocks: 52.6% and +3.4%). This ranks stocks against each other. It did not work for timing when to buy one stock. ';
      if (!m.known) h += 'The three months are not up yet' + (m.left > 0 ? ' (about ' + m.left + ' trading day' + (m.left === 1 ? '' : 's') + ' to go)' : '') + '. ';
      else if (m.seen) h += 'Three months later, on ' + n2day(m.exit) + ', the stock was <span class="' + (m.ret > 0 ? 'hc-n2up' : 'hc-n2dn') + '">' + n2pct(m.ret) + '</span>. ';
      else h += 'What happened next is marked on the chart at ' + n2day(m.exit) + '. Scroll forward to see it, or <button type="button" class="hc-n2show">show it now</button>. ';
      n2out.innerHTML = h + 'Not advice.';
    }
    function n2calc() {
      if (!scorer || n2busy) return; var d = String(viewDate()).slice(0, 10); n2busy = true; n2btn.disabled = true; n2out.textContent = 'Working out the reading for ' + n2day(d) + '\u2026';
      var done = function (r) { n2busy = false; n2btn.disabled = false;
        if (!r || !r.ok || !r.ready || typeof r.s !== 'number') { var w = r && r.why;
          n2out.textContent = w === 'early' ? 'No reading for ' + n2day(d) + '. Neural 2.0 needs a year of this stock\u2019s prices first, and its readings begin in January 2020.' : w === 'late' ? 'No reading yet for that week. The market\u2019s figures for it are added with the weekly ranking.' : w === 'thin' ? 'No reading for ' + n2day(d) + ': the stock traded under $2 or too thinly to be scored then.' : w === 'setup' ? 'This tool is not set up yet.' : 'The reading could not be worked out just now. Try again in a minute.'; return; }
        st.marks = st.marks.filter(function (m) { return m.d !== r.d; }); st.marks.push({ d: r.d, p: r.p, s: r.s, pct: r.pct, picked: !!r.picked, say: r.say === 'buy' || r.say === 'sell' ? r.say : 'hold', odds: r.odds || { win: 0, all: 0 }, known: !!r.known && typeof r.ret === 'number', ret: r.ret, exit: r.exit, left: r.left || 0, seen: false });
        if (st.marks.length > 6) st.marks.shift(); n2text(); draw(); };
      var pr; try { pr = scorer(d); } catch (e) { pr = null; }
      if (pr && typeof pr.then === 'function') pr.then(done, function () { done(null); }); else done(null);
    }
    if (n2btn) { n2btn.addEventListener('click', n2calc); n2out.addEventListener('click', function (e) { var t = e.target && e.target.closest ? e.target.closest('.hc-n2show') : null; if (!t) return; var m = st.marks[st.marks.length - 1]; if (m) { m.seen = true; n2text(); } }); }
    // the marks on the plot: the day that was read, and three months on with what the stock had done
    function drawMarks(a, b, pt, pb) {
      if (!st.marks.length || st.intra) return; var changed = false;
      var flag = function (i, text, c, row) { var x = Math.round(X(i)) + 0.5; ctx.save(); ctx.strokeStyle = c; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(x, pt); ctx.lineTo(x, pb); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; var tw = ctx.measureText(text).width + 14, x0 = Math.min(Math.max(G.L + 2, x - tw / 2), G.w - G.R - tw - 2), y0 = pt + 4 + row * 22; ctx.fillStyle = c; rr(x0, y0, tw, 18, 9); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, x0 + 7, y0 + 9.5); ctx.restore(); };
      st.marks.forEach(function (m) { var i = barOf(m.d), c = m.say === 'buy' ? COL.up : m.say === 'sell' ? COL.dn : '#5c6e99';
        if (i >= a && i <= b) flag(i, 'Read here: ' + (m.pct >= 50 ? 'top ' + Math.max(1, 100 - m.pct) : 'bottom ' + Math.max(1, m.pct)) + '%', '#5c6e99', 0);
        if (m.known && m.exit) { var j = barOf(m.exit); if (j > i && j >= a && j <= b) { flag(j, n2pct(m.ret) + ' after 3 months', m.ret > 0 ? COL.up : COL.dn, 1); if (!m.seen) { m.seen = true; changed = true; } } } });
      if (changed) n2text();
    }
    var cv = el.querySelector('canvas'), ctx = cv.getContext('2d'), tip = el.querySelector('.hc-tip'), legend = el.querySelector('.hc-legend'), readEl = el.querySelector('.hc-read'), plot = el.querySelector('.hc-plot');
    var css = getComputedStyle(el), ink = css.getPropertyValue('--text').trim() || '#212531', muted = css.getPropertyValue('--muted').trim() || '#4a5777', grid = css.getPropertyValue('--line').trim() || '#d5deee', card = css.getPropertyValue('--card').trim() || '#fff';
    var G = { w: 0, h: 0, L: 8, R: 62, T: 10, B: 24, volH: 0 };

    function setUnit(u) { if (st.intra) { st.intra = null; st.range = dayRange; say(''); } asked++; dayUnit = u; st.unit = u; st.candles = data.candles; st.bars = aggregate(daily, u); st.ma = MA.map(function (n) { return sma(st.bars, n); }); st.S = series(st.bars); st.readKey = ''; setRange(st.range); }
    // bars within the day: asked of the page, then shown whole (the latest day, or the last five)
    function showIntra(kind, bars, candles, keep) {
      var atEnd = st.v1 >= st.bars.length - 1, grew = bars.length - st.bars.length;
      st.intra = kind; st.unit = INTRA[kind][0]; st.range = kind; st.candles = candles; st.bars = bars; st.ma = MA.map(function (n) { return sma(bars, n); }); st.S = series(bars); st.readKey = ''; st.hover = null;
      if (keep) { if (atEnd && grew > 0) { st.v0 += grew; st.v1 += grew; } } else { st.v0 = 0; st.v1 = bars.length - 1; }
      clamp(); sync(); draw();
    }
    function goIntra(kind, quiet) {
      if (!loader) return; var mine = ++asked; intraAt = Date.now();
      if (!quiet) { say('Loading ' + INTRA[kind][1] + ' prices\u2026'); Array.prototype.forEach.call(el.querySelectorAll('[data-range]'), function (b) { b.classList.toggle('on', b.getAttribute('data-range') === kind); }); }
      var fail = function () { if (mine !== asked) return; if (!quiet) { say(INTRA[kind][1].charAt(0).toUpperCase() + INTRA[kind][1].slice(1) + ' prices are not available for this stock just now. The daily chart is shown.'); sync(); } };
      var p; try { p = loader(kind); } catch (e) { p = null; }
      if (!p || typeof p.then !== 'function') { fail(); return; }
      p.then(function (rows2) { if (mine !== asked) return;   // the reader has moved on to another time frame
        var d2 = prepareIntra(rows2); if (d2.bars.length < 12) { fail(); return; }
        say(''); showIntra(kind, d2.bars, d2.candles, quiet && st.intra === kind); }, fail);
    }
    function setRange(r) {
      if (INTRA[r]) { goIntra(r); return; }
      if (st.intra) { st.intra = null; st.unit = dayUnit; st.candles = data.candles; st.bars = aggregate(daily, dayUnit); st.ma = MA.map(function (n) { return sma(st.bars, n); }); st.S = series(st.bars); st.readKey = ''; st.hover = null; say(''); }
      asked++; dayRange = r; say('');
      st.range = r; var n = st.bars.length, last = st.bars[n - 1], from = 0;
      var days = RANGES.filter(function (x) { return x[0] === r; })[0][1];
      if (days !== -1) { var t0 = r === 'YTD' ? Date.UTC(new Date(last.t).getUTCFullYear(), 0, 1) : last.t - days * DAY; for (from = 0; from < n - 1 && st.bars[from].t < t0; from++) { /* first bar inside the range */ } }
      st.v1 = n - 1; st.v0 = Math.min(from, Math.max(0, n - 12)); clamp(); sync(); draw();
    }
    function clamp() {
      var n = st.bars.length, span = Math.max(11, Math.min(n - 1, st.v1 - st.v0));
      if (st.v1 > n - 1) { st.v1 = n - 1; st.v0 = st.v1 - span; }
      if (st.v0 < 0) { st.v0 = 0; st.v1 = Math.min(n - 1, span); }
      st.v0 = Math.max(0, st.v1 - span);
    }
    function zoom(f, cx) {   // f < 1 zooms in; cx: where on the plot (0 to 1) to hold still
      var span = st.v1 - st.v0, ns = Math.max(11, Math.min(st.bars.length - 1, span * f)), c = st.v0 + span * (cx == null ? 1 : cx);
      st.v0 = c - ns * (cx == null ? 1 : cx); st.v1 = st.v0 + ns; if (!st.intra) st.range = ''; clamp(); sync(); draw();
    }
    function pan(db) { var span = st.v1 - st.v0; st.v0 += db; st.v1 += db; if (st.v0 < 0) { st.v0 = 0; st.v1 = span; } if (st.v1 > st.bars.length - 1) { st.v1 = st.bars.length - 1; st.v0 = st.v1 - span; } if (!st.intra) st.range = ''; sync(); draw(); }
    function sync() {
      Array.prototype.forEach.call(el.querySelectorAll('[data-unit]'), function (b) { b.classList.toggle('on', !st.intra && b.getAttribute('data-unit') === st.unit); });
      Array.prototype.forEach.call(el.querySelectorAll('[data-range]'), function (b) { b.classList.toggle('on', b.getAttribute('data-range') === st.range); });
      Array.prototype.forEach.call(el.querySelectorAll('[data-show]'), function (b) { var on = st.show[b.getAttribute('data-show')]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      if (PRO) { var sel = el.querySelector('[data-type]'); if (sel) sel.value = st.type; Array.prototype.forEach.call(el.querySelectorAll('[data-ind]'), function (c) { c.checked = !!st.show[c.getAttribute('data-ind')]; });
        var sm = el.querySelector('.hc-ind summary'), nOn = EXTRA.filter(function (k) { return st.show[k]; }).length; if (sm) sm.textContent = 'Indicators' + (nOn ? ' \u00b7 ' + nOn : '');
        var tl = el.querySelector('.hc-title'); if (tl) { tl.firstChild.textContent = symbol; tl.lastChild.textContent = (st.intra ? (st.intra === '1D' ? '1-minute bars' : '5-minute bars') : st.unit === 'W' ? 'Weekly bars' : st.unit === 'M' ? 'Monthly bars' : 'Daily bars') + (st.range ? ' \u00b7 ' + st.range : ''); } }
    }
    function size() {
      var r = plot.getBoundingClientRect(), dpr = Math.min(root.devicePixelRatio || 1, 2), h = opts.height > 0 ? Math.round(opts.height) : (r.width < 560 ? 320 : 440), strip = strips().length * STRIP_H;
      G.volH = Math.round(h * 0.16); h += strip; G.B = 24 + strip;
      G.w = Math.max(240, Math.round(r.width)); G.h = h; G.R = r.width < 560 ? 50 : 62;
      cv.width = Math.round(G.w * dpr); cv.height = Math.round(h * dpr); cv.style.width = G.w + 'px'; cv.style.height = h + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // where things are
    function A() { return Math.max(0, Math.floor(st.v0)); }
    function B() { return Math.min(st.bars.length - 1, Math.ceil(st.v1)); }
    function bw() { return (G.w - G.L - G.R) / (st.v1 - st.v0 + 1.5); }
    function X(i) { return G.L + (i - st.v0 + 0.5) * bw(); }
    function reading() {
      var a = A(), b = B(), key = st.unit + ':' + a + ':' + b + ':' + (st.show.waves ? 'w' : '');
      if (key !== st.readKey) { st.readKey = key; try { st.read = analyse(st.S, a, b); } catch (e) { st.read = null; }
        st.ew = null; if (st.show.waves) { try { st.ew = waves(st.S, a, b); } catch (e) { st.ew = { ok: false, points: [], sub: [], levels: [] }; } }
        listReading(); }
      return st.read;
    }

    function draw() {
      if (!G.w) size();
      var a = A(), b = B(), bars = st.bars, i, lo = Infinity, hi = -Infinity, vmax = 0;
      for (i = a; i <= b; i++) { lo = Math.min(lo, bars[i].l); hi = Math.max(hi, bars[i].h); vmax = Math.max(vmax, bars[i].v); }
      if (PRO) studies();
      if (st.show.bb) for (i = a; i <= b; i++) { var bq = st.ind.bb[i]; if (bq) { lo = Math.min(lo, bq[0]); hi = Math.max(hi, bq[2]); } }
      var R = reading(), EW = st.show.waves && st.ew && st.ew.ok ? st.ew : null;
      // make room for the wave levels that are close by (those far off are only named in the text under the chart)
      if (EW) { var room = (hi - lo) * 0.3, lo0 = lo, hi0 = hi; EW.levels.forEach(function (l) { if (l.p > hi0 && l.p <= hi0 + room) hi = Math.max(hi, l.p); if (l.p < lo0 && l.p >= lo0 - room) lo = Math.min(lo, l.p); }); }
      var padP = (hi - lo) * 0.07 || hi * 0.02; lo -= padP; hi += padP;
      var pt = G.T, pb = G.h - G.B - (vmax ? G.volH + 8 : 0), Y = function (p) { return pt + (hi - p) / (hi - lo) * (pb - pt); }, w = bw();
      st.Y = Y; st.span = { lo: lo, hi: hi, pt: pt, pb: pb };
      ctx.clearRect(0, 0, G.w, G.h); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // price grid and labels on the right
      var raw = (hi - lo) / 5, pw = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), nn = raw / pw, tick = (nn < 1.5 ? 1 : nn < 3 ? 2 : nn < 7 ? 5 : 10) * pw;
      ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      for (var p = Math.ceil(lo / tick) * tick; p < hi; p += tick) { var y = Math.round(Y(p)) + 0.5; ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(G.L, y); ctx.lineTo(G.w - G.R, y); ctx.stroke(); ctx.fillStyle = muted; ctx.fillText(p >= 1000 ? p.toFixed(0) : p >= 10 ? p.toFixed(tick < 1 ? 1 : 0) : p.toFixed(2), G.w - G.R + 8, y); }
      // along the bottom, for bars within the day: each new day by name, and the hours when a day or two is in view
      ctx.textAlign = 'center';
      if (st.intra) { var lx = -99, daysIn = 1; for (i = a + 1; i <= b; i++) if (bars[i].d !== bars[i - 1].d) daysIn++;
        var perBar = (G.w - G.L - G.R) / Math.max(1, (b - a + 1)), perHour = (st.intra === '1D' ? 60 : 12) * perBar, hourStep = daysIn > 2 ? 0 : perHour >= 46 ? 1 : perHour * 2 >= 46 ? 2 : 3;
        for (i = a; i <= b; i++) { var q0 = bars[i], newDay = i === a || q0.d !== bars[i - 1].d, hr = +q0.tm.slice(0, 2), onHour = hourStep && q0.tm.slice(3) === '00' && hr % hourStep === 0; if (!newDay && !onHour) continue;
          var xx = X(i); if (!newDay && xx - lx < 44) continue; if (newDay && i > a && xx - lx < 44) continue; lx = xx;
          ctx.strokeStyle = grid; ctx.beginPath(); ctx.moveTo(Math.round(xx) + 0.5, pt); ctx.lineTo(Math.round(xx) + 0.5, G.h - G.B); ctx.stroke(); ctx.fillStyle = muted;
          ctx.fillText(newDay && (daysIn > 1 || i === a) ? WEEKDAY[new Date(T(q0.d)).getUTCDay()] + ' ' + (+q0.d.slice(8, 10)) : (hr % 12 || 12) + (hr < 12 ? ' AM' : ' PM'), Math.max(G.L + 18, xx), G.h - G.B + 13); } }
      // dates along the bottom: months, or years when months would crowd
      var lastX = -99, months = (bars[b].t - bars[a].t) / (30.4 * DAY), byYear = months * 44 > (G.w - G.L - G.R) * 1.6, stepM = byYear ? 12 : Math.max(1, Math.ceil(months * 44 / (G.w - G.L - G.R)));
      for (i = a + 1; i <= b && !st.intra; i++) { var d0 = bars[i - 1].d, d1 = bars[i].d; if (d0.slice(0, 7) === d1.slice(0, 7)) continue; var mo = +d1.slice(5, 7), yr = d1.slice(0, 4);
        if (byYear ? mo !== 1 && d0.slice(0, 4) === yr : (mo - 1) % stepM !== 0) continue; var x = X(i); if (x - lastX < 40) continue; lastX = x;
        ctx.strokeStyle = grid; ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, pt); ctx.lineTo(Math.round(x) + 0.5, G.h - G.B); ctx.stroke(); ctx.fillStyle = muted; ctx.fillText(byYear || mo === 1 ? yr : MON[mo - 1], x, G.h - G.B + 13); }
      ctx.save(); ctx.beginPath(); ctx.rect(G.L, 0, G.w - G.L - G.R, G.h - G.B); ctx.clip();
      // volume
      if (vmax) for (i = a; i <= b; i++) { var vh = bars[i].v / vmax * G.volH; ctx.fillStyle = bars[i].c >= bars[i].o ? 'rgba(15,127,82,.32)' : 'rgba(197,48,61,.32)'; ctx.fillRect(X(i) - Math.max(1, w * 0.36), G.h - G.B - vh, Math.max(1, w * 0.72), vh); }
      // price: candles, or a line of closes when highs and lows are not known or the bars are too thin to read
      var kind = st.type || 'candles', P4 = kind === 'heikin' ? st.ind.ha : bars, roomy = st.candles && w >= 1.1;
      if ((kind === 'candles' || kind === 'heikin') && roomy) {   // full candles when there is room for a body, else a thin high-to-low bar for each day
        for (i = a; i <= b; i++) { var q = P4[i], up = q.c >= q.o, cx = Math.round(X(i)) + 0.5, bodyW = Math.max(1, Math.floor(w * 0.68)), top = Y(Math.max(q.o, q.c)), bot = Y(Math.min(q.o, q.c));
          ctx.strokeStyle = ctx.fillStyle = up ? COL.up : COL.dn; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, Y(q.h)); ctx.lineTo(cx, Y(q.l)); ctx.stroke(); if (w >= 2.4) ctx.fillRect(cx - bodyW / 2, top, bodyW, Math.max(1, bot - top)); }
      } else if (kind === 'bars' && roomy) {   // a bar from the low to the high, a tick to the left at the open and to the right at the close
        for (i = a; i <= b; i++) { var qb = bars[i], xb = Math.round(X(i)) + 0.5, tk = Math.max(1.5, Math.min(7, w * 0.36)); ctx.strokeStyle = qb.c >= qb.o ? COL.up : COL.dn; ctx.lineWidth = w >= 5 ? 1.5 : 1;
          ctx.beginPath(); ctx.moveTo(xb, Y(qb.h)); ctx.lineTo(xb, Y(qb.l)); ctx.moveTo(xb - tk, Y(qb.o)); ctx.lineTo(xb, Y(qb.o)); ctx.moveTo(xb, Y(qb.c)); ctx.lineTo(xb + tk, Y(qb.c)); ctx.stroke(); }
      } else {
        if (kind === 'area') { var ag = ctx.createLinearGradient(0, pt, 0, pb); ag.addColorStop(0, COL.areaFill); ag.addColorStop(1, 'rgba(0,0,0,0)'); ctx.beginPath(); ctx.moveTo(X(a), pb); for (i = a; i <= b; i++) ctx.lineTo(X(i), Y(bars[i].c)); ctx.lineTo(X(b), pb); ctx.closePath(); ctx.fillStyle = ag; ctx.fill(); }
        ctx.strokeStyle = kind === 'area' ? COL.area : ink; ctx.lineWidth = 1.6; ctx.beginPath(); for (i = a; i <= b; i++) { if (i === a) ctx.moveTo(X(i), Y(bars[i].c)); else ctx.lineTo(X(i), Y(bars[i].c)); } ctx.stroke();
      }
      // moving averages
      if (st.show.ma) st.ma.forEach(function (m, k) { ctx.strokeStyle = COL.ma[k]; ctx.lineWidth = 1.4; ctx.beginPath(); var open = false; for (var j = a; j <= b; j++) { if (m[j] === null) continue; if (!open) { ctx.moveTo(X(j), Y(m[j])); open = true; } else ctx.lineTo(X(j), Y(m[j])); } ctx.stroke(); });
      // Bollinger bands: a faint fill between the bands, the two bands, and the middle line dashed
      if (st.show.bb) { var bf = -1, bl = -1; for (i = a; i <= b; i++) if (st.ind.bb[i]) { if (bf < 0) bf = i; bl = i; }
        if (bf >= 0 && bl > bf) {
          ctx.beginPath(); for (i = bf; i <= bl; i++) { if (i === bf) ctx.moveTo(X(i), Y(st.ind.bb[i][2])); else ctx.lineTo(X(i), Y(st.ind.bb[i][2])); } for (i = bl; i >= bf; i--) ctx.lineTo(X(i), Y(st.ind.bb[i][0])); ctx.closePath(); ctx.fillStyle = 'rgba(13,148,136,.07)'; ctx.fill();
          [2, 0, 1].forEach(function (z) { ctx.strokeStyle = COL.bb; ctx.lineWidth = z === 1 ? 1 : 1.3; ctx.setLineDash(z === 1 ? [4, 4] : []); ctx.beginPath(); for (var j = bf; j <= bl; j++) { if (j === bf) ctx.moveTo(X(j), Y(st.ind.bb[j][z])); else ctx.lineTo(X(j), Y(st.ind.bb[j][z])); } ctx.stroke(); }); ctx.setLineDash([]); } }
      var over = function (v, color, width, dash) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath(); var open = false; for (var j = a; j <= b; j++) { if (v[j] === null || v[j] === undefined) { continue; } if (!open) { ctx.moveTo(X(j), Y(v[j])); open = true; } else ctx.lineTo(X(j), Y(v[j])); } ctx.stroke(); ctx.setLineDash([]); };
      if (st.show.ema) { over(st.ind.ema[0], COL.ema[0], 1.4); over(st.ind.ema[1], COL.ema[1], 1.4); }
      if (st.show.vwap && st.intra) over(st.ind.vwap, COL.vwap, 1.6, [6, 3]);
      // the chart reading
      var seg = function (l, color, width, dash) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(X(l.i0), Y(l.p0)); ctx.lineTo(X(l.i1), Y(l.p1)); ctx.stroke(); ctx.setLineDash([]); };
      var tags = [];
      if (R && st.show.lines) R.lines.forEach(function (l) { var c = l.kind === 'resistance' ? COL.res : COL.sup, ext = 4, m = (Math.log(l.p1) - Math.log(l.p0)) / Math.max(1, l.i1 - l.i0);
        seg(l, c, 2); seg({ i0: l.i1, p0: l.p1, i1: l.i1 + ext, p1: Math.exp(Math.log(l.p1) + m * ext) }, c, 2, [5, 5]); });
      if (R && st.show.patterns) R.patterns.forEach(function (pn) {
        var c = COL.pat; ctx.strokeStyle = c; ctx.lineWidth = 2.2;
        if (pn.path) { ctx.beginPath(); pn.path.forEach(function (q2, k) { if (k) ctx.lineTo(X(q2.i), Y(q2.p)); else ctx.moveTo(X(q2.i), Y(q2.p)); }); ctx.stroke(); }
        (pn.segs || []).forEach(function (l) { seg(l, c, 2.2); });
        if (pn.neck) seg(pn.neck, c, 1.5, [6, 5]);
        if (pn.marks) { var ext = pn.path.filter(function (_, k) { return k % 2 === 0; }); ext.forEach(function (q2, k) { var above = q2.p >= pn.level, mx = X(q2.i), my = Y(q2.p) + (above ? -13 : 13);
          ctx.fillStyle = card; ctx.beginPath(); ctx.arc(mx, my, 8.5, 0, 6.3); ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 1.4; ctx.stroke(); ctx.fillStyle = c; ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(pn.marks[k], mx, my + 0.5); }); }
        var ys = (pn.path || []).map(function (q2) { return Y(q2.p); }).concat((pn.segs || []).map(function (l) { return Math.min(Y(l.p0), Y(l.p1)); })), mid = (X(pn.i0) + X(Math.min(pn.i1, b))) / 2;
        tags.push({ x: mid, y: Math.min.apply(null, ys) - (pn.marks ? 34 : 16), text: pn.name, bias: pn.bias });
      });
      if (EW) drawWaves(EW, Y, pt, pb);
      ctx.restore();
      // name tags over the patterns (kept inside the plot, and apart from each other)
      tags.sort(function (p1, p2) { return p1.x - p2.x; }); var prev = null;
      tags.forEach(function (t) { ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, sans-serif'; var tw = ctx.measureText(t.text).width + 26, x0 = Math.max(G.L + 2, Math.min(G.w - G.R - tw - 2, t.x - tw / 2)), y0 = Math.max(pt + 2, Math.min(pb - 22, t.y - 10));
        if (prev && x0 < prev.x1 + 6 && Math.abs(y0 - prev.y0) < 24) y0 = Math.min(pb - 22, prev.y0 + 26);
        prev = { x1: x0 + tw, y0: y0 }; var c = t.bias === 'bullish' ? COL.up : t.bias === 'bearish' ? COL.dn : '#5c6e99';
        ctx.fillStyle = card; ctx.strokeStyle = c; ctx.lineWidth = 1.4; rr(x0, y0, tw, 20, 10); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c; ctx.beginPath(); var ax = x0 + 11, ay = y0 + 10; if (t.bias === 'bullish') { ctx.moveTo(ax - 4, ay + 3); ctx.lineTo(ax + 4, ay + 3); ctx.lineTo(ax, ay - 4); } else if (t.bias === 'bearish') { ctx.moveTo(ax - 4, ay - 3); ctx.lineTo(ax + 4, ay - 3); ctx.lineTo(ax, ay + 4); } else { ctx.rect(ax - 4, ay - 1.5, 8, 3); } ctx.fill();
        ctx.fillStyle = ink; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t.text, x0 + 19, y0 + 10.5); });
      // last price marker on the right
      var lastBar = bars[b], ly = Y(lastBar.c), lc = lastBar.c >= lastBar.o ? COL.up : COL.dn; ctx.fillStyle = lc; rr(G.w - G.R + 3, ly - 9, G.R - 6, 18, 4); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = 'bold 11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.fillText(lastBar.c.toFixed(2), G.w - G.R + 8, ly + 0.5);
      drawMarks(a, b, pt, pb);
      strips().forEach(function (k, n, all) { drawStrip(k, n, all.length, a, b); });
      // crosshair
      if (st.hover !== null && st.hover >= a && st.hover <= b) { var hx = Math.round(X(st.hover)) + 0.5; ctx.strokeStyle = muted; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(hx, pt); ctx.lineTo(hx, G.h - G.B); ctx.stroke(); ctx.setLineDash([]); }
      header();
    }
    // A study's strip under the dates. RSI and the stochastic keep a fixed 0 to 100 scale with their usual marks; the
    // others fit the values in view, with a line at zero where the study crosses it.
    function stripVals(k, i) { var I = st.ind; return k === 'rsi' ? [I.rsi[i]] : k === 'macd' ? (I.macd[i] || [null, null, null]) : k === 'stoch' ? (I.stoch[i] || [null, null]) : k === 'vel' ? [I.vel[i]] : k === 'accel' ? [I.accel[i]] : k === 'atr' ? [I.atr[i]] : [I.obv[i]]; }
    function stripName(k) { return k === 'rsi' ? 'RSI ' + RSI_N : k === 'macd' ? 'MACD 12, 26, 9' : k === 'stoch' ? 'Stochastic 14, 3' : k === 'vel' ? 'Velocity, % a bar' : k === 'accel' ? 'Acceleration' : k === 'atr' ? 'ATR 14' : 'OBV'; }
    function drawStrip(k, n, count, a, b) {
      var top = G.h - (count - n) * STRIP_H + 6, bot = top + STRIP_H - 12, x0 = G.L, x1 = G.w - G.R, i, lo = Infinity, hi = -Infinity, fixed = k === 'rsi' || k === 'stoch';
      if (fixed) { lo = 0; hi = 100; } else { for (i = a; i <= b; i++) stripVals(k, i).forEach(function (v) { if (v !== null && v !== undefined && isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }); if (!(hi > lo)) { var mid = isFinite(lo) ? lo : 0; lo = mid - 1; hi = mid + 1; } var pad = (hi - lo) * 0.1; lo -= pad; hi += pad; }
      var yy = function (v) { return bot - (v - lo) / (hi - lo) * (bot - top); }, line = function (pick, color, width) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath(); var open = false; for (var j = a; j <= b; j++) { var v = pick(j); if (v === null || v === undefined || !isFinite(v)) continue; if (!open) { ctx.moveTo(X(j), yy(v)); open = true; } else ctx.lineTo(X(j), yy(v)); } ctx.stroke(); };
      var bars2 = function (pick) { var zw = Math.max(1, bw() * 0.6), z = yy(0); for (var j = a; j <= b; j++) { var v = pick(j); if (v === null || v === undefined || !isFinite(v)) continue; ctx.fillStyle = v >= 0 ? COL.upSoft : COL.dnSoft; var y = yy(v); ctx.fillRect(X(j) - zw / 2, Math.min(y, z), zw, Math.max(1, Math.abs(y - z))); } };
      ctx.save(); ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      var marks = k === 'rsi' ? [70, 30] : k === 'stoch' ? [80, 20] : (lo < 0 && hi > 0 ? [0] : []);
      if (fixed) { ctx.fillStyle = COL.band; ctx.fillRect(x0, yy(marks[0]), x1 - x0, yy(marks[1]) - yy(marks[0])); }
      marks.forEach(function (v) { var y = Math.round(yy(v)) + 0.5; ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); ctx.fillStyle = muted; ctx.fillText(String(v), x1 + 8, y); });
      ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, Math.round(top) + 0.5, x1 - x0 - 1, Math.round(bot - top));
      ctx.beginPath(); ctx.rect(x0, top, x1 - x0, bot - top); ctx.clip();
      var I = st.ind;
      if (k === 'rsi') line(function (j) { return I.rsi[j]; }, COL.rsi, 1.5);
      else if (k === 'macd') { bars2(function (j) { return I.macd[j] ? I.macd[j][2] : null; }); line(function (j) { return I.macd[j] ? I.macd[j][0] : null; }, COL.ema[1], 1.4); line(function (j) { return I.macd[j] ? I.macd[j][1] : null; }, COL.ema[0], 1.2); }
      else if (k === 'stoch') { line(function (j) { return I.stoch[j] ? I.stoch[j][0] : null; }, COL.ema[1], 1.4); line(function (j) { return I.stoch[j] ? I.stoch[j][1] : null; }, COL.ema[0], 1.2); }
      else if (k === 'vel') bars2(function (j) { return I.vel[j]; });
      else if (k === 'accel') bars2(function (j) { return I.accel[j]; });
      else if (k === 'atr') line(function (j) { return I.atr[j]; }, COL.rsi, 1.5);
      else line(function (j) { return I.obv[j]; }, COL.rsi, 1.5);
      ctx.restore(); ctx.fillStyle = muted; ctx.font = 'bold 10px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(stripName(k), x0 + 6, top + 4);
      if (st.hover !== null && st.hover >= a && st.hover <= b) { var hx = Math.round(X(st.hover)) + 0.5; ctx.strokeStyle = muted; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(hx, top); ctx.lineTo(hx, bot); ctx.stroke(); ctx.setLineDash([]); }
    }
    // The Elliott wave count: the path through the wave ends, a label on each, the smaller waves inside them, and the
    // levels for the wave under way. The wave still under way is dashed, and its label is hollow.
    function drawWaves(W, Y, pt, pb) {
      var c = COL.ew, P = W.points, n = P.length - 1, k, q;
      ctx.save(); ctx.lineJoin = 'round';
      (W.subPaths || []).forEach(function (path) { ctx.strokeStyle = c; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.beginPath(); path.forEach(function (z, j) { if (j) ctx.lineTo(X(z.i), Y(z.p)); else ctx.moveTo(X(z.i), Y(z.p)); }); ctx.stroke(); });
      ctx.globalAlpha = 0.9; ctx.strokeStyle = c; ctx.lineWidth = 1.8; ctx.beginPath();
      for (k = 0; k < n; k++) { if (k) ctx.lineTo(X(P[k].i), Y(P[k].p)); else ctx.moveTo(X(P[k].i), Y(P[k].p)); } ctx.stroke();
      ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(X(P[n - 1].i), Y(P[n - 1].p)); ctx.lineTo(X(P[n].i), Y(P[n].p)); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      // levels for the wave under way, from its start to the right edge
      var right = G.w - G.R, x0 = X(P[n].i), tags = [], narrow = G.w < 520;   // on a phone: short lines and the price only (the text under the chart has the rest)
      W.levels.forEach(function (l) { var y = Y(l.p); if (y < pt + 2 || y > pb - 2) return; var bad = l.kind === 'invalid';
        ctx.strokeStyle = bad ? COL.dn : c; ctx.lineWidth = 1.2; ctx.setLineDash(bad ? [2, 3] : [6, 4]); ctx.beginPath(); ctx.moveTo(narrow ? right - 64 : Math.min(x0, right - 150), Math.round(y) + 0.5); ctx.lineTo(right, Math.round(y) + 0.5); ctx.stroke(); ctx.setLineDash([]);
        tags.push({ y: y, text: narrow ? (bad ? 'Fails ' : '') + money(l.p) : (bad ? 'Count fails \u00b7 ' : '') + l.text + '  ' + money(l.p), bad: bad }); });
      tags.sort(function (u, v) { return u.y - v.y; }); var lastY = -99;
      ctx.font = '600 10.5px system-ui, -apple-system, Segoe UI, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
      var lx = X(P[n].i), ly = Math.max(pt + 11, Math.min(pb - 11, Y(P[n].p) + (P[n].k === 'H' ? -15 : 15)));
      tags.forEach(function (t) { var y = Math.max(t.y - 8, lastY + 15); lastY = y; var tw = ctx.measureText(t.text).width + 10, xr = right - 8;
        if (Math.abs(y - ly) < 18 && lx + 12 > xr - tw) xr = Math.max(G.L + tw + 4, lx - 16);
        ctx.fillStyle = card; ctx.globalAlpha = 0.9; ctx.fillRect(xr - tw + 5, y - 7, tw, 14); ctx.globalAlpha = 1; ctx.fillStyle = t.bad ? COL.dn : c; ctx.fillText(t.text, xr, y + 0.5); });
      // the smaller waves: plain letters
      ctx.font = 'italic 600 10.5px Georgia, Times New Roman, serif'; ctx.textAlign = 'center';
      (W.sub || []).forEach(function (z) { var x = X(z.i), y = Y(z.p) + (z.k === 'H' ? -9 : 10); ctx.lineWidth = 3; ctx.strokeStyle = card; ctx.strokeText(z.label, x, y); ctx.fillStyle = c; ctx.fillText(z.label, x, y); });
      // the waves themselves: a filled disc for 1 to 5, a ring for A, B and C; hollow and dashed while still under way
      ctx.font = 'bold 11px system-ui, -apple-system, Segoe UI, sans-serif';
      for (k = 0; k <= n; k++) { q = P[k]; var x = X(q.i), yy = Y(q.p);
        if (k === 0) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, yy, 3, 0, 6.3); ctx.fill(); continue; }
        var cy = Math.max(pt + 11, Math.min(pb - 11, yy + (q.k === 'H' ? -15 : 15))), letter = k >= 6, solid = !letter && !q.live;
        ctx.beginPath(); ctx.arc(x, cy, 9.5, 0, 6.3); ctx.fillStyle = solid ? c : card; ctx.fill(); ctx.strokeStyle = c; ctx.lineWidth = 1.6; if (q.live) ctx.setLineDash([3, 2.5]); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = solid ? '#fff' : c; ctx.fillText(q.label, x, cy + 0.5); }
      ctx.restore();
    }
    function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    // the line of figures above the chart: the bar under the pointer, or the latest bar
    function header() {
      var i = st.hover !== null ? st.hover : B(), q = st.bars[i], prev = st.bars[i - 1], ch = prev ? (q.c / prev.c - 1) * 100 : null;
      var L = opts.compact ? ['O ', 'H ', 'L ', 'C ', 'Vol '] : ['Open ', 'High ', 'Low ', 'Close ', 'Volume '];   // short labels where many charts share a page
      var h = '<b>' + stamp(q) + '</b>' + (st.candles ? '<span>' + L[0] + q.o.toFixed(2) + '</span><span>' + L[1] + q.h.toFixed(2) + '</span><span>' + L[2] + q.l.toFixed(2) + '</span>' : '') + '<span>' + L[3] + '<b>' + q.c.toFixed(2) + '</b></span>' +
        (ch === null ? '' : '<span class="' + (ch >= 0 ? 'up' : 'dn') + '">' + (ch >= 0 ? '+' : '') + ch.toFixed(2) + '%</span>') + (q.v ? '<span>' + L[4] + vol(q.v) + '</span>' : '');
      if (st.show.ma) h += MA.map(function (n, k) { var v = st.ma[k][i]; var unit = st.unit === 'D' ? 'day' : st.unit === 'W' ? 'week' : st.unit === 'M' ? 'month' : 'bar';
        return v === null ? '' : '<span class="hc-ma"' + (opts.compact ? ' title="' + n + '-' + unit + ' average"' : '') + '><i style="background:' + COL.ma[k] + '"></i>' + n + (opts.compact ? ' ' : '-' + unit + ' average ') + v.toFixed(2) + '</span>'; }).join('');
      if (PRO) { studies(); var I = st.ind, chip = function (color, text) { return '<span class="hc-ma"><i style="background:' + color + '"></i>' + text + '</span>'; }, f2 = function (v, dp) { return v === null || v === undefined || !isFinite(v) ? '\u2013' : v.toFixed(dp === undefined ? 2 : dp); };
        if (st.show.ema) h += chip(COL.ema[0], 'EMA 9 ' + f2(I.ema[0][i])) + chip(COL.ema[1], 'EMA 21 ' + f2(I.ema[1][i]));
        if (st.show.bb && I.bb[i]) h += chip(COL.bb, 'BB ' + BB_N + ',' + BB_K + ' ' + f2(I.bb[i][0]) + ' / ' + f2(I.bb[i][2]));
        if (st.show.vwap && st.intra) h += chip(COL.vwap, 'VWAP ' + f2(I.vwap[i]));
        if (st.show.rsi) h += chip(COL.rsi, 'RSI ' + RSI_N + ' <b>' + f2(I.rsi[i], 1) + '</b>');
        if (st.show.macd && I.macd[i]) h += chip(COL.ema[1], 'MACD ' + f2(I.macd[i][0]) + ' \u00b7 signal ' + f2(I.macd[i][1]));
        if (st.show.stoch && I.stoch[i]) h += chip(COL.ema[1], 'Stoch %K ' + f2(I.stoch[i][0], 1) + ' \u00b7 %D ' + f2(I.stoch[i][1], 1));
        if (st.show.vel) h += chip(COL.rsi, 'Velocity ' + f2(I.vel[i], 3) + '%');
        if (st.show.accel) h += chip(COL.rsi, 'Acceleration ' + f2(I.accel[i], 3));
        if (st.show.atr) h += chip(COL.rsi, 'ATR 14 ' + f2(I.atr[i]));
        if (st.show.obv) h += chip(COL.rsi, 'OBV ' + vol(Math.abs(I.obv[i])) + (I.obv[i] < 0 ? ' (net selling)' : '')); }
      legend.innerHTML = h;
    }
    // the reading in words, under the chart (this is also what a screen reader gets)
    function listReading() {
      var R = st.read, a = A(), b = B(), h = '';
      if (!R || b - a + 1 < 30) { readEl.innerHTML = '<p class="hc-note">Zoom out to at least 30 bars for trendlines and patterns.</p>' + waveReading(a, b); return; }
      var tag = function (bias) { return '<span class="hc-tag ' + bias + '">' + (bias === 'bullish' ? '&#9650; Bullish' : bias === 'bearish' ? '&#9660; Bearish' : '&#9644; Neutral') + '</span>'; };
      var rows = [];
      if (R.shape) rows.push('<li><div><b>' + esc(R.shape.name) + '</b>' + tag(R.shape.bias) + '<em>from the two trendlines</em></div><p>' + esc(R.shape.note) + '</p></li>');
      R.patterns.forEach(function (p) { rows.push('<li><div><b>' + esc(p.name) + '</b>' + tag(p.bias) + '<em>' + (p.state === 'confirmed' ? 'Confirmed' : 'Forming') + ' &middot; ' + stamp(st.bars[p.i0]) + ' to ' + stamp(st.bars[Math.min(p.i1, b)]) + '</em></div><p>' + esc(p.note) + '</p></li>'); });
      R.lines.forEach(function (l) { rows.push('<li><div><b>' + (l.kind === 'resistance' ? 'Resistance' : 'Support') + ' line</b><i class="hc-sw" style="background:' + (l.kind === 'resistance' ? COL.res : COL.sup) + '"></i><em>' + l.dir + ', touched ' + l.touches + ' times, now near ' + money(l.p1) + '</em></div></li>'); });
      h = '<h4>What the chart shows <span>' + stamp(st.bars[a]) + ' to ' + stamp(st.bars[b]) + (st.intra ? ' &middot; ' + INTRA[st.intra][1] + ' bars' : '') + '</span></h4>' + (rows.length ? '<ul>' + rows.join('') + '</ul>' : '<p class="hc-note">No trendline or pattern meets the rules in this stretch.</p>') +
        '<p class="hc-note">Found automatically by fixed rules on the bars in view, so it changes as you zoom or scroll. Chart patterns fail often. This is a description of the chart, not a signal or advice.</p>';
      readEl.innerHTML = h + waveReading(a, b);
    }
    function waveReading(a, b) {
      if (!st.show.waves) return '';
      var W = st.ew, head = '<h4 class="hc-ew-h">Elliott wave count <span>one reading of the bars in view</span></h4>';
      var foot = '<p class="hc-note">Counted automatically. A count must obey three rules: wave 2 never goes back past the start of wave 1, wave 3 is never the shortest of waves 1, 3 and 5, and wave 4 never enters the range of wave 1. Of the counts that do, the one that best fits the usual proportions is shown. Wave counting is a matter of judgement: other counts fit the same chart, and this one changes as you zoom, scroll or change the bar length. It is a description, not a forecast or advice.</p>';
      if (!W || !W.ok) return head + '<p class="hc-note">No count that obeys the rules fits this stretch' + (b - a + 1 < 40 ? ' (it needs at least 40 bars)' : '') + '. Try a longer time frame or weekly bars.</p>' + foot;
      var tag = '<span class="hc-tag ' + W.bias + '">' + (W.bias === 'bullish' ? '&#9650; Bullish' : W.bias === 'bearish' ? '&#9660; Bearish' : '&#9644; Neutral') + '</span>', lastC = st.bars[b].c;
      var targets = W.levels.filter(function (l) { return l.kind !== 'invalid'; }), bad = W.levels.filter(function (l) { return l.kind === 'invalid'; })[0];
      var lv = targets.length ? 'Where this wave often ends: ' + targets.map(function (l) { return '<b>' + money(l.p) + '</b> (' + esc(l.text) + ')'; }).join(', ') + '. ' : '';
      if (bad) lv += 'This count fails if the price ' + (bad.p < lastC ? 'falls below' : 'rises above') + ' <b>' + money(bad.p) + '</b>, the ' + esc(bad.text) + '.';
      return head + '<ul><li><div><b>' + esc(W.name) + '</b>' + tag + '<i class="hc-sw" style="background:' + COL.ew + '"></i><em>from ' + stamp(st.bars[W.points[0].i]) + ' &middot; fits the usual proportions ' + (W.quality === 'close' ? 'closely' : W.quality === 'fair' ? 'fairly well' : 'loosely') + '</em></div>' +
        '<p>' + esc(W.now) + ' ' + esc(W.facts) + '</p>' + (lv ? '<p>' + lv + '</p>' : '') + '</li></ul>' + foot;
    }

    // ---- controls
    el.querySelector('.hc-bar').addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : null; if (!t) return;
      if (t.hasAttribute('data-unit')) setUnit(t.getAttribute('data-unit'));
      else if (t.hasAttribute('data-range')) setRange(t.getAttribute('data-range'));
      else if (t.hasAttribute('data-zoom')) zoom(t.getAttribute('data-zoom') === 'in' ? 0.7 : 1.43);
      else if (t.hasAttribute('data-show')) { var k = t.getAttribute('data-show'); st.show[k] = !st.show[k];
        if (k === 'waves' && own) { try { root.localStorage.setItem(EW_KEY, st.show.waves ? '1' : '0'); } catch (x) { /* not remembered */ } }
        sync(); draw(); }
    });
    if (PRO) {
      el.querySelector('.hc-bar').addEventListener('change', function (e) {
        var t = e.target; if (!t || !t.getAttribute) return;
        if (t.hasAttribute('data-type')) { st.type = t.value; keep(); draw(); }
        else if (t.hasAttribute('data-ind')) { st.show[t.getAttribute('data-ind')] = !!t.checked; keep(); size(); sync(); draw(); }
      });
      el.querySelector('.hc-bar').addEventListener('click', function (e) { var t = e.target; if (t && t.hasAttribute && t.hasAttribute('data-ind-clear')) { EXTRA.forEach(function (k) { st.show[k] = false; }); keep(); size(); sync(); draw(); } });
      document.addEventListener('click', function (e) { var dt = el.querySelector('.hc-ind'); if (dt && dt.open && !dt.contains(e.target)) dt.open = false; });
    }
    var ptrs = {}, drag = null, pinch = null;
    function idx(e) { var r = cv.getBoundingClientRect(); return Math.max(A(), Math.min(B(), Math.round(st.v0 + (e.clientX - r.left - G.L) / bw() - 0.5))); }
    cv.addEventListener('pointerdown', function (e) { ptrs[e.pointerId] = e; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* older browsers */ }
      var ids = Object.keys(ptrs); if (ids.length === 2) { pinch = { d: Math.abs(ptrs[ids[0]].clientX - ptrs[ids[1]].clientX) || 1, span: st.v1 - st.v0 }; drag = null; } else drag = { x: e.clientX, v0: st.v0, moved: false }; });
    cv.addEventListener('pointermove', function (e) {
      if (ptrs[e.pointerId]) ptrs[e.pointerId] = e; var ids = Object.keys(ptrs);
      if (pinch && ids.length === 2) { var d = Math.abs(ptrs[ids[0]].clientX - ptrs[ids[1]].clientX) || 1, want = pinch.span * pinch.d / d; zoom(want / (st.v1 - st.v0), 0.5); return; }
      if (drag) { var db = (drag.x - e.clientX) / bw(); if (Math.abs(drag.x - e.clientX) > 3) drag.moved = true; if (drag.moved) { var cur = st.v0; pan(drag.v0 + db - cur); st.hover = null; tip.hidden = true; return; } }
      st.hover = idx(e); draw();
    });
    function up(e) { delete ptrs[e.pointerId]; if (Object.keys(ptrs).length < 2) pinch = null; drag = null; }
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', function (e) { if (!ptrs[e.pointerId]) { st.hover = null; draw(); } });
    cv.addEventListener('wheel', function (e) {
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); var r = cv.getBoundingClientRect(); zoom(e.deltaY > 0 ? 1.15 : 0.87, Math.max(0, Math.min(1, (e.clientX - r.left - G.L) / (G.w - G.L - G.R)))); }
      else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { e.preventDefault(); pan(e.deltaX / bw()); }
    }, { passive: false });
    cv.addEventListener('keydown', function (e) { var step = Math.max(1, Math.round((st.v1 - st.v0) / 10));
      if (e.key === 'ArrowLeft') { pan(-step); e.preventDefault(); } else if (e.key === 'ArrowRight') { pan(step); e.preventDefault(); } else if (e.key === '+' || e.key === '=') { zoom(0.7); e.preventDefault(); } else if (e.key === '-' || e.key === '_') { zoom(1.43); e.preventDefault(); } });
    var again = null; function resized() { clearTimeout(again); again = setTimeout(function () { var w = Math.round(plot.getBoundingClientRect().width); if (w && w !== G.w) { size(); draw(); } }, 80); }
    if (root.ResizeObserver) new root.ResizeObserver(resized).observe(plot); else root.addEventListener('resize', resized);

    size(); if (G.w < 560 && !opts.range) st.range = '3M'; setUnit(opts.unit && UNITS.some(function (u) { return u[0] === opts.unit; }) ? opts.unit : 'D');
    // Today's bar has moved (a live price): take the new daily bars and draw again, leaving the view where the reader
    // put it. A view that ended on the newest bar still ends on it.
    function update(rows2) {
      var d2 = prepare(rows2).bars; if (d2.length < 30) return false;
      // with bars within the day on show, the daily bars are kept for later and the minute bars are asked for again (at most once a minute)
      if (st.intra) { daily = d2; var due = 50000 - (Date.now() - intraAt);
        if (due <= 0) goIntra(st.intra, true); else if (!again2) again2 = setTimeout(function () { again2 = null; if (st.intra) goIntra(st.intra, true); }, due);
        return true; }
      var atEnd = st.v1 >= st.bars.length - 1, was = st.bars.length;
      daily = d2; st.bars = aggregate(daily, st.unit); st.ma = MA.map(function (n) { return sma(st.bars, n); }); st.S = series(st.bars);
      var grew = st.bars.length - was; if (atEnd && grew > 0) { st.v0 += grew; st.v1 += grew; }
      st.readKey = ''; clamp(); draw(); return true;
    }
    return { state: st, setRange: setRange, setUnit: setUnit, zoom: zoom, pan: pan, update: update, reading: function () { return st.read; }, waves: function () { return st.ew; },
      // switch one of the layers on or off from outside (lines, patterns, ma, waves)
      show: function (k, on) { if (k in st.show) { st.show[k] = !!on; sync(); draw(); } } };
  }

  var api = { mount: mount, analyse: analyse, waves: waves, zigzag: zigzag, prepare: prepare, prepareIntra: prepareIntra, aggregate: aggregate, series: series, pivots: pivots, sma: sma, rsi: rsi, bollinger: boll, ema: emaOf, macd: macd, stochastic: stoch, motion: motion, atr: atr, obv: obv, vwap: vwap, heikin: heikin };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HSChart = api;
})(typeof window !== 'undefined' ? window : this);
