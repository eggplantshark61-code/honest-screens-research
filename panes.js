/* Honest Screens: panes a reader can put in their own order.

   A page marks a container and its panes:
     <div data-panes-key="hs.panes.dashboard" data-panes-host="#dArrange">
       <div data-pane="chart" data-pane-title="Stock chart"> ... </div>
       ...
     </div>
   and gives a place for the button (data-panes-host, a selector). This file adds an "Arrange" button there. It opens a
   small box listing the panes: drag a name and release it where it should go (or use the arrows). The panes on the page
   move to match. The order is kept in this browser (localStorage, under the container's key); "Back to the usual order"
   forgets it. A pane the saved order does not know (one added to the page later) keeps its usual place.

   After the panes move, the window gets an "hs-panes" event, so a pane that draws to its width can draw again. */
(function () {
  if (typeof document === 'undefined' || window.HSPanes) return;
  var CSS = '.hp-wrap{position:relative;display:inline-block}' +
    '.hp-btn{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border:1px solid var(--line,#b8c2d6);border-radius:6px;background:var(--card,#fff);color:var(--text,#111a2e);font:inherit;font-size:13px;font-weight:600;cursor:pointer}' +
    '.hp-btn svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.hp-btn[aria-expanded="true"]{border-color:var(--blue,#1d4ed8);color:var(--blue,#1d4ed8)}' +
    '.hp-box{position:absolute;z-index:70;top:calc(100% + 8px);right:0;width:290px;max-width:calc(100vw - 24px);background:var(--card,#fff);border:1px solid var(--line,#d5dbe7);border-radius:10px;box-shadow:0 18px 40px -18px rgba(17,26,46,.45);padding:12px;text-align:left;color:var(--text,#111a2e)}' +
    '.hp-box[hidden]{display:none}.hp-h{margin:0;font-size:14px;font-weight:700}.hp-s{margin:4px 0 10px;font-size:12px;line-height:1.45;color:var(--muted,#4a5777)}' +
    '.hp-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:min(60vh,430px);overflow:auto}' +
    '.hp-list li{display:flex;align-items:center;gap:8px;padding:7px 8px;border:1px solid var(--line,#d5dbe7);border-radius:8px;background:var(--card,#fff);font-size:13px;font-weight:600;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}' +
    '.hp-list li.drag{cursor:grabbing;border-color:var(--blue,#1d4ed8);box-shadow:0 8px 18px -10px rgba(29,78,216,.55);background:#eef3fe}' +
    '.hp-grip{flex:none;width:10px;height:16px;background-image:radial-gradient(currentColor 1.2px,transparent 1.3px);background-size:5px 5px;opacity:.45}' +
    '.hp-n{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.hp-mv{flex:none;width:24px;height:24px;border:1px solid var(--line,#d5dbe7);border-radius:6px;background:transparent;color:inherit;font-size:10px;line-height:1;cursor:pointer;padding:0}.hp-mv:hover{border-color:var(--blue,#1d4ed8)}.hp-mv[disabled]{opacity:.3;cursor:default}' +
    '.hp-foot{display:flex;justify-content:space-between;gap:8px;margin-top:10px}.hp-foot button{font:inherit;font-size:12.5px;font-weight:600;padding:7px 10px;border-radius:6px;border:1px solid var(--line,#d5dbe7);background:transparent;color:inherit;cursor:pointer}' +
    '.hp-foot .hp-done{background:var(--blue,#1d4ed8);border-color:var(--blue,#1d4ed8);color:#fff}';
  function css() { if (document.getElementById('hsPanesCss')) return; var s = document.createElement('style'); s.id = 'hsPanesCss'; s.textContent = CSS; document.head.appendChild(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function kids(box) { return [].filter.call(box.children, function (e) { return e.hasAttribute('data-pane'); }); }

  var mounts = {};   // one button and box for each key; a page that draws its panes again hands the new container to the same one
  function mount(box) {
    var key = box.getAttribute('data-panes-key'), host = document.querySelector(box.getAttribute('data-panes-host') || ''); if (!key || !host || box.__hp) return; box.__hp = 1;
    var old = mounts[key]; if (old && old.host === host && document.contains(old.wrap)) { old.rebind(box); return; }
    css();
    var usual = [], by = {};
    function bind(b) { box = b; by = {}; usual = kids(box).map(function (e) { var k = e.getAttribute('data-pane'); by[k] = e; return k; }); }
    bind(box);
    function all() { try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return Array.isArray(v) ? v.filter(function (k, i) { return typeof k === 'string' && v.indexOf(k) === i; }) : null; } catch (e) { return null; } }
    function saved() { var v = all(); return v ? v.filter(function (k) { return by[k]; }) : null; }
    // the order to show: the saved one, with any pane it does not name put back beside its usual neighbour
    function order() { var s = saved(); if (!s || !s.length) return usual.slice(); var out = s.slice();
      usual.forEach(function (k, i) { if (out.indexOf(k) >= 0) return; var at = -1; for (var j = i - 1; j >= 0 && at < 0; j--) at = out.indexOf(usual[j]); out.splice(at + 1, 0, k); }); return out; }
    function apply(list, quiet) {
      var now = kids(box).map(function (e) { return e.getAttribute('data-pane'); }); if (now.join('|') === list.join('|')) return;
      list.forEach(function (k) { box.appendChild(by[k]); });
      if (!quiet) try { window.dispatchEvent(new Event('hs-panes')); } catch (e) { /* an old browser: the panes still moved */ }
    }
    // a pane named in the saved order but not on the page just now (a stock page does not always have every pane) keeps its place
    function keep(list, forget) { try { if (forget) { localStorage.removeItem(key); return; }
      var was = all() || [], out = list.slice(); was.forEach(function (k, i) { if (by[k] || out.indexOf(k) >= 0) return; var at = -1; for (var j = i - 1; j >= 0 && at < 0; j--) at = out.indexOf(was[j]); out.splice(at + 1, 0, k); });
      if (out.join('|') === usual.join('|')) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(out)); } catch (e) { /* kept for this visit only */ } }
    apply(order(), true);

    var wrap = document.createElement('span'); wrap.className = 'hp-wrap'; wrap.hidden = usual.length < 2;
    wrap.innerHTML = '<button type="button" class="hp-btn" aria-haspopup="dialog" aria-expanded="false" title="Put the panes in your own order"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>Arrange</button>' +
      '<div class="hp-box" role="dialog" aria-label="Arrange the panes" hidden><p class="hp-h">Arrange the panes</p><p class="hp-s">Drag a name and release it where you want it, or use the arrows. Your order is kept on this device.</p><ol class="hp-list"></ol>' +
      '<div class="hp-foot"><button type="button" class="hp-reset">Back to the usual order</button><button type="button" class="hp-done">Done</button></div></div>';
    host.appendChild(wrap);
    mounts[key] = { wrap: wrap, host: host, rebind: function (b) { bind(b); wrap.hidden = usual.length < 2; apply(order(), true); if (!pop.hidden) { if (usual.length < 2) open(false); else draw(); } } };
    var btn = wrap.querySelector('.hp-btn'), pop = wrap.querySelector('.hp-box'), list = wrap.querySelector('.hp-list');
    function names() { return [].map.call(list.children, function (li) { return li.getAttribute('data-k'); }); }
    function draw() { var o = order();
      list.innerHTML = o.map(function (k, i) { var t = by[k].getAttribute('data-pane-title') || k;
        return '<li data-k="' + esc(k) + '"><span class="hp-grip" aria-hidden="true"></span><span class="hp-n">' + esc(t) + '</span><button type="button" class="hp-mv" data-mv="-1" aria-label="Move ' + esc(t) + ' up"' + (i === 0 ? ' disabled' : '') + '>&#9650;</button><button type="button" class="hp-mv" data-mv="1" aria-label="Move ' + esc(t) + ' down"' + (i === o.length - 1 ? ' disabled' : '') + '>&#9660;</button></li>'; }).join(''); }
    function commit() { var o = names(); keep(o); apply(o); draw(); }
    function open(on) { pop.hidden = !on; btn.setAttribute('aria-expanded', on ? 'true' : 'false'); if (!on) return; draw();
      pop.style.right = '0px'; var r = pop.getBoundingClientRect(); if (r.left < 8) pop.style.right = Math.round(r.left - 8) + 'px'; }   // not off the left edge of a narrow screen
    btn.addEventListener('click', function () { open(pop.hidden); });
    wrap.querySelector('.hp-done').addEventListener('click', function () { open(false); btn.focus(); });
    wrap.querySelector('.hp-reset').addEventListener('click', function () { keep(usual, true); apply(usual); draw(); });
    document.addEventListener('click', function (e) { if (!pop.hidden && document.contains(e.target) && !wrap.contains(e.target)) open(false); });   // (an arrow just clicked is redrawn, so it is no longer in the page: that is not a click elsewhere)
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !pop.hidden) { open(false); btn.focus(); } });
    // the arrows
    list.addEventListener('click', function (e) { var b = e.target.closest ? e.target.closest('.hp-mv') : null; if (!b || b.disabled) return; var li = b.parentNode, up = b.getAttribute('data-mv') === '-1', k = li.getAttribute('data-k');
      if (up && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling); else if (!up && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
      commit(); var again = list.querySelector('li[data-k="' + k + '"] .hp-mv[data-mv="' + (up ? '-1' : '1') + '"]'); if (again && !again.disabled) again.focus(); });
    // drag and release
    var drag = null;
    function move(e) { if (!drag || e.pointerId !== drag.id) return; var next = null, items = [].filter.call(list.children, function (x) { return x !== drag.li; });
      for (var i = 0; i < items.length; i++) { var r = items[i].getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { next = items[i]; break; } }
      if (next !== drag.li.nextElementSibling) list.insertBefore(drag.li, next);
      var box = list.getBoundingClientRect(); if (e.clientY < box.top + 18) list.scrollTop -= 12; else if (e.clientY > box.bottom - 18) list.scrollTop += 12; }
    function drop(e) { if (!drag || (e && e.pointerId !== undefined && e.pointerId !== drag.id)) return; var d = drag; drag = null; d.li.classList.remove('drag');
      document.removeEventListener('pointermove', move, true); document.removeEventListener('pointerup', drop, true); document.removeEventListener('pointercancel', drop, true);
      if (names().join('|') !== d.was) commit(); }
    list.addEventListener('pointerdown', function (e) { if (drag || e.button > 0 || (e.target.closest && e.target.closest('.hp-mv'))) return; var li = e.target.closest ? e.target.closest('li') : null; if (!li) return;
      drag = { li: li, id: e.pointerId, was: names().join('|') }; li.classList.add('drag'); e.preventDefault();
      document.addEventListener('pointermove', move, true); document.addEventListener('pointerup', drop, true); document.addEventListener('pointercancel', drop, true); });
  }
  function start() { [].forEach.call(document.querySelectorAll('[data-panes-key]'), mount); }
  window.HSPanes = { mount: mount, start: start };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
