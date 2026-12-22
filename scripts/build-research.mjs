// Honest Screens: collects what a research report needs, for every report that is waiting ("queued").
//
// It runs at the end of the morning job (build-stock-data.mjs), only when the database key is set:
//   1. takes the figures the job just worked out for the stock, plus the latest quarter against a year earlier;
//   2. downloads the company's latest annual report, quarterly report and earnings release from the SEC
//      and keeps the parts that say what the business does and what is driving its numbers;
//   3. saves both on the report and marks it "ready". The database then tells the writer (n8n) to draft it.
//
// It also works out the rating and the twelve-month price target the report is written around (ratingView below).
// Both come from fixed rules applied to the figures, so the writer explains a view; it does not invent one.
//
// Nothing is written by AI here. This step only gathers facts.

import { createRequire } from 'node:module';
// the scorecard formulas live in ranks.js, the same file the stock page uses
let Ranks = null; try { Ranks = createRequire(import.meta.url)('../ranks.js'); } catch (e) { Ranks = null; }

const DAY = 86400000;
const T = (s) => Date.parse(s + 'T00:00:00Z');
const days = (x) => (T(x.end) - T(x.start)) / DAY;
const byEnd = (a, b) => (a.end < b.end ? -1 : 1);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = (iso) => { const p = iso.split('-'); return MONTHS[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; };
const shortDate = (iso) => { const p = iso.split('-'); return MONTHS[+p[1] - 1].slice(0, 3) + ' ' + (+p[2]) + ', ' + p[0]; };

const NAMED = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201d', ldquo: '\u201c', mdash: '\u2014', ndash: '\u2013', bull: '\u2022', reg: '\u00ae', trade: '\u2122', hellip: '\u2026', sect: '\u00a7' };
// Plain text from a filing's HTML: drops the hidden data block, scripts and tags, keeps paragraph breaks.
export function htmlToText(html) {
  let s = String(html || '')
    .replace(/<ix:header[\s\S]*?<\/ix:header>/gi, ' ')
    .replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|tr|li|h[1-6]|table)\s*>|<br\s*\/?>/gi, '\n')
    .replace(/<\/t[dh]\s*>/gi, ' ')
    .replace(/<[^>]*>/g, '');
  s = s.replace(/&#x([0-9a-f]+);/gi, (m, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return ' '; } })
    .replace(/&#(\d+);/g, (m, d) => { try { return String.fromCodePoint(+d); } catch (e) { return ' '; } })
    .replace(/&([a-z]+);/gi, (m, n) => (n.toLowerCase() in NAMED ? NAMED[n.toLowerCase()] : ' '));
  return s.replace(/[\u00a0\u2007\u202f\t]+/g, ' ').replace(/ {2,}/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The longest stretch of text that starts at one of the "start" headings and runs to the next "end" heading.
// (A filing names every section twice, once in its table of contents; the real section is the long one.)
export function cut(text, startRe, endRe, max) {
  const starts = [...text.matchAll(startRe)].map((m) => m.index), ends = [...text.matchAll(endRe)].map((m) => m.index);
  let best = null;
  for (const s of starts) {
    const e = ends.find((x) => x > s);
    const len = (e === undefined ? text.length : e) - s;
    if (!best || len > best.len) best = { s, len };
  }
  if (!best || best.len < 1500) return null;
  return text.slice(best.s, best.s + Math.min(best.len, max)).trim();
}
const SEP = '\\s*[.:\\u2014\\u2013-]?\\s*';
// headings sit at the start of a line; a mention of "Item 1A" in the middle of a sentence is not a heading
const re = (s) => new RegExp('^[ \\t]*(?:' + s.replace(/ /g, '\\s+').replace(/~/g, SEP) + ')', 'gim');
const PARTS = {
  annual: {
    business: [re('item 1~business'), re('item 1a~risk factors|item 2~properties')],
    mda: [re('item 7~management[\u2019\']?s discussion'), re('item 7a~quantitative|item 8~financial statements')]
  },
  foreign: {
    business: [re('item 4~information on the company'), re('item 4a~unresolved|item 5~operating')],
    mda: [re('item 5~operating and financial review'), re('item 6~directors')]
  },
  quarterly: { mda: [re('item 2~management[\u2019\']?s discussion'), re('item 3~quantitative|item 4~controls')] }
};
export function sectionsOf(form, text, max = 28000) {
  const kind = form === '10-Q' ? 'quarterly' : (form === '20-F' || form === '40-F') ? 'foreign' : 'annual', out = {};
  for (const [name, pair] of Object.entries(PARTS[kind])) out[name] = cut(text, pair[0], pair[1], max);
  return out;
}

// The newest annual report, the quarterly report if it is newer, and the newest earnings release.
export function pickFilings(subs) {
  const R = subs && subs.filings && subs.filings.recent; if (!R || !R.form) return {};
  const at = (i) => { const acc = R.accessionNumber[i].replace(/-/g, ''), base = 'https://www.sec.gov/Archives/edgar/data/' + Number(subs.cik) + '/' + acc; return { form: R.form[i], date: R.filingDate[i], doc: R.primaryDocument[i], base, url: base + '/' + R.primaryDocument[i] }; };
  const out = {};
  for (let i = 0; i < R.form.length; i++) {
    const f = R.form[i], items = (R.items && R.items[i]) || '';
    if (!out.annual && (f === '10-K' || f === '20-F' || f === '40-F')) out.annual = at(i);
    else if (!out.quarterly && !out.annual && f === '10-Q') out.quarterly = at(i);
    else if (!out.earnings && f === '8-K' && /(^|,)\s*2\.02/.test(items)) out.earnings = at(i);
    else if (!out.note6k && f === '6-K') out.note6k = at(i);
    if (out.annual && out.earnings) break;
  }
  if (!out.earnings && out.note6k) out.earnings = out.note6k;
  delete out.note6k;
  return out;
}
// In an earnings filing the press release is an exhibit (99.1), not the cover page.
export function exhibitName(index, primary) {
  const items = (index && index.directory && index.directory.item) || [];
  const c = items.filter((x) => /\.html?$/i.test(x.name) && x.name !== primary && /ex[-_]?99|exhibit[-_]?99|99[-_.]?1/i.test(x.name))
    .sort((a, b) => (+b.size || 0) - (+a.size || 0));
  return c.length ? c[0].name : null;
}

// The latest three months against the same three months a year earlier. Companies do not report the
// fourth quarter on its own, so it is worked out as the full year less the first nine months.
function quarterly(s) {
  const direct = s.items.filter((x) => x.start && days(x) >= 80 && days(x) <= 100);
  const years = s.items.filter((x) => x.start && days(x) >= 350 && days(x) <= 380);
  const derived = [];
  for (const fy of years) {
    if (direct.some((q) => Math.abs(T(q.end) - T(fy.end)) <= 6 * DAY)) continue;
    const ytd = s.items.find((x) => x.start && Math.abs(T(x.start) - T(fy.start)) <= 6 * DAY && days(x) >= 255 && days(x) <= 290);
    if (ytd) derived.push({ start: ytd.end, end: fy.end, val: fy.val - ytd.val });
  }
  return direct.concat(derived).sort(byEnd);
}
export function latestQuarter(facts, series, TAGS) {
  const pair = (names, end) => {
    const q = quarterly(series(facts, names)); if (!q.length) return null;
    const cur = end ? q.find((x) => Math.abs(T(x.end) - T(end)) <= 6 * DAY) : q[q.length - 1]; if (!cur) return null;
    const prev = q.find((x) => Math.abs(T(x.end) - (T(cur.end) - 365 * DAY)) <= 10 * DAY); if (!prev) return null;
    return { end: cur.end, vals: [prev.val, cur.val] };
  };
  const rev = pair(TAGS.rev); if (!rev) return null;
  const oi = pair(TAGS.oi, rev.end), ni = pair(TAGS.ni, rev.end);
  return { end: rev.end, label: longDate(rev.end), rev: rev.vals, oi: oi ? oi.vals : null, ni: ni ? ni.vals : null };
}

// A compact set of figures for the writer. Every number the writer may use is in here or in the filing excerpts.
// The rating and price target for a report. Fixed rules, the same for every stock:
//   price target  the price closes half of the gap to our fair value estimate within twelve months, and the figures
//                 grow at the rate the fair value estimate already assumes: (price + fair value) / 2 x (1 + growth)
//   Overweight    at least 15% upside to the target and an overall scorecard of 50 or more
//   Underweight   the target is 10% or more below the price, or the overall scorecard is under 35
//   Neutral       anything else
// A stock with no fair value estimate (too little history, or figures not in US dollars) gets no rating and no target.
export function ratingView(d, today = new Date()) {
  const f = d.fv, price = d.price;
  if (!f || !(f.perShare > 0) || !(price > 0)) return null;
  const r = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n, k = 1 + (f.g || 0) / 100, fair = f.perShare;
  const raw = (price + fair) / 2 * k, target = raw >= 20 ? Math.round(raw) : Math.round(raw * 2) / 2, upside = r((target / price - 1) * 100, 1);
  let card = null; try { card = Ranks && Ranks.scorecard ? Ranks.scorecard(d) : null; } catch (e) { card = null; }
  const overall = card && card.overall ? card.overall.score : null;
  const rating = upside >= 15 && (overall === null || overall >= 50) ? 'Overweight' : upside <= -10 || (overall !== null && overall < 35) ? 'Underweight' : 'Neutral';
  const t = new Date(today), names = { rev: 'timesSales', ni: 'timesEarnings', fcf: 'timesFreeCashFlow' }, mult = {};
  for (const key of Object.keys(f.mult || {})) mult[names[key] || key] = f.mult[key];
  // the prices at which the upside would cross the two lines, everything else unchanged
  const cross = (u) => { const den = 2 * (1 + u / 100) - k; return den > 0 ? r(fair * k / den) : null; };
  const ranks = {}; if (card) for (const x of card.ranks) if (x.rank !== null) ranks[x.name] = x.rank;
  return {
    rating, priceTarget: target, targetDate: MONTHS[t.getUTCMonth()] + ' ' + (t.getUTCFullYear() + 1), price, priceDate: d.priceDate || null, upsidePct: upside,
    howTheTargetIsSet: {
      fairValuePerShareToday: fair, multiplesTheMarketHasUsuallyPaid: mult, yearsOfHistoryBehindThem: f.years, growthAssumedPctPerYear: f.g || 0,
      fairValuePerShareInTwelveMonths: r(fair * k), priceInTwelveMonthsIfTodaysMultiplesHold: r(price * k),
      assumption: 'Within twelve months the price closes half of the gap to the fair value estimate, while sales, earnings and cash flow grow at the assumed rate. The target is the midpoint of the two twelve-month figures, rounded.'
    },
    scorecard: card ? { overallOutOf100: overall, ranksOutOf10: ranks } : null,
    ratingRule: 'Overweight: at least 15% upside to the price target and an overall scorecard of 50 or more out of 100. Underweight: the price target is 10% or more below the price, or the overall scorecard is under 35. Neutral: anything else.',
    ratingWouldChange: { overweightNeedsPriceBelow: cross(15), underweightIfPriceAbove: cross(-10) }
  };
}

export function digest(d, peers, today) {
  const p = d.pos || {};
  return {
    view: ratingView(d, today),
    ticker: d.t, company: p.n || d.name, legalName: d.name, industry: d.sic || null, exchange: d.exch || null,
    price: d.price, priceDate: d.priceDate, figuresBasis: d.basis, figuresThrough: d.periodEnd,
    position: { opened: p.d || null, openPrice: p.open || null, lastPrice: p.last || null, weightPctOfBook: p.w == null ? null : p.w, group: p.group || null, notes: p.notes || '' },
    valuation: d.hdr || null, trailingTwelveMonths: d.income || null, marginsAndReturnsPct: d.profit || null, growthPctPerYear: d.growth || null,
    fiscalYears: (d.hist || []).map((h) => ({ fiscalYearEnd: h.fy, revenue: h.rev, netIncome: h.ni, freeCashFlow: h.fcf, grossMarginPct: h.gm, operatingMarginPct: h.om })),
    fairValueEstimate: d.fv ? { perShare: d.fv.perShare, priceGapPct: d.fv.gap, multiplesUsed: d.fv.mult, yearsOfHistory: d.fv.years, marketValueNow: d.fv.now ? d.fv.now[2] : null, fairValueNow: d.fv.now ? d.fv.now[1] : null } : null,
    checks: (d.checks || []).map((c) => (c.lvl === 'warn' ? 'Caution: ' : 'Good: ') + c.text),
    latestQuarter: d.q ? { threeMonthsEnded: d.q.label, revenue: { yearEarlier: d.q.rev[0], latest: d.q.rev[1] }, operatingIncome: d.q.oi ? { yearEarlier: d.q.oi[0], latest: d.q.oi[1] } : null, netIncome: d.q.ni ? { yearEarlier: d.q.ni[0], latest: d.q.ni[1] } : null } : null,
    peers: (peers || []).map((x) => ({ ticker: x.t, company: (x.pos && x.pos.n) || x.name, operatingMarginPct: x.profit ? x.profit.om : null, revenueGrowth5yPct: x.growth && x.growth.rev ? x.growth.rev.y5 : null }))
  };
}
const slim = (x) => ({ t: x.t, name: x.name, pos: x.pos ? { n: x.pos.n } : undefined, profit: x.profit ? { om: x.profit.om } : undefined, growth: x.growth && x.growth.rev ? { rev: { y5: x.growth.rev.y5 } } : undefined });

async function collect(ctx, rep) {
  const { db, get, getText, built, raw, cikOf, buildStock, series, TAGS } = ctx, t = rep.ticker;
  const data = built[t], src = raw[t];
  if (!data) throw new Error(t + ' is not an open position, so there are no figures for it yet. Add it under Portfolio first, then ask for the report again.');
  if (data.noData || !src) throw new Error(t + ' does not file financial statements with the SEC, so a report cannot be drafted automatically.');
  const work = ((await db.call('GET', 'report_work?report_id=eq.' + rep.id + '&select=peer_tickers')) || [])[0] || {};
  const q = latestQuarter(src.facts, series, TAGS);
  const full = { ...data, q: q || undefined };
  // peers: the ones asked for, or up to three other holdings in the same industry
  let want = (work.peer_tickers || []).filter((x) => x !== t);
  if (!want.length) want = Object.keys(built).filter((k) => k !== t && !built[k].noData && data.sic && built[k].sic === data.sic).slice(0, 3);
  const peers = [];
  for (const p of want.slice(0, 5)) {
    try {
      let pd = built[p];
      if (!pd && cikOf[p]) {
        const id = String(cikOf[p]).padStart(10, '0');
        const subs = await get('https://data.sec.gov/submissions/CIK' + id + '.json');
        const facts = (await get('https://data.sec.gov/api/xbrl/companyfacts/CIK' + id + '.json')) || { facts: {} };
        pd = buildStock({ t: p, n: '', price: null, priceDate: data.priceDate }, facts, subs);
      }
      if (pd && !pd.noData && pd.profit && pd.profit.om != null) peers.push(slim(pd));
    } catch (e) { /* a peer that cannot be worked out is left out */ }
  }
  // filings
  const f = pickFilings(src.subs), texts = { figures: digest(full, peers) }, sources = [];
  const add = (key, filing, label, text) => { if (text) { texts[key] = { label, url: filing.url, text }; if (!sources.some((s) => s.url === filing.url)) sources.push({ label, url: filing.url }); } };
  if (f.earnings) {
    try {
      const ex = exhibitName(await get(f.earnings.base + '/index.json'), f.earnings.doc), url = f.earnings.base + '/' + (ex || f.earnings.doc);
      const txt = htmlToText(await getText(url));
      add('release', { url }, (f.earnings.form === '6-K' ? 'Report on Form 6-K, ' : 'Earnings release, ') + shortDate(f.earnings.date), txt.length > 800 ? txt.slice(0, 22000) : null);
    } catch (e) { /* the report can still be written without it */ }
  }
  for (const key of ['quarterly', 'annual']) {
    const fl = f[key]; if (!fl) continue;
    try {
      const txt = htmlToText(await getText(fl.url)), parts = sectionsOf(fl.form, txt), label = 'Form ' + fl.form + ', filed ' + shortDate(fl.date);
      if (key === 'quarterly') add('quarter', fl, label, parts.mda || txt.slice(0, 20000));
      else { add('annual_business', fl, label, parts.business); add('annual_mda', fl, label, parts.mda); if (!parts.business && !parts.mda) add('annual_mda', fl, label, txt.slice(Math.min(15000, Math.floor(txt.length / 10)), Math.min(15000, Math.floor(txt.length / 10)) + 28000)); }
    } catch (e) { /* skip a filing that cannot be read */ }
  }
  return { data: full, peers, sources, texts };
}

// Gathers the figures and filings for every queued report. One report failing never stops the others.
export async function prepareReports(ctx) {
  const { db, log = console.log } = ctx;
  const queued = (await db.call('GET', 'reports?status=eq.queued&select=id,slug,ticker&order=id.asc')) || [];
  const done = [];
  for (const rep of queued) {
    const min = { Prefer: 'return=minimal' };
    try {
      const out = await collect(ctx, rep);
      await db.call('PATCH', 'report_work?report_id=eq.' + rep.id, { texts: out.texts, error: '' }, min);
      await db.call('PATCH', 'reports?id=eq.' + rep.id + '&status=eq.queued', { data: out.data, peers: out.peers, sources: out.sources, status: 'ready' }, min);
      const have = ['release', 'quarter', 'annual_business', 'annual_mda'].filter((k) => out.texts[k]);
      log('Research ' + rep.ticker + ': ready for the writer (' + (have.length ? have.join(', ') : 'figures only, no filing text found') + ', ' + out.peers.length + ' peers)');
      done.push({ slug: rep.slug, ok: true });
    } catch (e) {
      const why = String((e && e.message) || e).slice(0, 400);
      try { await db.call('PATCH', 'report_work?report_id=eq.' + rep.id, { error: why }, min); await db.call('PATCH', 'reports?id=eq.' + rep.id + '&status=eq.queued', { status: 'failed' }, min); } catch (e2) { /* reported below */ }
      log('Research ' + rep.ticker + ': not prepared. ' + why);
      done.push({ slug: rep.slug, ok: false, why });
    }
  }
  return done;
}
