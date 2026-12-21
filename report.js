/* Honest Screens research report renderer.
   Takes a report (title, cover image, text blocks) plus the figures worked out from SEC filings,
   and draws the cover page, the masthead, the two-column text and the charts.
   Every number in a chart comes from the figures, never from the written text. */
(function () {
  'use strict';
  var M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var BLUE = '#1d4ed8', LIGHT = '#8fb4f5', NAVY = '#172a6e', GREEN = '#0f7f52', RED = '#c5303d', GRID = '#e3e9f3', MUTED = '#5c6e99';
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function svgEl(tag, attrs, text) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (text !== undefined) e.textContent = text; return e; }
  function big(v) { var a = Math.abs(v); return (v < 0 ? '-' : '') + '$' + (a >= 1e12 ? (a / 1e12).toFixed(2) + 'T' : a >= 1e9 ? (a / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(0) + 'M' : a.toFixed(0)); }
  function fy(iso) { return iso.slice(0, 4); }
  // axis: a round step, then the top (and bottom) of the scale as whole steps
  function scale(lo, hi) {
    var raw = Math.max(hi, -lo, 1e-9) / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / p, step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
    var top = Math.max(step, Math.ceil(hi / step - 1e-9) * step), bot = lo < 0 ? -Math.ceil(-lo / step - 1e-9) * step : 0, ticks = [];
    for (var v = bot; v <= top + step / 2; v += step) ticks.push(Math.abs(v) < step / 1e6 ? 0 : v);
    return { lo: bot, hi: top, ticks: ticks };
  }
  function trim(n) { return String(Math.round(n * 10) / 10); }

  function card(title, sub, legend, svg, source, wide) {
    var c = el('div', 'rp-chart' + (wide ? ' wide' : ''));
    c.appendChild(el('h4', '', title));
    if (sub) c.appendChild(el('div', 'cs', sub));
    if (legend && legend.length) { var lg = el('div', 'lg'); legend.forEach(function (l) { var s = el('span'); var i = el('i'); i.style.background = l[1]; s.appendChild(i); s.appendChild(document.createTextNode(l[0])); lg.appendChild(s); }); c.appendChild(lg); }
    c.appendChild(svg);
    var src = el('div', 'src'); src.appendChild(el('span', '', source || 'Source: company filings with the SEC'));
    var b = el('span'); var im = el('img'); im.src = 'apple-touch-icon.png'; im.alt = ''; b.appendChild(im); b.appendChild(document.createTextNode('Honest Screens')); src.appendChild(b);
    c.appendChild(src);
    return c;
  }
  // grouped bars: rows = [{label, values:[...]}], colours per series, fmt for the value labels
  function bars(rows, colors, fmt, opts) {
    opts = opts || {};
    var W = opts.wide ? 920 : 460, H = 290, L = 50, R = 8, T = 24, B = 32, n = rows.length, k = colors.length, F = 12.5;
    var vals = [0]; rows.forEach(function (r) { r.values.forEach(function (v) { if (v != null) vals.push(v); }); });
    var sc = scale(Math.min.apply(null, vals), Math.max.apply(null, vals)), span = sc.hi - sc.lo;
    var y = function (v) { return T + (H - T - B) * (1 - (v - sc.lo) / span); };
    var s = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opts.label || 'Bar chart' });
    sc.ticks.forEach(function (gv) { var gy = y(gv); s.appendChild(svgEl('line', { x1: L, x2: W - R, y1: gy, y2: gy, stroke: gv === 0 ? '#9aa9c7' : GRID })); s.appendChild(svgEl('text', { x: L - 8, y: gy + 4, 'text-anchor': 'end', 'font-size': F, fill: MUTED }, fmt(gv, true))); });
    var slot = (W - L - R) / n, bw = Math.min(54, slot * 0.78 / k), showVals = slot / k >= 34;
    rows.forEach(function (r, i) {
      var cx = L + slot * (i + 0.5), x0 = cx - bw * k / 2;
      r.values.forEach(function (v, j) {
        if (v == null) return;
        var top = y(Math.max(v, 0)), h = Math.max(1, Math.abs(y(v) - y(0)));
        s.appendChild(svgEl('rect', { x: x0 + j * bw + 1, y: top, width: Math.max(1, bw - 2), height: h, rx: 2, fill: v < 0 ? RED : colors[j] }));
        if (showVals) s.appendChild(svgEl('text', { x: x0 + j * bw + bw / 2, y: (v >= 0 ? top - 5 : top + h + 13), 'text-anchor': 'middle', 'font-size': F - 1, 'font-weight': 700, fill: '#212531' }, fmt(v)));
      });
      s.appendChild(svgEl('text', { x: cx, y: H - 10, 'text-anchor': 'middle', 'font-size': F, fill: MUTED }, r.label));
    });
    return s;
  }
  function lines(labels, series, colors, fmt) {
    var W = 460, H = 270, L = 50, R = 16, T = 14, B = 32, F = 12.5;
    var vals = [0]; series.forEach(function (a) { a.forEach(function (v) { if (v != null) vals.push(v); }); });
    var sc = scale(Math.min.apply(null, vals), Math.max.apply(null, vals)), span = sc.hi - sc.lo;
    var x = function (i) { return L + (W - L - R) * (labels.length > 1 ? i / (labels.length - 1) : 0.5); }, y = function (v) { return T + (H - T - B) * (1 - (v - sc.lo) / span); };
    var s = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Line chart' });
    sc.ticks.forEach(function (gv) { s.appendChild(svgEl('line', { x1: L, x2: W - R, y1: y(gv), y2: y(gv), stroke: gv === 0 ? '#9aa9c7' : GRID })); s.appendChild(svgEl('text', { x: L - 8, y: y(gv) + 4, 'text-anchor': 'end', 'font-size': F, fill: MUTED }, fmt(gv, true))); });
    var every = labels.length > 6 ? 2 : 1;
    labels.forEach(function (l, i) { if ((labels.length - 1 - i) % every === 0) s.appendChild(svgEl('text', { x: x(i), y: H - 10, 'text-anchor': 'middle', 'font-size': F, fill: MUTED }, l)); });
    series.forEach(function (a, k) {
      var d = '', last = null; a.forEach(function (v, i) { if (v != null) { d += (d ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); last = [i, v]; } });
      s.appendChild(svgEl('path', { d: d, fill: 'none', stroke: colors[k], 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
      a.forEach(function (v, i) { if (v != null) s.appendChild(svgEl('circle', { cx: x(i), cy: y(v), r: 3.5, fill: colors[k] })); });
      if (last) s.appendChild(svgEl('text', { x: x(last[0]), y: y(last[1]) - 9, 'text-anchor': 'end', 'font-size': F - 1, 'font-weight': 700, fill: '#212531' }, fmt(last[1])));
    });
    return s;
  }
  var B = function (v, axis) { return (v < 0 ? '-$' : '$') + (axis ? trim(Math.abs(v) / 1e9) : (Math.abs(v) / 1e9).toFixed(Math.abs(v) >= 1e11 ? 0 : 1)); };
  var P = function (v) { return trim(v) + '%'; };
  function nm(d) { return (d.pos && d.pos.n) || d.name; }
  var CHARTS = {
    revenue: function (d) { if (!d.hist || d.hist.length < 2) return null; var h = d.hist.slice(-8); return card(nm(d) + ' (' + d.t + ') revenue', 'Fiscal years, in billions of dollars. ' + (d.growth && d.growth.rev && d.growth.rev.y5 != null ? 'Revenue grew about ' + d.growth.rev.y5 + '% a year over five years.' : ''), [['As reported', BLUE]], bars(h.map(function (r) { return { label: fy(r.fy), values: [r.rev] }; }), [BLUE], B, { label: 'Revenue by fiscal year' })); },
    profit: function (d) { if (!d.hist || d.hist.length < 2) return null; var h = d.hist.slice(-8); return card(nm(d) + ' (' + d.t + ') net income and free cash flow', 'Fiscal years, in billions of dollars.', [['Net income', BLUE], ['Free cash flow', LIGHT]], bars(h.map(function (r) { return { label: fy(r.fy), values: [r.ni, r.fcf] }; }), [BLUE, LIGHT], B, { label: 'Net income and free cash flow by fiscal year' })); },
    margins: function (d) { if (!d.hist || d.hist.length < 2) return null; var h = d.hist.slice(-10); return card(nm(d) + ' (' + d.t + ') margins', 'Gross and operating margin by fiscal year.', [['Gross margin', BLUE], ['Operating margin', GREEN]], lines(h.map(function (r) { return fy(r.fy); }), [h.map(function (r) { return r.gm; }), h.map(function (r) { return r.om; })], [BLUE, GREEN], P)); },
    quarter: function (d) {
      var q = d.q; if (!q) return null;
      var rows = [['Revenue', q.rev], ['Operating income', q.oi], ['Net income', q.ni]].filter(function (r) { return r[1]; }).map(function (r) { return { label: r[0], values: r[1] }; });
      return card(nm(d) + ' (' + d.t + '): the latest quarter against a year earlier', 'Three months ended ' + q.label + ', in billions of dollars.', [['A year earlier', LIGHT], ['Latest quarter', BLUE]], bars(rows, [LIGHT, BLUE], B, { label: 'Latest quarter against the same quarter a year earlier' }));
    },
    peers: function (d, peers) {
      var all = [d].concat(peers || []).filter(function (x) { return x && x.profit; });
      if (all.length < 2) return null;
      return card('How ' + d.t + ' compares', 'Operating margin and five-year revenue growth, from each company\'s own filings.', [['Operating margin', BLUE], ['Revenue growth, 5 years', LIGHT]],
        bars(all.map(function (x) { return { label: x.t, values: [x.profit.om, x.growth && x.growth.rev ? x.growth.rev.y5 : null] }; }), [BLUE, LIGHT], P, { label: 'Peer comparison', wide: all.length > 4 }), null, all.length > 4);
    },
    fairvalue: function (d) {
      if (!d.fv || !d.fv.hist || !d.fv.now) return null;
      var pts = d.fv.hist.filter(function (r) { return r[1] && r[3]; }).slice(-9);
      var rows = pts.map(function (r) { return { label: fy(r[0]), values: [r[3], r[1]] }; });
      rows.push({ label: 'Now', values: [d.fv.now[2], d.fv.now[1]] });
      return card(d.t + ': market value against our fair value estimate', 'In billions of dollars. The estimate applies the multiples the market has usually paid for this company to each year\'s figures.', [['Market value', BLUE], ['Fair value estimate', LIGHT]], bars(rows, [BLUE, LIGHT], function (v, axis) { return axis ? B(v, true) : '$' + Math.round(v / 1e9); }, { label: 'Market value against fair value estimate', wide: true }), 'Source: company filings with the SEC; estimate by Honest Screens', true);
    }
  };

  function note(root, text, linkText, href) {
    root.textContent = ''; root.className = 'rp';
    var p = el('p', 'rp-note', text + ' ');
    if (linkText) { var a = el('a', '', linkText); a.href = href; p.appendChild(a); }
    root.appendChild(p);
    var tools = document.getElementById('rpTools'); if (tools) tools.hidden = true;
  }
  var COLS = 'slug,ticker,status,audience,kind,title,subtitle,author,report_date,blocks,data,peers,sources,cover_path';
  var shownFor = null;
  function load(root) {
    var HS = window.HSAuth, slug = (location.hash || '').replace(/^#/, '');
    if (!/^[a-z0-9][a-z0-9\-]{2,79}$/.test(slug)) { note(root, 'No report was chosen.', 'See the research list', 'index.html#research'); return; }
    if (!HS || !HS.configured) { note(root, 'Reports cannot be loaded right now.'); return; }
    var key = slug + '|' + (HS.session ? HS.session.user.id : '');
    if (shownFor === key) return; shownFor = key;
    // a signed-in visitor asks through their session; anyone else asks with the site's public key and gets public reports only
    var ask = HS.client ? HS.client.from('reports').select(COLS).eq('slug', slug).limit(1).then(function (res) { if (res.error) throw res.error; return res.data || []; })
      : fetch(String(window.HS_AUTH.url).replace(/\/$/, '') + '/rest/v1/reports?select=' + COLS + '&slug=eq.' + slug + '&limit=1', { headers: { apikey: window.HS_AUTH.key, Authorization: 'Bearer ' + window.HS_AUTH.key } }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
    ask.then(function (rows) {
      var r = (rows || [])[0];
      if (!r) {
        shownFor = null;
        if (!HS.session) note(root, 'This report is for members.', 'Sign in to read it', 'login.html?next=' + encodeURIComponent('report.html#' + slug));
        else if (!(HS.account && HS.account.is_active)) note(root, 'This report opens once your membership is active.', 'My account', 'account.html');
        else note(root, 'That report could not be found. It may have been taken down.', 'See the research list', 'index.html#research');
        return;
      }
      var cover = r.cover_path && /^[a-z0-9][a-z0-9\-]{2,79}(-[0-9]{1,14})?\.(png|jpg|jpeg|webp)$/.test(r.cover_path) ? String(window.HS_AUTH.url).replace(/\/$/, '') + '/storage/v1/object/public/report-covers/' + r.cover_path : null;
      window.HSReport.render(root, { kind: r.kind, title: r.title || r.ticker, subtitle: r.subtitle, author: r.author, date: r.report_date, blocks: r.blocks, data: r.data, peers: r.peers, sources: r.sources, cover: cover,
        sample: r.status === 'published' ? null : 'Draft. Only you can see this page until the report is published.' });
      document.title = (r.title || r.ticker) + ' \u2014 Honest Screens Research';
      var tools = document.getElementById('rpTools'); if (tools) tools.hidden = false;
    }).catch(function () { shownFor = null; note(root, 'The report could not be loaded. Check your connection and reload the page.'); });
  }

  window.HSReport = {
    start: function (root) {
      var go = function () { load(root); };
      document.addEventListener('hs-auth', go);
      window.addEventListener('hashchange', function () { shownFor = null; go(); });
      var HS = window.HSAuth; if (HS && HS.ready && HS.ready.then) HS.ready.then(go, go); else go();
    },
    render: function (root, rep) {
      var d = rep.data || null, when = new Date((rep.date || new Date().toISOString().slice(0, 10)) + 'T12:00:00');
      root.textContent = ''; root.className = 'rp';
      var cover = el('section', 'rp-cover');
      if (rep.cover) { var bg = el('img', 'bg'); bg.src = rep.cover; bg.alt = ''; cover.appendChild(bg); }
      cover.appendChild(el('div', 'kick', 'Honest Screens Research \u00b7 ' + (rep.kind || 'Special report')));
      cover.appendChild(el('h1', '', rep.title));
      if (rep.subtitle) cover.appendChild(el('div', 'sub', rep.subtitle));
      var brand = el('div', 'brand'); var bi = el('img'); bi.src = 'apple-touch-icon.png'; bi.alt = ''; brand.appendChild(bi); brand.appendChild(document.createTextNode('Honest Screens')); cover.appendChild(brand);
      root.appendChild(cover);

      var doc = el('article', 'rp-doc');
      if (rep.sample) doc.appendChild(el('div', 'rp-sample', rep.sample));
      var mast = el('div', 'rp-mast'); var mi = el('img'); mi.src = 'apple-touch-icon.png'; mi.alt = ''; mast.appendChild(mi);
      var mb = el('b'); mb.appendChild(document.createTextNode('Honest Screens ')); mb.appendChild(el('span', '', 'Research')); mast.appendChild(mb); doc.appendChild(mast);
      var band = el('div', 'rp-band'); band.appendChild(el('span', '', rep.kind || 'Special report')); band.appendChild(el('span', '', M[when.getMonth()] + ' ' + when.getFullYear())); doc.appendChild(band);
      doc.appendChild(el('h1', 'rp-title', rep.title + (rep.subtitle ? ': ' + rep.subtitle : '')));
      doc.appendChild(el('div', 'rp-by', 'By ' + (rep.author || 'Nathan Jimenez') + ', Honest Screens'));
      var body = el('div', 'rp-body');
      (rep.blocks || []).forEach(function (b) {
        if (b.t === 'h') body.appendChild(el('h2', '', b.text));
        else if (b.t === 'p') { var pp = el('p'); if (b.b) { pp.appendChild(el('strong', '', b.b + ' ')); pp.appendChild(document.createTextNode(b.text)); } else pp.textContent = b.text; body.appendChild(pp); }
        else if (b.t === 'stats') { var st = el('div', 'rp-stats'); (b.items || []).forEach(function (i) { var tl = el('div', 'rp-stat'); tl.appendChild(el('b', '', i.n)); tl.appendChild(el('span', '', i.label)); st.appendChild(tl); }); if (b.source) st.appendChild(el('div', 'rp-stats-src', b.source)); body.appendChild(st); }
        else if (b.t === 'box') { var bx = el('div', 'rp-box'); if (b.title) bx.appendChild(el('h3', '', b.title)); (b.paragraphs || []).forEach(function (p) { bx.appendChild(el('p', '', p)); }); if (b.items && b.items.length) { var ul = el('ul'); b.items.forEach(function (i) { var li = el('li'); if (i && i.b) { li.appendChild(el('strong', '', i.b + ' ')); li.appendChild(document.createTextNode(i.text)); } else li.textContent = i; ul.appendChild(li); }); bx.appendChild(ul); } body.appendChild(bx); }
        else if (b.t === 'chart' && d && CHARTS.hasOwnProperty(b.id)) { try { var c = CHARTS[b.id](d, rep.peers); if (c) body.appendChild(c); } catch (e) { /* a chart with missing figures is left out */ } }
      });
      var sign = el('p', 'rp-sign'); sign.appendChild(document.createTextNode('Regards,')); sign.appendChild(el('br')); sign.appendChild(el('br')); sign.appendChild(document.createTextNode(rep.author || 'Nathan Jimenez')); sign.appendChild(el('br')); sign.appendChild(document.createTextNode('Honest Screens')); body.appendChild(sign);
      doc.appendChild(body); root.appendChild(doc);
      var foot = el('div', 'rp-foot'); foot.appendChild(el('p', 'disc', 'This report is for informational and educational purposes only. It is not investment advice, a recommendation, or a solicitation to buy or sell any security, and it is not personalized to your situation. Figures come from the company\'s filings with the SEC as of the dates shown and can be out of date. Past performance does not predict future results. Do your own research before making any investment decision.')); if (rep.sources && rep.sources.length) { var sp = el('p', 'srcs'); sp.appendChild(el('b', '', 'Sources: ')); rep.sources.forEach(function (x, i) { if (i) sp.appendChild(document.createTextNode('; ')); if (/^https:\/\//.test(x.url || '')) { var a = el('a', '', x.label); a.href = x.url; a.rel = 'noopener'; a.target = '_blank'; sp.appendChild(a); } else sp.appendChild(document.createTextNode(x.label)); }); sp.appendChild(document.createTextNode('.')); foot.insertBefore(sp, foot.firstChild); }
      root.appendChild(foot);
    }
  };
})();
