/* Honest Screens: the AI screener, a box at the top of the Screener's filters (screener.html).
   A member describes the stocks they want in plain words. The "ai-screener" function turns the words into Screener
   settings (filters, a sector, a sort order, columns) with a one-line reason for each, and this file applies them
   through window.HSScreener, exactly as if the member had set them by hand. A new AI screen replaces the filters,
   the sort and the columns in force; "Undo" puts the earlier ones back.

   The AI never sees a stock's figures and never names a stock: it is sent the member's words and the list of
   figures the Screener can filter on, and the matching is done here, in the browser, on the figures already loaded.

   Each member has a number of AI screens a month (the function counts them). The ready-made screens that match
   what is being typed are offered underneath, and those are not counted. */
(function () {
  'use strict';
  if (window.HSAiScreener) return; window.HSAiScreener = true;
  var MIN = 6, MAX = 200, IDEAS = ['Profitable small companies with a P/E under 15 and rising sales', 'Large companies with a dividend yield over 3% and low debt', 'Technology stocks near their 52-week high with strong momentum', 'Cheap stocks with a Piotroski score of 8 or 9'];
  var STOP = { with: 1, that: 1, have: 1, and: 1, the: 1, stocks: 1, stock: 1, companies: 1, company: 1, over: 1, under: 1, than: 1, from: 1, their: 1, those: 1, which: 1, more: 1, less: 1, least: 1, most: 1, above: 1, below: 1, near: 1, good: 1, into: 1, year: 1, years: 1 };
  var S = { state: 'wait', left: null, limit: null, msg: '', err: false, res: null, prev: null, count: null, off: '' }, box = null;
  var CSS = '.ai-box{border:1px solid var(--line,#d5deee);border-radius:14px;padding:14px 16px;margin:0 0 16px;background:linear-gradient(180deg,rgba(29,78,216,.045),rgba(29,78,216,0))}' +
    '.ai-head{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin:0 0 8px}.ai-head h3{display:inline-flex;align-items:center;gap:8px;font-size:1rem;font-weight:800;margin:0}.ai-head svg{width:18px;height:18px;color:var(--blue,#1d4ed8);flex:none}' +
    '.ai-beta{font-size:.68rem;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:2px 8px;border-radius:999px;border:1px solid var(--line,#d5deee);color:var(--muted,#4a5777)}.ai-left{margin-left:auto;font-size:.8rem;color:var(--muted,#4a5777)}' +
    '.ai-in{display:flex;gap:10px;align-items:stretch}.ai-in input{flex:1 1 auto;min-width:0;font:inherit;font-size:.95rem;padding:10px 13px;border:1px solid var(--line,#d5deee);border-radius:10px;background:var(--card,#fff);color:var(--text,#111a2e)}' +
    '.ai-in input:focus{outline:2px solid var(--blue,#1d4ed8);outline-offset:1px}.ai-go{flex:none;font:inherit;font-size:.9rem;font-weight:700;padding:0 18px;min-height:42px;border-radius:10px;border:1px solid var(--blue,#1d4ed8);background:var(--blue,#1d4ed8);color:#fff;cursor:pointer}.ai-go:disabled{opacity:.55;cursor:default}' +
    '.ai-under{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;font-size:.78rem;color:var(--muted,#4a5777);margin:6px 2px 0}' +
    '.ai-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;margin:10px 0 0;font-size:.8rem;color:var(--muted,#4a5777)}.ai-chips button{font:inherit;font-size:.8rem;font-weight:600;padding:5px 11px;border-radius:999px;border:1px solid var(--line,#d5deee);background:var(--card,#fff);color:var(--text,#111a2e);cursor:pointer;text-align:left}.ai-chips button:hover{border-color:var(--blue,#1d4ed8);color:var(--blue,#1d4ed8)}' +
    '.ai-msg{margin:10px 0 0;font-size:.88rem;font-weight:600}.ai-msg.bad{color:var(--red,#c5303d)}.ai-msg.busy{color:var(--muted,#4a5777)}' +
    '.ai-why{margin:12px 0 0;border-top:1px solid var(--line,#d5deee);padding-top:12px}.ai-why h4{font-size:.92rem;font-weight:800;margin:0 0 2px}.ai-why p{font-size:.88rem;margin:0 0 8px}.ai-why ul{list-style:none;margin:0 0 8px;padding:0}.ai-why li{display:grid;grid-template-columns:minmax(150px,240px) minmax(0,1fr);gap:4px 14px;padding:6px 0;border-top:1px solid var(--line,#d5deee);font-size:.86rem}.ai-why li:first-child{border-top:0}.ai-why li b{font-weight:700}.ai-why li span{color:var(--muted,#4a5777)}' +
    '.ai-notes{font-size:.84rem;color:var(--muted,#4a5777);margin:0 0 8px;padding-left:18px}.ai-acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;font-size:.8rem;color:var(--muted,#4a5777)}.ai-acts button{font:inherit;font-size:.82rem;font-weight:700;padding:6px 13px;border-radius:999px;border:1px solid var(--line,#d5deee);background:var(--card,#fff);color:var(--text,#111a2e);cursor:pointer}.ai-acts button:hover{border-color:var(--blue,#1d4ed8);color:var(--blue,#1d4ed8)}' +
    '.ai-foot{font-size:.76rem;color:var(--muted,#4a5777);margin:10px 0 0}' +
    '@media(max-width:560px){.ai-in{flex-wrap:wrap}.ai-go{flex:1 1 100%}.ai-why li{grid-template-columns:minmax(0,1fr)}.ai-left{margin-left:0;flex-basis:100%}}';
  var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 13.8 9l5.7 1.9-5.7 1.9L12 18.5l-1.8-5.7L4.5 10.9 10.2 9 12 3.5Z"/><path d="M18.5 15.5v4M16.5 17.5h4"/></svg>';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function has(v) { return v !== null && v !== undefined && v !== '' && isFinite(+v); }
  function H() { return window.HSScreener; }
  function admin() { var A = window.HSAuth; return !!(A && A.account && A.account.role === 'admin'); }
  function names() { var m = {}; H().fields().forEach(function (f) { m[f.k] = f.name; }); return m; }
  function n(v) { var x = +v; return (x < 0 ? '\u2212' : '') + Math.abs(x).toLocaleString('en-US', { maximumFractionDigits: 4 }); }
  function range(f) { return has(f.min) && has(f.max) ? n(f.min) + ' to ' + n(f.max) : has(f.min) ? 'at least ' + n(f.min) : 'at most ' + n(f.max); }

  // ---- the function: asked with the member's own sign-in, like the site's other functions
  function ask(body) {
    var A = window.HSAuth, cfg = window.HS_AUTH || {};
    if (!A || !A.client || !A.session || !cfg.url || !cfg.key) return Promise.reject(Object.assign(new Error('Sign in as a member to use the AI screener.'), { code: 'signin' }));
    return A.client.auth.getSession().then(function (r) {
      var token = r && r.data && r.data.session ? r.data.session.access_token : (A.session && A.session.access_token);
      if (!token) throw Object.assign(new Error('Sign in as a member to use the AI screener.'), { code: 'signin' });
      return fetch(String(cfg.url).replace(/\/$/, '') + '/functions/v1/ai-screener', { method: 'POST', headers: { apikey: cfg.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (r.ok && j && j.ok) return j;
        var e = new Error(j && j.ok === false && j.message ? String(j.message).slice(0, 300) : 'The AI screener could not be reached just now. Please try again in a minute.');
        e.code = j && j.ok === false && j.code ? j.code : (r.status === 404 ? 'off' : 'failed'); if (j && has(j.left)) e.left = +j.left; if (j && has(j.limit)) e.limit = +j.limit; throw e;
      });
    });
  }

  // ---- ready-made screens whose name or description shares a word with what is being typed (these are free)
  function matching(text) {
    var words = String(text || '').toLowerCase().match(/[a-z]{4,}/g) || []; words = words.filter(function (w) { return !STOP[w]; }); if (!words.length) return [];
    return H().presets().filter(function (p) { return !p.off; }).map(function (p) { var hay = (p.name + ' ' + p.about).toLowerCase(), hits = words.filter(function (w) { return hay.indexOf(w.replace(/(ies|s)$/, '')) >= 0; }).length, inName = words.filter(function (w) { return p.name.toLowerCase().indexOf(w.replace(/(ies|s)$/, '')) >= 0; }).length; return { p: p, score: hits + inName * 2 }; })
      .filter(function (x) { return x.score > 0; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 3).map(function (x) { return x.p; });
  }

  // ---- drawing
  function draw(keepFocus) {
    box = document.getElementById('scAi'); if (!box || !H()) return;
    if (!document.getElementById('hsAiCss')) { var st = document.createElement('style'); st.id = 'hsAiCss'; st.textContent = CSS; document.head.appendChild(st); }
    if (S.off) { box.innerHTML = admin() ? '<div class="ai-box"><div class="ai-head"><h3>' + ICON + 'AI screener</h3><span class="ai-beta">Not switched on</span></div><p class="ai-foot" style="margin:0">' + esc(S.off) + ' Only you see this note; members see nothing here until it is on.</p></div>' : ''; return; }
    var old = document.getElementById('aiQ'), text = old ? old.value : '', a = document.activeElement, focused = keepFocus || (old && a === old), s0 = null, s1 = null; try { if (old && a === old) { s0 = old.selectionStart; s1 = old.selectionEnd; } } catch (e) {}
    var busy = S.state === 'busy', out = S.left === 0, h = '<div class="ai-box"><div class="ai-head"><h3>' + ICON + 'AI screener</h3><span class="ai-beta">Beta</span>' +
      (S.left !== null ? '<span class="ai-left" id="aiLeft">' + S.left + ' of ' + S.limit + ' AI screens left this month</span>' : '') + '</div>' +
      '<div class="ai-in"><input type="text" id="aiQ" maxlength="' + MAX + '" autocomplete="off" placeholder="Describe the stocks you are looking for" aria-label="Describe the stocks you are looking for" aria-describedby="aiHelp"' + (busy ? ' disabled' : '') + '>' +
      '<button type="button" class="ai-go" id="aiGo"' + (busy || out || S.state === 'wait' ? ' disabled' : '') + '>' + (busy ? 'Reading\u2026' : 'Screen') + '</button></div>' +
      '<div class="ai-under"><span id="aiHelp">Name figures, sizes, sectors or conditions. Shift + A jumps here.</span><span id="aiCount">0 / ' + MAX + '</span></div>' +
      '<div id="aiMatch"></div>' +
      (S.res || busy ? '' : '<div class="ai-chips" id="aiIdeas"><span>Try:</span>' + IDEAS.map(function (t, i) { return '<button type="button" data-idea="' + i + '">' + esc(t) + '</button>'; }).join('') + '</div>') +
      (S.msg ? '<p class="ai-msg' + (S.err ? ' bad' : busy ? ' busy' : '') + '" role="status">' + esc(S.msg) + '</p>' : '');
    if (S.res) {
      var sp = S.res.spec, nm = names(), rows = sp.filters.map(function (f) { return '<li><b>' + esc(nm[f.k] || f.k) + ': ' + range(f) + '</b><span>' + esc(f.why || '') + '</span></li>'; });
      if (sp.sec) rows.push('<li><b>Sector: ' + esc(sp.sec) + '</b><span>Only companies in this sector.</span></li>');
      if (sp.q) rows.push('<li><b>Search: ' + esc(sp.q) + '</b><span>Matches the ticker, the company name or the industry.</span></li>');
      if (sp.ta) rows.push('<li><b>Trendlines and patterns: ' + (sp.ta > 0 ? 'Bullish' : 'Bearish') + '</b><span>The chart reading from the last weekly update.</span></li>');
      if (sp.ew) rows.push('<li><b>Elliott wave: ' + (sp.ew > 0 ? 'Bullish' : 'Bearish') + '</b><span>The wave reading from the last weekly update.</span></li>');
      if (sp.sort) rows.push('<li><b>Sorted by ' + esc(nm[sp.sort.k] || sp.sort.k) + '</b><span>' + (sp.sort.dir > 0 ? 'Lowest first.' : 'Highest first.') + '</span></li>');
      if (sp.cols && sp.cols.length) rows.push('<li><b>Columns added</b><span>' + esc(sp.cols.map(function (k) { return nm[k] || k; }).join('; ')) + '</span></li>');
      h += '<div class="ai-why" id="aiWhy"><h4>Explanation</h4><p>' + esc(S.res.message || 'These settings were applied.') + (has(S.count) ? ' <b>' + (+S.count).toLocaleString('en-US') + (+S.count === 1 ? ' company matches.' : ' companies match.') + '</b>' : '') + '</p><ul>' + rows.join('') + '</ul>' +
        (S.res.notes && S.res.notes.length ? '<ul class="ai-notes" style="list-style:disc">' + S.res.notes.map(function (t) { return '<li style="display:list-item;border:0;padding:2px 0">' + esc(t) + '</li>'; }).join('') + '</ul>' : '') +
        '<div class="ai-acts">' + (S.prev ? '<button type="button" id="aiUndo">Undo</button>' : '') + '<button type="button" id="aiClose">Hide explanation</button><span>Every setting above can be changed in the filters below.</span></div></div>';
    }
    h += '<p class="ai-foot">The AI only turns your words into this Screener\u2019s settings. It does not pick stocks or give advice, and it can misread a request, so check the filters it set.</p></div>';
    box.innerHTML = h;
    var q = document.getElementById('aiQ'); if (q) { q.value = text; if (focused && !busy) { q.focus(); try { if (s0 !== null) q.setSelectionRange(s0, s1); } catch (e) {} } }
    typed();
  }
  function typed() {
    var q = document.getElementById('aiQ'), c = document.getElementById('aiCount'), m = document.getElementById('aiMatch'); if (!q) return;
    if (c) c.textContent = q.value.length + ' / ' + MAX;
    if (m) { var list = S.state === 'busy' ? [] : matching(q.value); m.innerHTML = list.length ? '<div class="ai-chips"><span>Ready-made screens that match, not counted:</span>' + list.map(function (p) { return '<button type="button" data-ready="' + p.i + '"' + (p.about ? ' title="' + esc(p.about) + '"' : '') + '>' + esc(p.name) + '</button>'; }).join('') + '</div>' : ''; }
  }

  // ---- running a screen
  function apply(spec) {
    var s = H().get(), keys = [];
    s.q = spec.q || ''; s.sec = spec.sec || ''; s.ta = spec.ta || 0; s.ew = spec.ew || 0;
    s.filters = spec.filters.map(function (f) { return { k: f.k, min: has(f.min) ? +f.min : null, max: has(f.max) ? +f.max : null }; });
    s.sort = spec.sort ? { k: spec.sort.k, dir: spec.sort.dir === 1 ? 1 : -1 } : { k: 'ov', dir: -1 };
    // the filtered figures show by themselves; columns the AI added sit after them
    if (spec.cols && spec.cols.length) { s.filters.forEach(function (f) { if (keys.indexOf(f.k) < 0) keys.push(f.k); }); if (spec.sort && keys.indexOf(spec.sort.k) < 0) keys.push(spec.sort.k); spec.cols.forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); s.cols = keys.filter(function (k) { return k !== 'p' && k !== 'ov'; }).slice(0, 8); }
    else s.cols = null;
    return H().set(s);
  }
  function go() {
    var q = document.getElementById('aiQ'), text = q ? q.value.replace(/\s+/g, ' ').trim() : ''; if (S.state === 'busy' || S.state === 'wait') return;
    if (text.length < MIN) { S.msg = 'Describe the stocks in a few more words, at least ' + MIN + ' characters.'; S.err = true; draw(true); return; }
    S.state = 'busy'; S.msg = 'Reading your request\u2026'; S.err = false; S.res = null; draw();
    ask({ action: 'screen', prompt: text.slice(0, MAX), fields: H().fields(), sectors: H().sectors(), charts: H().charts() }).then(function (j) {
      S.state = 'idle'; if (has(j.left)) { S.left = +j.left; S.limit = +j.limit; }
      if (!j.understood || !j.spec) { S.msg = j.message || 'That could not be turned into filters. Try naming a figure, a size, a sector or a condition.'; S.err = true; S.res = null; draw(true); return; }
      var before = H().get(), count = apply(j.spec);
      S.prev = before; S.count = count; S.res = { message: j.message, spec: j.spec, notes: j.notes || [] }; S.msg = ''; S.err = false; draw(true);
    }, function (e) {
      S.state = 'idle'; if (e && has(e.left)) { S.left = +e.left; if (has(e.limit)) S.limit = +e.limit; }
      if (e && (e.code === 'off' || e.code === 'setup' || e.code === 'key' || e.code === 'model')) { S.off = offText(e.code); draw(); return; }
      S.msg = e && e.message ? e.message : 'The AI screener could not be reached just now. Please try again in a minute.'; S.err = true; draw(true);
    });
  }
  function offText(code) { return code === 'off' ? 'The "ai-screener" function is not deployed yet, or its OPENAI_API_KEY secret is not set.' : code === 'setup' ? 'The database step for the AI screener has not been run yet (supabase-step36-ai-screener.sql).' : code === 'key' ? 'The AI service refused the key in the OPENAI_API_KEY secret.' : 'The AI service does not know the model named in the function (or in the AI_SCREENER_MODEL secret).'; }

  function start() {
    if (!H() || !document.getElementById('scAi')) return;
    draw();
    if (S.started) return; S.started = true;
    ask({ action: 'left' }).then(function (j) { S.state = 'idle'; S.left = +j.left; S.limit = +j.limit; if (has(j.min)) MIN = +j.min; if (has(j.max)) MAX = +j.max; draw(); },
      function (e) { if (e && (e.code === 'off' || e.code === 'setup' || e.code === 'key' || e.code === 'model')) S.off = offText(e.code); else if (e && e.code === 'signin') S.off = 'Sign in as a member to use the AI screener.'; else { S.state = 'idle'; } draw(); });
  }
  document.addEventListener('hs-screener-ready', start);
  document.addEventListener('click', function (e) {
    var c = function (sel) { return e.target.closest ? e.target.closest(sel) : null; }, b; if (!c('#scAi')) return;
    if (c('#aiGo')) { go(); return; }
    if ((b = c('button[data-idea]'))) { var q = document.getElementById('aiQ'); if (q) { q.value = IDEAS[+b.getAttribute('data-idea')] || ''; q.focus(); typed(); } return; }
    if ((b = c('button[data-ready]'))) { var real = document.querySelector('#scPresets button[data-preset="' + b.getAttribute('data-ready') + '"], #scBargains button[data-preset="' + b.getAttribute('data-ready') + '"]'); if (real && !real.disabled) { S.res = null; S.msg = ''; real.click(); draw(); } return; }
    if (c('#aiUndo')) { if (S.prev) { H().set(S.prev); S.prev = null; S.res = null; S.msg = 'The earlier filters are back.'; S.err = false; draw(true); } return; }
    if (c('#aiClose')) { S.res = null; draw(true); }
  });
  document.addEventListener('input', function (e) { if (e.target && e.target.id === 'aiQ') { if (S.msg && S.err) { S.msg = ''; S.err = false; var m = document.querySelector('#scAi .ai-msg'); if (m) m.parentNode.removeChild(m); } typed(); } });
  document.addEventListener('keydown', function (e) {
    var t = e.target, tag = t && t.tagName;
    if (t && t.id === 'aiQ' && e.key === 'Enter') { e.preventDefault(); go(); return; }
    // Shift + A, when nothing is being typed anywhere: jump to the AI box
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'A' || e.key === 'a') && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !(t && t.isContentEditable)) { var q = document.getElementById('aiQ'); if (q && !q.disabled) { e.preventDefault(); q.focus(); if (q.scrollIntoView) q.scrollIntoView({ block: 'center' }); } }
  });
  if (H() && document.getElementById('scAi')) start();
})();
