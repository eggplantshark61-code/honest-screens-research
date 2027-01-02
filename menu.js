/* Honest Screens side menu.
   Builds the menu on the left (a slide-in drawer on phones) on every page that loads this file,
   and hides the old top bar. If this file is missing, the pages fall back to the top bar.

   The Portfolio group lists the newest positions (not the whole portfolio, which is on the Overview page) and links
   each to its summary page. The list comes from the database, for a signed-in member.

   On a wide screen the menu starts folded down to a strip of icons, and stays as the visitor last left it once they
   have opened or folded it. Folded, pointing at an icon opens a small panel to its right with that item's name and,
   for a group, its links. The panel goes when the pointer leaves it.

   Home is a single link. The sections of the home page are listed only in its panel, when the menu is folded. */
/* Professional mode.
   A switch (in the search bar across the top, in the menu on a phone, and on the My account page) that gives the whole
   site its professional look: the dark "Solar" theme with gold accents (pro-theme.css). The choice is kept in this
   browser only. This file, which every page loads first, puts the "hs-pro" class on the page before anything is drawn
   and loads the theme. New tools for this mode are added one at a time; each reads window.HSPro.on.
   Who may use it: for now every member with an active plan, and the admin. (Later it can be tied to a plan: change
   allowed() below, and have the database check the plan before it hands over anything only that plan should see.) */
(function () {
  'use strict';
  var KEY = 'hs.pro', on = false, root = document.documentElement;
  try { on = window.localStorage.getItem(KEY) === '1'; } catch (e) { /* no storage: the mode stays off */ }
  if (on) root.classList.add('hs-pro');
  window.HSPro = {
    on: on,
    allowed: function (a) { return !!(a && (a.is_active || a.role === 'admin')); },
    set: function (v) {
      try { if (v) window.localStorage.setItem(KEY, '1'); else window.localStorage.removeItem(KEY); } catch (e) { return false; }
      this.on = !!v; root.classList.toggle('hs-pro', !!v); return true;
    },
    // switch it and draw the page again, so charts and lists pick up the new colours
    flip: function () { if (!this.set(!this.on)) return false; try { window.location.reload(); } catch (e) { /* stays as it is until the next page */ } return true; }
  };
  var st = document.createElement('style');
  st.textContent =
    // the switch itself (it sits in the search bar on a wide screen and in the menu on a narrow one)
    '.hs-protog{display:inline-flex;align-items:center;gap:10px;font:700 .82rem/1 inherit;font-family:inherit;color:var(--text,#212531);background:var(--card,#fff);border:1px solid var(--line,#d5deee);border-radius:8px;padding:8px 10px 8px 13px;cursor:pointer;white-space:nowrap}' +
    '.hs-protog i{display:block;width:34px;height:18px;border-radius:999px;background:var(--track,#e6ebf4);position:relative;flex:none;transition:background .15s}' +
    '.hs-protog i::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.35);transition:transform .15s}' +
    '.hs-protog[aria-checked="true"]{background:#3b3522;border-color:#6a5c30;color:#f1cb58}.hs-protog[aria-checked="true"] i{background:#f1cb58}.hs-protog[aria-checked="true"] i::after{transform:translateX(16px);background:#0d0e0f}' +
    '.hs-protog:focus-visible{outline:2px solid #f1cb58;outline-offset:2px}.hs-protog[hidden]{display:none}' +
    '.hs-search>.hs-protog{position:absolute;top:12px;right:24px}.hs-search:has(>.hero-join:not([hidden]))>.hs-protog{right:124px}' +
    '.hs-side>.hs-protog{display:none;margin:0 6px 12px;justify-content:space-between}' +
    '@media(max-width:1179px){.hs-search>.hs-protog{display:none}.hs-side>.hs-protog:not([hidden]){display:flex}}' +
    '@media(prefers-reduced-motion:reduce){.hs-protog i,.hs-protog i::after{transition:none}}' +
    // the first coat of the theme, so a page never flashes white while pro-theme.css is on its way
    'html.hs-pro{--bg:#0d0e0f;--bg2:#141512;--card:#1b1b18;--line:#33352f;--text:#f4f6fd;--muted:#b6bcbc;--meta:#9ea3a0;--cyan:#f1cb58;--blue:#f1cb58;--blue2:#f1cb58;--violet:#e3bd4c;--lime:#52d8ab;--gold:#f1cb58;--red:#ff8175;--green:#52d8ab;--navy:#f4f6fd;--soft:#242422;--pill:#2a2a26;--tint:#3b3522;--track:#33352f;--grid:#2a2b27;--grad:linear-gradient(120deg,#f1cb58 0%,#e2b43c 100%);color-scheme:dark;background:#0d0e0f}' +
    'html.hs-pro body{background:#0d0e0f;color:#f4f6fd}';
  document.head.appendChild(st);
  if (on) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'pro-theme.css'; document.head.appendChild(l); }
})();
/* Where a visitor came from.
   A link such as honestscreens.com/screens.html?from=youtube names its source; without one, the site the visitor
   arrived from is used (google, reddit, youtube and so on), or "direct". The first source a browser arrives with is
   remembered on that browser and saved with the account if the visitor later signs up (signup.html reads
   window.HSSource). Each visit by someone who is not signed in also adds one to a plain daily count per source and
   landing page (the log_visit function, step 31). Nothing about the visitor is sent: only the source and the page. */
(function () {
  'use strict';
  try {
    var KEY = 'hs.src', SEEN = 'hs.src.seen';
    var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (page.indexOf('.') < 0) page = 'index.html';
    var clean = function (v) { return String(v || '').toLowerCase().replace(/[^a-z0-9._-]/g, '').replace(/^[._-]+/, '').slice(0, 24); };
    var m = /[?&](?:from|utm_source)=([^&#]*)/i.exec(location.search), tag = '';
    if (m) { try { tag = clean(decodeURIComponent(m[1])); } catch (e) { tag = clean(m[1]); } }
    var host = '';
    try { if (document.referrer) { host = new URL(document.referrer).hostname.toLowerCase().replace(/^www\./, ''); if (host === location.hostname.toLowerCase().replace(/^www\./, '')) host = ''; } } catch (e) { host = ''; }
    var KNOWN = [[/(^|\.)google\.[a-z.]+$/, 'google'], [/(^|\.)bing\.com$/, 'bing'], [/(^|\.)duckduckgo\.com$/, 'duckduckgo'], [/(^|\.)yahoo\.com$/, 'yahoo'],
      [/(^|\.)youtube\.com$|^youtu\.be$/, 'youtube'], [/(^|\.)reddit\.com$/, 'reddit'], [/^t\.co$|(^|\.)x\.com$|(^|\.)twitter\.com$/, 'x'], [/(^|\.)stocktwits\.com$/, 'stocktwits'],
      [/(^|\.)discord(app)?\.com$|^discord\.gg$/, 'discord'], [/(^|\.)facebook\.com$|^fb\.com$/, 'facebook'], [/(^|\.)instagram\.com$/, 'instagram'], [/(^|\.)linkedin\.com$|^lnkd\.in$/, 'linkedin'],
      [/(^|\.)tiktok\.com$/, 'tiktok'], [/(^|\.)substack\.com$/, 'substack'], [/(^|\.)medium\.com$/, 'medium'], [/(^|\.)seekingalpha\.com$/, 'seekingalpha']];
    var fromHost = '';
    if (host) { for (var i = 0; i < KNOWN.length; i++) if (KNOWN[i][0].test(host)) { fromHost = KNOWN[i][1]; break; } if (!fromHost) fromHost = clean(host); }
    var source = tag || fromHost || 'direct';
    var first = null;
    try { first = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { first = null; }
    // the first source wins; a browser first seen as "direct" takes a named source if one turns up later
    if (!first || typeof first !== 'object' || !first.s || (first.s === 'direct' && source !== 'direct')) {
      first = { s: source, r: host.slice(0, 60), p: page.slice(0, 44), d: new Date().toISOString().slice(0, 10) };
      try { localStorage.setItem(KEY, JSON.stringify(first)); } catch (e) {}
    }
    window.HSSource = { first: first, now: source, page: page };
    var member = false, seen = false;
    try { for (var k = 0; k < localStorage.length; k++) { var name = localStorage.key(k) || ''; if (/^sb-.*-auth-token/.test(name)) { member = true; break; } } } catch (e) {}
    try { seen = sessionStorage.getItem(SEEN) === '1'; } catch (e) {}
    if (!member && !seen && /^[a-z0-9][a-z0-9-]{0,39}\.html$/.test(page)) {
      try { sessionStorage.setItem(SEEN, '1'); } catch (e) {}
      var send = function () {
        var cfg = window.HS_AUTH;
        if (!cfg || !cfg.url || !cfg.key || typeof fetch !== 'function') return;
        try { fetch(String(cfg.url).replace(/\/$/, '') + '/rest/v1/rpc/log_visit', { method: 'POST', keepalive: true, headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_source: source, p_page: page }) }).catch(function () {}); } catch (e) {}
      };
      if (document.readyState === 'complete') send(); else window.addEventListener('load', send);
    }
  } catch (e) {}
})();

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
    pulse: '<path d="M3 13h4l2.5-7 4 13 2.5-6H21"/>',
    wallet: '<path d="M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Z"/><path d="M4 7V6a2 2 0 0 1 2-2h10"/><path d="M16 13.5h.01"/>',
    user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5"/>',
    plus: '<circle cx="12" cy="12" r="8.5"/><path d="M12 8.5v7M8.5 12h7"/>',
    out: '<path d="M10 4.5H6.5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1H10"/><path d="M14.5 8.5 18 12l-3.5 3.5M18 12H9.5"/>',
    key: '<circle cx="8.5" cy="12" r="3.5"/><path d="M12 12h8M17 12v3M20 12v2"/>',
    shield: '<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.3 7 9 4.1-1.7 7-4.7 7-9V6l-7-2.5Z"/><path d="m9 12 2.2 2.2L15 10.5"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    fold: '<path d="m14 6-6 6 6 6"/><path d="M19 5v14"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    mark: '<path d="M4 6h16M7 12h10M10 18h4"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
    star: '<path d="m12 4 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8L12 4Z"/>',
    pie: '<path d="M11 4.6a8 8 0 1 0 8.4 8.4H11V4.6Z"/><path d="M14.5 3.6a7.4 7.4 0 0 1 5.9 5.9h-5.9V3.6Z"/>'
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
    { label: 'Home', icon: 'home', key: 'home', flyOnly: true, sub: [
      { label: 'Overview', href: onHome ? '#top' : 'index.html', id: 'top' },
      // in the order the sections come down the home page
      { label: 'See it in use', id: 'features' },
      { label: 'About me', id: 'about' },
      { label: 'Trusted by', id: 'trusted-by' },
      { label: 'Contact', id: 'contact' },
      { label: 'Method', href: 'method.html', page: 'method.html' },
      { label: 'Learn', id: 'learn' },
      { label: 'Community', id: 'community' },
      { label: 'Questions', id: 'faq' }
    ] },
    { label: 'Dashboard', icon: 'bars', href: 'dashboard.html', page: 'dashboard.html' },
    { label: 'Portfolio', icon: 'layers', key: 'portfolio', sub: [
      { label: 'Overview', href: 'portfolio.html', page: 'portfolio.html' },
      { label: 'Model dashboard', href: 'model.html', page: 'model.html' }
    ] },
    { label: 'My portfolio', icon: 'wallet', href: 'paper.html', page: 'paper.html' },
    { label: 'Watchlist', icon: 'star', href: 'watchlist.html', page: 'watchlist.html' },
    { label: 'Markets', icon: 'pulse', href: 'markets.html', page: 'markets.html' },
    { label: 'Research', icon: 'doc', key: 'research', sub: [
      { label: 'Reports', href: 'research.html', page: 'research.html' },
      { label: 'Updates', href: 'updates.html', page: 'updates.html' },
      { label: 'Recent', href: 'recent.html', page: 'recent.html' },
        { label: 'Compare stocks', href: 'compare.html', page: 'compare.html' }
    ].concat(window.HSPro && window.HSPro.on ? [{ label: 'Financial forensics', href: 'forensics.html', page: 'forensics.html' }, { label: 'Market DNA', href: 'dna.html', page: 'dna.html' }] : []) },
    // every screen in one place: the members' Screener, the Top ranked list and the two Neural lists first, then the free screens under their own "Free" mark
    { label: 'Screener', icon: 'search', key: 'screener', sub: [
      { label: 'Screener', href: 'screener.html', page: 'screener.html' },
      { label: 'Top ranked stocks', href: 'top.html', page: 'top.html' },
      { label: 'Neural 1.0', href: 'neural.html', page: 'neural.html' },
      { label: 'Neural 2.0 Beta', href: 'neural2.html', page: 'neural2.html' },
      { free: true },
      { label: 'All free screens', href: 'screens.html', page: 'screens.html' },
      { label: 'High Piotroski', href: 'screen-piotroski.html', page: 'screen-piotroski.html' },
      { label: 'Free cash flow cows', href: 'screen-free-cash-flow.html', page: 'screen-free-cash-flow.html' },
      { label: 'Graham net-nets', href: 'screen-graham-net-nets.html', page: 'screen-graham-net-nets.html' },
      { label: 'Graham deep value', href: 'screen-graham-deep-value.html', page: 'screen-graham-deep-value.html' },
      { label: 'Walter Schloss', href: 'screen-walter-schloss.html', page: 'screen-walter-schloss.html' },
      { label: 'Kirkpatrick bargain', href: 'screen-kirkpatrick.html', page: 'screen-kirkpatrick.html' }
    ] },
    { label: 'Stats', icon: 'pie', href: home('stats-section'), id: 'stats-section' },
    { label: 'Sign up', icon: 'plus', href: home('signup'), id: 'signup' }
  ];

  var openGroups = {};
  if (page === 'portfolio.html' || page === 'stock.html' || page === 'model.html') openGroups.portfolio = true;
  if (page === 'updates.html' || page === 'research.html' || page === 'report.html' || page === 'recent.html') openGroups.research = true;
  if (page === 'top.html' || page === 'screener.html' || page === 'neural.html' || page === 'neural2.html' || page === 'screens.html' || page.indexOf('screen-') === 0) openGroups.screener = true;
  // sections of the home page that have no menu link of their own, and the group they belong to
  var SECTION_GROUP = { updates: 'research', method: 'home' };

  // the mark that sits above the free screens inside the Screener group: a small tag and the word "Free"
  var FREE_MARK = '<p class="hs-new" style="display:flex;align-items:center;gap:8px;margin-top:6px;color:var(--meta,var(--muted))">' +
    '<span style="display:inline-flex;align-items:center;gap:5px;padding:2px 9px 2px 7px;border-radius:999px;background:#e4f5ee;color:#0b7a55;letter-spacing:.5px">' +
    '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12.5V4.5h8l9 9-8 8-9-9Z"/><circle cx="8" cy="9" r="1.3"/></svg>Free</span>screens</p>';
  // the Honest Screens mark (the site's own logo: a slanted H in three pieces), drawn in the page so it stays sharp at any size
  var MARK = '<svg class="hs-h" viewBox="0 0 247 307" aria-hidden="true"><path d="M81 0 0 49v133l81-42zM246 0l-81 49v50l81-41zM245 80 0 203v103l81-51v-53l84-40v143l80-50z"/></svg>';
  // the home link shows the logo picture itself (the mark, the name and its pale wave lines: hs-logo.png). Should the
  // picture be missing, the drawn mark and the name in text show in its place.
  var LOGO = '<img class="hs-logo-img" src="' + (window.HSPro && window.HSPro.on ? 'hs-logo-pro.png' : 'hs-logo.png') + '" alt="Honest Screens" width="194" height="47" onerror="this.parentNode.classList.add(\'hs-noimg\');this.parentNode.removeChild(this)"><span class="hs-mark hs-logo-fb">' + MARK + '</span><span class="hs-logo-fb">Honest Screens</span>';
  function build() {
    var h = '<a class="hs-logo" href="dashboard.html" title="Dashboard">' + LOGO + '</a>';
    // on a wide screen the menu can be folded down to a strip of icons
    h += '<button type="button" class="hs-fold" id="hsFold" aria-controls="hsSide" aria-expanded="true" aria-label="Collapse the menu" title="Collapse the menu">' + svg('fold') + '</button>';
    h += '<div class="hs-list" role="navigation" aria-label="Main menu">';
    MENU.forEach(function (m) {
      if (m.sub && m.flyOnly) {
        // one link in the menu; its sections are kept out of sight and shown only in the folded menu's panel
        h += '<a class="hs-item" href="' + (onHome ? '#top' : 'index.html') + '" data-fly="' + m.key + '">' + svg(m.icon) + '<span>' + m.label + '</span></a>';
        h += '<div class="hs-sub hs-flyonly" id="hsSub-' + m.key + '" hidden>';
        m.sub.forEach(function (s) {
          var href = s.href || home(s.id);
          h += '<a href="' + href + '"' + (s.id ? ' data-sec="' + s.id + '"' : '') + (s.page ? ' data-page="' + s.page + '"' : '') + '>' + s.label + '</a>';
        });
        h += '</div>';
      } else if (m.sub) {
        h += '<button type="button" class="hs-item" data-group="' + m.key + '" aria-expanded="' + (openGroups[m.key] ? 'true' : 'false') + '" aria-controls="hsSub-' + m.key + '">' +
          svg(m.icon) + '<span>' + m.label + '</span>' +
          (m.key === 'portfolio' ? '<span class="hs-badge" id="hsCount" hidden></span>' : '') + svg('chev', 'hs-chev') + '</button>';
        h += '<div class="hs-sub' + (openGroups[m.key] ? ' open' : '') + '" id="hsSub-' + m.key + '">';
        m.sub.forEach(function (s) {
          if (s.free) { h += FREE_MARK; return; }
          var href = s.href || home(s.id);
          h += '<a href="' + href + '"' + (s.id ? ' data-sec="' + s.id + '"' : '') + (s.page ? ' data-page="' + s.page + '"' : '') + '>' + s.label + '</a>';
        });
        if (m.key === 'portfolio') h += '<div id="hsHoldings"></div>';
        h += '</div>';
      } else {
        h += '<a class="hs-item" href="' + m.href + '"' + (m.id ? ' data-sec="' + m.id + '"' : '') + (m.page ? ' data-page="' + m.page + '"' : '') + '>' + svg(m.icon) + '<span>' + m.label + '</span></a>';
      }
    });
    h += '</div><div class="hs-foot" id="hsFoot"></div>';
    return h;
  }

  var side = document.createElement('aside');
  side.className = 'hs-side';
  // the menu's headings (Home, Dashboard, Portfolio, Research, Screener and the rest) are set in bold black, icon and all, and so is the title of the small panel that opens beside an icon; the pages listed under them stay lighter, and a ticker in those lists takes the colour of the rest of its line
  (function () { var st = document.createElement('style'); st.textContent = '.hs-side .hs-item,.hs-side .hs-item.on{color:#000}.hs-side .hs-item>span:not(.hs-badge){font-weight:800;color:#000}.hs-side .hs-sub a b,.hs-side .hs-sub a.on b,html .hs-fly a b,html .hs-fly a.on b{color:inherit}html.hs-menu div.hs-top{justify-content:flex-start;gap:12px}.hs-top .hs-burger{flex:none}html .hs-fly .hs-fly-h{font-weight:800;color:#000}html .hs-mark{background:none;border-radius:0;width:26px;height:30px}html .hs-mark svg.hs-h{width:24px;height:30px;stroke:none;fill:#0c38ef}html .hs-top .hs-logo,html .hs-side .hs-logo{color:#071240}html .hs-logo .hs-logo-fb{display:none}html .hs-logo.hs-noimg .hs-logo-fb{display:flex}html .hs-logo.hs-noimg span.hs-logo-fb:not(.hs-mark){display:inline}html .hs-logo-img{display:block;height:47px;width:194px;max-width:none;flex:none;object-fit:cover;object-position:left center}html .hs-side .hs-logo{padding:0 0 12px 2px;gap:0}html .hs-top .hs-logo{gap:0}html .hs-top .hs-logo-img{height:44px;width:182px}html .hs-logo.hs-noimg{gap:11px}@media(min-width:1180px){html.hs-mini .hs-side .hs-logo:not(.hs-noimg){padding:0 0 10px;justify-content:flex-start}html.hs-mini .hs-side .hs-logo-img{width:39px;margin-left:4px}}@media(max-width:380px){html .hs-top .hs-logo-img{height:38px;width:157px}}'; document.head.appendChild(st); })();
  side.id = 'hsSide';
  side.innerHTML = build();

  var top = document.createElement('div');
  top.className = 'hs-top';
  // the menu button comes first, at the left of the bar, with the logo beside it
  top.innerHTML = '<button type="button" class="hs-burger" id="hsBurger" aria-label="Open the menu" aria-expanded="false" aria-controls="hsSide">' + svg('menu') + '</button>' +
    '<a class="hs-logo" href="dashboard.html" title="Dashboard">' + LOGO + '</a>';

  var scrim = document.createElement('div');
  scrim.className = 'hs-scrim';

  // The stock search: its own bar across the top of every page, shown to signed-in members.
  // Suggestions come from members.js (holdings first, then every US-listed company); a pick opens the stock's page.
  var bar = document.createElement('form');
  bar.className = 'hs-search'; bar.id = 'hsSearch'; bar.setAttribute('role', 'search'); bar.setAttribute('autocomplete', 'off'); bar.hidden = true;
  bar.innerHTML = '<div class="hs-sin"><label class="hs-vh" for="hsQ">Search any US-listed stock</label><div class="hs-sbox">' + svg('search') +
    '<input id="hsQ" type="search" placeholder="Search a stock, or queue several: AAPL, MSFT, NVDA" role="combobox" aria-autocomplete="list" aria-controls="hsRes" aria-expanded="false" maxlength="160" spellcheck="false">' +
    '<button type="submit">Search</button></div><div class="hs-sres" id="hsRes" role="listbox" hidden></div></div>' +
    '<div class="hs-rec hs-que" id="hsQue" hidden></div><div class="hs-rec" id="hsRec" hidden></div>';
  // the Professional switch: one at the right of this bar, one at the foot of the menu for narrow screens
  var proTog = function () { var b = document.createElement('button'); b.type = 'button'; b.className = 'hs-protog'; b.hidden = true; b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', window.HSPro && window.HSPro.on ? 'true' : 'false'); b.setAttribute('title', 'Switch the professional look on or off'); b.innerHTML = 'Professional<i aria-hidden="true"></i>'; b.addEventListener('click', function () { if (window.HSPro) window.HSPro.flip(); }); return b; };
  var proA = proTog(), proB = proTog(); bar.appendChild(proA); side.insertBefore(proB, side.firstChild ? side.firstChild.nextSibling : null);
  var css = document.createElement('style');
  css.textContent = '.hs-search{position:sticky;top:0;z-index:55;padding:10px 24px;background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-bottom:1px solid #e3e9f3}' +
    '.hs-sin{position:relative;max-width:640px}.hs-vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
    '.hs-sbox{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid var(--line,#d5deee);border-radius:12px;padding:4px 4px 4px 14px;transition:border-color .15s,box-shadow .15s}' +
    '.hs-sbox:focus-within{border-color:var(--blue,#1d4ed8);box-shadow:0 0 0 3px rgba(29,78,216,.16)}' +
    '.hs-sbox svg{width:18px;height:18px;flex:none;stroke:var(--muted,#4a5777);fill:none;stroke-width:2;stroke-linecap:round}' +
    '.hs-sbox input{flex:1;min-width:0;border:0;outline:0;background:none;color:var(--text,#212531);font:inherit;font-size:.96rem;padding:8px 0}.hs-sbox input::-webkit-search-cancel-button{display:none}' +
    '.hs-sbox button{flex:none;border:0;border-radius:9px;padding:8px 16px;font:inherit;font-size:.88rem;font-weight:700;color:#fff;background:var(--blue,#1d4ed8);cursor:pointer}.hs-sbox button:hover{filter:brightness(1.08)}' +
    '.hs-sres{position:absolute;left:0;right:0;top:100%;margin-top:6px;background:#fff;border:1px solid var(--line,#d5deee);border-radius:12px;box-shadow:0 18px 40px -18px rgba(23,42,110,.45);overflow:hidden}' +
    '.hs-sres a{display:grid;grid-template-columns:74px minmax(0,1fr) auto;gap:10px;align-items:baseline;padding:10px 16px;font-size:.92rem;color:var(--text,#212531);border-top:1px solid #e9eef6}.hs-sres a:first-child{border-top:0}' +
    '.hs-sres a span{color:var(--muted,#4a5777);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hs-sres a em{font-style:normal;font-size:.72rem;font-weight:700;color:#0f7f52;background:#e3f4ec;padding:2px 9px;border-radius:999px;white-space:nowrap}' +
    '.hs-sres a.on,.hs-sres a:hover{background:#eef3fe}.hs-sres p{padding:12px 16px;color:var(--muted,#4a5777);font-size:.88rem;margin:0}' +
    // the stocks looked up lately, as one row of tickers under the search box (it scrolls sideways rather than wrapping)
    '.hs-rec{display:flex;align-items:center;gap:6px;margin-top:8px;overflow-x:auto;white-space:nowrap;scrollbar-width:none;-ms-overflow-style:none}.hs-rec::-webkit-scrollbar{display:none}.hs-rec[hidden]{display:none}' +
    '.hs-rec span{flex:none;font-size:.72rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--muted,#4a5777);margin-right:2px}' +
    '.hs-rec a{flex:none;font-size:.8rem;font-weight:700;color:var(--blue,#1d4ed8);background:#eef3fe;border:1px solid #d9e4fb;border-radius:999px;padding:3px 11px;line-height:1.4}.hs-rec a:hover,.hs-rec a.on{background:var(--blue,#1d4ed8);border-color:var(--blue,#1d4ed8);color:#fff}' +
    '.hs-rec button{flex:none;border:0;background:none;font:inherit;font-size:.76rem;color:var(--muted,#4a5777);cursor:pointer;padding:3px 6px;margin-left:2px;text-decoration:underline}.hs-rec button:hover{color:var(--text,#212531)}' +
    '.hs-rec a.more{background:none;border-color:transparent;font-weight:600;text-decoration:underline;padding:3px 6px}.hs-rec a.more:hover{background:none;border-color:transparent;color:var(--text,#212531)}' +
    '.hs-que a{color:#7a4a00;background:#fff4dc;border-color:#f2deb0}.hs-que a:hover{background:#b06f00;border-color:#b06f00;color:#fff}' +
    '.hs-que button.next{text-decoration:none;font-weight:700;color:#fff;background:var(--blue,#1d4ed8);border-radius:999px;padding:3px 12px;margin-left:4px}.hs-que button.next:hover{color:#fff;filter:brightness(1.08)}' +
    'html.hs-find section[id],html.hs-find [id^="report-"]{scroll-margin-top:70px}html.hs-find.hs-has-rec section[id],html.hs-find.hs-has-rec [id^="report-"]{scroll-margin-top:104px}' +
    '@media(max-width:1179px){.hs-search{top:58px;padding:8px 14px}.hs-sin{max-width:none}html.hs-find section[id],html.hs-find [id^="report-"]{scroll-margin-top:126px}html.hs-find.hs-has-rec section[id],html.hs-find.hs-has-rec [id^="report-"]{scroll-margin-top:160px}}' +
    '@media(max-width:560px){.hs-sbox button{padding:8px 12px}.hs-sres a{grid-template-columns:62px minmax(0,1fr)}.hs-sres a em{grid-column:2;justify-self:start}}';
  document.head.appendChild(css);

  var root = document.documentElement;
  var body = document.body;
  body.insertBefore(scrim, body.firstChild);
  body.insertBefore(side, body.firstChild);
  body.insertBefore(bar, body.firstChild);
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

  // ---- folding the menu to a strip of icons (wide screens only; the choice is remembered in this browser) ----
  var MINI_KEY = 'hs.menu.mini', fold = document.getElementById('hsFold');
  function wide() { return !window.matchMedia || window.matchMedia('(min-width:1180px)').matches; }
  // with only icons on show, each one says what it is when pointed at
  function nameIcons() {
    var mini = root.classList.contains('hs-mini');
    Array.prototype.forEach.call(side.querySelectorAll('.hs-item'), function (el) {
      var label = el.querySelector('span:not(.hs-badge)');
      el.removeAttribute('title');
      if (mini && label) el.setAttribute('aria-label', label.textContent); else el.removeAttribute('aria-label');
    });
  }
  function setMini(mini, keep) {
    root.classList.toggle('hs-mini', mini);
    fold.setAttribute('aria-expanded', mini ? 'false' : 'true');
    fold.setAttribute('aria-label', mini ? 'Expand the menu' : 'Collapse the menu');
    fold.setAttribute('title', mini ? 'Expand the menu' : 'Collapse the menu');
    nameIcons(); if (typeof flyHide === 'function') flyHide();
    if (keep !== false) { try { localStorage.setItem(MINI_KEY, mini ? '1' : '0'); } catch (e) {} }
    // charts and tables measure the page's width, so let them measure again once the menu has moved
    setTimeout(function () { try { window.dispatchEvent(new Event('resize')); } catch (e) {} }, 220);
  }
  // folded to begin with; open only if the visitor opened it ('0' is kept when they do)
  { var openBefore = false; try { openBefore = localStorage.getItem(MINI_KEY) === '0'; } catch (e) {} if (!openBefore) setMini(true, false); }
  fold.addEventListener('click', function () { setMini(!root.classList.contains('hs-mini')); });

  // ---- folded menu: pointing at an icon opens a panel to its right with its name and, for a group, its links.
  // It stays while the pointer is on the icon or on the panel, and goes as soon as the pointer leaves the panel.
  var fly = document.createElement('div'); fly.className = 'hs-fly'; fly.id = 'hsFly'; fly.hidden = true; document.body.appendChild(fly);
  var flyFor = null, flyTimer = null;
  { var fcss = document.createElement('style');
    fcss.textContent = '.hs-fly{position:fixed;z-index:80;min-width:196px;max-width:290px;max-height:calc(100vh - 16px);overflow:auto;background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;' +
      'box-shadow:0 16px 36px -16px rgba(23,42,110,.4);padding:8px}.hs-fly[hidden]{display:none}.hs-fly-h{font-size:.72rem;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:var(--meta,var(--muted));padding:6px 10px}' +
      '.hs-fly a{display:block;padding:8px 10px;border-radius:7px;font-size:.88rem;font-weight:600;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-decoration:none}' +
      '.hs-fly a:hover,.hs-fly a:focus-visible{background:var(--soft);color:var(--text)}.hs-fly a.on{color:var(--blue)}.hs-fly a b{color:var(--text);margin-right:6px}.hs-fly a.on b{color:var(--blue)}' +
      '.hs-fly p{padding:6px 10px;font-size:.8rem;color:var(--meta,var(--muted));line-height:1.45}.hs-fly .hs-new,.hs-sub .hs-new{font-size:.7rem;font-weight:700;letter-spacing:.8px;text-transform:uppercase;padding:8px 12px 2px}' +
      '.hs-fly .hs-new{padding:8px 10px 2px}html.hs-mini .hs-item.fly{background:var(--soft);color:var(--text)}.hs-sub.hs-flyonly{display:none!important}';
    document.head.appendChild(fcss); }
  function flyHide() { if (!fly) return; clearTimeout(flyTimer); if (flyFor) flyFor.classList.remove('fly'); flyFor = null; if (!fly.hidden) { fly.hidden = true; fly.innerHTML = ''; } }
  function flyShow(el) {
    clearTimeout(flyTimer);
    if (!root.classList.contains('hs-mini') || !wide()) { flyHide(); return; }
    if (flyFor === el) return;
    if (flyFor) flyFor.classList.remove('fly');
    var label = el.querySelector('span:not(.hs-badge)'), name = label ? label.textContent : (el.getAttribute('aria-label') || ''), group = el.getAttribute('data-group') || el.getAttribute('data-fly'), h = '';
    if (group) { var sub = document.getElementById('hsSub-' + group); h = '<p class="hs-fly-h">' + esc(name) + '</p>' + (sub ? sub.innerHTML.replace(/ id="[^"]*"/g, '') : ''); }   // the group's own links, as they stand
    else if (el.tagName === 'A' && el.getAttribute('href')) h = '<a href="' + esc(el.getAttribute('href')) + '"' + (el.classList.contains('on') ? ' class="on"' : '') + '>' + esc(name) + '</a>';
    else h = '<p class="hs-fly-h">' + esc(name) + '</p>';
    if (!name) { flyHide(); return; }
    flyFor = el; el.classList.add('fly'); fly.innerHTML = h; fly.hidden = false;
    var r = el.getBoundingClientRect(), sr = side.getBoundingClientRect(), vh = window.innerHeight || document.documentElement.clientHeight;
    fly.style.left = Math.round(sr.right - 2) + 'px';   // touching the strip, so the pointer can cross without leaving both
    fly.style.top = Math.max(8, Math.min(Math.round(r.top - 8), vh - fly.offsetHeight - 8)) + 'px';
  }
  var inside = function (node, box) { return !!(node && box && (node === box || box.contains(node))); };
  side.addEventListener('mouseover', function (e) { var it = e.target.closest ? e.target.closest('.hs-item') : null; if (it && side.contains(it)) flyShow(it); });
  // leaving the strip for anywhere but the panel closes it (after a moment, in case the pointer is on its way there)
  side.addEventListener('mouseleave', function (e) { if (fly.hidden || inside(e.relatedTarget, fly)) return; clearTimeout(flyTimer); flyTimer = setTimeout(flyHide, 160); });
  fly.addEventListener('mouseenter', function () { clearTimeout(flyTimer); });
  // leaving the panel closes it, unless the pointer went back to the icon it belongs to
  fly.addEventListener('mouseleave', function (e) { if (inside(e.relatedTarget, flyFor)) return; flyHide(); });
  fly.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a')) setTimeout(flyHide, 0); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') flyHide(); });
  window.addEventListener('resize', flyHide); window.addEventListener('scroll', function () { if (!fly.hidden && flyFor) { var r = flyFor.getBoundingClientRect(); if (r.bottom < 0 || r.top > window.innerHeight) flyHide(); } }, { passive: true });

  // ---- groups ----
  side.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('button[data-group]') : null;
    if (btn) {
      // folded: a group's icon opens the menu again with that group showing
      if (root.classList.contains('hs-mini') && wide()) {
        setMini(false);
        btn.setAttribute('aria-expanded', 'true');
        document.getElementById('hsSub-' + btn.getAttribute('data-group')).classList.add('open');
        return;
      }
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
      else if (a.hasAttribute('data-page')) on = a.getAttribute('data-page') === page;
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
    Array.prototype.forEach.call(side.querySelectorAll('a[data-fly]'), function (a) {
      var on = !!groupsOn[a.getAttribute('data-fly')] || (onHome && a.getAttribute('data-fly') === 'home');
      a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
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

  // ---- the stock search bar ----
  (function () {
    var inp = document.getElementById('hsQ'), box = document.getElementById('hsRes'), items = [], itemsFor = null, at = -1, timer = null, seq = 0;
    var TK = /^[A-Z][A-Z.\-]{0,7}$/;
    function close() { box.hidden = true; inp.setAttribute('aria-expanded', 'false'); at = -1; }
    function go(t) {
      close(); inp.value = ''; inp.blur(); queTake(t);
      // (a stock page opened from the Top ranked list carries "?from=top"; a new search starts a plain stock page)
      if (page !== 'stock.html' || location.search) { location.href = 'stock.html#' + encodeURIComponent(t); return; }
      // already on the stock page: change the stock in place (asking again for the same one reloads it)
      if (location.hash.replace('#', '').toUpperCase() === t) { try { window.dispatchEvent(new Event('hashchange')); } catch (e) { location.reload(); } } else location.hash = t;
    }
    function mark() { Array.prototype.forEach.call(box.querySelectorAll('a'), function (a, i) { a.classList.toggle('on', i === at); a.setAttribute('aria-selected', i === at ? 'true' : 'false'); }); }
    function show(html) { box.innerHTML = html; box.hidden = false; inp.setAttribute('aria-expanded', 'true'); }
    function draw(list, q) {
      items = list; itemsFor = q; at = -1;
      show(list.length ? list.map(function (x) { return '<a role="option" href="stock.html#' + esc(x.t) + '" data-t="' + esc(x.t) + '"><b>' + esc(x.t) + '</b><span>' + esc(tidy(x.name)) + '</span>' + (x.held ? '<em>In the portfolio</em>' : '') + '</a>'; }).join('')
        : '<p>No company found. Check the spelling, or type the ticker.</p>');
    }
    function find(then) {
      var q = inp.value.trim(), mine = ++seq; if (!q) { close(); return; }
      if (/[,;]/.test(q)) { var many = listOf(q); items = []; itemsFor = null; at = -1;
        show(many.length ? '<p>Press Search to open <b>' + esc(many[0]) + '</b>' + (many.length > 1 ? ' and queue ' + many.slice(1).map(esc).join(', ') : '') + '.</p>' : '<p>Type tickers with commas between them, for example AAPL, MSFT, NVDA.</p>'); return; }
      if (!window.HSData || !window.HSData.search) { show('<p>Type a ticker and press Search.</p>'); return; }
      window.HSData.search(q).then(function (list) {
        if (mine !== seq) return;
        if (then && list.length) { go(list[0].t); return; }
        if (document.activeElement === inp || then) draw(list, q.toUpperCase());
      }, function (e) {
        if (mine !== seq) return; items = []; itemsFor = null;
        show('<p>' + (e && e.message === 'signin' ? 'Sign in as a member to search.' : e && e.code === 'off' ? 'Suggestions are not switched on yet. Type a ticker and press Search.' : 'Suggestions could not be loaded. Type a ticker and press Search.') + '</p>');
      });
    }
    inp.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(find, 220); });
    inp.addEventListener('focus', function () { if (inp.value.trim()) find(); });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { close(); return; }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && items.length && !box.hidden) { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; mark(); }
    });
    // ---- a queue of tickers to look at one after another. Typed into the search box with commas between them
    // ("AAPL, MSFT, NVDA"): the first opens, the rest wait here. It lasts for this browser tab.
    var QUE_KEY = 'hs.queue', QUE_MAX = 20, que = document.getElementById('hsQue');
    function listOf(text) {
      var seen = {}, out = [];
      String(text || '').toUpperCase().split(/[,;\s]+/).forEach(function (x) { x = x.replace(/^\$/, ''); if (TK.test(x) && x.length <= 6 && !seen[x]) { seen[x] = 1; out.push(x); } });
      return out.slice(0, QUE_MAX);
    }
    function queList() { try { var a = JSON.parse(sessionStorage.getItem(QUE_KEY) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return TK.test(x); }).slice(0, QUE_MAX) : []; } catch (e) { return []; } }
    function queSave(list) { try { if (list.length) sessionStorage.setItem(QUE_KEY, JSON.stringify(list.slice(0, QUE_MAX))); else sessionStorage.removeItem(QUE_KEY); } catch (e) {} drawQueue(); }
    function queTake(t) { var list = queList(), left = list.filter(function (x) { return x !== t; }); if (left.length !== list.length) queSave(left); }
    function drawQueue() {
      var list = bar.hidden ? [] : queList();
      que.innerHTML = list.length ? '<span>Up next</span>' + list.map(function (t) { return '<a href="stock.html#' + esc(t) + '" data-t="' + esc(t) + '">' + esc(t) + '</a>'; }).join('') +
        '<button type="button" class="next" data-do="next" title="Open ' + esc(list[0]) + '">Next &rarr;</button><button type="button" data-do="clear" title="Empty the queue">Clear</button>' : '';
      que.hidden = !list.length; rows();
    }
    function rows() { root.classList.toggle('hs-has-rec', !que.hidden || !rec.hidden); }
    que.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[data-t]') : null;
      if (a) { e.preventDefault(); go(a.getAttribute('data-t')); return; }
      var b = e.target.closest ? e.target.closest('button[data-do]') : null; if (!b) return;
      if (b.getAttribute('data-do') === 'clear') queSave([]); else { var list = queList(); if (list.length) go(list[0]); }
    });
    window.hsDrawQueue = drawQueue;
    // ---- recently looked-up stocks, kept by members.js in this browser (the newest few here; all of them on the Recent page)
    var rec = document.getElementById('hsRec'), REC_SHOWN = 8;
    function drawRecent() {
      var list = []; try { if (!bar.hidden && window.HSData && window.HSData.recent) list = window.HSData.recent.list(); } catch (e) { list = []; }
      var here = page === 'stock.html' ? location.hash.replace('#', '').toUpperCase() : '';
      // the stock on screen has been opened: it is no longer waiting in the queue
      if (here) queTake(here);
      rec.innerHTML = list.length ? '<span>Recent</span>' + list.slice(0, REC_SHOWN).map(function (x) { return '<a href="stock.html#' + esc(x.t) + '" data-t="' + esc(x.t) + '" title="' + esc(tidy(x.n || x.t)) + '"' + (x.t === here ? ' class="on" aria-current="page"' : '') + '>' + esc(x.t) + '</a>'; }).join('') +
        (page === 'recent.html' ? '' : '<a class="more" href="recent.html" title="See the charts of your recent stocks">' + (list.length > REC_SHOWN ? 'All ' + list.length : 'Charts') + '</a>') + '<button type="button" title="Forget these">Clear</button>' : '';
      rec.hidden = !list.length; rows(); drawQueue();
    }
    window.hsDrawRecent = drawRecent;
    window.addEventListener('hs:recent', drawRecent); window.addEventListener('hashchange', drawRecent);
    window.addEventListener('storage', function (e) { if (!e.key || e.key.indexOf('hs.recent.') === 0) drawRecent(); });
    rec.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[data-t]') : null;
      if (a) { e.preventDefault(); go(a.getAttribute('data-t')); return; }
      if (e.target.tagName === 'BUTTON') { try { window.HSData.recent.clear(); } catch (err) {} drawRecent(); }
    });
    box.addEventListener('mousedown', function (e) { e.preventDefault(); });
    box.addEventListener('click', function (e) { var a = e.target.closest ? e.target.closest('a[data-t]') : null; if (a) { e.preventDefault(); go(a.getAttribute('data-t')); } });
    document.addEventListener('click', function (e) { if (!bar.contains(e.target)) close(); });
    bar.addEventListener('submit', function (e) {
      e.preventDefault(); clearTimeout(timer);
      var q = inp.value.trim().toUpperCase(), hit = at >= 0 && items[at] ? items[at].t : null;
      // several tickers with commas between them: open the first, and queue the rest (ahead of anything already waiting)
      if (/[,;]/.test(q)) { var many = listOf(q); if (!many.length) { find(); return; }
        var rest = many.slice(1), waiting = queList().filter(function (x) { return many.indexOf(x) < 0; }); queSave(rest.concat(waiting)); go(many[0]); return; }
      // suggestions already shown for exactly this text: the matching ticker if there is one, else the first suggestion
      if (!hit && items.length && itemsFor === q) { var same = items.filter(function (x) { return x.t === q || x.t === q.replace(/\./g, '-'); })[0]; hit = same ? same.t : items[0].t; }
      // entered before any suggestions came back: a short ticker is opened as typed, anything else is searched first
      if (!hit && TK.test(q) && q.length <= 5) hit = q;
      if (hit) go(hit); else if (q) find(true);
    });
  })();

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
    nameIcons();
    if (isOpen) {
      if (holdings && holdings.length && auth.signedIn) {
        var fresh = newest(holdings);
        box.innerHTML = fresh.length ? '<p class="hs-new">New positions</p>' + fresh.map(function (s) {
          return '<a href="stock.html#' + esc(s.t) + '" data-stock="' + esc(s.t) + '" title="' + esc(s.name || s.t) + '"><b>' + esc(s.t) + '</b>' + esc(s.name || '') + '</a>';
        }).join('') : '';
        count.textContent = fresh.length; count.setAttribute('title', fresh.length + ' new position' + (fresh.length === 1 ? '' : 's') + '. The whole portfolio is on the Overview page.');
        count.hidden = !fresh.length;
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
  // The newest positions: those opened in the last NEW_DAYS days (three weeks). After that a position is no longer
  // listed as new; when none is that recent the menu shows no "New positions" list, only the Overview link.
  var NEW_DAYS = 21;
  function newest(list) {
    var dated = list.filter(function (s) { return /^\d{4}-\d{2}-\d{2}/.test(String(s.opened || '')); });
    if (!dated.length) return list;   // no opening dates to go by (an older members.js): the list as it was
    var cut = new Date(Date.now() - NEW_DAYS * 86400000).toISOString().slice(0, 10), last = dated.reduce(function (m, s) { return String(s.opened).slice(0, 10) > m ? String(s.opened).slice(0, 10) : m; }, '');
    var recent = dated.filter(function (s) { return String(s.opened).slice(0, 10) >= cut; });
    return recent.sort(function (a, b) { return String(a.opened) < String(b.opened) ? 1 : String(a.opened) > String(b.opened) ? -1 : 0; });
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
    // the search bar is for active members
    var member = auth.signedIn && !!(auth.account && auth.account.is_active);
    bar.hidden = !member; root.classList.toggle('hs-find', member);
    var proOk = !!(window.HSPro && (window.HSPro.allowed(auth.account) || window.HSPro.on)); proA.hidden = proB.hidden = !(auth.signedIn && proOk);
    if (window.hsDrawRecent) window.hsDrawRecent();
    wasUnlocked = unlocked();
    drawMembers();
    if (wasUnlocked) loadHoldings();
  });
})();

// ---- a "back to top" button, on every page: it appears once a long page has been scrolled well down ----
(function () {
  'use strict';
  if (document.getElementById('hsTop')) return;
  var btn = document.createElement('button');
  btn.type = 'button'; btn.id = 'hsTop'; btn.hidden = true; btn.setAttribute('aria-label', 'Back to the top of the page'); btn.title = 'Back to top';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg><span>Top</span>';
  var css = document.createElement('style');
  css.textContent = '#hsTop{position:fixed;right:22px;bottom:22px;z-index:60;display:inline-flex;align-items:center;gap:7px;padding:10px 16px 10px 13px;border:1px solid #d5deee;border-radius:999px;background:#fff;color:#172a6e;font:inherit;font-size:.86rem;font-weight:700;cursor:pointer;box-shadow:0 10px 28px -12px rgba(23,42,110,.55);opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s,background .15s,color .15s}' +
    '#hsTop.show{opacity:1;transform:none}#hsTop[hidden]{display:none}' +
    '#hsTop:hover,#hsTop:focus-visible{background:#1d4ed8;border-color:#1d4ed8;color:#fff;outline:0}#hsTop:focus-visible{box-shadow:0 0 0 3px rgba(29,78,216,.3)}' +
    '#hsTop svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}' +
    '#hsTop.up{bottom:76px}' +                                    // clear of a page\'s own tools in that corner (the report page)
    '@media(max-width:560px){#hsTop{right:14px;bottom:14px;padding:0;width:46px;height:46px;justify-content:center}#hsTop span{display:none}#hsTop svg{width:19px;height:19px}#hsTop.up{bottom:70px}}' +
    '@media(prefers-reduced-motion:reduce){#hsTop{transition:none}}@media print{#hsTop{display:none!important}}';
  document.head.appendChild(css);
  (document.body || document.documentElement).appendChild(btn);
  var shown = false, timer = null, ticking = false;
  function check() {
    ticking = false;
    var doc = document.documentElement, view = window.innerHeight || doc.clientHeight, tall = doc.scrollHeight > view * 2, far = window.scrollY > Math.max(600, view * 0.9);
    var want = tall && far;
    btn.classList.toggle('up', !!document.querySelector('.rp-tools'));
    if (want === shown) return; shown = want; clearTimeout(timer);
    if (want) { btn.hidden = false; requestAnimationFrame(function () { btn.classList.add('show'); }); }
    else { btn.classList.remove('show'); timer = setTimeout(function () { if (!shown) btn.hidden = true; }, 220); }
  }
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(check); } }
  window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll);
  btn.addEventListener('click', function () {
    var calm = false; try { calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    try { window.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
    // for keyboard and screen-reader users, land on the start of the page as well
    var h = document.querySelector('h1'); if (h) { try { if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1'); h.style.outline = 'none'; h.focus({ preventScroll: true }); } catch (e) {} }
  });
  check();
})();

/* Tables on the Top ranked, Screener and Portfolio pages.
   1. The heading row is pinned: it stays under the page's top bars while the rows scroll, so the reader always
      sees what each number is.
   2. On a narrow screen the pages' own styles turn each row into a stacked card. Here the table is kept whole
      instead and shrunk to the width of the screen (the design width below, scaled down), so every column shows
      at once; the reader pinches to zoom in. The styles for this are in theme.css. */
// ---- the list pages get "Sort by" and a pinned first row (table-tools.js), loaded here so every such page has it
(function () {
  if (typeof document === 'undefined') return;
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  // hover-card.js: for members, a chart with its reading and a few lines about the company when the pointer rests on a stock's name in a list
  if (/^(top|screener|neural|neural2|screens|screen-[a-z0-9-]+|paper|portfolio|model|watchlist)(\.html)?$/.test(page) && !document.querySelector('script[src^="hover-card.js"]')) { var hv = document.createElement('script'); hv.src = 'hover-card.js'; hv.defer = true; document.head.appendChild(hv); }
  if (!/^(top|screener|neural|neural2|screens|screen-[a-z0-9-]+)(\.html)?$/.test(page)) return;
  // live-rows.js: in market hours, the latest price for the rows on screen in the members' lists
  if (/^(top|screener|neural2)(\.html)?$/.test(page) && !document.querySelector('script[src^="live-rows.js"]')) { var l = document.createElement('script'); l.src = 'live-rows.js'; l.defer = true; document.head.appendChild(l); }
  if (document.querySelector('script[src^="table-tools.js"]')) return;
  var s = document.createElement('script'); s.src = 'table-tools.js'; s.defer = true; document.head.appendChild(s);
})();

(function () {
  if (typeof document === 'undefined' || window.HSFit) return;
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  if (['top.html', 'screener.html', 'neural.html', 'paper.html', 'portfolio.html'].indexOf(page) < 0) return;
  var canZoom = false; try { canZoom = !!(window.CSS && CSS.supports && CSS.supports('zoom', '0.5')); } catch (e) {}
  var root = document.documentElement, queued = false;
  // how wide each kind of table is drawn before it is scaled down
  function designWidth(table) { var own = +table.getAttribute('data-fit-w'); if (own >= 400 && own <= 2400) return own;   // a table with chosen columns says how wide it needs to be
    var c = table.classList; return c.contains('sc') || c.contains('day') ? 960 : c.contains('open') ? 880 : 720; }
  // the height of the bars pinned to the top of the page (the phone's menu bar and the search bar)
  function barsHeight() {
    var h = 0;
    Array.prototype.forEach.call(document.querySelectorAll('.hs-top, .hs-search'), function (el) {
      if (el.hidden) return; var cs = getComputedStyle(el);
      if (cs.display !== 'none' && cs.position === 'sticky') h += el.offsetHeight;
    });
    return h;
  }
  function fit() {
    queued = false;
    var narrow = false; try { narrow = window.matchMedia('(max-width:1040px)').matches; } catch (e) {}
    // pinched in, the browser pins things to the page, not to the part of it on screen; follow the screen
    var vv = window.visualViewport, pinch = vv && vv.scale > 1.02 ? vv.offsetTop : 0, bars = barsHeight(), any = false;
    Array.prototype.forEach.call(document.querySelectorAll('.tcard'), function (card) {
      var table = card.querySelector('table.pt'); if (!table || !card.parentNode) return;
      var z = 1;
      if (narrow && canZoom) {
        var box = card.parentNode, cs = getComputedStyle(box), avail = box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
        if (avail > 40) {
          z = Math.min(1, avail / designWidth(table)); any = true;
          card.classList.add('hs-fit'); card.style.zoom = String(Math.round(z * 10000) / 10000); card.style.setProperty('--fit-w', (Math.floor(avail / z * 100) / 100) + 'px');
        }
      } else if (card.classList.contains('hs-fit')) { card.classList.remove('hs-fit'); card.style.zoom = ''; card.style.removeProperty('--fit-w'); }
      // pin the heading row unless the table scrolls sideways inside its card (then the card is the thing that scrolls)
      var pin = card.classList.contains('hs-fit') || table.offsetWidth <= card.clientWidth + 1;
      card.classList.toggle('hs-pin', pin);
      card.style.setProperty('--fit-top', (Math.round(Math.max(bars, pinch) / z * 100) / 100) + 'px');
    });
    root.classList.toggle('hs-fitted', any);
    // a line above the first table on a narrow screen, saying how to read it
    var first = any ? document.querySelector('.tcard.hs-fit') : null, note = document.getElementById('hsFitNote');
    if (first && (!note || note.nextElementSibling !== first)) {
      if (note && note.parentNode) note.parentNode.removeChild(note);
      note = document.createElement('p'); note.id = 'hsFitNote'; note.className = 'hs-fit-note'; note.textContent = 'The whole table is shown. Pinch to zoom in; the heading row stays in view as you scroll.';
      first.parentNode.insertBefore(note, first);
    }
  }
  function ask() { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(fit); } }
  window.HSFit = { refresh: ask };
  // the pages redraw their tables as figures load, are sorted or filtered
  try { new MutationObserver(function (list) { for (var i = 0; i < list.length; i++) { if (list[i].addedNodes.length || list[i].removedNodes.length) { ask(); return; } } }).observe(document.body || root, { childList: true, subtree: true }); } catch (e) {}
  window.addEventListener('resize', ask); window.addEventListener('orientationchange', ask); window.addEventListener('load', ask); document.addEventListener('hs-auth', ask);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', ask); window.visualViewport.addEventListener('scroll', ask); }
  ask();
})();

// ---- company logos beside the names in the portfolio tables (Portfolio, Model dashboard, My portfolio), as on the Screener
// and the ranked lists: a coloured circle with the ticker's first letter, covered by the logo when auth-config.js names a logo
// service (its "logos" line) and it has one. Wide screens only; a row with no link to a stock page (an option, say) gets none.
(function () {
  if (typeof document === 'undefined') return;
  var page = (location.pathname.split('/').pop() || 'index.html').toLowerCase().replace(/\.html$/, '');
  if (!/^(portfolio|paper|model)$/.test(page)) return;
  var TICK = /^[A-Z][A-Z.\-]{0,7}$/, AV = ['#475569', '#1d4ed8', '#0f766e', '#b45309', '#0e7490', '#4338ca', '#be123c', '#15803d', '#7c3aed', '#a16207'], queued = false;
  var st = document.createElement('style');
  st.textContent = '.hs-av{display:none;position:absolute;left:10px;top:50%;width:26px;height:26px;margin-top:-13px;border-radius:50%;align-items:center;justify-content:center;font-style:normal;font-size:.74rem;font-weight:800;color:#fff;overflow:hidden}.hs-av::before{content:attr(data-l)}' +
    '.hs-av img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:contain;background:#fff;border-radius:50%;box-shadow:inset 0 0 0 1px var(--line,#dfe5ef)}' +
    '@media(min-width:1041px){td.hs-hasav{position:relative;padding-left:46px!important}td.hs-hasav>.hs-av{display:inline-flex}}';
  document.head.appendChild(st);
  function logoUrl(t) { var u = String((window.HS_AUTH && window.HS_AUTH.logos) || ''); return /^https:\/\/[^\s"'<>]*\{T\}[^\s"'<>]*$/.test(u) ? u.replace('{T}', encodeURIComponent(t)) : ''; }
  function avatar(t) {
    var n = 0, i, el = document.createElement('i'), u = logoUrl(t); for (i = 0; i < t.length; i++) n = (n * 31 + t.charCodeAt(i)) % 9973;
    el.className = 'hs-av'; el.setAttribute('aria-hidden', 'true'); el.setAttribute('data-l', t.charAt(0)); el.style.background = AV[n % AV.length];   // the letter is drawn by the style sheet, so it is not part of the cell's text
    if (u) { var img = document.createElement('img'); img.alt = ''; img.width = 26; img.height = 26; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer'; img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); }; img.src = u; el.appendChild(img); }
    return el;
  }
  function run() {
    queued = false;
    Array.prototype.forEach.call(document.querySelectorAll('table td.inv'), function (cell) {
      if (cell.__hsav) return; cell.__hsav = 1;
      if (cell.querySelector('.hs-av, .tt-av, .sc-av')) return;
      // the ticker: from the link to the stock's page, or (a closed position has no such link) from the "(TICK)" after the name
      var a = cell.querySelector('a[href*="stock.html"]'), t = '', tk = cell.querySelector('.tk'), m;
      if (a) { try { t = decodeURIComponent(String(a.getAttribute('href')).split('#')[1] || '').toUpperCase(); } catch (e) { t = ''; } }
      else if ((m = /\(([A-Z][A-Z.\-]{0,7})\)/.exec(tk ? tk.textContent : (cell.querySelector('a') || cell).textContent || ''))) t = m[1];
      if (!TICK.test(t)) return; cell.classList.add('hs-hasav'); cell.insertBefore(avatar(t), cell.firstChild);
    });
  }
  function ask() { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(run); } }
  try { new MutationObserver(function (list) { for (var i = 0; i < list.length; i++) if (list[i].addedNodes.length) { ask(); return; } }).observe(document.body || document.documentElement, { childList: true, subtree: true }); } catch (e) {}
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ask); else ask();
  window.addEventListener('load', ask);
})();

// ---- Professional mode: hot keys to move between the screens.
//   g then a letter opens a screen (g s the Screener, g d the Dashboard, and so on)   / goes to the search
//   Ctrl K opens the command box: type a screen's name or a ticker and press Enter
//   ? shows the list   Esc closes it.   Keys are ignored while typing in a box.
(function () {
  'use strict';
  if (!(window.HSPro && window.HSPro.on) || window.HSKeys) return; window.HSKeys = true;
  var GO = [['d', 'Dashboard', 'dashboard.html'], ['s', 'Screener', 'screener.html'], ['t', 'Top ranked stocks', 'top.html'], ['n', 'Neural 2.0', 'neural2.html'], ['1', 'Neural 1.0', 'neural.html'],
    ['c', 'Compare stocks', 'compare.html'], ['f', 'Financial forensics', 'forensics.html'], ['x', 'Market DNA', 'dna.html'], ['p', 'Portfolio', 'portfolio.html'], ['o', 'Model portfolio dashboard', 'model.html'], ['y', 'My portfolio', 'paper.html'], ['w', 'Watchlist', 'watchlist.html'],
    ['m', 'Markets', 'markets.html'], ['r', 'Research reports', 'research.html'], ['e', 'Recent', 'recent.html'], ['u', 'Updates', 'updates.html'], ['a', 'My account', 'account.html'], ['h', 'Home', 'index.html']];
  var css = document.createElement('style');
  css.textContent = '.hs-keys{position:fixed;z-index:200;right:20px;bottom:20px;width:min(560px,calc(100vw - 40px));max-height:calc(100vh - 40px);overflow:auto;background:var(--card,#fff);color:var(--text,#212531);border:1px solid var(--line,#d5deee);border-radius:10px;padding:16px 18px;box-shadow:0 24px 60px -20px rgba(0,0,0,.6);font-size:.84rem}' +
    '.hs-keys h3{font-size:.95rem;font-weight:800;margin:0 0 10px}.hs-keys ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px 18px}.hs-keys li{display:flex;align-items:center;gap:8px;white-space:nowrap}' +
    '.hs-keys kbd{display:inline-block;min-width:20px;text-align:center;font:700 .74rem/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;padding:4px 6px;border:1px solid var(--line,#d5deee);border-bottom-width:2px;border-radius:5px;background:var(--soft,#f1f4f9)}' +
    '.hs-keys p{margin:10px 0 0;color:var(--muted,#4a5777);font-size:.78rem}.hs-keys-wait{position:fixed;z-index:200;right:20px;bottom:20px;background:var(--card,#fff);color:var(--text,#212531);border:1px solid var(--line,#d5deee);border-radius:8px;padding:8px 12px;font-size:.82rem;font-weight:700}' +
    '@media(max-width:560px){.hs-keys ul{grid-template-columns:1fr}}' +
    '.hs-cmd{position:fixed;inset:0;z-index:210;background:rgba(0,0,0,.45);display:flex;justify-content:center;align-items:flex-start;padding:14vh 16px 0}.hs-cmd-box{width:min(560px,100%);background:var(--card,#fff);color:var(--text,#212531);border:1px solid var(--line,#d5deee);border-radius:12px;overflow:hidden;box-shadow:0 30px 70px -20px rgba(0,0,0,.7)}' +
    '.hs-cmd input{display:block;width:100%;border:0;border-bottom:1px solid var(--line,#d5deee);background:transparent;color:inherit;font:inherit;font-size:1rem;padding:14px 16px;outline:none;border-radius:0}.hs-cmd ul{list-style:none;margin:0;padding:6px;max-height:50vh;overflow:auto}' +
    '.hs-cmd li{display:flex;justify-content:space-between;gap:12px;padding:9px 12px;border-radius:8px;font-size:.92rem;cursor:pointer}.hs-cmd li small{color:var(--muted,#4a5777);font-size:.78rem}.hs-cmd li.on,.hs-cmd li[data-i]:hover{background:var(--tint,#e0efff)}.hs-cmd li.none{color:var(--muted,#4a5777);cursor:default}';
  document.head.appendChild(css);
  var box = null, wait = null, timer = 0;
  function typing(t) { if (!t || !t.tagName) return false; var n = t.tagName; return n === 'INPUT' || n === 'TEXTAREA' || n === 'SELECT' || t.isContentEditable; }
  function closeList() { if (box) { box.parentNode.removeChild(box); box = null; } }
  function openList() {
    if (box) { closeList(); return; }
    box = document.createElement('div'); box.className = 'hs-keys'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Keyboard shortcuts');
    box.innerHTML = '<h3>Keyboard shortcuts</h3><ul>' + GO.map(function (x) { return '<li><kbd>g</kbd><kbd>' + x[0] + '</kbd>' + x[1] + '</li>'; }).join('') +
      '<li><kbd>/</kbd>Search a stock</li><li><kbd>Ctrl</kbd><kbd>K</kbd>Command box</li><li><kbd>?</kbd>Show or hide this list</li></ul><p>Press g, then the letter. Keys do nothing while you are typing in a box.</p>';
    document.body.appendChild(box);
  }
  function endWait() { clearTimeout(timer); if (wait) { wait.parentNode.removeChild(wait); wait = null; } }
  // the command box: screens by name, a ticker to open its page, and the Professional switch
  var cmd = null, cmdAt = 0, cmdList = [];
  function closeCmd() { if (cmd) { cmd.parentNode.removeChild(cmd); cmd = null; } }
  function matches(q) {
    q = q.trim().toLowerCase(); var out = GO.filter(function (x) { return !q || x[1].toLowerCase().indexOf(q) >= 0; }).map(function (x) { return { label: x[1], hint: 'g ' + x[0], go: x[2] }; });
    if (!q || 'professional off look switch'.indexOf(q) >= 0) out.push({ label: 'Turn the professional look off', hint: '', run: function () { window.HSPro.flip(); } });
    var t = q.toUpperCase().replace(/[^A-Z.\-]/g, ''); var pages = out.filter(function (o) { return o.go; }).length;   // a screen's name comes before a ticker that happens to spell the same letters
    if (t && /^[A-Z][A-Z.\-]{0,7}$/.test(t) && q.indexOf(' ') < 0) { var tk = { label: 'Open ' + t, hint: 'stock page', go: 'stock.html#' + t }; if (q && !pages) out.unshift(tk); else out.splice(pages, 0, tk); }
    return out.slice(0, 9);
  }
  function paintCmd() { var ul = cmd.querySelector('ul'); cmdList = matches(cmd.querySelector('input').value); if (cmdAt >= cmdList.length) cmdAt = Math.max(0, cmdList.length - 1);
    ul.innerHTML = cmdList.map(function (c, i) { return '<li role="option" data-i="' + i + '"' + (i === cmdAt ? ' class="on" aria-selected="true"' : '') + '><span></span><small></small></li>'; }).join('') || '<li class="none">Nothing matches.</li>';
    Array.prototype.forEach.call(ul.querySelectorAll('li[data-i]'), function (li, i) { li.firstChild.textContent = cmdList[i].label; li.lastChild.textContent = cmdList[i].hint; }); }
  function runCmd(i) { var c = cmdList[i]; if (!c) return; closeCmd(); if (c.run) c.run(); else window.location.href = c.go; }
  function openCmd() {
    closeList(); endWait(); cmd = document.createElement('div'); cmd.className = 'hs-cmd'; cmd.setAttribute('role', 'dialog'); cmd.setAttribute('aria-label', 'Command box');
    cmd.innerHTML = '<div class="hs-cmd-box"><input type="text" placeholder="Type a screen or a ticker, then Enter" aria-label="Command" maxlength="40" spellcheck="false" autocomplete="off"><ul role="listbox"></ul></div>';
    document.body.appendChild(cmd); cmdAt = 0; paintCmd(); var inp = cmd.querySelector('input'); inp.focus();
    inp.addEventListener('input', function () { cmdAt = 0; paintCmd(); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'ArrowDown') { e.preventDefault(); cmdAt = Math.min(cmdList.length - 1, cmdAt + 1); paintCmd(); } else if (e.key === 'ArrowUp') { e.preventDefault(); cmdAt = Math.max(0, cmdAt - 1); paintCmd(); } else if (e.key === 'Enter') { e.preventDefault(); runCmd(cmdAt); } });
    cmd.addEventListener('mousedown', function (e) { var li = e.target.closest ? e.target.closest('li[data-i]') : null; if (li) { e.preventDefault(); runCmd(+li.getAttribute('data-i')); } else if (e.target === cmd) closeCmd(); });
  }
  function search() { var q = document.getElementById('hsQ'), bar = document.getElementById('hsSearch'); if (!q || !bar || bar.hidden) return false; q.focus(); try { q.select(); } catch (e) { /* nothing to select */ } return true; }
  document.addEventListener('keydown', function (e) {
    var k = e.key || '';
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && k.toLowerCase() === 'k') { e.preventDefault(); if (cmd) closeCmd(); else openCmd(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (k === 'Escape') { closeList(); endWait(); closeCmd(); return; }
    if (typing(e.target)) return;
    if (wait) {
      var hit = GO.filter(function (x) { return x[0] === k.toLowerCase(); })[0]; endWait();
      if (hit) { e.preventDefault(); closeList(); window.location.href = hit[2]; }
      return;
    }
    if (k === '?') { e.preventDefault(); openList(); return; }
    if (k === '/') { if (search()) e.preventDefault(); return; }
    if (k === 'g' || k === 'G') {
      wait = document.createElement('div'); wait.className = 'hs-keys-wait'; wait.textContent = 'g \u2026 then a letter (? for the list)'; document.body.appendChild(wait);
      timer = setTimeout(endWait, 1800);
    }
  });
})();

