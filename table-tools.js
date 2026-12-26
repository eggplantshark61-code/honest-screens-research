/* Honest Screens: "Sort by" and a pinned first row for the list tables.
   menu.js loads this on the list pages (Top ranked stocks, Screener, Neural 1.0, Neural 2.0 and the free screens). It adds
   a small bar above each list: choose what to sort by and which way, and name one stock to keep as the first row. The
   pinned stock is remembered in this browser, for each page by itself. Where a page already sorts its own table (by its
   column headers), the bar drives that same sorting, so the two never disagree. */
(function () {
  if (typeof document === 'undefined' || window.HSTableTools) return;
  var PAGE = (location.pathname.split('/').pop() || 'index.html').toLowerCase().replace(/\.html$/, '');
  var TABLES = 'table.pt.tr:not(.nnl), table.pt.sc, table.n2-tab, table.ps-table', HOSTS = '#trBody, #scBody, #n2List, #psResults';
  var TICK = /^[A-Z][A-Z.\-]{0,7}$/, KEY = 'hs.pin:' + PAGE, state = {};   // state[table key] = { col, dir } for tables this file sorts itself
  var CSS = '.tt-bar{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px 14px;margin:0 0 10px;font-size:.82rem;color:var(--muted,#5b6478)}' +
    '.tt-bar label{display:flex;flex-direction:column;gap:3px;font-weight:700}.tt-bar select,.tt-bar input{font:inherit;font-weight:500;padding:7px 9px;border:1px solid var(--line,#dfe5ef);border-radius:9px;background:var(--card,#fff);color:var(--text,#1b2233);min-width:0}' +
    '.tt-bar input{width:104px;text-transform:uppercase}.tt-bar button{font:inherit;font-weight:700;padding:7px 12px;border-radius:9px;border:1px solid var(--line,#dfe5ef);background:var(--card,#fff);color:var(--text,#1b2233);cursor:pointer}' +
    '.tt-bar button:hover{border-color:var(--blue,#2563eb)}.tt-bar .tt-say{align-self:center;font-weight:500}' +
    '.tt-add{display:inline-block;margin-left:6px;font:inherit;font-size:.7rem;font-weight:800;color:var(--blue,#2563eb);background:transparent;border:1px solid var(--line,#dfe5ef);border-radius:999px;padding:1px 8px;cursor:pointer;white-space:nowrap;vertical-align:middle}.tt-add:hover{border-color:var(--blue,#2563eb);background:rgba(37,99,235,.06)}tr.tt-pinned>td{background:rgba(37,99,235,.07)!important;box-shadow:inset 0 -2px 0 var(--blue,#2563eb)}.tt-chip{display:inline-block;margin-left:8px;font-size:.66rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:#fff;background:var(--blue,#2563eb);border-radius:999px;padding:2px 7px;vertical-align:middle}';
  function css() { if (document.getElementById('hsTtCss')) return; var s = document.createElement('style'); s.id = 'hsTtCss'; s.textContent = CSS; document.head.appendChild(s); }
  function pinned() { try { var v = localStorage.getItem(KEY) || ''; return TICK.test(v) ? v : ''; } catch (e) { return state._pin || ''; } }
  function setPinned(t) { state._pin = t; try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch (e) { /* kept for this visit only */ } }
  // the stock a row is about: from its link to the stock page, or a ticker in brackets, or a first cell that is a ticker
  function tickerOf(tr) {
    var a = tr.querySelector('a[href*="stock.html"]'); if (a) { var h = decodeURIComponent((a.getAttribute('href').split('#')[1] || '')).toUpperCase(); if (TICK.test(h)) return h; }
    var tag = tr.querySelector('.ps-t'); if (tag) { var g = (tag.textContent || '').trim().toUpperCase(); if (TICK.test(g)) return g; }
    for (var i = 0; i < Math.min(3, tr.cells.length); i++) { var x = tr.cells[i].textContent || '', m = x.match(/\(([A-Z][A-Z.\-]{0,7})\)/); if (m) return m[1]; x = x.replace(/\s*\+ My portfolio\s*$/, '').replace(/\s*Pinned\s*$/, '').trim(); if (TICK.test(x)) return x; }
    return '';
  }
  function num(text) {
    var s = String(text).replace(/\u2212/g, '-').replace(/[$,%\s]/g, ''), m = s.match(/^-?\d*\.?\d+/); if (!m) return NaN;
    var v = parseFloat(m[0]), u = s.slice(m[0].length, m[0].length + 1).toUpperCase(); return v * (u === 'K' ? 1e3 : u === 'M' ? 1e6 : u === 'B' ? 1e9 : u === 'T' ? 1e12 : 1);
  }
  function keyOf(table) { return PAGE + ':' + table.className.replace(/\s+/g, '.'); }
  function label(th) { return (th.textContent || '').replace(/\s+/g, ' ').trim(); }

  var working = false;
  function apply() {
    if (working) return; working = true;
    try {
      css(); var pin = pinned();
      [].forEach.call(document.querySelectorAll(TABLES), function (table) {
        var body = table.tBodies[0], head = table.tHead && table.tHead.rows[0]; if (!body || !head || body.rows.length < 5) return;
        var own = [].slice.call(head.querySelectorAll('button[data-sort]')), pageSelect = table.classList.contains('sc') && document.getElementById('scSort'), k = keyOf(table), st = state[k] || (state[k] = { col: -1, dir: -1 });
        // ---- the order of the rows. Each row remembers where the page first put it, so the listed order can be had back
        // (after "The order as listed", or when a stock is unpinned). A table whose page has no sorting of its own is
        // sorted here by the chosen column. The pinned stock then goes first.
        var rows = [].slice.call(body.rows), seen = rows.filter(function (r) { return r.hasAttribute('data-tt-i'); }).length;
        if (seen < rows.length) rows.forEach(function (r, i) { if (!r.hasAttribute('data-tt-i')) r.setAttribute('data-tt-i', String(seen ? 100000 + i : i)); });
        var base = rows.slice().sort(function (a, b) { return a.getAttribute('data-tt-i') - b.getAttribute('data-tt-i'); });
        if (!own.length && st.col >= 0 && st.col < head.cells.length) {
          var vals = base.map(function (r) { return r.cells[st.col] ? r.cells[st.col].textContent.replace(/\s*\+ My portfolio\s*$/, '').replace(/\s*Pinned\s*$/, '') : ''; }), nums = vals.map(num), isNum = nums.filter(function (v) { return !isNaN(v); }).length >= base.length * 0.6;
          var order = base.map(function (r, i) { return i; }).sort(function (a, b) { var c; if (isNum) { var x = nums[a], y = nums[b]; c = isNaN(x) ? (isNaN(y) ? 0 : 1) : isNaN(y) ? -1 : (x - y) * st.dir; } else c = vals[a].trim().localeCompare(vals[b].trim()) * st.dir; return c || a - b; });
          base = order.map(function (i) { return base[i]; });
        }
        var found = null; if (pin) for (var f = 0; f < base.length; f++) if (tickerOf(base[f]) === pin) { found = base[f]; break; }
        var want = found ? [found].concat(base.filter(function (r) { return r !== found; })) : base;
        if (want.some(function (r, i) { return body.rows[i] !== r; })) want.forEach(function (r) { body.appendChild(r); });
        rows.forEach(function (r) { var was = r.classList.contains('tt-pinned'), is = r === found; if (was !== is) { r.classList.toggle('tt-pinned', is); var chip = r.querySelector('.tt-chip'); if (chip) chip.parentNode.removeChild(chip); if (is) { var c = document.createElement('span'); c.className = 'tt-chip'; c.textContent = 'Pinned'; (r.querySelector('a[href*="stock.html"]') || r.cells[0]).appendChild(c); } } });
        // ---- "+ My portfolio": opens the practice portfolio with this stock already in its trade ticket (members' lists only)
        if (!table.classList.contains('ps-table')) rows.forEach(function (r) { if (r.querySelector('.tt-add')) return; var t = tickerOf(r); if (!t) return; var a = document.createElement('button'); a.type = 'button'; a.className = 'tt-add'; a.setAttribute('data-add', t); a.textContent = '+ My portfolio'; a.title = 'Add ' + t + ' to My portfolio, your practice portfolio, to watch how it does';
          var link = r.querySelector('a[href*="stock.html"]'), cell = link ? link.closest('td') : r.cells[0]; if (cell) { cell.appendChild(document.createTextNode(' ')); cell.appendChild(a); } });
        // ---- the bar
        var holder = table.parentNode, bar = holder.previousElementSibling && holder.previousElementSibling.classList && holder.previousElementSibling.classList.contains('tt-bar') ? holder.previousElementSibling : null;
        if (!bar) { bar = document.createElement('div'); bar.className = 'tt-bar'; holder.parentNode.insertBefore(bar, holder); }
        var active = head.querySelector('th[aria-sort="ascending"], th[aria-sort="descending"]'), activeKey = active && active.querySelector('button[data-sort]') ? active.querySelector('button[data-sort]').getAttribute('data-sort') : '', up = own.length ? !!(active && active.getAttribute('aria-sort') === 'ascending') : st.dir > 0;
        var opts = own.length ? own.map(function (b) { return [b.getAttribute('data-sort'), label(b)]; }) : [['-1', 'The order as listed']].concat([].map.call(head.cells, function (th, i) { return [String(i), label(th) || 'Column ' + (i + 1)]; }));
        var sig = JSON.stringify([opts, own.length ? activeKey : st.col, up, pin, !!found, !!pageSelect]);
        if (bar.getAttribute('data-sig') !== sig) {
          bar.setAttribute('data-sig', sig); bar.textContent = '';
          var add = function (tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
          if (!pageSelect) {
            var lab = add('label', '', 'Sort by'), sel = add('select', 'tt-sort'); sel.setAttribute('aria-label', 'Sort by'); opts.forEach(function (o) { var op = add('option', '', o[1]); op.value = o[0]; sel.appendChild(op); }); sel.value = own.length ? activeKey : String(st.col); lab.appendChild(sel); bar.appendChild(lab);
            var dir = add('button', 'tt-dir', up ? 'Low to high' : 'High to low'); dir.type = 'button'; dir.title = 'Switch the direction'; if (!own.length && st.col < 0) dir.disabled = true; bar.appendChild(dir);
            sel.addEventListener('change', function () { if (own.length) { var b = head.querySelector('button[data-sort="' + sel.value + '"]'); if (b) b.click(); } else { st.col = +sel.value; st.dir = -1; later(); } });
            dir.addEventListener('click', function () { if (own.length) { var b = head.querySelector('th[aria-sort="ascending"] button[data-sort], th[aria-sort="descending"] button[data-sort]'); if (b) b.click(); } else { st.dir = -st.dir; later(); } });
          }
          var pl = add('label', '', 'Pinned first row'), inp = add('input', 'tt-pin'); inp.type = 'text'; inp.maxLength = 8; inp.placeholder = 'Ticker'; inp.value = pin; inp.setAttribute('aria-label', 'Ticker to keep as the first row'); inp.autocomplete = 'off'; pl.appendChild(inp); bar.appendChild(pl);
          var go = add('button', 'tt-set', 'Pin'); go.type = 'button'; bar.appendChild(go); var set = function () { var t = inp.value.trim().toUpperCase(); if (!t) { setPinned(''); later(); return; } if (!TICK.test(t)) { inp.focus(); return; } setPinned(t); later(); };
          go.addEventListener('click', set); inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); set(); } });
          if (pin) { var un = add('button', 'tt-clear', 'Unpin'); un.type = 'button'; un.addEventListener('click', function () { setPinned(''); later(); }); bar.appendChild(un); }
          bar.appendChild(add('span', 'tt-say', pin ? (found ? pin + ' is kept as the first row.' : pin + ' is not among the rows showing here.') : 'Type a ticker to keep that stock as the first row.'));
        }
      });
    } finally { working = false; }
  }
  var timer = null; function later() { if (timer) return; timer = setTimeout(function () { timer = null; apply(); }, 60); }
  // the "+ My portfolio" button on a row: on to the practice portfolio, with that stock in its trade ticket
  document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('button.tt-add') : null; if (!b) return; var t = b.getAttribute('data-add') || ''; if (TICK.test(t)) { e.preventDefault(); e.stopPropagation(); location.href = 'paper.html?add=' + encodeURIComponent(t); } }, true);
  // a row can also be pinned by its own name: hold Alt and click the row
  document.addEventListener('click', function (e) { if (!e.altKey) return; var tr = e.target && e.target.closest ? e.target.closest('tr') : null; if (!tr || !tr.closest(TABLES)) return; var t = tickerOf(tr); if (t) { e.preventDefault(); setPinned(pinned() === t ? '' : t); later(); } }, true);
  function start() {
    apply(); if (!window.MutationObserver) return;
    var mo = new MutationObserver(function () { if (!working) later(); });
    [].forEach.call(document.querySelectorAll(HOSTS), function (h) { mo.observe(h, { childList: true, subtree: true }); });
  }
  window.HSTableTools = { apply: apply, pinned: pinned, tickerOf: tickerOf, num: num };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
