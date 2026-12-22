/* Honest Screens price chart: candlesticks with zoom, scroll and time frames, plus chart reading done by plain rules.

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

  // ------------------------------------------------------------------ words and numbers
  function money(v) { return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function vol(v) { return v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : String(Math.round(v)); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(d) { var p = d.split('-'); return MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  // ------------------------------------------------------------------ the chart on the page
  var RANGES = [['1M', 31], ['3M', 92], ['6M', 183], ['YTD', 0], ['1Y', 366], ['2Y', 731], ['5Y', 1827], ['Max', -1]];
  var UNITS = [['D', 'Day'], ['W', 'Week'], ['M', 'Month']];
  var COL = { up: '#0f7f52', dn: '#c5303d', ma: ['#d98300', '#1d4ed8', '#7a4fd0'], res: '#c5303d', sup: '#0f7f52', pat: '#172a6e' };
  var MA = [20, 50, 200];

  function mount(el, rows) {
    var data = prepare(rows), daily = data.bars;
    if (daily.length < 30) { el.innerHTML = '<p class="hc-none">Not enough price history yet to draw a chart.</p>'; return null; }
    var st = { unit: 'D', range: '6M', bars: daily, ma: [], S: null, v0: 0, v1: 0, show: { lines: true, patterns: true, ma: true }, hover: null, read: null, readKey: '' };
    el.innerHTML = '<div class="hc-bar"><div class="hc-group" role="group" aria-label="Bar length">' + UNITS.map(function (u) { return '<button type="button" data-unit="' + u[0] + '">' + u[1] + '</button>'; }).join('') + '</div>' +
      '<div class="hc-group" role="group" aria-label="Time frame">' + RANGES.map(function (r) { return '<button type="button" data-range="' + r[0] + '">' + r[0] + '</button>'; }).join('') + '</div>' +
      '<div class="hc-group" role="group" aria-label="Zoom"><button type="button" data-zoom="out" aria-label="Zoom out">&minus;</button><button type="button" data-zoom="in" aria-label="Zoom in">+</button></div>' +
      '<div class="hc-group hc-toggles" role="group" aria-label="Show on the chart"><button type="button" data-show="lines" aria-pressed="true">Trendlines</button><button type="button" data-show="patterns" aria-pressed="true">Patterns</button><button type="button" data-show="ma" aria-pressed="true">Averages</button></div></div>' +
      '<div class="hc-legend"></div><div class="hc-plot"><canvas tabindex="0" aria-label="Price chart. Drag or use the arrow keys to scroll, and the plus and minus keys to zoom."></canvas><div class="hc-tip" hidden></div></div>' +
      '<p class="hc-hint">Drag to scroll. Pinch, hold Ctrl and turn the wheel, or use + and &minus; to zoom.' + (data.candles ? '' : ' Daily highs and lows are not saved for this stock yet, so it is drawn as a line of closing prices.') + '</p><div class="hc-read" aria-live="polite"></div>';
    var cv = el.querySelector('canvas'), ctx = cv.getContext('2d'), tip = el.querySelector('.hc-tip'), legend = el.querySelector('.hc-legend'), readEl = el.querySelector('.hc-read'), plot = el.querySelector('.hc-plot');
    var css = getComputedStyle(el), ink = css.getPropertyValue('--text').trim() || '#212531', muted = css.getPropertyValue('--muted').trim() || '#4a5777', grid = css.getPropertyValue('--line').trim() || '#d5deee', card = css.getPropertyValue('--card').trim() || '#fff';
    var G = { w: 0, h: 0, L: 8, R: 62, T: 10, B: 24, volH: 0 };

    function setUnit(u) { st.unit = u; st.bars = aggregate(daily, u); st.ma = MA.map(function (n) { return sma(st.bars, n); }); st.S = series(st.bars); setRange(st.range); }
    function setRange(r) {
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
      st.v0 = c - ns * (cx == null ? 1 : cx); st.v1 = st.v0 + ns; st.range = ''; clamp(); sync(); draw();
    }
    function pan(db) { var span = st.v1 - st.v0; st.v0 += db; st.v1 += db; if (st.v0 < 0) { st.v0 = 0; st.v1 = span; } if (st.v1 > st.bars.length - 1) { st.v1 = st.bars.length - 1; st.v0 = st.v1 - span; } st.range = ''; sync(); draw(); }
    function sync() {
      Array.prototype.forEach.call(el.querySelectorAll('[data-unit]'), function (b) { b.classList.toggle('on', b.getAttribute('data-unit') === st.unit); });
      Array.prototype.forEach.call(el.querySelectorAll('[data-range]'), function (b) { b.classList.toggle('on', b.getAttribute('data-range') === st.range); });
      Array.prototype.forEach.call(el.querySelectorAll('[data-show]'), function (b) { var on = st.show[b.getAttribute('data-show')]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    }
    function size() {
      var r = plot.getBoundingClientRect(), dpr = Math.min(root.devicePixelRatio || 1, 2), h = r.width < 560 ? 320 : 440;
      G.w = Math.max(240, Math.round(r.width)); G.h = h; G.R = r.width < 560 ? 50 : 62; G.volH = Math.round(h * 0.16);
      cv.width = Math.round(G.w * dpr); cv.height = Math.round(h * dpr); cv.style.width = G.w + 'px'; cv.style.height = h + 'px'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // where things are
    function A() { return Math.max(0, Math.floor(st.v0)); }
    function B() { return Math.min(st.bars.length - 1, Math.ceil(st.v1)); }
    function bw() { return (G.w - G.L - G.R) / (st.v1 - st.v0 + 1.5); }
    function X(i) { return G.L + (i - st.v0 + 0.5) * bw(); }
    function reading() {
      var a = A(), b = B(), key = st.unit + ':' + a + ':' + b;
      if (key !== st.readKey) { st.readKey = key; try { st.read = analyse(st.S, a, b); } catch (e) { st.read = null; } listReading(); }
      return st.read;
    }

    function draw() {
      if (!G.w) size();
      var a = A(), b = B(), bars = st.bars, i, lo = Infinity, hi = -Infinity, vmax = 0;
      for (i = a; i <= b; i++) { lo = Math.min(lo, bars[i].l); hi = Math.max(hi, bars[i].h); vmax = Math.max(vmax, bars[i].v); }
      var padP = (hi - lo) * 0.07 || hi * 0.02; lo -= padP; hi += padP;
      var pt = G.T, pb = G.h - G.B - (vmax ? G.volH + 8 : 0), Y = function (p) { return pt + (hi - p) / (hi - lo) * (pb - pt); }, w = bw();
      st.Y = Y; st.span = { lo: lo, hi: hi, pt: pt, pb: pb };
      ctx.clearRect(0, 0, G.w, G.h); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // price grid and labels on the right
      var raw = (hi - lo) / 5, pw = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), nn = raw / pw, tick = (nn < 1.5 ? 1 : nn < 3 ? 2 : nn < 7 ? 5 : 10) * pw;
      ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      for (var p = Math.ceil(lo / tick) * tick; p < hi; p += tick) { var y = Math.round(Y(p)) + 0.5; ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(G.L, y); ctx.lineTo(G.w - G.R, y); ctx.stroke(); ctx.fillStyle = muted; ctx.fillText(p >= 1000 ? p.toFixed(0) : p >= 10 ? p.toFixed(tick < 1 ? 1 : 0) : p.toFixed(2), G.w - G.R + 8, y); }
      // dates along the bottom: months, or years when months would crowd
      ctx.textAlign = 'center'; var lastX = -99, months = (bars[b].t - bars[a].t) / (30.4 * DAY), byYear = months * 44 > (G.w - G.L - G.R) * 1.6, stepM = byYear ? 12 : Math.max(1, Math.ceil(months * 44 / (G.w - G.L - G.R)));
      for (i = a + 1; i <= b; i++) { var d0 = bars[i - 1].d, d1 = bars[i].d; if (d0.slice(0, 7) === d1.slice(0, 7)) continue; var mo = +d1.slice(5, 7), yr = d1.slice(0, 4);
        if (byYear ? mo !== 1 && d0.slice(0, 4) === yr : (mo - 1) % stepM !== 0) continue; var x = X(i); if (x - lastX < 40) continue; lastX = x;
        ctx.strokeStyle = grid; ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, pt); ctx.lineTo(Math.round(x) + 0.5, G.h - G.B); ctx.stroke(); ctx.fillStyle = muted; ctx.fillText(byYear || mo === 1 ? yr : MON[mo - 1], x, G.h - G.B + 13); }
      ctx.save(); ctx.beginPath(); ctx.rect(G.L, 0, G.w - G.L - G.R, G.h - G.B); ctx.clip();
      // volume
      if (vmax) for (i = a; i <= b; i++) { var vh = bars[i].v / vmax * G.volH; ctx.fillStyle = bars[i].c >= bars[i].o ? 'rgba(15,127,82,.32)' : 'rgba(197,48,61,.32)'; ctx.fillRect(X(i) - Math.max(1, w * 0.36), G.h - G.B - vh, Math.max(1, w * 0.72), vh); }
      // price: candles, or a line of closes when highs and lows are not known or the bars are too thin to read
      if (data.candles && w >= 1.1) {   // full candles when there is room for a body, else a thin high-to-low bar for each day
        for (i = a; i <= b; i++) { var q = bars[i], up = q.c >= q.o, cx = Math.round(X(i)) + 0.5, bodyW = Math.max(1, Math.floor(w * 0.68)), top = Y(Math.max(q.o, q.c)), bot = Y(Math.min(q.o, q.c));
          ctx.strokeStyle = ctx.fillStyle = up ? COL.up : COL.dn; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, Y(q.h)); ctx.lineTo(cx, Y(q.l)); ctx.stroke(); if (w >= 2.4) ctx.fillRect(cx - bodyW / 2, top, bodyW, Math.max(1, bot - top)); }
      } else {
        ctx.strokeStyle = ink; ctx.lineWidth = 1.6; ctx.beginPath(); for (i = a; i <= b; i++) { if (i === a) ctx.moveTo(X(i), Y(bars[i].c)); else ctx.lineTo(X(i), Y(bars[i].c)); } ctx.stroke();
      }
      // moving averages
      if (st.show.ma) st.ma.forEach(function (m, k) { ctx.strokeStyle = COL.ma[k]; ctx.lineWidth = 1.4; ctx.beginPath(); var open = false; for (var j = a; j <= b; j++) { if (m[j] === null) continue; if (!open) { ctx.moveTo(X(j), Y(m[j])); open = true; } else ctx.lineTo(X(j), Y(m[j])); } ctx.stroke(); });
      // the chart reading
      var R = reading(), seg = function (l, color, width, dash) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []); ctx.beginPath(); ctx.moveTo(X(l.i0), Y(l.p0)); ctx.lineTo(X(l.i1), Y(l.p1)); ctx.stroke(); ctx.setLineDash([]); };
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
      // crosshair
      if (st.hover !== null && st.hover >= a && st.hover <= b) { var hx = Math.round(X(st.hover)) + 0.5; ctx.strokeStyle = muted; ctx.lineWidth = 1; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(hx, pt); ctx.lineTo(hx, G.h - G.B); ctx.stroke(); ctx.setLineDash([]); }
      header();
    }
    function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    // the line of figures above the chart: the bar under the pointer, or the latest bar
    function header() {
      var i = st.hover !== null ? st.hover : B(), q = st.bars[i], prev = st.bars[i - 1], ch = prev ? (q.c / prev.c - 1) * 100 : null;
      var h = '<b>' + day(q.d) + '</b>' + (data.candles ? '<span>Open ' + q.o.toFixed(2) + '</span><span>High ' + q.h.toFixed(2) + '</span><span>Low ' + q.l.toFixed(2) + '</span>' : '') + '<span>Close <b>' + q.c.toFixed(2) + '</b></span>' +
        (ch === null ? '' : '<span class="' + (ch >= 0 ? 'up' : 'dn') + '">' + (ch >= 0 ? '+' : '') + ch.toFixed(2) + '%</span>') + (q.v ? '<span>Volume ' + vol(q.v) + '</span>' : '');
      if (st.show.ma) h += MA.map(function (n, k) { var v = st.ma[k][i]; return v === null ? '' : '<span class="hc-ma"><i style="background:' + COL.ma[k] + '"></i>' + n + '-' + (st.unit === 'D' ? 'day' : st.unit === 'W' ? 'week' : 'month') + ' average ' + v.toFixed(2) + '</span>'; }).join('');
      legend.innerHTML = h;
    }
    // the reading in words, under the chart (this is also what a screen reader gets)
    function listReading() {
      var R = st.read, a = A(), b = B(), h = '';
      if (!R || b - a + 1 < 30) { readEl.innerHTML = '<p class="hc-note">Zoom out to at least 30 bars for trendlines and patterns.</p>'; return; }
      var tag = function (bias) { return '<span class="hc-tag ' + bias + '">' + (bias === 'bullish' ? '&#9650; Bullish' : bias === 'bearish' ? '&#9660; Bearish' : '&#9644; Neutral') + '</span>'; };
      var rows = [];
      if (R.shape) rows.push('<li><div><b>' + esc(R.shape.name) + '</b>' + tag(R.shape.bias) + '<em>from the two trendlines</em></div><p>' + esc(R.shape.note) + '</p></li>');
      R.patterns.forEach(function (p) { rows.push('<li><div><b>' + esc(p.name) + '</b>' + tag(p.bias) + '<em>' + (p.state === 'confirmed' ? 'Confirmed' : 'Forming') + ' &middot; ' + day(st.bars[p.i0].d) + ' to ' + day(st.bars[Math.min(p.i1, b)].d) + '</em></div><p>' + esc(p.note) + '</p></li>'); });
      R.lines.forEach(function (l) { rows.push('<li><div><b>' + (l.kind === 'resistance' ? 'Resistance' : 'Support') + ' line</b><i class="hc-sw" style="background:' + (l.kind === 'resistance' ? COL.res : COL.sup) + '"></i><em>' + l.dir + ', touched ' + l.touches + ' times, now near ' + money(l.p1) + '</em></div></li>'); });
      h = '<h4>What the chart shows <span>' + day(st.bars[a].d) + ' to ' + day(st.bars[b].d) + '</span></h4>' + (rows.length ? '<ul>' + rows.join('') + '</ul>' : '<p class="hc-note">No trendline or pattern meets the rules in this stretch.</p>') +
        '<p class="hc-note">Found automatically by fixed rules on the bars in view, so it changes as you zoom or scroll. Chart patterns fail often. This is a description of the chart, not a signal or advice.</p>';
      readEl.innerHTML = h;
    }

    // ---- controls
    el.querySelector('.hc-bar').addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : null; if (!t) return;
      if (t.hasAttribute('data-unit')) setUnit(t.getAttribute('data-unit'));
      else if (t.hasAttribute('data-range')) setRange(t.getAttribute('data-range'));
      else if (t.hasAttribute('data-zoom')) zoom(t.getAttribute('data-zoom') === 'in' ? 0.7 : 1.43);
      else if (t.hasAttribute('data-show')) { var k = t.getAttribute('data-show'); st.show[k] = !st.show[k]; sync(); draw(); }
    });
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

    size(); if (G.w < 560) st.range = '3M'; setUnit('D');
    return { state: st, setRange: setRange, setUnit: setUnit, zoom: zoom, pan: pan, reading: function () { return st.read; } };
  }

  var api = { mount: mount, analyse: analyse, prepare: prepare, aggregate: aggregate, series: series, pivots: pivots, sma: sma };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HSChart = api;
})(typeof window !== 'undefined' ? window : this);
