/* Honest Screens ranks: our own scores for each holding, worked out from the figures the company files with the SEC.
   Nothing here is a rating from another service. The formulas are below and are explained on the page.

   compute(d) takes a holding summary (the same data the summary page shows) and returns:
     strength  financial strength, a grade from A++ (strongest) to C in nine steps, with the 0-100 score behind it
     predict   earnings predictability, 5 to 100
     persist   growth persistence of sales and earnings, 5 to 100
     safety    1 (safest) to 5, from strength and predictability
     range     the fair value range three years out, the gap from today's price, and the yearly return that gap implies
     graham    the Graham number, the square root of 22.5 x earnings per share x book value per share, and the price against it
   scorecard(d) returns five ranks from 1 to 10 (financial strength, profitability, growth, value, momentum), each with
   a green, amber or red light, and one overall score out of 100.
   The price-based parts use the price saved for the position, so they change as soon as a price is updated. */
(function (root) {
  'use strict';
  function ok(v) { return v !== null && v !== undefined && isFinite(v); }
  function lin(v, lo, hi) { return ok(v) ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : null; }
  function log10(v) { return Math.log(v) / Math.LN10; }
  function step5(v) { return Math.max(5, Math.min(100, Math.round(v / 5) * 5)); }
  var GRADES = [[90, 'A++'], [82, 'A+'], [74, 'A'], [66, 'B++'], [58, 'B+'], [50, 'B'], [40, 'C++'], [30, 'C+'], [0, 'C']];

  // Calibration. The raw 0-100 strength score is mapped onto the final scale through these anchor points, and the
  // predictability and safety cut-offs below were set the same way: by comparing our results for the holdings with
  // the grades that two widely used research services give the same companies, and placing ours in between.
  var CURVE = [[0, 20], [30, 50], [60, 66], [90, 84], [100, 92]];
  function calibrate(raw) {
    for (var i = 1; i < CURVE.length; i++) if (raw <= CURVE[i][0]) { var a = CURVE[i - 1], b = CURVE[i]; return a[1] + (b[1] - a[1]) * (raw - a[0]) / (b[0] - a[0]); }
    return CURVE[CURVE.length - 1][1];
  }
  function strength(d, pr) {
    var s = d.strength || {}, p = d.profit || {}, h = d.hist || [], parts = [];
    function add(name, weight, value) { if (ok(value)) parts.push({ name: name, weight: weight, value: value }); }
    add('Debt against yearly cash earnings', 20, s.noDebt ? 1 : ok(s.debtEbitda) ? 1 - lin(s.debtEbitda, 0.5, 4) : ok(s.debtEq) ? 1 - lin(s.debtEq, 0.2, 2.5) : null);
    add('Profit against interest owed', 15, s.noDebt ? 1 : ok(s.intCov) ? lin(log10(Math.max(s.intCov, 0.1)), log10(1.5), log10(20)) : null);
    add('Cash against debt', 10, s.noDebt ? 1 : lin(s.cashDebt, 0.1, 1));
    add('Share of the business owned outright', 10, lin(s.eqAsset, 0.15, 0.6));
    var prof = [lin(p.roic, 0, 20), lin(p.om, 0, 25)].filter(ok);
    add('Level of profits', 15, prof.length ? prof.reduce(function (a, b) { return a + b; }, 0) / prof.length : null);
    var last5 = h.slice(-5), ni = h.map(function (y) { return y.ni; }).filter(ok);
    if (last5.length >= 3) {
      var profitable = last5.filter(function (y) { return ok(y.ni) && y.ni > 0; }).length / last5.length;
      var rising = ni.length >= 4 ? (ni[ni.length - 1] > ni[ni.length - 4] ? 1 : 0) : 0.5;
      add('Direction of profits', 10, 0.5 * profitable + 0.5 * rising);
      var cashYears = last5.filter(function (y) { return ok(y.fcf) && y.fcf > 0; }).length / last5.length, margin = lin(p.fcfm, 0, 20);
      add('Cash flow', 10, ok(margin) ? 0.5 * cashYears + 0.5 * margin : cashYears);
    }
    if (pr) add('Steadiness of profits', 15, pr.score / 100);
    if ((d.cur || 'USD') === 'USD' && d.hdr && d.hdr.mcap > 0) add('Size', 10, lin(log10(d.hdr.mcap), log10(2e9), log10(2e11)));
    var w = parts.reduce(function (a, x) { return a + x.weight; }, 0);
    if (w < 50) return null;   // too little to go on
    var score = parts.reduce(function (a, x) { return a + x.weight * x.value; }, 0) / w * 100;
    if (ok(s.altman) && s.altman < 1.81) score -= 8;
    if (ok(s.fscore) && s.fscore <= 3) score -= 4;
    var raw = Math.max(0, Math.min(100, score));
    score = Math.round(calibrate(raw));
    var grade = 'C', step = 9;
    for (var i = 0; i < GRADES.length; i++) if (score >= GRADES[i][0]) { grade = GRADES[i][1]; step = i + 1; break; }
    return { score: score, raw: Math.round(raw), grade: grade, step: step, parts: parts };
  }

  // yearly changes in net income, newest years counting most
  function changes(h) {
    var out = [];
    for (var i = 1; i < h.length; i++) {
      var a = h[i - 1].ni, b = h[i].ni; if (!ok(a) || !ok(b)) continue;
      var g = a > 0 && b > 0 ? (b / a - 1) * 100 : (b > a ? 200 : -100);   // a loss on either side counts as a very large swing
      out.push({ g: Math.max(-100, Math.min(200, g)), w: i });
    }
    return out;
  }
  function predict(d) {
    var c = changes(d.hist || []); if (c.length < 5) return null;
    var w = c.reduce(function (a, x) { return a + x.w; }, 0), mean = c.reduce(function (a, x) { return a + x.w * x.g; }, 0) / w;
    var sd = Math.sqrt(c.reduce(function (a, x) { return a + x.w * (x.g - mean) * (x.g - mean); }, 0) / w);
    return { score: step5(100 - 0.65 * sd), swing: Math.round(sd), years: c.length };
  }
  function persist(d) {
    var h = d.hist || [], w = 0, up = 0, n = 0, ups = 0;
    for (var i = 1; i < h.length; i++) {
      var r0 = h[i - 1].rev, r1 = h[i].rev, n0 = h[i - 1].ni, n1 = h[i].ni; if (!ok(r0) || !ok(r1) || !ok(n0) || !ok(n1)) continue;
      w += i; up += i * ((r1 > r0 ? 0.5 : 0) + (n1 > n0 ? 0.5 : 0)); n += 2; ups += (r1 > r0 ? 1 : 0) + (n1 > n0 ? 1 : 0);
    }
    if (n < 10) return null;
    return { score: step5(5 + 95 * up / w), up: ups, of: n };
  }
  function safety(st, pr) {
    if (!st) return null;
    var c = pr ? 0.6 * st.score + 0.4 * pr.score : st.score;
    return { rank: c >= 82 ? 1 : c >= 72 ? 2 : c >= 48 ? 3 : c >= 36 ? 4 : 5, score: Math.round(c), partial: !pr };
  }
  function range(d) {
    var f = d.fv, price = d.price, sh = d.hdr && d.hdr.shares;
    if (!f || !f.proj || !f.proj.length || !ok(price) || !(price > 0) || !(sh > 0) || (d.cur || 'USD') !== 'USD') return null;
    var years = f.proj.length, mid = f.proj[years - 1][1] / sh; if (!(mid > 0)) return null;
    var low = mid * 0.85, high = mid * 1.15, y = d.div && ok(d.div.yield) ? d.div.yield : 0;
    var growth = (Math.pow(mid / price, 1 / years) - 1) * 100;
    return { years: years, by: f.proj[years - 1][0], price: price, low: low, mid: mid, high: high,
      gapLow: (low / price - 1) * 100, gapMid: (mid / price - 1) * 100, gapHigh: (high / price - 1) * 100, yield: y, annual: growth + y };
  }
  // Benjamin Graham's yardstick for a defensive investor: sqrt(22.5 x earnings per share x book value per share)
  function graham(d) {
    var eps = d.hdr && d.hdr.eps, sh = d.hdr && d.hdr.shares, eq = d.bal && d.bal.equity, price = d.price;
    if ((d.cur || 'USD') !== 'USD' || !ok(eps) || !(eps > 0) || !(sh > 0) || !ok(eq) || !(eq > 0)) return null;
    var bvps = eq / sh, value = Math.sqrt(22.5 * eps * bvps);
    return { value: value, eps: eps, bvps: bvps, price: ok(price) && price > 0 ? price : null, gap: ok(price) && price > 0 ? (price / value - 1) * 100 : null };
  }
  function compute(d) {
    if (!d || d.noData) return null;
    var pr = predict(d), st = strength(d, pr), pe = persist(d);
    return { strength: st, predict: pr, persist: pe, safety: safety(st, pr), range: range(d), graham: graham(d) };
  }

  // ------------------------------------------------------------------ scorecard: five ranks from 1 to 10 and one overall score
  // Each rank is a weighted mix of plain measures, every one placed on a fixed scale that is the same for all companies.
  // A rank needs at least half of its measures; otherwise it is left blank.
  function mix(parts) {
    var all = 0, w = 0, s = 0;
    parts.forEach(function (p) { all += p[0]; if (ok(p[1])) { w += p[0]; s += p[0] * p[1]; } });
    return w >= all * 0.5 ? s / w : null;
  }
  function ten(v) { return ok(v) ? Math.max(1, Math.min(10, Math.round(v * 10))) : null; }
  function light(rank) { return rank === null ? 'na' : rank >= 7 ? 'good' : rank >= 4 ? 'fair' : 'weak'; }
  function one(v, d) { return Number(v).toFixed(d == null ? 1 : d); }
  function scorecard(d) {
    if (!d || d.noData) return null;
    var r = compute(d) || {}, p = d.profit || {}, g = d.growth || {}, h = d.hdr || {}, s = d.strength || {}, inc = d.income || {}, hist = d.hist || [], px = d.px || {};
    var at = function (o, k, lo, hi) { return o && ok(o[k]) ? lin(o[k], lo, hi) : null; };
    // financial strength: the same score that sets the A++ to C grade
    var vStrength = r.strength ? r.strength.score / 100 : null;
    // profitability: margins, returns on the money in the business, and how dependable the profits are
    var yrs = p.yrsProfit && p.yrsProfit[1] ? p.yrsProfit[0] / p.yrsProfit[1] : null;
    var omNow = hist.length ? hist[hist.length - 1].om : null, omThen = hist.length >= 4 ? hist[hist.length - 4].om : null;
    var vProfit = mix([[20, lin(p.om, 0, 25)], [20, ok(p.roic) ? lin(p.roic, 0, 20) : lin(p.roe, 0, 25)], [15, lin(p.nm, 0, 20)], [15, lin(p.fcfm, 0, 20)], [10, lin(p.gm, 10, 60)],
      [10, yrs], [5, ok(omNow) && ok(omThen) ? lin(omNow - omThen, -5, 5) : null], [5, ok(s.fscore) ? s.fscore / 9 : null]]);
    // growth: sales first, then profit and free cash flow, and how often they rose
    var vGrowth = mix([[25, at(g.rev, 'y3', -5, 20)], [15, at(g.rev, 'y5', -5, 20)], [15, at(g.rev, 'y1', -5, 20)], [15, at(g.ni, 'y3', -10, 25)], [15, at(g.fcf, 'y3', -10, 25)], [15, r.persist ? r.persist.score / 100 : null]]);
    // value: the price against our fair value estimate, and against earnings, free cash flow and sales
    var gap = d.fv && ok(d.fv.gap) ? d.fv.gap : null, vValue = null;
    if (ok(h.mcap) && h.mcap > 0) vValue = mix([[35, ok(gap) ? 1 - lin(gap, -40, 40) : null], [20, lin(h.ey, 0, 8)],
      [20, ok(h.pfcf) && h.pfcf > 0 ? lin(100 / h.pfcf, 0, 8) : ok(inc.fcf) ? 0 : null], [15, ok(h.evEbitda) && h.evEbitda > 0 ? 1 - lin(h.evEbitda, 8, 25) : ok(inc.ebitda) ? 0 : null], [10, ok(h.ps) ? 1 - lin(h.ps, 1, 10) : null]]);
    // momentum: the share price over the last six and twelve months
    var ch = px.change || {}, vMom = ok(ch.m6) || ok(ch.y1) ? mix([[50, lin(ch.m6, -20, 30)], [50, lin(ch.y1, -25, 50)]]) : px.momentum ? (6 - px.momentum.rank) / 5 : null;

    var sg = function (v) { return (v > 0 ? '+' : '') + one(v) + '%'; }, why = {};
    why.strength = r.strength ? 'Grade ' + r.strength.grade + (s.noDebt ? ', no borrowings' : ok(s.debtEbitda) ? ', debt ' + one(s.debtEbitda) + ' times yearly cash earnings' : '') : 'Not enough figures';
    why.profit = ok(p.om) ? 'Operating margin ' + one(p.om) + '%' + (ok(p.roic) ? ', return on capital ' + one(p.roic) + '%' : ok(p.roe) ? ', return on equity ' + one(p.roe) + '%' : '') : 'Not enough figures';
    why.growth = g.rev && ok(g.rev.y3) ? 'Sales ' + sg(g.rev.y3) + ' a year over 3 years' : g.rev && ok(g.rev.y1) ? 'Sales ' + sg(g.rev.y1) + ' in the last year' : 'Not enough figures';
    why.value = vValue === null ? 'Needs a US dollar price and figures' : [ok(gap) ? (Math.abs(gap) < 10 ? 'Price close to our fair value estimate' : 'Price ' + one(Math.abs(gap), 0) + '% ' + (gap < 0 ? 'below' : 'above') + ' our fair value estimate') : null, ok(h.pe) ? one(h.pe) + ' times earnings' : null].filter(Boolean).join(', ') || 'From price against cash flow and sales';
    why.momentum = vMom === null ? 'Needs a year of prices' : ok(ch.m6) && ok(ch.y1) ? 'Six months ' + sg(ch.m6) + ', one year ' + sg(ch.y1) : 'From the price over the last year';
    var WORDS = { strength: ['Strong', 'Fair', 'Weak'], profit: ['Strong', 'Fair', 'Weak'], growth: ['Strong', 'Fair', 'Weak'], value: ['Low price', 'Fair price', 'High price'], momentum: ['Rising', 'Flat', 'Falling'] };
    var list = [['strength', 'Financial strength', vStrength, 25], ['profit', 'Profitability', vProfit, 25], ['growth', 'Growth', vGrowth, 20], ['value', 'Value', vValue, 20], ['momentum', 'Momentum', vMom, 10]];
    var ranks = list.map(function (x) {
      var rank = ten(x[2]), l = light(rank);
      return { key: x[0], name: x[1], rank: rank, light: l, word: l === 'na' ? 'Not rated' : WORDS[x[0]][l === 'good' ? 0 : l === 'fair' ? 1 : 2], why: why[x[0]], weight: x[3] };
    });
    var have = list.filter(function (x) { return ok(x[2]); }), w = have.reduce(function (a, x) { return a + x[3]; }, 0), overall = null;
    if (have.length >= 3) { var sc = Math.round(have.reduce(function (a, x) { return a + x[3] * x[2]; }, 0) / w * 100); overall = { score: sc, light: sc >= 70 ? 'good' : sc >= 40 ? 'fair' : 'weak', word: sc >= 70 ? 'Strong' : sc >= 40 ? 'Fair' : 'Weak', of: have.length }; }
    return { overall: overall, ranks: ranks };
  }

  // ------------------------------------------------------------------ page pieces (all values are numbers or fixed words)
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { return '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(v, d) { return (v > 0 ? '+' : '') + Number(v).toFixed(d == null ? 0 : d) + '%'; }
  function tone(v) { return v > 0 ? 'up' : v < 0 ? 'dn' : 'flat'; }
  var CAP = 30;
  function yearly(v) { return v > CAP ? 'over ' + CAP + '%' : v < -CAP ? 'worse than -' + CAP + '%' : pct(v, 1); }
  function meter(score) { return '<div class="rk-meter" role="img" aria-label="' + score + ' out of 100"><i style="width:' + score + '%"></i></div>'; }
  function steps(of, filled) { var h = '<div class="rk-steps" aria-hidden="true">'; for (var i = 1; i <= of; i++) h += '<i' + (i <= filled ? ' class="on"' : '') + '></i>'; return h + '</div>'; }
  function tile(label, big, sub, extra, note) { return '<div class="rk"><span class="rk-k">' + label + '</span><b>' + big + '</b><span class="rk-sub">' + sub + '</span>' + (extra || '') + (note ? '<p>' + note + '</p>' : '') + '</div>'; }
  var NONE = '<b class="rk-none">&ndash;</b>';
  var SAFE = ['', 'Among the steadiest', 'Steadier than most', 'About average', 'Less steady than most', 'Least steady'];

  function sectionHtml(d) {
    var r = compute(d); if (!r) return '';
    var h = '<div class="group-head"><h3>Honest Screens ranks</h3><span>Our own formulas, from the company\'s filings</span></div><div class="rk-grid">';
    h += r.safety ? tile('Safety', String(r.safety.rank), 'of 5 &middot; 1 is safest', steps(5, 6 - r.safety.rank), SAFE[r.safety.rank] + (r.safety.partial ? '. Based on financial strength alone.' : '.'))
      : tile('Safety', '&ndash;', 'not enough figures');
    h += r.strength ? tile('Financial strength', r.strength.grade, 'A++ is strongest, C weakest', steps(9, 10 - r.strength.step), 'Score ' + r.strength.score + ' out of 100.')
      : tile('Financial strength', '&ndash;', 'not enough figures');
    h += r.predict ? tile('Earnings predictability', String(r.predict.score), 'out of 100', meter(r.predict.score), 'Yearly profit has swung by about ' + r.predict.swing + ' points around its trend over ' + r.predict.years + ' years.')
      : tile('Earnings predictability', '&ndash;', 'needs six years of profits');
    h += r.persist ? tile('Growth persistence', String(r.persist.score), 'out of 100', meter(r.persist.score), 'Sales or profit rose in ' + r.persist.up + ' of ' + r.persist.of + ' yearly comparisons.')
      : tile('Growth persistence', '&ndash;', 'needs six years of figures');
    h += '</div>';
    var g = r.range;
    if (g) {
      var lo = Math.min(g.price, g.low) * 0.9, hi = Math.max(g.price, g.high) * 1.08, x = function (v) { return ((v - lo) / (hi - lo) * 100).toFixed(2); };
      h += '<div class="tcard pad rk-range"><div class="rk-range-head"><div><h4>' + money(g.low) + ' to ' + money(g.high) + '</h4><p>Fair value range in ' + g.years + ' years, against a price of ' + money(g.price) + '</p></div>' +
        '<div class="rk-range-nums"><div><b class="' + tone(g.gapLow) + '">' + pct(g.gapLow) + ' to ' + pct(g.gapHigh) + '</b><span>Gap from today\'s price to the range</span></div>' +
        '<div><b class="' + tone(g.annual) + '">' + yearly(g.annual) + ' a year</b><span>What reaching the middle of the range would mean' + (g.yield ? ', with the ' + g.yield.toFixed(2) + '% dividend' : '') + '</span></div></div></div>' +
        '<div class="rk-bar" role="img" aria-label="Price ' + money(g.price) + ' against a range of ' + money(g.low) + ' to ' + money(g.high) + '">' +
        '<i class="band" style="left:' + x(g.low) + '%;width:' + (x(g.high) - x(g.low)).toFixed(2) + '%"></i><i class="mid" style="left:' + x(g.mid) + '%"></i><i class="px" style="left:' + x(g.price) + '%"><span>Price</span></i></div>' +
        '<p class="fvnote">The range is our fair value estimate grown forward ' + g.years + ' years, give or take 15%. It is an estimate from past multiples, not a forecast or a target, and the price may never reach it.' + (Math.abs(g.annual) > CAP ? ' A gap this wide usually means the market no longer pays the multiples it used to for this company, so treat the range with extra caution.' : '') + '</p></div>';
    } else {
      h += '<div class="state" style="margin-bottom:24px"><p style="margin:0;line-height:1.6">No fair value range for this stock, because it has no fair value estimate (see below).</p></div>';
    }
    // price-based scores, once the price job has built a history for the stock
    var px = d.px;
    if (px && (px.stability || px.persistence || px.momentum)) {
      var chg = px.change || {}, ch = function (v) { return ok(v) ? pct(v, 1) : 'n/a'; };
      h += '<div class="rk-grid rk-grid3">';
      h += px.stability ? tile('Price stability', String(px.stability.score), 'out of 100', meter(px.stability.score), 'The weekly price change has varied by about ' + Number(px.stability.swing).toFixed(1) + ' points over ' + px.stability.weeks + ' weeks.') : tile('Price stability', '&ndash;', 'needs two years of prices');
      h += px.persistence ? tile('Price growth persistence', String(px.persistence.score), 'out of 100', meter(px.persistence.score), 'The price was higher than a year before in ' + px.persistence.up + ' of ' + px.persistence.of + ' quarterly checks.') : tile('Price growth persistence', '&ndash;', 'needs three years of prices');
      h += px.momentum ? tile('Price momentum', String(px.momentum.rank), 'of 5 &middot; 1 is strongest', steps(5, 6 - px.momentum.rank), 'Six months ' + ch(chg.m6) + ', one year ' + ch(chg.y1) + '.') : tile('Price momentum', '&ndash;', 'needs a year of prices');
      h += '</div>';
    }
    var gn = r.graham;
    h += gn ? '<div class="tcard pad rk-graham"><div class="rk-range-head"><div><h4' + (gn.gap === null ? '' : ' class="' + tone(-gn.gap) + '"') + '>' + money(gn.value) + '</h4><p>Graham number, from earnings of ' + money(gn.eps) + ' and book value of ' + money(gn.bvps) + ' a share</p></div>' +
        (gn.gap === null ? '' : '<div class="rk-range-nums"><div><b class="' + tone(-gn.gap) + '">' + Math.abs(gn.gap).toFixed(0) + '% ' + (gn.gap > 0 ? 'above' : 'below') + '</b><span>Where the price of ' + money(gn.price) + ' sits against it</span></div></div>') + '</div>' +
        '<p class="fvnote">The Graham number is the square root of 22.5 times earnings per share times book value per share. Benjamin Graham used it as the most a cautious investor should pay. It suits steady companies with plenty of assets, and it usually looks far too low for fast growers and for companies that buy back a lot of stock, so read it as one yardstick among several.</p></div>'
      : '<div class="state" style="margin-bottom:24px"><p style="margin:0;line-height:1.6">No Graham number for this stock. It needs positive earnings and positive book value, reported in US dollars.</p></div>';
    h += '<details class="rk-how"><summary>How these ranks are worked out</summary>' +
      '<p><b>Financial strength</b> grades the balance sheet and the business behind it in nine steps, from A++ down to C. It weighs debt against yearly cash earnings, profit against interest owed, cash against debt, how much of the business is owned outright, the level, direction and steadiness of profits, cash flow and size. A low Altman or Piotroski score takes points off.</p>' +
      (r.strength ? '<table class="rk-parts"><tbody>' + r.strength.parts.map(function (p) { return '<tr><td>' + esc(p.name) + '</td><td>' + meter(Math.round(p.value * 100)) + '</td><td>' + Math.round(p.value * 100) + '</td></tr>'; }).join('') + '</tbody></table>' : '') +
      '<p><b>Earnings predictability</b> looks at how much yearly net income has jumped around over up to ten fiscal years, counting recent years more. Steady growth scores near 100, and a year of losses or a sudden jump pulls the score down.</p>' +
      '<p><b>Growth persistence</b> counts how often sales and net income each rose from one fiscal year to the next, again counting recent years more. It measures the business, not the share price.</p>' +
      '<p><b>Price stability, price growth persistence and price momentum</b> come from the daily price history and are refreshed after each market close. Stability measures how much the weekly price change has varied over up to five years. Persistence counts how often the price stood higher than a year earlier, checked every quarter over up to ten years. Momentum combines the last six and twelve months into a rank from 1, the strongest, to 5.</p>' +
      '<p><b>Safety</b> combines financial strength (60%) and earnings predictability (40%) into a rank from 1, the steadiest, to 5.</p>' +
      '<p>These are Honest Screens\' own formulas, built only from company filings. The scales were set so that our grades fall in a similar range to the ones established research services give the same companies, but they are not ratings from any other service and they use fixed cut-offs, not a ranking against other companies. They are educational and are not a recommendation.</p></details>';
    return h + '<div id="rkOwn">' + ownershipHtml(d) + '</div>';
  }

  // ------------------------------------------------------------------ who is buying and selling (public SEC filings)
  function count(v) { return Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function dollars(v) { var a = Math.abs(v); return '$' + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(0) + 'K' : a.toFixed(0)); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function day(iso) { var p = String(iso).split('-'); return MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
  // paired bars: groups = [{ label, a, b }]
  function pairBars(groups, colA, colB, aria) {
    var W = 640, H = 170, L = 8, B = 22, T = 8, max = 0; groups.forEach(function (g) { max = Math.max(max, g.a, g.b); }); if (!(max > 0)) return '';
    var slot = (W - 2 * L) / groups.length, bw = Math.min(26, slot * 0.36), h = '<svg class="own-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(aria) + '">';
    groups.forEach(function (g, i) { var cx = L + slot * (i + 0.5), ha = (H - T - B) * g.a / max, hb = (H - T - B) * g.b / max;
      h += '<rect x="' + (cx - bw - 1).toFixed(1) + '" y="' + (H - B - ha).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(g.a > 0 ? 1.5 : 0, ha).toFixed(1) + '" rx="2" fill="' + colA + '"/>' +
        '<rect x="' + (cx + 1).toFixed(1) + '" y="' + (H - B - hb).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(g.b > 0 ? 1.5 : 0, hb).toFixed(1) + '" rx="2" fill="' + colB + '"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="11" fill="#5c6e99">' + esc(g.label) + '</text>'; });
    return h + '<line x1="' + L + '" x2="' + (W - L) + '" y1="' + (H - B) + '" y2="' + (H - B) + '" stroke="#cdd8ea"/></svg>';
  }
  function insiderHtml(d) {
    var ins = d.ins; if (!ins) return '';
    var head = '<div class="group-head"><h3>Insider transactions</h3><span>Open-market buys and sells reported to the SEC, last 12 months</span></div>';
    var tx = ins.tx || [], t = ins.totals || {};
    // a searched stock: its filings are read after the page is up, so say so rather than "none reported"
    if (!tx.length && ins.loading && ins.pending > 0) return head + '<div class="state" id="rkInsLoad" style="margin-bottom:34px"><p style="margin:0;line-height:1.6">Reading ' + ins.pending + ' insider filing' + (ins.pending === 1 ? '' : 's') + ' from the SEC&hellip; This section fills in within a few seconds.</p></div>';
    if (!tx.length) return head + '<div class="state" style="margin-bottom:34px"><p style="margin:0;line-height:1.6">No open-market purchases or sales by insiders were reported in the last twelve months' + (ins.filings ? ' (' + ins.filings + ' Form 4 filings were checked; they covered awards, option exercises or tax withholding).' : '. Companies based outside the US often do not file these forms.') + '</p></div>';
    var rows = function (list) { return list.map(function (x) { return '<tr><td data-label="Date">' + esc(day(x.d)) + '</td><td class="inv" data-label="Insider">' + esc(x.n) + '<small>' + esc(x.r) + '</small></td><td data-label="Trade"><span class="own-' + (x.k === 'B' ? 'buy' : 'sell') + '">' + (x.k === 'B' ? 'Buy' : 'Sell') + '</span></td><td class="num" data-label="Shares">' + count(x.sh) + '</td><td class="num" data-label="Price">' + (ok(x.px) ? money(x.px) : '&ndash;') + '</td><td class="num" data-label="Value">' + (x.v > 0 ? dollars(x.v) : '&ndash;') + '</td></tr>'; }).join(''); };
    var th = '<thead><tr><th>Date</th><th>Insider</th><th>Trade</th><th class="num">Shares</th><th class="num">Price</th><th class="num">Value</th></tr></thead>';
    return head + '<div class="tcard pad own"><div class="own-sum"><div><b>' + (t.sells || 0) + '</b><span>sales, ' + count(t.sold || 0) + ' shares' + (t.vSold ? ', ' + dollars(t.vSold) : '') + '</span></div><div><b>' + (t.buys || 0) + '</b><span>purchases, ' + count(t.bought || 0) + ' shares' + (t.vBought ? ', ' + dollars(t.vBought) : '') + '</span></div></div>' +
      pairBars((ins.months || []).map(function (m) { return { label: MON[+m.m.slice(5, 7) - 1], a: m.b, b: m.s }; }), '#0f7f52', '#c5303d', 'Shares bought and sold by insiders each month') +
      '<div class="legend"><span><i style="background:#0f7f52"></i>Shares bought</span><span><i style="background:#c5303d"></i>Shares sold</span></div></div>' +
      '<div class="tcard"><table class="pt own-table">' + th + '<tbody>' + rows(tx.slice(0, 8)) + '</tbody></table></div>' +
      (tx.length > 8 ? '<details class="rk-how own-more"><summary>Show all ' + tx.length + ' trades</summary><div class="tcard"><table class="pt own-table">' + th + '<tbody>' + rows(tx.slice(8)) + '</tbody></table></div></details>' : '') +
      '<p class="foot-note own-note">From Form 4 filings. Only open-market purchases and sales are listed; share awards, option exercises, gifts and shares withheld for tax are left out. Insiders sell for many reasons, including planned sales set up in advance, so a sale on its own says little.' + (ins.pending > 0 ? ' So far ' + (ins.filings - ins.pending) + ' of the ' + ins.filings + ' filings from the last twelve months have been read; the rest are added the next time this stock is opened.' : '') + '</p>';
  }
  function instHtml(d) {
    var it = d.inst; if (!it) return '';
    var head = '<div class="group-head"><h3>Institutional ownership</h3><span>From the quarterly reports large managers file with the SEC</span></div>', q = it.quarters || [];
    if (!q.length) return head + '<div class="state" style="margin-bottom:34px"><p style="margin:0;line-height:1.6">No institutional holdings could be matched to this stock in the SEC\'s quarterly data.</p></div>';
    var cmp = q.filter(function (x) { return ok(x.buyers); }), last = q[q.length - 1];
    var table = '<div class="tcard"><table class="pt own-table"><thead><tr><th>Quarter to</th><th class="num">Institutions</th><th class="num">Shares held</th><th class="num">Share of company</th><th class="num">Added</th><th class="num">Cut</th></tr></thead><tbody>' +
      q.slice().reverse().map(function (x) { return '<tr><td data-label="Quarter to">' + esc(day(x.q)) + '</td><td class="num" data-label="Institutions">' + count(x.holders) + '</td><td class="num" data-label="Shares held">' + count(x.shares) + '</td><td class="num" data-label="Share of company">' + (ok(x.pct) ? x.pct.toFixed(1) + '%' : '&ndash;') + '</td><td class="num" data-label="Added">' + (ok(x.buyers) ? count(x.buyers) : '&ndash;') + '</td><td class="num" data-label="Cut">' + (ok(x.sellers) ? count(x.sellers) : '&ndash;') + '</td></tr>'; }).join('') + '</tbody></table></div>';
    var top = (it.top || []).length ? '<details class="rk-how own-more"><summary>Largest holders at ' + esc(day(last.q)) + '</summary><div class="tcard"><table class="pt own-table"><thead><tr><th>Institution</th><th class="num">Shares</th><th class="num">Value</th><th class="num">Change in the quarter</th></tr></thead><tbody>' +
      it.top.map(function (x) { return '<tr><td class="inv" data-label="Institution">' + esc(x.n) + '</td><td class="num" data-label="Shares">' + count(x.sh) + '</td><td class="num" data-label="Value">' + dollars(x.v) + '</td><td class="num" data-label="Change">' + (x.ch === null ? 'New' : ok(x.ch) ? '<span class="' + tone(x.ch) + '">' + pct(x.ch, 1) + '</span>' : '&ndash;') + '</td></tr>'; }).join('') + '</tbody></table></div></details>' : '';
    return head + '<div class="tcard pad own"><div class="own-sum"><div><b>' + count(last.holders) + '</b><span>institutions held it at ' + esc(day(last.q)) + '</span></div>' + (ok(last.pct) ? '<div><b>' + last.pct.toFixed(1) + '%</b><span>of the company\'s shares</span></div>' : '') + (ok(last.buyers) ? '<div><b>' + count(last.buyers) + ' / ' + count(last.sellers) + '</b><span>added to / cut their holding in the quarter</span></div>' : '') + '</div>' +
      (cmp.length ? pairBars(cmp.map(function (x) { return { label: x.label, a: x.buyers, b: x.sellers }; }), '#8fb4f5', '#172a6e', 'Institutions that added to or cut their holding each quarter') + '<div class="legend"><span><i style="background:#8fb4f5"></i>Added</span><span><i style="background:#172a6e"></i>Cut</span></div>' : '') + '</div>' + table + top +
      '<p class="foot-note own-note">From Form 13F reports, which managers with over $100 million file about 45 days after each quarter ends, so these figures lag. Options, bonds and holdings of smaller investors are not included.</p>';
  }
  function ownershipHtml(d) { try { return insiderHtml(d) + instHtml(d); } catch (e) { return ''; } }

  // one row per holding, for the Portfolio page
  function tableHtml(list) {
    var rows = list.map(function (d) {
      var r = compute(d), name = esc((d.pos && d.pos.n) || d.name || d.t), cell = function (label, html) { return '<td class="num" data-label="' + label + '">' + html + '</td>'; };
      if (!r) return '<tr><td class="inv" data-label="Investment">' + name + ' <span class="tk">(' + esc(d.t) + ')</span></td>' + cell('Safety', '&ndash;') + cell('Strength', '&ndash;') + cell('Predictability', '&ndash;') + cell('Persistence', '&ndash;') + cell('Gap to range', '&ndash;') + cell('Implied yearly return', '&ndash;') + cell('Graham number', '&ndash;') + '</tr>';
      return '<tr><td class="inv" data-label="Investment"><a href="stock.html#' + esc(d.t) + '">' + name + ' (' + esc(d.t) + ')</a></td>' +
        cell('Safety', r.safety ? '<b>' + r.safety.rank + '</b>' : '&ndash;') + cell('Strength', r.strength ? '<b>' + r.strength.grade + '</b>' : '&ndash;') +
        cell('Predictability', r.predict ? String(r.predict.score) : '&ndash;') + cell('Persistence', r.persist ? String(r.persist.score) : '&ndash;') +
        cell('Gap to range', r.range ? '<span class="' + tone(r.range.gapMid) + '">' + pct(r.range.gapMid) + '</span>' : '&ndash;') +
        cell('Implied yearly return', r.range ? '<span class="' + tone(r.range.annual) + '">' + yearly(r.range.annual) + '</span>' : '&ndash;') +
        cell('Graham number', r.graham ? (r.graham.gap === null ? money(r.graham.value) : '<b class="' + tone(-r.graham.gap) + '">' + money(r.graham.value) + '</b>') + (r.graham.gap === null ? '' : ' <span class="rk-vs ' + tone(-r.graham.gap) + '">price ' + pct(r.graham.gap) + '</span>') : '&ndash;') + '</tr>';
    }).join('');
    return '<div class="group-head"><h3>Honest Screens ranks</h3><span>Our own formulas, from each company\'s filings</span></div>' +
      '<div class="tcard"><table class="pt rk-table"><thead><tr><th>Investment</th><th class="num">Safety</th><th class="num">Strength</th><th class="num">Predictability</th><th class="num">Persistence</th><th class="num">Gap to fair value</th><th class="num">Implied return a year</th><th class="num">Graham number</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="foot-note">Safety runs from 1 (steadiest) to 5. Strength runs from A++ to C. Predictability and persistence run from 5 to 100. The last two columns compare today\'s price with the middle of our three-year fair value range; they are estimates, not forecasts. The Graham number is the square root of 22.5 times earnings per share times book value per share, shown with how far the price is above or below it. Open a stock to see how each figure is worked out.</p>';
  }

  var api = { compute: compute, scorecard: scorecard, sectionHtml: sectionHtml, tableHtml: tableHtml, ownershipHtml: ownershipHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HSRanks = api;
})(typeof window !== 'undefined' ? window : this);
