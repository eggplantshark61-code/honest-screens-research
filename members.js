/* Honest Screens: loads the members' content from the database into the pages.
   Loaded on every page, after auth.js.

   None of this content is inside the page files any more. It is read from the database, and the
   database only hands it to a signed-in member whose plan is active (or to the admin):
     - the updates log (home page)
     - the open positions and book figures (home page chart, Portfolio page, side menu)
     - the stock summaries (holding summary pages) */
(function () {
  'use strict';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SHOW_FIRST = 6;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function longDate(iso) { var p = String(iso).split('-'); return MONTHS[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
  function shortDate(iso) { if (!iso) return ''; var p = String(iso).slice(0, 10).split('-'); return MONTHS[+p[1] - 1].slice(0, 3) + ' ' + (+p[2]) + ', ' + p[0]; }
  function auth() { return window.HSAuth || null; }
  function active() { var HS = auth(); return !!(HS && HS.client && HS.session && HS.account && HS.account.is_active); }
  function signInNote(target, next) {
    var HS = auth();
    target.textContent = '';
    var p = el('p', 'upd-note', HS && HS.session ? 'This opens once your membership is active. ' : 'This is now behind member sign-in. ');
    var a = el('a', '', HS && HS.session ? 'My account' : 'Sign in to see it');
    a.href = HS && HS.session ? 'account.html' : 'login.html?next=' + encodeURIComponent(next);
    p.appendChild(a); target.appendChild(p);
  }

  // ------------------------------------------------------------------ data
  var cache = { uid: null, portfolio: null };
  function userId() { var HS = auth(); return HS && HS.session ? HS.session.user.id : null; }
  function portfolio() {
    if (!active()) return Promise.reject(new Error('signin'));
    var HS = auth();
    if (cache.uid !== userId()) { cache.uid = userId(); cache.portfolio = null; }
    if (!cache.portfolio) {
      cache.portfolio = Promise.all([
        HS.client.from('positions').select('*').order('sort', { ascending: true }).order('id', { ascending: true }),
        HS.client.from('portfolio_settings').select('*').limit(1)
      ]).then(function (res) {
        if (res[0].error) throw res[0].error;
        if (res[1].error) throw res[1].error;
        var rows = res[0].data || [], s = (res[1].data || [])[0] || null;
        return {
          settings: s,
          open: rows.filter(function (r) { return r.status === 'open'; }),
          closed: rows.filter(function (r) { return r.status === 'closed'; }).sort(function (a, b) { return a.closed_on < b.closed_on ? 1 : -1; })
        };
      });
      cache.portfolio.catch(function () { cache.portfolio = null; });
    }
    return cache.portfolio;
  }
  function posForPage(r) {
    return { n: r.name, d: shortDate(r.opened_on), open: +r.open_price, last: +r.last_price, w: +r.weight, rep: r.report_id || undefined, notes: r.notes || '', group: r.group_name };
  }
  // Stands in for the old data/stocks/*.json files on the holding summary page.
  function getJSON(url) {
    var HS = auth();
    var ready = HS && HS.ready ? HS.ready : Promise.resolve();
    return ready.then(function () {
      if (!active()) throw new Error('signin');
      HS = auth();
      var m = /data\/stocks\/([A-Za-z.\-]+)\.json$/.exec(url);
      if (!m) throw new Error('unknown');
      if (m[1] === 'index') {
        return Promise.all([portfolio(), HS.client.from('stock_summaries').select('ticker,ok,updated_at')]).then(function (res) {
          var sums = (res[1] && res[1].data) || [], byT = {}, latest = '';
          sums.forEach(function (s) { byT[s.ticker] = s; if (s.updated_at > latest) latest = s.updated_at; });
          return {
            checked: latest || null,
            priceDate: res[0].settings ? shortDate(res[0].settings.as_of) : '',
            stocks: res[0].open.map(function (p) { return { t: p.ticker, name: p.name, ok: !!(byT[p.ticker] && byT[p.ticker].ok) }; })
          };
        });
      }
      var t = m[1].toUpperCase();
      return Promise.all([portfolio(), HS.client.from('stock_summaries').select('data').eq('ticker', t).limit(1)]).then(function (res) {
        if (res[1].error) throw res[1].error;
        var row = (res[1].data || [])[0];
        if (!row || !row.data) throw new Error('none');
        var d = row.data, p = res[0].open.filter(function (x) { return x.ticker === t; })[0];
        if (p) {
          // position details always come from the live table, so an edit shows without waiting for the morning job
          d.pos = posForPage(p);
          d.price = +p.last_price;
          if (res[0].settings) d.priceDate = shortDate(res[0].settings.as_of);
        }
        return d;
      });
    });
  }
  window.HSData = {
    portfolio: portfolio,
    getJSON: getJSON,
    holdings: function () { return portfolio().then(function (p) { return p.open.map(function (r) { return { t: r.ticker, name: r.name }; }); }); },
    clear: function () { cache.portfolio = null; }
  };
  try { document.dispatchEvent(new CustomEvent('hs-data-ready')); } catch (e) {}

  // ------------------------------------------------------------------ home page: updates log
  var updatesFor = null;
  function note(feed, text, linkText, href) {
    feed.textContent = '';
    var p = el('p', 'upd-note', text + ' ');
    if (linkText) { var a = el('a', '', linkText); a.href = href; p.appendChild(a); }
    feed.appendChild(p);
    var btn = document.getElementById('updShowBtn'); if (btn) btn.style.display = 'none';
  }
  function homeUpdates() {
    var feed = document.getElementById('updatesFeed');
    if (!feed) return;
    var HS = auth();
    if (!active()) {
      updatesFor = null;
      note(feed, HS && HS.session ? 'The log opens once your membership is active.' : 'The log is now behind member sign-in.',
        HS && HS.session ? 'My account' : 'Sign in to read it', HS && HS.session ? 'account.html' : 'login.html?next=updates.html');
      return;
    }
    if (updatesFor === userId()) return;
    updatesFor = userId();
    HS.client.from('updates').select('date,tag,title,body').order('date', { ascending: false }).order('sort_key', { ascending: false })
      .then(function (res) {
        if (res.error) throw res.error;
        var rows = res.data || [];
        feed.textContent = '';
        rows.forEach(function (u, i) {
          var item = el('div', 'upd-item' + (i >= SHOW_FIRST ? ' upd-more' : ''));
          item.appendChild(el('div', 'upd-date', longDate(u.date)));
          var body = el('div', 'upd-body');
          body.appendChild(el('span', 'upd-tag', u.tag));
          var h = el('h4'); h.appendChild(HS.safeHtml(u.title)); body.appendChild(h);
          var p = el('p'); p.appendChild(HS.safeHtml(u.body)); body.appendChild(p);
          item.appendChild(body);
          feed.appendChild(item);
        });
        var btn = document.getElementById('updShowBtn');
        if (btn) btn.style.display = rows.length > SHOW_FIRST ? 'block' : 'none';
        if (!rows.length) note(feed, 'No updates have been posted yet.');
      })
      .catch(function () {
        updatesFor = null;
        note(feed, 'The log could not be loaded just now.', 'Open the Updates page', 'updates.html');
      });
  }

  // ------------------------------------------------------------------ home page: holdings chart
  var holdingsFor = null;
  function homeHoldings() {
    var pie = document.getElementById('pieChart'), noteEl = document.getElementById('holdingsNote');
    if (!pie || typeof window.renderPortfolio !== 'function') return;
    var wrap = pie.closest ? pie.closest('.pie-wrap') : null;
    if (!active()) {
      holdingsFor = null;
      if (wrap) wrap.style.display = 'none';
      if (noteEl) signInNote(noteEl, 'index.html#stats-section');
      return;
    }
    if (holdingsFor === userId()) return;
    holdingsFor = userId();
    portfolio().then(function (p) {
      var invested = p.open.reduce(function (a, r) { return a + (+r.weight); }, 0);
      // the home chart shows each stock as a share of the invested part of the book
      window.portfolio = p.open.map(function (r) { return { ticker: r.ticker, weight: invested ? Math.round(r.weight / invested * 10000) / 100 : 0, color: r.color }; })
        .sort(function (a, b) { return b.weight - a.weight; });
      window.cashPct = p.settings ? +p.settings.cash_pct : 0;
      if (noteEl) noteEl.textContent = p.settings ? p.settings.holdings_note : '';
      if (wrap) wrap.style.display = '';
      window.renderPortfolio();
    }).catch(function () {
      holdingsFor = null;
      if (noteEl) noteEl.textContent = 'The holdings could not be loaded just now. Please reload the page.';
    });
  }

  // ------------------------------------------------------------------ Portfolio page
  var portfolioFor = null, closedStatic = null;
  function portfolioPage() {
    var groups = document.getElementById('groups');
    if (!groups || typeof window.render !== 'function' || !('GROUPS' in window)) return;
    if (!active()) {
      portfolioFor = null;
      if (document.getElementById('portfolioContent').style.display !== 'none') signInNote(groups, 'portfolio.html');
      return;
    }
    if (portfolioFor === userId()) return;
    portfolioFor = userId();
    portfolio().then(function (p) {
      var order = [], byName = {};
      p.open.forEach(function (r) {
        if (!byName[r.group_name]) { byName[r.group_name] = { name: esc(r.group_name), note: esc(r.group_note), rows: [] }; order.push(byName[r.group_name]); }
        if (!byName[r.group_name].note && r.group_note) byName[r.group_name].note = esc(r.group_note);
        byName[r.group_name].rows.push({ n: esc(r.name), s: r.ticker, d: shortDate(r.opened_on), open: +r.open_price, last: +r.last_price, w: +r.weight, c: r.color, rep: r.report_id || undefined, notes: esc(r.notes) });
      });
      window.GROUPS = order;
      if (p.settings) { window.AS_OF = shortDate(p.settings.as_of); window.CASH = +p.settings.cash_pct; window.TOTAL_GAIN = +p.settings.total_gain; }
      if (closedStatic === null) closedStatic = (window.CLOSED || []).slice();
      window.CLOSED = p.closed.map(function (r) { return { n: esc(r.name), s: r.ticker, d: shortDate(r.opened_on), open: +r.open_price, x: shortDate(r.closed_on), close: +r.close_price, rep: r.report_id || undefined }; }).concat(closedStatic);
      window.render();
      if (p.closed.length) {
        var count = document.getElementById('closedCount'), head = count && count.previousElementSibling;
        if (head) head.textContent = 'Closed with a recorded entry and exit price';
      }
    }).catch(function () {
      portfolioFor = null;
      groups.textContent = ''; groups.appendChild(el('p', 'upd-note', 'The portfolio could not be loaded just now. Please reload the page.'));
    });
  }

  // ------------------------------------------------------------------ holding summary page
  function stockPage() {
    var body = document.getElementById('stockBody'), content = document.getElementById('stockContent');
    if (!body || !content) return;
    if (!active() && content.style.display !== 'none') {
      var box = el('div', 'state'); signInNote(box, 'portfolio.html');
      body.textContent = ''; body.appendChild(box);
    }
  }

  function run() {
    if (!auth() || !auth().checked) return;
    homeUpdates(); homeHoldings(); portfolioPage(); stockPage();
    setTimeout(stockPage, 900);   // after the page's own loader has had its say
  }
  document.addEventListener('hs-auth', run);
  run();
})();
