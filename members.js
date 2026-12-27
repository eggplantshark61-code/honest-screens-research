/* Honest Screens: loads the members' content from the database into the pages.
   Loaded on every page, after auth.js.

   None of this content is inside the page files any more. It is read from the database, and the
   database only hands it to a signed-in member whose plan is active (or to the admin):
     - the updates log (home page)
     - the open positions and book figures (home page chart, Portfolio page, side menu)
     - the stock summaries (holding summary pages)
   Research reports are listed here too. The database hands public reports to anyone and
   members' reports to members only. */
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
    var blocked = HS && HS.account && HS.account.device_blocked;   // signed in, but on a device over the account's limit
    var p = el('p', 'upd-note', blocked ? 'This account is already in use on ' + (HS.account.device_max || 3) + ' devices, so this one cannot open it yet. Remove a device on ' : HS && HS.session ? 'This opens once your membership is active. ' : 'This is now behind member sign-in. ');
    var a = el('a', '', HS && HS.session ? 'My account' : 'Sign in to see it');
    a.href = HS && HS.session ? 'account.html' : 'login.html?next=' + encodeURIComponent(next);
    p.appendChild(a); target.appendChild(p);
  }

  // ------------------------------------------------------------------ data
  var cache = { uid: null, portfolio: null }, refreshing = false;
  function userId() { var HS = auth(); return HS && HS.session ? HS.session.user.id : null; }
  function readPortfolio(HS) {
    return Promise.all([
      HS.client.from('positions').select('*').order('sort', { ascending: true }).order('id', { ascending: true }),
      HS.client.from('portfolio_settings').select('*').limit(1)
    ]).then(function (res) {
      if (res[0].error) throw res[0].error;
      if (res[1].error) throw res[1].error;
      var rows = res[0].data || [], s = (res[1].data || [])[0] || null;
      distinctColours(rows.filter(function (r) { return r.status === 'open'; }));
      return {
        settings: s,
        open: rows.filter(function (r) { return r.status === 'open'; }),
        closed: rows.filter(function (r) { return r.status === 'closed'; }).sort(function (a, b) { return a.closed_on < b.closed_on ? 1 : -1; })
      };
    });
  }
  function portfolio() {
    if (!active()) return Promise.reject(new Error('signin'));
    var HS = auth();
    if (cache.uid !== userId()) { cache.uid = userId(); cache.portfolio = null; }
    if (!cache.portfolio) {
      var read = function () { return readPortfolio(HS); };
      // The page gets the saved prices at once. In market hours, when they are older than LIVE_MINUTES, the
      // "stock-lookup" function is asked to refresh them in the background (it checks again itself); when it has,
      // the fresh figures replace the saved ones and the pages that show prices are told to redraw ("hs:prices").
      var first = read(), uid = userId();
      cache.portfolio = first;
      first.then(function (p) {
        if (refreshing || !pricesAreOld(p.settings)) return;
        refreshing = true;
        ask({ action: 'prices' }).then(function (j) {
          refreshing = false;
          if (!j || !j.refreshed || userId() !== uid) return;
          var fresh = read();
          fresh.then(function () { if (userId() !== uid || cache.portfolio !== first) return; cache.portfolio = fresh; try { window.dispatchEvent(new Event('hs:prices')); } catch (e) {} }, function () {});
        }, function () { refreshing = false; });
      }, function () {});
      cache.portfolio.catch(function () { if (cache.portfolio === first) cache.portfolio = null; });
    }
    return cache.portfolio;
  }
  // Prices of the holdings are refreshed when a member looks at them: at most every 15 minutes, and only while the
  // US market is open (New York time, Monday to Friday, 9:30 AM to 4:05 PM).
  var LIVE_MINUTES = 15;
  // ---- the US stock market's calendar: which days it trades, and when it closes early.
  // The holidays are worked out for any year by the exchanges' own rules, so nothing here needs updating each January:
  // New Year's Day, Martin Luther King Jr. Day, Presidents' Day, Good Friday, Memorial Day, Juneteenth, Independence
  // Day, Labor Day, Thanksgiving and Christmas. A holiday on a Saturday is kept on the Friday before and one on a Sunday
  // on the Monday after (New Year's Day on a Saturday is not kept at all). The market closes at 1:00 PM New York time on
  // the day after Thanksgiving, on Christmas Eve and on July 3 when those are trading days. A one-off closure (a day of
  // mourning, a storm) is not known here; on such a day the prices simply do not change.
  function tradingDay(ymd) {
    var y = +ymd.slice(0, 4), m = +ymd.slice(5, 7), d = +ymd.slice(8, 10), wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (wd === 0 || wd === 6) return { open: false, why: 'weekend' };
    var nth = function (mon, dow, n) { var first = new Date(Date.UTC(y, mon - 1, 1)).getUTCDay(); return 1 + ((dow - first + 7) % 7) + (n - 1) * 7; };   // the n-th such weekday of a month
    var lastMon = function (mon) { var last = new Date(Date.UTC(y, mon, 0)), ld = last.getUTCDate(); return ld - ((last.getUTCDay() + 6) % 7); };
    var kept = function (mon, day, yr) { var w = new Date(Date.UTC(yr, mon - 1, day)).getUTCDay(), t = Date.UTC(yr, mon - 1, day) + (w === 6 ? -86400000 : w === 0 ? 86400000 : 0); return new Date(t).toISOString().slice(0, 10); };   // a fixed date, moved off a weekend
    // Easter Sunday (the usual calendar rule), for Good Friday two days before it
    var a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, i = c - Math.floor(c / 4) * 4, k = Math.floor(c / 4),
      l = (32 + 2 * (b % 4) + 2 * k - h - i) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451), em = Math.floor((h + l - 7 * mm + 114) / 31), ed = ((h + l - 7 * mm + 114) % 31) + 1;
    var goodFriday = new Date(Date.UTC(y, em - 1, ed) - 2 * 86400000).toISOString().slice(0, 10);
    var md = function (mon, day) { return y + '-' + (mon < 10 ? '0' : '') + mon + '-' + (day < 10 ? '0' : '') + day; };
    var newYear = new Date(Date.UTC(y, 0, 1)).getUTCDay() === 6 ? null : kept(1, 1, y), thanks = nth(11, 4, 4);
    var names = {}; if (newYear) names[newYear] = "New Year's Day";
    names[md(1, nth(1, 1, 3))] = 'Martin Luther King Jr. Day'; names[md(2, nth(2, 1, 3))] = "Presidents' Day"; names[goodFriday] = 'Good Friday'; names[md(5, lastMon(5))] = 'Memorial Day';
    names[kept(6, 19, y)] = 'Juneteenth'; names[kept(7, 4, y)] = 'Independence Day'; names[md(9, nth(9, 1, 1))] = 'Labor Day'; names[md(11, thanks)] = 'Thanksgiving'; names[kept(12, 25, y)] = 'Christmas';
    if (names[ymd]) return { open: false, why: 'holiday', name: names[ymd] };
    var early = ymd === md(11, thanks + 1) || ymd === md(12, 24) || ymd === md(7, 3);
    return early ? { open: true, early: true } : { open: true };
  }
  // Open on a trading day from 9:30 AM to 4:05 PM New York time (1:05 PM on a day the market closes early). On a
  // weekend or a market holiday the pages ask for no prices at all.
  function marketOpen(now) {
    try {
      var p = {}; new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).forEach(function (x) { p[x.type] = x.value; });
      var mins = (+p.hour) * 60 + (+p.minute), day = tradingDay(now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }));
      return day.open && mins >= 570 && mins <= (day.early ? 785 : 965);
    } catch (e) { return false; }
  }
  // The day's change of a holding: its recent price against the last close before it. The close is saved once a day by
  // the price refresh, so a change is shown only when it was saved for the same day the prices are from.
  function dayOf(r, settings) {
    if (!settings || !isStock(r)) return null;
    var prev = +r.prev_close, last = +r.last_price, day = String(settings.prev_day || '').slice(0, 10);
    if (!(prev > 0) || !(last > 0) || !day || day !== String(settings.as_of || '').slice(0, 10)) return null;
    return { chg: Math.round((last - prev) * 100) / 100, pct: Math.round((last / prev - 1) * 10000) / 100 };
  }
  // The stocks a member looked up lately (not the holdings), kept in this browser only, newest first.
  var RECENT_MAX = 20;   // the Recent page shows them all; the row under the search bar shows the newest few
  function recentKey() { return 'hs.recent.' + (userId() || ''); }
  function recentList() { try { var a = JSON.parse(localStorage.getItem(recentKey()) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return x && /^[A-Z][A-Z.\-]{0,7}$/.test(x.t); }).slice(0, RECENT_MAX) : []; } catch (e) { return []; } }
  function recentSave(list) { try { if (list.length) localStorage.setItem(recentKey(), JSON.stringify(list)); else localStorage.removeItem(recentKey()); } catch (e) {} try { window.dispatchEvent(new Event('hs:recent')); } catch (e) {} }
  function recentAdd(t, name) { if (!userId() || !/^[A-Z][A-Z.\-]{0,7}$/.test(String(t))) return; recentSave([{ t: t, n: String(name || '').slice(0, 80) }].concat(recentList().filter(function (x) { return x.t !== t; })).slice(0, RECENT_MAX)); }
  function pricesAreOld(settings) {
    if (!settings || !marketOpen(new Date())) return false;
    var at = settings.priced_at ? Date.parse(settings.priced_at) : NaN;
    return isNaN(at) || Date.now() - at >= LIVE_MINUTES * 60000;
  }
  // The Portfolio page, while it is open and on screen in market hours, asks for fresh prices every minute. The
  // "stock-lookup" function decides whether to fetch them: it makes a limited number of one-minute refreshes a day
  // (each costs one Marketstack request per holding) and then goes back to every LIVE_MINUTES. Its answer says which
  // pace is on ("every") and how many one-minute refreshes are left today ("left"); the page shows that as a note.
  var live = { timer: null, on: false, info: null, last: 0 };
  function liveNote() {
    var el = document.getElementById('liveNote'); if (!el) return;
    var i = live.info, open = marketOpen(new Date()), text = '';
    if (live.on && open && i) text = i.every === 1 ? 'Prices update every minute while this page is open.' : (typeof i.left === 'number' ? 'Prices update every ' + LIVE_MINUTES + ' minutes for the rest of today (the one-minute updates for today are used up).' : 'Prices update every ' + LIVE_MINUTES + ' minutes.');
    el.textContent = text; el.hidden = !text;
  }
  function liveSoon(ms) { clearTimeout(live.timer); if (live.on) live.timer = setTimeout(liveTick, ms); }
  function liveTick() {
    if (!live.on) return;
    if (!active()) { liveSoon(60000); return; }
    if (document.visibilityState && document.visibilityState !== 'visible') { liveSoon(60000); return; }   // not on screen: nothing is asked for
    if (!marketOpen(new Date())) { liveNote(); liveSoon(5 * 60000); return; }
    if (refreshing) { liveSoon(10000); return; }
    var HS = auth(), uid = userId(); refreshing = true; live.last = Date.now();
    ask({ action: 'prices', fast: true }).then(function (j) {
      refreshing = false; live.info = j || null;
      if (userId() !== uid) return;
      // fresh prices were saved, by this page or by someone else's a moment ago: read them and draw the holdings again
      return Promise.resolve(cache.portfolio).then(function (p) {
        var have = p && p.settings ? Date.parse(p.settings.priced_at) : NaN, now = j && j.priced_at ? Date.parse(j.priced_at) : NaN;
        if (!(j && j.refreshed) && !(now > have)) return;
        var fresh = readPortfolio(HS);
        return fresh.then(function () { if (userId() !== uid) return; cache.portfolio = fresh; try { window.dispatchEvent(new Event('hs:prices')); } catch (e) {} });
      }, function () {});
    }, function () { refreshing = false; }).then(function () { liveNote(); liveSoon(60000); }, function () { liveNote(); liveSoon(60000); });
  }
  function liveStart(settings) {
    if (live.on) { liveNote(); return; }
    live.on = true;
    document.addEventListener('visibilitychange', function () { if (live.on && document.visibilityState === 'visible' && Date.now() - live.last >= 55000) liveSoon(300); });
    // prices older than LIVE_MINUTES were asked for as the page loaded, so the first one-minute request waits a minute;
    // otherwise it goes out straight away
    liveSoon(pricesAreOld(settings) ? 60000 : 1500);
  }
  // Every holding gets its own colour in the charts. A saved colour is kept unless another holding already uses it.
  var PALETTE = ['#2f6fed', '#7c5cff', '#12a594', '#e5484d', '#f5a524', '#0ea5e9', '#d6409f', '#46a758', '#8e4ec6', '#e8590c', '#3e63dd', '#0b7285', '#a16207', '#be123c', '#4d7c0f', '#64748b', '#0f766e', '#9333ea', '#b45309', '#1d4ed8'];
  function distinctColours(open) {
    var used = {};
    open.forEach(function (r) { var c = String(r.color || '').toLowerCase(); if (/^#[0-9a-f]{6}$/.test(c) && !used[c]) { used[c] = 1; r.color = c; } else r.color = null; });
    open.forEach(function (r) { if (r.color) return; for (var i = 0; i < PALETTE.length; i++) if (!used[PALETTE[i]]) { r.color = PALETTE[i]; used[PALETTE[i]] = 1; return; } r.color = PALETTE[open.indexOf(r) % PALETTE.length]; });
  }
  // A call or a put is its own position, priced by hand, with no filings page of its own.
  function isStock(r) { return !r.kind || r.kind === 'stock'; }
  // A covered call: a call sold against the shares of a stock position. strike is null once the call has expired and
  // only its premium is left. The premium counts toward the return, and the shares count at no more than the strike.
  function ccOf(r) {
    if (!r || !isStock(r)) return undefined;
    var k = r.cc_strike != null ? +r.cc_strike : null, pr = r.cc_premium != null ? +r.cc_premium : null;
    if (!(k > 0) && pr === null) return undefined;
    return { strike: k > 0 ? k : null, expiry: k > 0 && r.cc_expiry ? shortDate(r.cc_expiry) : '', premium: pr || 0 };
  }
  // what a share is worth to the position at a price: the price, no higher than the strike, plus the premium kept
  function worth(price, cc) { return cc ? Math.min(+price, cc.strike || +price) + (cc.premium || 0) : +price; }
  function ccText(cc) {
    var m = function (v) { return '$' + (+v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    return cc.strike ? 'Covered call: a ' + m(cc.strike) + ' call expiring ' + cc.expiry + ' is sold against the shares for ' + m(cc.premium) + ' a share. The return includes the premium and counts the shares at no more than ' + m(cc.strike) + '.'
      : 'Call premium of ' + m(cc.premium) + ' a share was kept and is included in the return.';
  }
  function posForPage(r) {
    return { n: r.name, d: shortDate(r.opened_on), open: +(r.avg_cost || r.open_price), last: +r.last_price, w: +r.weight, rep: r.report_id || undefined, notes: r.notes || '', group: r.group_name, cc: ccOf(r) };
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
            stocks: res[0].open.filter(isStock).map(function (p) { return { t: p.ticker, name: p.name, ok: !!(byT[p.ticker] && byT[p.ticker].ok) }; })
          };
        });
      }
      var t = m[1].toUpperCase();
      return Promise.all([portfolio(), HS.client.from('stock_summaries').select('data').eq('ticker', t).limit(1), extras(t)]).then(function (res) {
        if (res[1].error) throw res[1].error;
        var row = (res[1].data || [])[0], p = res[0].open.filter(function (x) { return x.ticker === t; })[0];
        // no saved summary: the stock is not a holding (or was added today), so ask for it to be built now
        if (!row || !row.data) return lookup(t).then(function (d) {
          d.searched = !p;
          if (p) { d.pos = posForPage(p); d.price = +p.last_price; delete d.day; if (res[0].settings) { d.priceDate = pricedLabel(res[0].settings); var dy0 = dayOf(p, res[0].settings); if (dy0) d.day = dy0; } }
          else recentAdd(t, d.name);
          return d;
        });
        var d = row.data;
        if (p) {
          // position details always come from the live table, so an edit shows without waiting for the morning job
          d.pos = posForPage(p);
          d.price = +p.last_price;
          if (res[0].settings) { d.priceDate = pricedLabel(res[0].settings); var dy = dayOf(p, res[0].settings); if (dy) d.day = dy; }
        }
        if (res[2]) addExtras(d, res[2], t);
        return d;
      });
    });
  }
  // ---- any US-listed stock, built on demand by the "stock-lookup" function (members only)
  function ask(body) {
    var HS = auth(), cfg = window.HS_AUTH || {};
    if (!active() || !cfg.url || !cfg.key) return Promise.reject(new Error('signin'));
    return HS.client.auth.getSession().then(function (r) {
      var token = r && r.data && r.data.session ? r.data.session.access_token : (HS.session && HS.session.access_token);
      if (!token) throw new Error('signin');
      return fetch(String(cfg.url).replace(/\/$/, '') + '/functions/v1/stock-lookup', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (r.ok && j && j.ok) return j;
        var e = new Error(j && j.ok === false && j.message ? String(j.message).slice(0, 200) : 'failed');
        // the function answers with ok:false and a code; anything else on a 404 means it has not been set up yet
        e.code = j && j.ok === false && j.code ? j.code : (r.status === 404 ? 'off' : 'failed');
        if (e.code === 'signin') e.message = 'signin';
        throw e;
      });
    });
  }
  // daily bars for the price chart of a holding (searched stocks carry theirs with the lookup)
  function bars(t) {
    if (!active()) return Promise.reject(new Error('signin'));
    return auth().client.from('price_charts').select('data').eq('ticker', t).limit(1).then(function (res) {
      var row = !res.error && res.data && res.data[0]; return row && row.data && Array.isArray(row.data.rows) ? row.data.rows : null;
    }, function () { return null; });
  }
  // the insider trades of a searched stock are read after its page is on screen (the function keeps what it reads)
  function catalysts(t) { return ask({ action: 'catalysts', t: t }).then(function (j) { if (!j || !Array.isArray(j.cat)) throw new Error('failed'); return { cat: j.cat, checked: j.checked || '' }; }); }
  function insiders(t) { return ask({ action: 'insiders', t: t }).then(function (j) { if (!j.ins || typeof j.ins !== 'object') throw new Error('failed'); return j.ins; }); }
  // the figures of every company from the weekly run, for the Screener page: one saved row, read once per page
  var screenerData = null;
  function screener() {
    if (!active()) return Promise.reject(new Error('signin'));
    if (!screenerData) {
      screenerData = auth().client.from('screener').select('data,updated_at').limit(1).then(function (res) {
        if (res.error) throw res.error;
        var row = (res.data || [])[0]; return row && row.data && Array.isArray(row.data.rows) ? { data: row.data, updated: row.updated_at } : null;
      });
      screenerData.catch(function () { screenerData = null; });
    }
    return screenerData;
  }
  // a holding's price, time and day change as they stand now (the stock page uses it when prices are refreshed)
  function priceOf(t) {
    return portfolio().then(function (p) {
      var r = p.open.filter(function (x) { return x.ticker === t && isStock(x); })[0]; if (!r) return null;
      return { price: +r.last_price, open: +(r.avg_cost || r.open_price), cc: ccOf(r), priceDate: p.settings ? pricedLabel(p.settings) : '', day: dayOf(r, p.settings) };
    });
  }
  function lookup(t) { return ask({ action: 'stock', t: t }).then(function (j) { if (!j.data || typeof j.data !== 'object') throw new Error('failed'); return j.data; }); }
  // suggestions for the search bar: holdings that match come first, then the SEC list of companies
  function search(q) {
    var s = String(q || '').toUpperCase().trim(); if (!s) return Promise.resolve([]);
    var held = portfolio().then(function (p) { return p.open.filter(isStock).filter(function (r) { return r.ticker.indexOf(s) === 0 || String(r.name || '').toUpperCase().indexOf(s) >= 0; }).map(function (r) { return { t: r.ticker, name: r.name, held: true }; }); }).catch(function () { return []; });
    var rest = ask({ action: 'suggest', q: q }).then(function (j) { return { list: (j.results || []).filter(function (x) { return x && /^[A-Z][A-Z.\-]{0,7}$/.test(x.t); }) }; }, function (e) { return { list: [], error: e }; });
    return Promise.all([held, rest]).then(function (r) {
      var seen = {}, out = [];
      r[0].concat(r[1].list).forEach(function (x) { var k = x.t.replace(/\./g, '-'); if (seen[k]) return; seen[k] = 1; out.push({ t: x.t, name: String(x.name || ''), held: !!x.held }); });
      if (!out.length && r[1].error) throw r[1].error;
      return out.slice(0, 8);
    });
  }

  // Published research reports this visitor may read (public ones for everyone, the rest for members).
  var SLUG = /^[a-z0-9][a-z0-9\-]{2,79}$/, COVER = /^[a-z0-9][a-z0-9\-]{2,79}(-[0-9]{1,14})?\.(png|jpg|jpeg|webp)$/;
  var repCache = { key: null, p: null };
  function reports() {
    var HS = auth(), cfg = window.HS_AUTH || {}; if (!HS || !HS.configured || !cfg.url || !cfg.key) return Promise.resolve([]);
    var key = userId() || 'anon';
    if (repCache.key !== key) { repCache.key = key; repCache.p = null; }
    if (!repCache.p) {
      var cols = 'slug,ticker,title,subtitle,kind,audience,report_date,cover_path';
      // a signed-in visitor asks through their session; anyone else asks with the site's public key and gets public reports only
      var ask = HS.client ? HS.client.from('reports').select(cols).eq('status', 'published').order('report_date', { ascending: false }).order('id', { ascending: false }).then(function (res) { if (res.error) throw res.error; return res.data || []; })
        : fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/reports?select=' + cols + '&status=eq.published&order=report_date.desc,id.desc', { headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key } }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); });
      repCache.p = ask.then(function (rows) { return (rows || []).filter(function (r) { return r && SLUG.test(r.slug); }); })
        .catch(function () { repCache.p = null; return []; });
    }
    return repCache.p;
  }
  function reportFor(list, ticker) { for (var i = 0; i < list.length; i++) if (list[i].ticker === ticker) return 'report.html#' + list[i].slug; return undefined; }
  // extra figures other jobs work out for each stock: price scores, insider trades, institutional ownership.
  // Each is absent until its job has run, and a missing table is never an error for the page.
  function extras(ticker) {
    var HS = auth();
    function one(tableName) { var q = HS.client.from(tableName).select('ticker,data'); if (ticker) q = q.eq('ticker', ticker);
      return q.then(function (res) { var by = {}; if (!res.error) (res.data || []).forEach(function (r) { by[r.ticker] = r.data; }); return by; }, function () { return {}; }); }
    return Promise.all([one('price_stats'), one('insider_stats'), one('inst_stats')]).then(function (r) { return { px: r[0], ins: r[1], inst: r[2] }; });
  }
  function addExtras(d, x, t) { if (x.px[t]) d.px = x.px[t]; if (x.ins[t]) d.ins = { tx: x.ins[t].tx || [], months: x.ins[t].months || [], totals: x.ins[t].totals || {}, filings: x.ins[t].filings || 0, checked: x.ins[t].checked }; if (x.inst[t]) d.inst = x.inst[t]; }
  // "Dec 21, 2026" for closing prices or, for prices taken during that day's market hours, "Dec 21, 2026, 2:37 PM ET"
  function pricedLabel(settings) {
    var label = shortDate(settings.as_of);
    try { if (settings.priced_at) { var at = new Date(settings.priced_at); if (!isNaN(at) && marketOpen(at) && at.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) === String(settings.as_of).slice(0, 10)) label += ', ' + at.toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }) + ' ET'; } } catch (e) {}
    return label;
  }
  // every holding's summary at once, with the live price and position laid over it (for the ranks table)
  function summaries() {
    if (!active()) return Promise.reject(new Error('signin'));
    var HS = auth();
    return Promise.all([portfolio(), HS.client.from('stock_summaries').select('ticker,data'), extras()]).then(function (res) {
      if (res[1].error) throw res[1].error;
      var by = {}; (res[1].data || []).forEach(function (r) { by[r.ticker] = r.data; });
      return res[0].open.map(function (p) {
        var d = by[p.ticker] ? JSON.parse(JSON.stringify(by[p.ticker])) : { t: p.ticker, name: p.name, noData: true };
        d.pos = posForPage(p); d.price = +p.last_price; addExtras(d, res[2], p.ticker);
        return d;
      });
    });
  }
  window.HSData = {
    summaries: summaries,
    reports: reports,
    portfolio: portfolio,
    recent: { list: recentList, add: recentAdd, clear: function () { recentSave([]); }, remove: function (t) { recentSave(recentList().filter(function (x) { return x.t !== t; })); } },
    insiders: insiders, screener: screener, priceOf: priceOf, worth: worth, ccText: ccText,
    // for a stock's page while it is open: any stock's saved lookup, its newest price (asked for at most once a minute), and whether the market is open
    lookup: lookup, quote: function (t) { return ask({ action: 'quote', t: t }); }, marketOpen: marketOpen, tradingDay: tradingDay,
    // once a stock is on screen: its analyst ratings, and the prices of the commodities its business depends on (both kept and shared by the function)
    ratings: function (t) { return ask({ action: 'ratings', t: t }); }, commodities: function (names) { return ask({ action: 'commodities', names: names }); },
    // bars within the day for the chart: '1D' gives one-minute bars of the latest trading day, '5D' five-minute bars of the last five
    intraday: function (t, kind) { return ask({ action: 'intraday', t: t, kind: kind }).then(function (r) { return (r && r.bars) || []; }); },
    // Neural 2.0 tried on a stretch of one stock's past (the function scores each week as it would have been scored then)
    catalysts: catalysts,
    neural2Replay: function (t, from, to) { return ask({ action: 'n2replay', t: t, from: from, to: to }); },
    // Neural 2.0's buy-or-sell reading for one day of a stock's history (the chart's button)
    neural2Score: function (t, day) { return ask({ action: 'n2score', t: t, at: day }); },
    // the saved charts of stocks already looked up, for the Recent page (nothing is fetched from the price service)
    // the daily Markets notes that have been published, newest first
    marketNotes: function (limit) { if (!active()) return Promise.reject(new Error('signin')); return auth().client.from('market_notes').select('id,day,title,body,words,facts,published_at').eq('status', 'published').order('day', { ascending: false }).limit(limit || 30).then(function (res) { if (res.error) throw res.error; return res.data || []; }); },
    // the events log for the days ahead (Fed decisions, the jobs report, CPI and other scheduled reports), soonest first
    marketEvents: function (days) { if (!active()) return Promise.reject(new Error('signin'));
      var ny = function (d) { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return d.toISOString().slice(0, 10); } };
      var from = ny(new Date()), to = ny(new Date(Date.now() + (days || 14) * 86400000));
      return auth().client.from('market_events').select('id,day,time_et,event,covers,source,importance').gte('day', from).lte('day', to).order('day', { ascending: true }).order('importance', { ascending: true }).order('event', { ascending: true }).limit(120).then(function (res) { if (res.error) throw res.error; return res.data || []; }); },
    recentCharts: function (list) { return ask({ action: 'recent', t: (list || []).slice(0, RECENT_MAX) }); },
    getJSON: getJSON,
    search: search,
    bars: bars,
    holdings: function () { return portfolio().then(function (p) { return p.open.filter(isStock).map(function (r) { return { t: r.ticker, name: r.name, opened: r.opened_on || null }; }); }); },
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
      if (noteEl) noteEl.textContent = '';
      if (wrap) wrap.style.display = '';
      window.renderPortfolio();
    }).catch(function () {
      holdingsFor = null;
      if (noteEl) noteEl.textContent = 'The holdings could not be loaded just now. Please reload the page.';
    });
  }

  // ------------------------------------------------------------------ track record
  // The public totals (trades, win rate, average, total gain). Asked with the site's public key, so it works for everyone.
  // The database never puts the name of a position sold since the start into this answer.
  var trackP = null;
  function trackRecord() {
    var cfg = window.HS_AUTH || {}; if (!cfg.url || !cfg.key) return Promise.resolve(null);
    if (!trackP) trackP = fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/rpc/track_record', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) { return d && typeof d.trades === 'number' && typeof d.total_gain === 'number' ? d : null; })
      .catch(function () { trackP = null; return null; });
    return trackP;
  }
  // "Last updated" at the foot of every page: when the prices, the book, the log, a trade or the notes last changed.
  function stamp() {
    var box = document.getElementById('lastUpdated'); if (!box) return;
    trackRecord().then(function (d) {
      var t = d && d.updated_at ? new Date(d.updated_at) : null; if (!t || isNaN(t.getTime())) return;
      try {
        var day = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', year: 'numeric' }).format(t);
        var time = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(t);
        box.textContent = day + ' \u00b7 ' + time + ' ET';
      } catch (e) {}
    });
  }
  function homeStats() {
    if (!document.getElementById('pstatsGrid') || typeof window.HSLiveStats !== 'function') return;
    trackRecord().then(function (d) { if (d) window.HSLiveStats(d); });
  }
  // The short note under the total on the Portfolio page (members only; it may name the stock sold).
  function gainNote() {
    var box = document.getElementById('gainNote'), HS = auth(); if (!box || !HS || !HS.client) return;
    HS.client.rpc('gain_note').then(function (res) { box.textContent = (!res.error && typeof res.data === 'string') ? res.data : ''; }, function () { box.textContent = ''; });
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
    Promise.all([portfolio(), reports(), trackRecord()]).then(function (both) {
      var p = both[0], reps = both[1], tr = both[2], order = [], byName = {};
      // the S&P 500 over the same time, for the tile beside the total (from the public totals; left out if they did not load)
      window.BENCH = tr && tr.beat && typeof tr.beat.benchmark === 'number' ? { pct: +tr.beat.benchmark, since: /^\d{4}-(0[1-9]|1[0-2])-\d{2}/.test(String(tr.started || '')) ? shortDate(tr.started) : esc((tr.first_buys && tr.first_buys.from) || '') } : null;
      p.open.forEach(function (r) {
        if (!byName[r.group_name]) { byName[r.group_name] = { name: esc(r.group_name), note: esc(r.group_note), rows: [] }; order.push(byName[r.group_name]); }
        if (!byName[r.group_name].note && r.group_note) byName[r.group_name].note = esc(r.group_note);
        byName[r.group_name].rows.push({ n: esc(r.name), s: r.ticker, d: shortDate(r.opened_on), open: +(r.avg_cost || r.open_price), last: +r.last_price, w: +r.weight, c: r.color, rep: r.report_id || undefined, repUrl: reportFor(reps, r.ticker), notes: esc(r.notes), opt: isStock(r) ? undefined : r.kind, day: dayOf(r, p.settings), cc: ccOf(r) });
      });
      window.GROUPS = order;
      if (p.settings) { window.AS_OF = pricedLabel(p.settings); window.CASH = +p.settings.cash_pct; window.TOTAL_GAIN = +p.settings.total_gain; }
      if (closedStatic === null) closedStatic = (window.CLOSED || []).slice();
      window.CLOSED = p.closed.map(function (r) { return { n: esc(r.name), s: r.ticker, d: shortDate(r.opened_on), open: +(r.avg_cost || r.open_price), x: shortDate(r.closed_on), close: +r.close_price, rep: r.report_id || undefined, repUrl: reportFor(reps, r.ticker), cc: ccOf(r) }; }).concat(closedStatic);
      window.render(); gainNote(); liveStart(p.settings);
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

  // ------------------------------------------------------------------ home page: special reports
  var reportsFor = null;
  function homeReports() {
    var sec = document.getElementById('research'); if (!sec) return;
    var key = userId() || 'anon'; if (reportsFor === key) return; reportsFor = key;
    reports().then(function (list) {
      var old = document.getElementById('hsReports'); if (old) old.parentNode.removeChild(old);
      if (!list.length) return;
      var HS = auth(), base = String(window.HS_AUTH && window.HS_AUTH.url || '').replace(/\/$/, '');
      var box = el('div', 'hs-reports'); box.id = 'hsReports';
      box.appendChild(el('h3', '', 'Special reports'));
      var grid = el('div', 'hs-reports-grid');
      list.slice(0, 12).forEach(function (r) {
        var a = el('a', 'hs-report'); a.href = 'report.html#' + r.slug;
        var art = el('div', 'hs-report-art');
        if (r.cover_path && COVER.test(r.cover_path) && base) { var im = el('img'); im.src = base + '/storage/v1/object/public/report-covers/' + r.cover_path; im.alt = ''; im.loading = 'lazy'; art.appendChild(im); }
        a.appendChild(art);
        var t = el('div', 'hs-report-text');
        t.appendChild(el('span', 'hs-report-kind', (r.kind || 'Special report') + ' \u00b7 ' + shortDate(r.report_date) + (r.audience === 'members' ? ' \u00b7 Members' : '')));
        t.appendChild(el('b', '', r.title || r.ticker));
        if (r.subtitle) t.appendChild(el('span', 'hs-report-sub', r.subtitle));
        a.appendChild(t); grid.appendChild(a);
      });
      box.appendChild(grid);
      var wrap = sec.querySelector('.wrap') || sec, first = wrap.querySelector('.reveal');
      if (first && first.nextSibling) wrap.insertBefore(box, first.nextSibling); else wrap.appendChild(box);
    });
  }

  function run() {
    if (!auth() || !auth().checked) return;
    homeUpdates(); homeHoldings(); homeReports(); homeStats(); stamp(); portfolioPage(); stockPage();
    setTimeout(stockPage, 900);   // after the page's own loader has had its say
  }
  document.addEventListener('hs-auth', run);
  // prices were refreshed in the background: draw the holdings again with them
  window.addEventListener('hs:prices', function () { portfolioFor = null; portfolioPage(); });
  run();
})();
