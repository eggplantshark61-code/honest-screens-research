/* Honest Screens side menu.
   Builds the menu on the left (a slide-in drawer on phones) on every page that loads this file,
   and hides the old top bar. If this file is missing, the pages fall back to the top bar.

   The Portfolio group lists every current holding and links to its summary page. That list is
   read from data/stocks/index.json (the file the daily job writes), and only once the visitor
   has unlocked the members' sections on this browser. */
(function () {
  'use strict';
  if (document.getElementById('hsSide')) return;

  var UNLOCK_KEY = 'hsr_unlocked_v1';
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (page.indexOf('.') < 0) page = 'index.html';
  var onHome = page === 'index.html';
  var home = function (id) { return (onHome ? '' : 'index.html') + '#' + id; };

  var ICON = {
    home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
    layers: '<path d="m12 4 8 4-8 4-8-4 8-4Z"/><path d="m4 12 8 4 8-4"/><path d="m4 16 8 4 8-4"/>',
    doc: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V3.5Z"/><path d="M14 3.5V8h4"/><path d="M10 12.5h5M10 16h5"/>',
    bars: '<path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    plus: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8.5v7M8.5 12h7"/>',
    out: '<path d="M10 4.5H6.5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1H10"/><path d="M14.5 8.5 18 12l-3.5 3.5M18 12H9.5"/>',
    key: '<circle cx="8.5" cy="12" r="3.5"/><path d="M12 12h8M17 12v3M20 12v2"/>',
    shield: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.3 7 9 4.1-1.7 7-4.7 7-9V6l-7-2.5Z"/><path d="m9 12 2.2 2.2L15 10.5"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    mark: '<path d="M4 6h16M7 12h10M10 18h4"/>'
  };
  function svg(name, cls) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + ICON[name] + '</svg>';
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function unlocked() {
    try { return localStorage.getItem(UNLOCK_KEY) === '1'; } catch (e) { return false; }
  }
  // "ON SEMICONDUCTOR CORP" reads better as "On Semiconductor Corp"
  function tidy(name) {
    if (!name || name !== name.toUpperCase()) return name || '';
    return name.toLowerCase().replace(/(^|[\s.\-&/])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/\b(Lp|Llc|Plc|Adr|Nv|Sa|Ag|Se|Ii|Iii|Usa)\b/g, function (m) { return m.toUpperCase(); });
  }

  // id: section on the home page that the link points to (used to mark where the reader is)
  var MENU = [
    { label: 'Home', icon: 'home', href: onHome ? '#top' : 'index.html', id: 'top' },
    { label: 'Portfolio', icon: 'layers', key: 'portfolio', sub: [
      { label: 'Overview', href: 'portfolio.html', page: 'portfolio.html' },
      { label: 'Stock search', href: 'stock.html', page: 'stock.html' }
    ] },
    { label: 'Research', icon: 'doc', key: 'research', sub: [
      { label: 'Reports', href: 'research.html', page: 'research.html' },
      { label: 'Updates', href: 'updates.html', page: 'updates.html' },
      { label: 'Method', href: 'method.html', page: 'method.html' },
      { label: 'Learn', id: 'learn' },
      { label: 'Questions', id: 'faq' }
    ] },
    { label: 'Stats', icon: 'bars', href: home('stats-section'), id: 'stats-section' },
    { label: 'About', icon: 'user', key: 'about', sub: [
      { label: 'About me', id: 'about' },
      { label: 'Trusted by', id: 'trusted-by' },
      { label: 'Community', id: 'community' },
      { label: 'Contact', id: 'contact' }
    ] },
    { label: 'Sign up', icon: 'plus', href: home('signup'), id: 'signup' }
  ];

  var openGroups = {};
  if (page === 'portfolio.html' || page === 'stock.html') openGroups.portfolio = true;
  if (page === 'updates.html' || page === 'method.html' || page === 'research.html' || page === 'report.html') openGroups.research = true;
  // sections of the home page that have no menu link of their own, and the group they belong to
  var SECTION_GROUP = { updates: 'research', method: 'research' };

  function build() {
    var h = '<a class="hs-logo" href="' + (onHome ? '#top' : 'index.html') + '"><span class="hs-mark">' + svg('mark') + '</span>Honest Screens</a>';
    h += '<div class="hs-list" role="navigation" aria-label="Main menu">';
    MENU.forEach(function (m) {
      if (m.sub) {
        h += '<button type="button" class="hs-item" data-group="' + m.key + '" aria-expanded="' + (openGroups[m.key] ? 'true' : 'false') + '" aria-controls="hsSub-' + m.key + '">' +
          svg(m.icon) + '<span>' + m.label + '</span>' +
          (m.key === 'portfolio' ? '<span class="hs-badge" id="hsCount" hidden></span>' : '') + svg('chev', 'hs-chev') + '</button>';
        h += '<div class="hs-sub' + (openGroups[m.key] ? ' open' : '') + '" id="hsSub-' + m.key + '">';
        m.sub.forEach(function (s) {
          var href = s.href || home(s.id);
          h += '<a href="' + href + '"' + (s.id ? ' data-sec="' + s.id + '"' : '') + (s.page ? ' data-page="' + s.page + '"' : '') + '>' + s.label + '</a>';
        });
        if (m.key === 'portfolio') h += '<div id="hsHoldings"></div>';
        h += '</div>';
      } else {
        h += '<a class="hs-item" href="' + m.href + '"' + (m.id ? ' data-sec="' + m.id + '"' : '') + '>' + svg(m.icon) + '<span>' + m.label + '</span></a>';
      }
    });
    h += '</div><div class="hs-foot" id="hsFoot"></div>';
    return h;
  }

  var side = document.createElement('aside');
  side.className = 'hs-side';
  side.id = 'hsSide';
  side.innerHTML = build();

  var top = document.createElement('div');
  top.className = 'hs-top';
  top.innerHTML = '<a class="hs-logo" href="' + (onHome ? '#top' : 'index.html') + '"><span class="hs-mark">' + svg('mark') + '</span>Honest Screens</a>' +
    '<button type="button" class="hs-burger" id="hsBurger" aria-label="Open the menu" aria-expanded="false" aria-controls="hsSide">' + svg('menu') + '</button>';

  var scrim = document.createElement('div');
  scrim.className = 'hs-scrim';

  var root = document.documentElement;
  var body = document.body;
  body.insertBefore(scrim, body.firstChild);
  body.insertBefore(side, body.firstChild);
  body.insertBefore(top, body.firstChild);
  if (onHome && !document.getElementById('top')) {
    var anchor = document.createElement('span');
    anchor.id = 'top';
    body.insertBefore(anchor, body.firstChild);
  }
  root.classList.add('hs-menu');

  // ---- open / close on phones ----
  var burger = document.getElementById('hsBurger');
  function setOpen(open) {
    root.classList.toggle('hs-open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.setAttribute('aria-label', open ? 'Close the menu' : 'Open the menu');
  }
  burger.addEventListener('click', function () { setOpen(!root.classList.contains('hs-open')); });
  scrim.addEventListener('click', function () { setOpen(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setOpen(false); });

  // ---- groups ----
  side.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-group]') : null;
    if (btn) {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.getElementById('hsSub-' + btn.getAttribute('data-group')).classList.toggle('open', open);
      return;
    }
    var link = e.target.closest ? e.target.closest('a') : null;
    if (link) setOpen(false);
  });

  // ---- where the reader is ----
  var current = null;
  function mark(sec) {
    var links = side.querySelectorAll('a[data-sec], a[data-page], a[data-stock]');
    var hash = location.hash.replace('#', '').toUpperCase();
    var groupsOn = {};
    Array.prototype.forEach.call(links, function (a) {
      var on = false;
      if (a.hasAttribute('data-stock')) on = page === 'stock.html' && a.getAttribute('data-stock') === hash;
      else if (a.hasAttribute('data-page')) on = a.getAttribute('data-page') === page && !(page === 'stock.html' && hash && side.querySelector('a[data-stock="' + hash.replace(/[^A-Z.\-]/g, '') + '"]'));
      else on = onHome && a.getAttribute('data-sec') === sec;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', a.hasAttribute('data-sec') ? 'location' : 'page'); else a.removeAttribute('aria-current');
      var sub = a.closest ? a.closest('.hs-sub') : null;
      if (on && sub) groupsOn[sub.id.replace('hsSub-', '')] = true;
    });
    if (page === 'stock.html') groupsOn.portfolio = true;
    if (onHome && SECTION_GROUP[sec]) groupsOn[SECTION_GROUP[sec]] = true;
    Array.prototype.forEach.call(side.querySelectorAll('button[data-group]'), function (b) {
      b.classList.toggle('on', !!groupsOn[b.getAttribute('data-group')]);
    });
  }
  function spy() {
    if (!onHome) { mark(null); return; }
    var ids = [];
    Array.prototype.forEach.call(side.querySelectorAll('a[data-sec]'), function (a) { ids.push(a.getAttribute('data-sec')); });
    Object.keys(SECTION_GROUP).forEach(function (id) { ids.push(id); });
    // the section whose top edge is closest above a line a third of the way down the window
    var best = 'top', bestTop = -Infinity, line = window.innerHeight * 0.35;
    ids.forEach(function (id) {
      var el = id === 'top' ? null : document.getElementById(id);
      if (!el) return;
      var t = el.getBoundingClientRect().top;
      if (t <= line && t > bestTop) { best = id; bestTop = t; }
    });
    if (best !== current) { current = best; mark(best); }
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    (window.requestAnimationFrame || setTimeout)(function () { ticking = false; spy(); });
  }, { passive: true });
  window.addEventListener('hashchange', function () { current = null; spy(); });

  // ---- members' part: the list of holdings and the sign-out link ----
  var holdings = null, wasUnlocked = null;
  var auth = { configured: false, signedIn: false, account: null };   // filled in by auth.js, when sign-in is switched on
  function drawFoot(foot, isOpen) {
    var h = '';
    if (auth.signedIn) {
      if (auth.account && auth.account.role === 'admin') h += '<a class="hs-item" href="admin.html" data-page="admin.html">' + svg('shield') + '<span>Admin</span></a>';
      h += '<a class="hs-item" href="account.html" data-page="account.html">' + svg('user') + '<span>My account</span></a>';
      h += '<button type="button" class="hs-item" id="hsOut">' + svg('out') + '<span>Sign out</span></button>';
    } else {
      h += '<a class="hs-item" href="' + (auth.configured ? 'login.html' : 'portfolio.html') + '" data-page="login.html">' + svg('key') + '<span>Member sign in</span></a>';
      // unlocked with the old shared password: offer to lock this browser again
      if (isOpen) h += '<button type="button" class="hs-item" id="hsOut">' + svg('out') + '<span>' + (auth.configured ? 'Lock this browser' : 'Sign out') + '</span></button>';
    }
    foot.innerHTML = h;
    var out = document.getElementById('hsOut');
    if (out) out.addEventListener('click', function () {
      if (auth.signedIn && window.HSAuth && window.HSAuth.signOut) { window.HSAuth.signOut(); return; }
      try { localStorage.removeItem(UNLOCK_KEY); } catch (e) {}
      location.reload();
    });
    Array.prototype.forEach.call(foot.querySelectorAll('a[data-page]'), function (a) {
      var on = a.getAttribute('data-page') === page;
      a.classList.toggle('on', on);
    });
  }
  function drawMembers() {
    var isOpen = unlocked();
    var foot = document.getElementById('hsFoot');
    var box = document.getElementById('hsHoldings');
    var count = document.getElementById('hsCount');
    drawFoot(foot, isOpen);
    if (isOpen) {
      if (holdings && holdings.length && auth.signedIn) {
        box.innerHTML = holdings.map(function (s) {
          return '<a href="stock.html#' + esc(s.t) + '" data-stock="' + esc(s.t) + '" title="' + esc(s.name || s.t) + '"><b>' + esc(s.t) + '</b>' + esc(s.name || '') + '</a>';
        }).join('');
        count.textContent = holdings.length;
        count.hidden = false;
      } else {
        box.innerHTML = '';
        count.hidden = true;
      }
    } else {
      box.innerHTML = '<p>Holdings are listed here for members.</p>';
      count.hidden = true;
    }
    current = null;
    spy();
  }
  function loadHoldings() {
    // the list comes from the database (members.js), for a signed-in member
    if (holdings || !window.HSData || !auth.signedIn) return;
    window.HSData.holdings().then(function (list) {
      if (list && list.length) { holdings = list; drawMembers(); }
    }).catch(function () {});
  }
  function check() {
    var now = unlocked();
    if (now === wasUnlocked) return;
    wasUnlocked = now;
    drawMembers();
    if (now) loadHoldings();
  }
  check();
  // the pages unlock without reloading, so look again every so often and when the tab comes back
  setInterval(check, 1500);
  window.addEventListener('storage', check);
  window.addEventListener('focus', check);
  // auth.js reports who is signed in
  document.addEventListener('hs-auth', function (e) {
    var d = e.detail || {};
    auth = { configured: !!d.configured, signedIn: !!d.signedIn, account: d.account || null };
    if (auth.configured) {
      // the Sign up item opens the real sign-up page once sign-in is switched on
      var su = side.querySelector('a[data-sec="signup"]');
      if (su) { su.setAttribute('href', 'signup.html'); su.removeAttribute('data-sec'); su.setAttribute('data-page', 'signup.html'); }
    }
    if (!auth.signedIn) holdings = null;
    wasUnlocked = unlocked();
    drawMembers();
    if (wasUnlocked) loadHoldings();
  });
})();
