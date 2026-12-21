/* Honest Screens: loads the members' content from the database into the pages.
   Loaded after auth.js. Step 2, part 1: the updates log on the home page.

   The log is no longer inside the page file. It is read from the database, and the database
   only hands it to a signed-in member whose plan is active (or to the admin). */
(function () {
  'use strict';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SHOW_FIRST = 6;
  var loadedFor = null;

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function longDate(iso) { var p = String(iso).split('-'); return MONTHS[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; }
  function note(feed, text, linkText, href) {
    feed.textContent = '';
    var p = el('p', 'upd-note', text + ' ');
    if (linkText) { var a = el('a', '', linkText); a.href = href; p.appendChild(a); }
    feed.appendChild(p);
    var btn = document.getElementById('updShowBtn'); if (btn) btn.style.display = 'none';
  }

  function homeUpdates(HS) {
    var feed = document.getElementById('updatesFeed');
    if (!feed) return;                                    // not the home page
    var active = !!(HS.session && HS.account && HS.account.is_active && HS.client);
    if (!active) {
      loadedFor = null;
      note(feed, HS.session ? 'The log opens once your membership is active.' : 'The log is now behind member sign-in.',
        HS.session ? 'My account' : 'Sign in to read it', HS.session ? 'account.html' : 'login.html?next=updates.html');
      return;
    }
    if (loadedFor === HS.session.user.id) return;
    loadedFor = HS.session.user.id;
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
        loadedFor = null;
        note(feed, 'The log could not be loaded just now.', 'Open the Updates page', 'updates.html');
      });
  }

  document.addEventListener('hs-auth', function () {
    var HS = window.HSAuth;
    if (!HS) return;
    homeUpdates(HS);
  });
  if (window.HSAuth && window.HSAuth.checked) homeUpdates(window.HSAuth);
})();
