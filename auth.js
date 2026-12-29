/* Honest Screens sign-in.
   Loaded at the end of every page, after supabase.js and auth-config.js.

   What it does:
   - keeps the visitor's sign-in session (through Supabase Auth)
   - asks the database what the signed-in account is allowed to see (my_account)
   - opens the members' sections for an active member, using the pages' existing unlock switch
   - turns each lock card into a "Sign in / Sign up now" card
   - tells the side menu who is signed in (the "hs-auth" event)

   Step 1 note: the members' text still sits inside the page files, as it did with the shared
   password. This file decides what is shown; Step 2 moves that content into the database. */
(function () {
  'use strict';
  var CFG = window.HS_AUTH || {};
  var UNLOCK_KEY = 'hsr_unlocked_v1';      // the pages' own "show the members' sections" switch
  var VIA_KEY = 'hsr_via_login_v1';        // set when that switch was turned on by a sign-in
  var CACHE_KEY = 'hsr_account_v1';        // last known account, used if the check cannot be reached
  var PAGES = /^(index|dashboard|portfolio|paper|stock|updates|top|screener|neural|recent|markets|method|account|admin)\.html(#[A-Za-z0-9_.\-]*)?$/;

  var configured = !!(CFG.url && CFG.key);
  // A password-reset link is meant to open reset.html. If it lands on another page (it falls back
  // to the home page when the reset page is not on Supabase's list of allowed addresses), pass it
  // on, together with its one-time code. An expired link is sent there too, so it can say so.
  var herePage = (location.pathname.split('/').pop() || 'index.html');
  if (configured && herePage !== 'reset.html' && /(^#|&)(type=recovery|error_code=otp_expired)(&|$)/.test(location.hash)) {
    location.replace('reset.html' + (/type=recovery/.test(location.hash) ? location.hash : '#expired'));
    return;
  }

  var HS = window.HSAuth = {
    configured: configured, client: null, session: null, account: null, checked: false,
    allowSharedPassword: CFG.sharedPassword !== false
  };

  function ls(get, key, val) {
    try {
      if (get === 'get') return localStorage.getItem(key);
      if (get === 'set') localStorage.setItem(key, val); else localStorage.removeItem(key);
    } catch (e) {}
    return null;
  }
  function emit() {
    try {
      document.dispatchEvent(new CustomEvent('hs-auth', { detail: { configured: configured, signedIn: !!HS.session, account: HS.account, checked: HS.checked } }));
    } catch (e) {}
  }
  function fmtDate(iso) {
    if (!iso) return '';
    var p = String(iso).slice(0, 10).split('-');
    var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return M[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0];
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  HS.fmtDate = fmtDate;
  HS.today = today;

  // Plain-words description of where an account stands.
  HS.describe = function (a) {
    if (!a) return { key: 'none', text: 'No account details were found for this sign-in.' };
    if (a.role === 'admin') return { key: 'admin', text: 'Admin account.' };
    if (a.device_blocked) return { key: 'device', text: 'This account is already in use on ' + (a.device_max || 3) + ' devices, so this one cannot open the members\' pages yet. Remove a device on My account and this one takes its place.' };
    if (a.status === 'removed') return { key: 'removed', text: 'This account no longer has access.' };
    if (a.status === 'pending') return { key: 'pending', text: 'Your account is not active yet. Pay for a membership on My account and your access starts right away.' };
    if (!a.starts_on || !a.expires_on) return { key: 'pending', text: 'Your account is approved, but its dates are not set yet.' };
    var t = today();
    if (t < a.starts_on) return { key: 'early', text: 'Your membership starts on ' + fmtDate(a.starts_on) + '.' };
    if (t > a.expires_on) return { key: 'expired', text: 'Your membership ended on ' + fmtDate(a.expires_on) + '. Renew on My account and your access starts right away.' };
    return { key: 'active', text: 'Your membership is active until ' + fmtDate(a.expires_on) + '.' };
  };

  HS.nextTarget = function (fallback) {
    var m = /[?&]next=([^&#]*)/.exec(location.search);
    var n = m ? decodeURIComponent(m[1]) : '';
    return PAGES.test(n) ? n : (fallback || 'portfolio.html');
  };
  HS.here = function () {
    var page = (location.pathname.split('/').pop() || 'index.html');
    if (page.indexOf('.') < 0) page = 'index.html';
    var h = location.hash && /^#[A-Za-z0-9_.\-]*$/.test(location.hash) ? location.hash : '';
    return page + h;
  };

  // ---- Cloudflare "verify you are human" box ----
  // Returns { token(): string|undefined, reset() }. With no site key it does nothing.
  HS.captcha = function (el) {
    var api = { id: null, value: undefined, token: function () { return api.value; }, reset: function () { api.value = undefined; if (api.id !== null && window.turnstile) { try { window.turnstile.reset(api.id); } catch (e) {} } }, needed: !!CFG.turnstile };
    if (!CFG.turnstile || !el) return api;
    var tries = 0;
    (function wait() {
      if (window.turnstile && typeof window.turnstile.render === 'function') {
        try {
          api.id = window.turnstile.render(el, {
            sitekey: CFG.turnstile, theme: 'light',
            callback: function (t) { api.value = t; },
            'expired-callback': function () { api.value = undefined; },
            'error-callback': function () { api.value = undefined; }
          });
        } catch (e) {}
        return;
      }
      if (++tries < 100) setTimeout(wait, 150);
      else el.textContent = 'The human check could not load. Check your connection or turn off any blocker for this page, then reload.';
    })();
    return api;
  };

  // ---- members' sections ----
  function gatedShown() {
    var ids = ['updatesContent', 'holdingsContent', 'portfolioContent', 'stockContent', 'topContent', 'screenContent', 'recentContent', 'marketContent'], i, el;
    for (i = 0; i < ids.length; i++) {
      el = document.getElementById(ids[i]);
      if (el && el.style.display !== 'none') return true;
    }
    return false;
  }
  function applyGate() {
    var active = !!(HS.account && HS.account.is_active);
    if (active) {
      ls('set', UNLOCK_KEY, '1');
      ls('set', VIA_KEY, '1');
      // run the page's own unlock once per page view (it may draw charts or load data)
      if (!HS._opened && typeof window.applyUnlockState === 'function') { HS._opened = true; try { window.applyUnlockState(); } catch (e) {} }
    } else {
      var viaLogin = ls('get', VIA_KEY) === '1';
      var legacy = ls('get', UNLOCK_KEY) === '1' && !viaLogin;
      if (viaLogin || (legacy && !HS.allowSharedPassword)) {
        ls('del', UNLOCK_KEY);
        ls('del', VIA_KEY);
        if (gatedShown()) { location.reload(); return; }
      }
    }
    decorateLocks();
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function decorateLocks() {
    var cards = document.querySelectorAll('.lock-card');
    Array.prototype.forEach.call(cards, function (card) {
      // the padlock: a clean drawn icon in place of the emoji, the same on every page
      var icon = card.querySelector('.lock-icon');
      if (icon && !icon.querySelector('svg')) {
        if (!document.getElementById('hsLockCss')) {
          var css = document.createElement('style'); css.id = 'hsLockCss';
          css.textContent = '.lock-card{box-shadow:0 14px 40px rgba(15,23,42,.08)}' +
            '.lock-card .lock-icon{width:60px;height:60px;border-radius:50%;background:linear-gradient(135deg,#1d4ed8,#3b82f6);color:#fff;font-size:0;box-shadow:0 0 0 8px rgba(37,99,235,.10),0 10px 22px rgba(37,99,235,.28);margin-bottom:24px}' +
            '.lock-card .lock-icon svg{width:26px;height:26px;display:block}' +
            '.lock-card .hs-gate h4{font-size:1.2rem;letter-spacing:-.01em}' +
            '.lock-card .hs-gate p{max-width:330px;margin-left:auto;margin-right:auto;line-height:1.6}';
          document.head.appendChild(css);
        }
        var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), mk = function (tag, at) { var n = document.createElementNS(NS, tag); for (var k in at) n.setAttribute(k, at[k]); svg.appendChild(n); };
        svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
        mk('rect', { x: '5', y: '11', width: '14', height: '10', rx: '2.5' }); mk('path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' }); mk('circle', { cx: '12', cy: '16', r: '1.2', fill: 'currentColor', stroke: 'none' });
        icon.textContent = ''; icon.appendChild(svg);
      }
      var gate = card.querySelector('.hs-gate');
      if (!gate) {
        // keep the old password form, folded away, for the changeover
        var legacy = el('details', 'hs-legacy');
        legacy.appendChild(el('summary', '', 'I have the shared password'));
        var kids = Array.prototype.slice.call(card.children);
        kids.forEach(function (k) { if (!k.classList.contains('lock-icon')) legacy.appendChild(k); });
        gate = el('div', 'hs-gate');
        card.appendChild(gate);
        if (HS.allowSharedPassword) card.appendChild(legacy);
      }
      gate.textContent = '';
      var next = encodeURIComponent(HS.here());
      var btns = el('div', 'hs-gate-btns');
      function link(text, href, primary) { var a = el('a', 'btn ' + (primary ? 'btn-p' : 'btn-s'), text); a.href = href; btns.appendChild(a); }
      if (!HS.session) {
        gate.appendChild(el('h4', '', 'Members only'));
        gate.appendChild(el('p', '', 'Sign in to see this section. New here? Sign up, pay by card, and your access starts right away.'));
        link('Sign in', 'login.html?next=' + next, true);
        link('Sign up now', 'signup.html', false);
      } else {
        var d = HS.describe(HS.account);
        gate.appendChild(el('h4', '', d.key === 'pending' ? 'Almost there' : d.key === 'device' ? 'Device limit reached' : 'Members only'));
        gate.appendChild(el('p', '', d.text));
        link('My account', 'account.html', true);
        if (d.key === 'expired' || d.key === 'removed') link('Contact', 'index.html#contact', false);
      }
      gate.appendChild(btns);
    });
  }

  // ---- devices ----
  // An account works on a few devices (three, unless the site owner changes it). Each time a signed-in page opens,
  // this browser is noted with the database, which keeps the count and decides. The browser is known by a random
  // name it keeps, plus a rough description of the machine so that clearing its data does not use up another place.
  var DEVICE_KEY = 'hsr_device_v1';
  function deviceOs() {
    var u = navigator.userAgent || '', touch = navigator.maxTouchPoints || 0;
    if (/iPhone|iPod/.test(u)) return 'iPhone';
    if (/iPad/.test(u) || (/Macintosh/.test(u) && touch > 1)) return 'iPad';
    if (/Android/.test(u)) return 'Android';
    if (/Windows/.test(u)) return 'Windows';
    if (/CrOS/.test(u)) return 'Chromebook';
    if (/Macintosh|Mac OS X/.test(u)) return 'Mac';
    if (/Linux/.test(u)) return 'Linux';
    return 'Other';
  }
  function deviceLabel() {
    var u = navigator.userAgent || '';
    var b = /Edg\//.test(u) ? 'Edge' : /OPR\/|Opera/.test(u) ? 'Opera' : /Firefox\/|FxiOS/.test(u) ? 'Firefox' : /Chrome\/|CriOS/.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser';
    return b + ' on ' + deviceOs();
  }
  function deviceSig() {
    try {
      var os = deviceOs(), phone = /iPhone|iPad|Android/.test(os), s = window.screen || {};
      return [os, phone ? 'm' : 'd', navigator.hardwareConcurrency || 0, navigator.deviceMemory || 0, navigator.maxTouchPoints || 0, String(navigator.language || '').slice(0, 5),
        phone ? Math.min(s.width || 0, s.height || 0) + 'x' + Math.max(s.width || 0, s.height || 0) : ''].join('|');
    } catch (e) { return ''; }
  }
  function deviceId() {
    var v = ls('get', DEVICE_KEY);
    if (v && /^[a-f0-9]{32}$/.test(v)) return v;
    var hex = '';
    try { var a = new Uint8Array(16); crypto.getRandomValues(a); for (var i = 0; i < a.length; i++) hex += ('0' + a[i].toString(16)).slice(-2); }
    catch (e) { while (hex.length < 32) hex += Math.floor(Math.random() * 16).toString(16); }
    ls('set', DEVICE_KEY, hex);
    // where the browser will not keep anything, every page would look like a new device: use the description instead
    if (ls('get', DEVICE_KEY) !== hex) { var sig = deviceSig(), h = 0; for (var j = 0; j < sig.length; j++) h = (h * 31 + sig.charCodeAt(j)) >>> 0; return 'sig:' + ('0000000' + h.toString(16)).slice(-8) + ':' + sig.length; }
    return hex;
  }
  function registerDevice() {
    HS.device = null;
    if (!HS.session || !HS.client) return Promise.resolve();
    return HS.client.rpc('register_device', { p_device: deviceId(), p_sig: deviceSig(), p_label: deviceLabel() }).then(function (res) {
      // an error means the database step is not in yet, or it could not be reached: no limit is applied here
      if (!res.error && res.data && typeof res.data === 'object') HS.device = res.data;
    }, function () {});
  }

  // ---- session ----
  function loadAccount() {
    if (!HS.session) { HS.account = null; HS.device = null; ls('del', CACHE_KEY); return Promise.resolve(); }
    return Promise.all([HS.client.rpc('my_account'), registerDevice()]).then(function (both) {
      var res = both[0];
      if (res.error) throw res.error;
      var row = Array.isArray(res.data) ? res.data[0] : res.data;
      HS.account = row || null;
      if (row) ls('set', CACHE_KEY, JSON.stringify({ uid: HS.session.user.id, a: row }));
      // this device was turned away (the account is in use on its full number of devices): the database gives it
      // nothing, so the pages say why instead of looking broken
      if (row && row.role !== 'admin' && HS.device && HS.device.ok === false && HS.device.reason === 'limit') {
        HS.account = {}; for (var k in row) HS.account[k] = row[k];
        HS.account.is_active = false; HS.account.device_blocked = true; HS.account.device_max = HS.device.max || 3;
      }
    }).catch(function () {
      // could not reach the database: fall back to what we knew last time for this same sign-in
      try {
        var c = JSON.parse(ls('get', CACHE_KEY) || 'null');
        HS.account = c && c.uid === HS.session.user.id ? c.a : null;
        if (HS.account) {
          // re-work "active" from the dates, so an old copy cannot outlive the plan
          var d = HS.describe(HS.account).key;
          HS.account.is_active = d === 'active' || d === 'admin';
        }
      } catch (e) { HS.account = null; }
    });
  }
  HS.refresh = function () {
    if (!configured) { HS.checked = true; emit(); return Promise.resolve(HS); }
    if (!HS.client) {
      // sign-in is on, but this browser holds no session, so the sign-in library was not loaded
      HS.session = null; HS.account = null; HS.checked = true;
      applyGate(); emit();
      return Promise.resolve(HS);
    }
    return HS.client.auth.getSession().then(function (res) {
      HS.session = (res && res.data && res.data.session) || null;
      return loadAccount();
    }).catch(function () { HS.session = null; HS.account = null; }).then(function () {
      HS.checked = true;
      applyGate();
      emit();
      return HS;
    });
  };
  HS.signOut = function (to) {
    var done = function () {
      ls('del', UNLOCK_KEY); ls('del', VIA_KEY); ls('del', CACHE_KEY);
      if (to) location.href = to; else location.reload();
    };
    if (!configured || !HS.client) { done(); return; }
    HS.client.auth.signOut().then(done, done);
  };

  // Turns text from the database into page content, keeping only harmless formatting.
  // Anything else (scripts, styles, event handlers, odd links) is dropped, so a post can never run code.
  HS.safeHtml = function (html) {
    var KEEP = { B: 1, STRONG: 1, I: 1, EM: 1, U: 1, BR: 1, P: 1, UL: 1, OL: 1, LI: 1, A: 1, CODE: 1, SMALL: 1, SUB: 1, SUP: 1 };
    var out = document.createDocumentFragment();
    var doc;
    try { doc = new DOMParser().parseFromString('<body>' + String(html == null ? '' : html) + '</body>', 'text/html'); }
    catch (e) { out.appendChild(document.createTextNode(String(html == null ? '' : html))); return out; }
    (function walk(src, dst) {
      Array.prototype.forEach.call(src.childNodes, function (n) {
        if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1) return;
        if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH)$/i.test(n.tagName)) return;
        if (!KEEP[n.tagName]) { walk(n, dst); return; }
        var e = document.createElement(n.tagName.toLowerCase());
        if (n.tagName === 'A') {
          var h = (n.getAttribute('href') || '').trim();
          if (/^(https?:\/\/|mailto:|#[A-Za-z0-9_.\-]*$|[a-z0-9_\-]+\.html(#[A-Za-z0-9_.\-]*)?$)/i.test(h)) {
            e.setAttribute('href', h);
            if (/^https?:/i.test(h)) { e.setAttribute('target', '_blank'); e.setAttribute('rel', 'noopener noreferrer'); }
          }
        }
        walk(n, e);
        dst.appendChild(e);
      });
    })(doc.body, out);
    return out;
  };
  // Plain text typed into a form, stored as safe HTML (line breaks kept).
  HS.textToHtml = function (text) {
    return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r\n?/g, '\n').replace(/\n/g, '<br>');
  };
  // And back again, for editing.
  HS.htmlToText = function (html) {
    var d = document.createElement('div');
    d.appendChild(HS.safeHtml(String(html == null ? '' : html).replace(/<br\s*\/?>/gi, '\n')));
    return d.textContent;
  };

  // Friendlier wording for the messages Supabase sends back.
  HS.explain = function (error) {
    var m = (error && (error.message || error.error_description)) || '';
    var code = (error && error.code) || '';
    if (/captcha/i.test(m) || /captcha/i.test(code)) return 'The human check did not go through. Please tick the box again and retry.';
    if (/invalid login credentials/i.test(m)) return 'That email and password do not match an account.';
    if (/already registered|already been registered|user_already_exists/i.test(m + code)) return 'An account with that email already exists. Try signing in instead.';
    if (/email not confirmed/i.test(m)) return 'Please confirm your email first, using the link that was sent to you.';
    if (/not authorized|email_address_not_authorized/i.test(m + code)) return 'Email from this site is not switched on yet. Please get in touch and I will sort it out by hand.';
    if (/rate limit|too many/i.test(m)) return 'Too many tries in a short time. Please wait a few minutes and try again.';
    if (/weak|at least \d+ characters|password should/i.test(m)) return 'That password is too short or too easy to guess. Use at least 8 characters.';
    if (/same as the old|different from the old/i.test(m)) return 'The new password has to be different from the current one.';
    if (/failed to fetch|network/i.test(m)) return 'Could not reach the sign-in service. Check your connection and try again.';
    return m || 'Something went wrong. Please try again.';
  };

  // ---- start ----
  function hasLib() { return !!(window.supabase && typeof window.supabase.createClient === 'function'); }
  function storedSession() {
    try {
      for (var i = 0; i < localStorage.length; i++) { if (/^sb-.+-auth-token/.test(localStorage.key(i) || '')) return true; }
    } catch (e) {}
    return false;
  }
  function start() {
    if (hasLib()) {
      HS.client = window.supabase.createClient(CFG.url, CFG.key, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
      });
      HS.client.auth.onAuthStateChange(function (event) {
        HS.lastEvent = event;
        if (event === 'SIGNED_OUT' || event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'PASSWORD_RECOVERY') {
          // never call the client from inside this callback; do it on the next tick
          setTimeout(function () { HS.refresh(); }, 0);
        }
      });
    }
    return HS.refresh();
  }
  if (!configured) {
    HS.ready = HS.refresh();
  } else if (hasLib() || !storedSession()) {
    // the sign-in pages load the library themselves; other pages only need it for a signed-in visitor
    HS.ready = start();
  } else {
    HS.ready = new Promise(function (resolve) {
      var sc = document.createElement('script');
      sc.src = 'supabase.js';
      sc.onload = function () { resolve(start()); };
      sc.onerror = function () { resolve(start()); };
      document.head.appendChild(sc);
    });
  }
})();
