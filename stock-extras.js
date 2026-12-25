// Honest Screens: the parts of a stock's page that were added with the larger data plan.
//   - analyst ratings (the consensus, price targets, and each rating with whether it was an upgrade or a downgrade)
//   - the commodities a company's business depends on, chosen by its SEC industry code
//   - the full income statement, balance sheet and cash flow tables, from the company's SEC filings
// This file only turns data into HTML. The stock page asks for the data and decides where each part goes.
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HSExtras = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function has(v) { return v !== null && v !== undefined && typeof v === 'number' && isFinite(v); }
  function num(v, d) { return has(v) ? Number(v).toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }) : '&ndash;'; }
  function sym(cur) { return cur === 'USD' || !cur ? '$' : esc(cur) + ' '; }
  function big(v, cur, plain) {
    if (!has(v)) return '&ndash;';
    var a = Math.abs(v), s = v < 0 ? '\u2212' : '', u = '', n = a;
    if (a >= 1e12) { n = a / 1e12; u = 'T'; } else if (a >= 1e9) { n = a / 1e9; u = 'B'; } else if (a >= 1e6) { n = a / 1e6; u = 'M'; } else if (a >= 1e3) { n = a / 1e3; u = 'K'; }
    return s + (plain ? '' : sym(cur)) + n.toLocaleString('en-US', { minimumFractionDigits: u ? 2 : 0, maximumFractionDigits: u ? 2 : 0 }) + u;
  }
  function signed(v, d) { if (!has(v)) return '<span class="flat">&ndash;</span>'; var c = v > 0 ? 'up' : (v < 0 ? 'dn' : 'flat'); return '<span class="' + c + '">' + (v > 0 ? '+' : v < 0 ? '\u2212' : '') + num(Math.abs(v), d == null ? 1 : d) + '%</span>'; }
  function dateLong(iso) { var p = String(iso || '').slice(0, 10).split('-'); return p.length === 3 && MONTHS[+p[1] - 1] ? MONTHS[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0] : ''; }
  function fyLabel(iso) { var p = String(iso || '').split('-'); return MONTHS[+p[1] - 1] ? MONTHS[+p[1] - 1] + ' ' + p[0] : esc(iso); }

  // ------------------------------------------------------------------ commodities
  // Which commodities a company's results depend on, by its SEC industry (SIC) code. Only clear, well-known links are
  // listed: what the company sells, or its main cost. A company in any other industry shows no commodities at all.
  // The names are Marketstack's own.
  var OIL = ['crude oil', 'brent', 'natural gas'], GRAIN = ['corn', 'soybeans', 'wheat'], STEEL = ['hrc steel', 'iron ore', 'coal'];
  var BY_SIC = {
    '100': GRAIN, '200': ['live cattle', 'lean hogs', 'corn'], '700': GRAIN,
    '1000': ['copper', 'gold', 'silver', 'iron ore'], '1040': ['gold', 'silver'], '1090': ['uranium', 'lithium', 'nickel', 'platinum'],
    '1220': ['coal'], '1221': ['coal'],
    '1311': OIL, '1381': OIL, '1382': OIL, '1389': OIL,
    '2000': ['corn', 'wheat', 'sugar'], '2011': ['live cattle', 'lean hogs', 'corn'], '2013': ['lean hogs', 'live cattle'], '2015': ['corn', 'soybeans'],
    '2020': ['milk', 'cheese', 'butter'], '2024': ['milk', 'sugar'], '2040': ['wheat', 'corn', 'oat'], '2050': ['wheat', 'sugar'], '2052': ['wheat', 'sugar', 'cocoa'],
    '2060': ['sugar', 'cocoa'], '2070': ['soybeans', 'palm oil', 'canola'], '2080': ['sugar', 'aluminum'], '2082': ['barley', 'aluminum'], '2086': ['sugar', 'aluminum'], '2090': ['coffee', 'sugar', 'cocoa'],
    '2200': ['cotton'], '2211': ['cotton'], '2300': ['cotton'],
    '2400': ['lumber'], '2421': ['lumber'], '2600': ['kraft pulp', 'lumber'], '2611': ['kraft pulp', 'lumber'], '2621': ['kraft pulp', 'lumber'], '2631': ['kraft pulp', 'lumber'],
    '2800': ['natural gas', 'crude oil'], '2810': ['soda ash', 'natural gas'], '2820': ['polyethylene', 'polypropylene', 'natural gas'], '2821': ['polyethylene', 'polypropylene', 'polyvinyl'],
    '2860': ['ethanol', 'methanol', 'natural gas', 'corn'], '2870': ['urea', 'di-ammonium', 'natural gas', 'corn'],
    '2911': ['crude oil', 'brent', 'gasoline', 'heating oil'], '2990': ['crude oil'],
    '3011': ['rubber'],
    '3310': STEEL, '3312': STEEL, '3317': ['hrc steel'], '3320': ['hrc steel', 'iron ore'],
    '3330': ['copper', 'aluminum', 'zinc'], '3334': ['aluminum'], '3341': ['aluminum', 'copper'], '3350': ['aluminum', 'copper'], '3357': ['copper'],
    '3411': ['aluminum', 'hrc steel'], '3440': ['hrc steel'], '3460': ['hrc steel'],
    '3523': ['corn', 'soybeans', 'wheat', 'hrc steel'], '3531': ['hrc steel', 'iron ore'], '3532': ['copper', 'iron ore', 'coal'], '3533': OIL,
    '3690': ['lithium', 'cobalt', 'nickel'], '3711': ['hrc steel', 'aluminum', 'lithium'], '3714': ['hrc steel', 'aluminum'],
    '3910': ['gold', 'silver', 'platinum'], '3911': ['gold', 'silver', 'platinum'],
    '4011': ['crude oil'], '4213': ['crude oil'], '4400': ['crude oil'], '4412': ['crude oil'], '4512': ['crude oil'], '4513': ['crude oil'], '4522': ['crude oil'],
    '4610': ['crude oil'], '4911': ['natural gas', 'coal', 'uranium'], '4922': ['natural gas'], '4923': ['natural gas'], '4924': ['natural gas'], '4931': ['natural gas', 'coal'], '4932': ['natural gas'], '4991': ['natural gas'],
    '5051': ['hrc steel', 'aluminum', 'copper'], '5171': ['gasoline', 'crude oil', 'heating oil'], '5172': ['gasoline', 'crude oil', 'heating oil'], '5211': ['lumber'],
    '1520': ['lumber'], '1531': ['lumber'], '5944': ['gold', 'silver'],
  };
  function commoditiesFor(sicCode) { var k = String(sicCode == null ? '' : sicCode).replace(/^0+/, ''), list = Object.prototype.hasOwnProperty.call(BY_SIC, k) ? BY_SIC[k] : null; return list ? list.slice(0, 4) : []; }
  var NAMES = { 'hrc steel': 'Steel (hot-rolled coil)', 'di-ammonium': 'Di-ammonium phosphate', 'kraft pulp': 'Wood pulp', polyvinyl: 'PVC', brent: 'Brent crude oil', 'crude oil': 'Crude oil (WTI)' };
  function commodityName(n) { n = String(n || ''); return NAMES[n] || n.charAt(0).toUpperCase() + n.slice(1); }
  var UNITS = { bbl: 'barrel', t: 'tonne', 't.oz': 'troy ounce', 't oz.': 'troy ounce', lbs: 'pound', bu: 'bushel', gal: 'gallon', mmbtu: 'million BTU', cwt: 'hundredweight', kg: 'kilogram', kgs: 'kilogram', mwh: 'megawatt hour', thm: 'therm', dozen: 'dozen', mtu: 'metric ton unit' };
  // "usd/bbl" becomes { pre: '$', per: 'per barrel' }; another currency is named; rubber is quoted in US cents
  function unitOf(u) {
    var s = String(u || '').toLowerCase().trim();
    if (/cents/.test(s)) return { pre: '', post: '\u00a2', per: 'US cents per ' + (UNITS[s.split('/').pop().trim()] || esc(s.split('/').pop().trim())) };
    var p = s.split('/'), cur = (p[0] || '').trim(), unit = p.slice(1).join('/').trim();
    return { pre: cur === 'usd' || !cur ? '$' : '', post: '', per: (cur && cur !== 'usd' ? esc(cur.toUpperCase()) + ' ' : '') + 'per ' + (UNITS[unit] || esc(unit || 'unit')) };
  }
  // a year of prices as a small line: no axes, the first and last dates underneath
  function spark(hist, label) {
    var rows = (hist || []).filter(function (r) { return r && has(r[1]) && r[1] > 0; }); if (rows.length < 5) return '';
    var W = 300, H = 64, pad = 4, lo = Infinity, hi = -Infinity; rows.forEach(function (r) { if (r[1] < lo) lo = r[1]; if (r[1] > hi) hi = r[1]; });
    var span = hi - lo || 1, n = rows.length, pts = rows.map(function (r, i) { return (pad + i * (W - 2 * pad) / (n - 1)).toFixed(1) + ',' + (pad + (hi - r[1]) / span * (H - 2 * pad)).toFixed(1); });
    var up = rows[n - 1][1] >= rows[0][1], lx = pts[n - 1].split(',');
    return '<svg class="cm-spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(label) + ' from ' + dateLong(rows[0][0]) + ' to ' + dateLong(rows[n - 1][0]) + ': low ' + num(lo) + ', high ' + num(hi) + '">' +
      '<polyline class="' + (up ? 'u' : 'd') + '" fill="none" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" points="' + pts.join(' ') + '"/>' +
      '<circle class="' + (up ? 'u' : 'd') + '" cx="' + lx[0] + '" cy="' + lx[1] + '" r="3"/></svg>' +
      '<div class="cm-range"><span>' + dateLong(rows[0][0]) + '</span> <span>Low ' + num(lo) + ' &middot; High ' + num(hi) + '</span> <span>' + dateLong(rows[n - 1][0]) + '</span></div>';
  }
  // the change over a number of days, from the history, for when the price answer has none
  function fromHist(hist, days) {
    var rows = (hist || []).filter(function (r) { return r && has(r[1]) && r[1] > 0; }); if (rows.length < 2) return null;
    var last = rows[rows.length - 1], want = new Date(Date.parse(last[0] + 'T00:00:00Z') - days * 86400000).toISOString().slice(0, 10), base = null;
    for (var i = 0; i < rows.length; i++) { if (rows[i][0] <= want) base = rows[i]; else break; }
    return base && Date.parse(want + 'T00:00:00Z') - Date.parse(base[0] + 'T00:00:00Z') <= 12 * 86400000 ? Math.round((last[1] / base[1] - 1) * 10000) / 100 : null;
  }
  function commodityCard(c) {
    var name = commodityName(c.name), u = unitOf(c.unit), hist = c.hist || [];
    if (!has(c.p)) {
      var lastH = hist.length ? hist[hist.length - 1] : null;
      if (!lastH) return '<div class="cm-card"><h4>' + esc(name) + '</h4><p class="cm-wait">' + (c.wait ? 'Fetching the price&hellip; one commodity can be fetched a minute.' : 'No price is available for this commodity just now.') + '</p></div>';
      c = { name: c.name, unit: c.unit, p: lastH[1], hist: hist, at: lastH[0], closeOnly: true };
    }
    var w1 = has(c.w1) ? c.w1 : fromHist(hist, 7), m1 = has(c.m1) ? c.m1 : fromHist(hist, 30), y1 = has(c.y1) ? c.y1 : fromHist(hist, 365);
    var when = c.closeOnly ? dateLong(c.at) : (dateLong(String(c.at || c.got || '').slice(0, 10)) || '');
    return '<div class="cm-card"><h4>' + esc(name) + '</h4>' +
      '<p class="cm-price"><b>' + u.pre + num(c.p) + u.post + '</b> <span>' + u.per + '</span></p>' +
      '<p class="cm-chg">' + (has(c.d1) ? signed(c.d1, 2) + ' <span>today</span>' : '<span>' + (when ? 'Price on ' + when : '') + '</span>') + '</p>' +
      '<div class="cm-rows"><span>Week ' + signed(w1, 1) + '</span> <span>Month ' + signed(m1, 1) + '</span> <span>Year ' + signed(y1, 1) + '</span></div>' +
      spark(hist, name + ' price') + '</div>';
  }
  function commoditiesHtml(cm) {
    if (!cm || !cm.list || !cm.list.length) return '';
    var newest = cm.list.map(function (c) { return String(c.got || '').slice(0, 10); }).sort().pop();
    return '<div class="cm-grid n' + cm.list.length + '">' + cm.list.map(commodityCard).join('') + '</div>' +
      '<p class="x-note">Chosen from the company\'s SEC industry classification: what it sells, or one of its main costs. A commodity\'s price is one of many things that move a company\'s results, and the company may have fixed its prices in advance. ' +
      'Prices from Marketstack, refreshed once a day' + (newest ? ' (last on ' + dateLong(newest) + ')' : '') + '.' + (cm.pending ? ' The rest are being fetched and will appear here by themselves.' : '') + '</p>';
  }

  // ------------------------------------------------------------------ analyst ratings
  var SIDE = { buy: 'Buy', hold: 'Hold', sell: 'Sell' }, CHANGE = { up: ['Upgrade', 'up'], down: ['Downgrade', 'dn'], same: ['Maintained', 'flat'], 'new': ['Initiated coverage', 'flat'], first: ['Rated', 'flat'] };
  // Marketstack's own word for a rating ("upgraded", "initiatedcoverage"...): up, down, same or new; anything else says nothing
  function moveOf(x) { var w = String(x || '').toLowerCase().replace(/[^a-z]/g, ''); return /^upgrad/.test(w) ? 'up' : /^downgrad/.test(w) ? 'down' : /^(maintain|reiterat|reaffirm|kept|unchanged)/.test(w) ? 'same' : /^(initiat|assum|resum|new)/.test(w) ? 'new' : null; }
  // ratings from J.P. Morgan are never shown: the site does not republish J.P. Morgan's research
  var LEFT_OUT = /j\.?\s*p\.?\s*morgan|jpmorgan/i;
  // a price target against the share price: green above it, red below
  function tone(t, price) { return has(t) && price > 0 && t !== price ? (t > price ? ' class="up"' : ' class="dn"') : ''; }
  function ratingsHtml(rt, d, all) {
    if (!rt || !rt.ready) return '<p class="hc-none">' + (rt && rt.why === 'wait' ? 'Fetching the analyst ratings&hellip; one company can be fetched a minute, so this can take a moment.' : 'The analyst ratings could not be loaded just now.') + '</p>';
    if (rt.none || (!rt.con && !(rt.list && rt.list.length))) return '<p class="hc-none">No analyst ratings are on record for this stock.</p>';
    var c = rt.con || {}, h = [], price = d && has(d.price) ? d.price : null, cur = (d && d.cur) || 'USD';
    // the rows: J.P. Morgan's left out, and each one's change taken from Marketstack's own word for it where there is one
    var list = (rt.list || []).filter(function (x) { return !LEFT_OUT.test(x.firm || '') && !LEFT_OUT.test(x.who || ''); }).map(function (x) {
      var said = moveOf(x.say), y = {}; for (var k in x) y[k] = x[k];
      if (said) { y.ch = said; y.say = ''; } else if (y.ch === 'new' && !/^$/.test(String(x.say || ''))) y.ch = 'first';
      return y; }), show = all ? list : list.slice(0, 8);
    var ref = rt.at && isFinite(Date.parse(rt.at)) ? Date.parse(rt.at) : Date.now(), since = new Date(ref - 90 * 86400000).toISOString().slice(0, 10), recent = list.filter(function (x) { return x.d >= since; });
    var moves = list.length ? { up: recent.filter(function (x) { return x.ch === 'up'; }).length, down: recent.filter(function (x) { return x.ch === 'down'; }).length, days: 90 } : rt.moves;
    var b = has(c.buy) ? c.buy : 0, ho = has(c.hold) ? c.hold : 0, s = has(c.sell) ? c.sell : 0, tot = b + ho + s;
    var vs = function (t) { return has(t) && price > 0 ? ' <small>' + signed(Math.round((t / price - 1) * 1000) / 10, 1) + ' against the price</small>' : ''; };
    var amt = function (t) { return has(t) ? '<span' + tone(t, price) + '>' + sym(cur) + num(t) + '</span>' : '&ndash;'; };
    // with no word for the consensus in the answer, the largest group names it (a tie reads as Hold)
    var say = c.say || (tot ? (b > ho && b > s ? 'Buy' : s > ho && s > b ? 'Sell' : 'Hold') : '');
    h.push('<div class="rt-top"><div class="scard"><h3>Consensus</h3>' +
      '<p class="rt-say ' + (/sell|under/i.test(say) ? 'dn' : /buy|out|over/i.test(say) ? 'up' : 'flat') + '">' + esc(say || '\u2013') + '</p>' +
      (tot ? '<div class="rt-bar" role="img" aria-label="' + b + ' buy, ' + ho + ' hold, ' + s + ' sell">' + (b ? '<i class="b" style="flex:' + b + '"></i>' : '') + (ho ? '<i class="h" style="flex:' + ho + '"></i>' : '') + (s ? '<i class="s" style="flex:' + s + '"></i>' : '') + '</div>' +
        '<div class="rt-key"><span><i class="b"></i>Buy <b>' + b + '</b></span> <span><i class="h"></i>Hold <b>' + ho + '</b></span> <span><i class="s"></i>Sell <b>' + s + '</b></span></div>' : '') +
      '<p class="scard-sub" style="margin:12px 0 0">' + (has(c.n) ? c.n + ' analyst' + (c.n === 1 ? '' : 's') : tot ? tot + ' ratings' : '') + (c.d ? (has(c.n) || tot ? ' &middot; ' : '') + 'as of ' + dateLong(c.d) : '') + (c.own ? ' &middot; counted from each analyst\'s newest rating in the last twelve months' : '') + '</p></div>' +
      '<div class="scard"><h3>Price targets</h3>' +
      '<div class="srow"><span>Average</span><b>' + amt(c.avg) + vs(c.avg) + '</b></div>' +
      '<div class="srow"><span>Highest</span><b>' + amt(c.hi) + vs(c.hi) + '</b></div>' +
      '<div class="srow"><span>Lowest</span><b>' + amt(c.lo) + vs(c.lo) + '</b></div>' +
      (moves ? '<div class="srow"><span>Last ' + moves.days + ' days</span><b><span class="' + (moves.up ? 'up' : 'flat') + '">' + moves.up + ' upgrade' + (moves.up === 1 ? '' : 's') + '</span> &middot; <span class="' + (moves.down ? 'dn' : 'flat') + '">' + moves.down + ' downgrade' + (moves.down === 1 ? '' : 's') + '</span></b></div>' : '') +
      '</div></div>');
    if (list.length) {
      h.push('<div class="tcard"><table class="pt rt"><thead><tr><th>Date</th><th>Firm</th><th>Rating</th><th>Change</th><th class="num">Price target</th></tr></thead><tbody>' + show.map(function (x) {
        var ch = CHANGE[x.ch] || CHANGE.first, pt = has(x.pt) ? '<span' + tone(x.pt, price) + '>' + sym(cur) + num(x.pt) + '</span>' + (has(x.pt0) ? ' <small class="' + (x.pt > x.pt0 ? 'up' : 'dn') + '">from ' + sym(cur) + num(x.pt0) + '</small>' : '') : '&ndash;';
        return '<tr><td class="inv" data-label="Date">' + dateLong(x.d) + '</td><td data-label="Firm"><span class="rt-v">' + esc(x.firm || x.who) + (x.firm && x.who ? ' <small class="rt-who">' + esc(x.who) + '</small>' : '') + '</span></td>' +
          '<td data-label="Rating"><span class="rt-v"><span class="rt-pill ' + esc(x.r) + '">' + esc(SIDE[x.r] || '') + '</span>' + (x.say && x.say.toLowerCase() !== x.r ? ' <small>' + esc(x.say) + '</small>' : '') + '</span></td>' +
          '<td data-label="Change"><span class="' + ch[1] + '">' + ch[0] + '</span></td><td class="num" data-label="Price target"><span class="rt-v">' + pt + '</span></td></tr>';
      }).join('') + '</tbody></table></div>' +
        (list.length > show.length ? '<p class="rt-more"><button type="button" class="x-btn" data-rt-all="1">Show all ' + list.length + ' ratings</button></p>' : ''));
    }
    h.push('<p class="x-note">Analyst ratings and price targets are other firms\' opinions, supplied by Marketstack. They are not Honest Screens\' view, they are often wrong, and they are not a recommendation. Price targets above the share price are green and those below it are red.' +
      (rt.at ? ' Fetched ' + dateLong(String(rt.at).slice(0, 10)) + (rt.old ? ' (a newer copy could not be fetched just now)' : '') + '.' : '') + '</p>');
    return h.join('');
  }

  // ------------------------------------------------------------------ financial statements
  var TABS = [['inc', 'Income statement'], ['bs', 'Balance sheet'], ['cf', 'Cash flow']];
  var LINES = {
    rev: ['Revenue', 1], cogs: ['Cost of revenue'], gp: ['Gross profit', 1], rd: ['Research and development'], sga: ['Selling, general and administrative'], oi: ['Operating income', 1], 'int': ['Interest expense'], pretax: ['Income before tax'], tax: ['Income tax'], ni: ['Net income', 1],
    eps: ['Earnings per share, diluted'], shares: ['Diluted shares'],
    cash: ['Cash and short-term investments'], recv: ['Receivables'], inv: ['Inventory'], curAssets: ['Total current assets'], ppe: ['Property and equipment'], goodwill: ['Goodwill'], intang: ['Other intangible assets'], assets: ['Total assets', 1],
    ap: ['Accounts payable'], curLiab: ['Total current liabilities'], debt: ['Borrowings'], liab: ['Total liabilities', 1], retained: ['Retained earnings'], equity: ['Shareholders\u2019 equity', 1],
    cfo: ['Cash from operations', 1], da: ['Depreciation and amortization'], sbc: ['Share-based pay'], capex: ['Capital spending'], fcf: ['Free cash flow', 1], acq: ['Acquisitions'], cfi: ['Cash from investing'],
    divPaid: ['Dividends paid'], buyback: ['Share buybacks'], debtIn: ['Debt raised'], debtOut: ['Debt repaid'], cff: ['Cash from financing'],
  };
  function cell(k, v, cur) { return k === 'eps' ? (has(v) ? (v < 0 ? '\u2212' : '') + sym(cur) + num(Math.abs(v)) : '&ndash;') : k === 'shares' ? big(v, cur, true) : big(v, cur); }
  function statementTable(st, key, cur) {
    var rows = st[key] || [], ys = st.years || [], order = ys.map(function (_, i) { return i; }).reverse();
    if (!rows.length) return '<p class="hc-none">The company does not report these lines in data form.</p>';
    return '<div class="fs-scroll"><table class="fs"><thead><tr><th>Fiscal year to</th>' + order.map(function (i) { return '<th class="num">' + fyLabel(ys[i]) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { var L = LINES[r[0]] || [r[0]]; return '<tr' + (L[1] ? ' class="tot"' : '') + '><th scope="row">' + esc(L[0]) + '</th>' + order.map(function (i) { var v = r[1][i]; return '<td class="num' + (has(v) && v < 0 ? ' neg' : '') + '">' + cell(r[0], v, cur) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div>';
  }
  function statementsHtml(d, tab) {
    var st = d && d.stmt; if (!st || !st.years || !st.years.length) return '';
    var cur = d.cur || 'USD', on = TABS.some(function (t) { return t[0] === tab; }) ? tab : 'inc';
    return '<div class="group-head"><h3>Financial statements</h3><span>The last ' + st.years.length + ' fiscal year' + (st.years.length === 1 ? '' : 's') + ', as filed with the SEC</span></div>' +
      '<div class="fs-tabs" role="tablist">' + TABS.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (t[0] === on) + '" class="x-btn' + (t[0] === on ? ' on' : '') + '" data-fs-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>' +
      '<div class="tcard" id="fsBox">' + statementTable(st, on, cur) + '</div>' +
      '<p class="x-note">Each line is the figure the company reported for that year. A line it does not report in data form is left out. Money paid out (capital spending, dividends, buybacks, debt repaid) is shown as the amount paid.</p>';
  }

  // ------------------------------------------------------------------ more company details, for the "Company and filings" box
  function companyFacts(d) {
    var co = (d && d.co) || {}, out = [];
    if (d && d.sicCode) out.push(['Industry code (SIC)', esc(d.sicCode)]);
    if (co.place) out.push(['Based in', esc(co.place)]);
    if (co.phone) out.push(['Phone', esc(co.phone)]);
    if (co.web) { var href = /^https?:\/\//i.test(co.web) ? co.web : 'https://' + co.web; out.push(['Website', '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' + esc(co.web.replace(/^https?:\/\//i, '').replace(/\/$/, '')) + '</a>']); }
    if (co.tickers && co.tickers.length > 1) out.push(['Tickers', esc(co.tickers.join(', '))]);
    if (co.ein) out.push(['Employer ID (EIN)', esc(co.ein)]);
    if (d && d.cik) out.push(['SEC number (CIK)', esc(String(d.cik).replace(/^0+/, ''))]);
    if (co.was && co.was.length) out.push(['Formerly', co.was.map(function (f) { return esc(f.n) + (f.to ? ' <small>(until ' + esc(String(f.to).slice(0, 4)) + ')</small>' : ''); }).join('<br>')]);
    return out;
  }

  var CSS = '.x-note{font-size:.82rem;color:var(--muted);margin:12px 0 44px;max-width:900px}.x-btn{background:transparent;border:1px solid var(--line);color:inherit;border-radius:999px;padding:8px 16px;font:inherit;font-size:.86rem;font-weight:700;cursor:pointer}' +
    '.x-btn:hover{border-color:var(--blue,#7c5cff)}.x-btn.on{background:var(--tint,rgba(124,92,255,.18));border-color:var(--blue,#7c5cff);color:var(--blue,inherit)}.x-btn:focus-visible{outline:2px solid var(--blue,#22d3ee);outline-offset:2px}' +
    '.rt-top{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-bottom:16px}.rt-say{font-size:1.9rem;font-weight:800;line-height:1.1;margin:2px 0 14px}' +
    '.rt-bar{display:flex;gap:2px;height:12px;border-radius:6px;overflow:hidden}.rt-bar i,.rt-key i{display:block}.rt-bar .b,.rt-key .b{background:var(--green)}.rt-bar .h,.rt-key .h{background:var(--gold)}.rt-bar .s,.rt-key .s{background:var(--red)}' +
    '.rt-key{display:flex;gap:18px;flex-wrap:wrap;margin-top:10px;font-size:.86rem;color:var(--muted)}.rt-key span{display:inline-flex;align-items:center;gap:6px}.rt-key i{width:10px;height:10px;border-radius:3px}.rt-key b{color:var(--text)}' +
    '.rt-top .srow b .up,.pt.rt td .up{color:var(--green)}.rt-top .srow b .dn,.pt.rt td .dn{color:var(--red)}.rt-top .srow b .flat{color:var(--muted)}.srow b small{font-weight:600;font-size:.8rem;margin-left:6px}.pt.rt th:nth-child(1){width:16%}.pt.rt th:nth-child(2){width:32%}.pt.rt th:nth-child(3){width:20%}.pt.rt th:nth-child(4){width:14%}.pt.rt th:nth-child(5){width:18%}' +
    '.pt.rt td small{color:var(--muted);font-size:.8rem}.pt.rt td small.up{color:var(--green)}.pt.rt td small.dn{color:var(--red)}.rt-who{display:block}.rt-pill{display:inline-block;border-radius:999px;padding:2px 10px;font-size:.78rem;font-weight:800;border:1px solid var(--line)}' +
    '.rt-pill.buy{color:var(--green);border-color:currentColor}.rt-pill.hold{color:var(--gold);border-color:currentColor}.rt-pill.sell{color:var(--red);border-color:currentColor}.rt-more{margin:14px 0 0}' +
    '.cm-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.cm-grid.n1{grid-template-columns:minmax(0,340px)}.cm-grid.n2{grid-template-columns:repeat(2,minmax(0,1fr))}.cm-grid.n3{grid-template-columns:repeat(3,minmax(0,1fr))}' +
    '.cm-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px 20px;min-width:0}.cm-card h4{font-size:.98rem;font-weight:800;margin-bottom:8px}.cm-price b{font-size:1.5rem;font-weight:800;font-variant-numeric:tabular-nums}' +
    '.cm-price span,.cm-chg span,.cm-wait{color:var(--muted);font-size:.82rem}.cm-chg{margin:2px 0 10px;font-size:.92rem}.cm-rows{display:flex;gap:12px;flex-wrap:wrap;font-size:.82rem;color:var(--muted);margin-bottom:10px}' +
    '.cm-spark{display:block;width:100%;height:64px}.cm-spark polyline.u{stroke:var(--green)}.cm-spark polyline.d{stroke:var(--red)}.cm-spark circle.u{fill:var(--green)}.cm-spark circle.d{fill:var(--red)}.cm-range{display:flex;justify-content:space-between;gap:8px;font-size:.72rem;color:var(--muted);margin-top:4px}' +
    '.fs-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.fs-scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}table.fs{width:100%;border-collapse:collapse;font-size:.9rem;min-width:640px}' +
    '.fs th,.fs td{padding:11px 16px;border-bottom:1px solid var(--line);text-align:left;white-space:nowrap}.fs thead th{color:var(--muted);font-size:.72rem;letter-spacing:1px;text-transform:uppercase;font-weight:700}' +
    '.fs tbody th{font-weight:500;position:sticky;left:0;background:var(--card);white-space:normal;min-width:190px}.fs .num{text-align:right;font-variant-numeric:tabular-nums}.fs tr.tot th,.fs tr.tot td{font-weight:800}' +
    '.fs td.neg{color:var(--red)}.fs tbody tr:last-child th,.fs tbody tr:last-child td{border-bottom:0}.lv{display:inline-flex;align-items:center;gap:5px;margin-left:10px;font-size:.74rem;font-weight:800;letter-spacing:.6px;text-transform:uppercase;color:var(--green)}' +
    '.lv::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--green);animation:lvp 1.6s ease-in-out infinite}@keyframes lvp{50%{opacity:.25}}@media (prefers-reduced-motion:reduce){.lv::before{animation:none}}' +
    '@media (max-width:900px){.cm-grid,.cm-grid.n3{grid-template-columns:repeat(2,minmax(0,1fr))}}@media (max-width:700px){.rt-top{grid-template-columns:1fr}.pt.rt .rt-v{text-align:right;white-space:normal}.cm-grid,.cm-grid.n2,.cm-grid.n3{grid-template-columns:1fr}.fs tbody th{min-width:150px}.fs th,.fs td{padding:10px 12px}}';

  CSS += '#rtBox>.hc-none,#cmBox>.hc-none{margin-bottom:44px}';
  // on the page the styles are added once, when this file loads
  if (typeof document !== 'undefined' && document.head && !document.getElementById('hsExtrasCss')) { var el = document.createElement('style'); el.id = 'hsExtrasCss'; el.textContent = CSS; document.head.appendChild(el); }

  return { commoditiesFor: commoditiesFor, commodityName: commodityName, unitOf: unitOf, commoditiesHtml: commoditiesHtml, ratingsHtml: ratingsHtml, statementsHtml: statementsHtml, statementTable: statementTable, companyFacts: companyFacts, fromHist: fromHist, BY_SIC: BY_SIC, CSS: CSS };
});
