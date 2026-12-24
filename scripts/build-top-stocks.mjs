// Honest Screens: the list of top ranked stocks, and the figures behind the Screener page.
//
// Run by .github/workflows/top-stocks.yml (weekly, after the close). It takes the largest US-listed companies
// (the SEC's list of companies is in order of size), gets each one's closing price from Marketstack and its
// filings from the SEC, works out the same figures the stock pages show, and keeps the 500 with the best score.
//
// The score is the plain average of three parts, each from 0 to 100:
//   rank       the overall score on the scorecard (financial strength, profitability, growth, value and
//              momentum), the same figure the stock's own page shows
//   Graham     how the price compares with the Graham number: 100 when the price is 60% of it or less,
//              0 when the price is four times it or more
//   discount   how far the price is below the projected price, the middle of our fair value range three
//              years out: 100 at a 60% discount or more, 0 when the price is at or above it
//
// Left out, because the figures do not suit them or cannot be worked out: banks, insurers and other financial
// companies (their balance sheets do not fit the scorecard), companies that do not report in US dollars or
// whose listed share is not one ordinary share, shares under $5, companies worth less than $1 billion, and
// companies with no Graham number (losses or negative book value) or no fair value estimate (under five years of history).
//
// Three more things come out of the same run:
//   the Screener   one compact row of figures for every company worked out (not only the 500 kept), saved for the
//                  Screener page, where a member filters and sorts them in the browser
//   chart reading  six months of daily prices for every company with a closing price (about 13 requests per hundred
//                  companies, some 260 a run), read by the same rules as the chart on a stock's page: whether its
//                  trendlines and patterns lean bullish or bearish, the Elliott wave count, the price that count
//                  points to and the price at which it stops being valid. These go into the Screener rows.
//   ready pages    the first 200 of the list are asked for through the site's own "stock-lookup" function, so that
//                  each one's stock page opens at once instead of being built on the first click (that asks
//                  Marketstack for each stock's price history: about three requests a stock). The rest of the list
//                  is built on the first click, as any other stock is.
//
// The Marketstack key and the database key come from GitHub secrets and are never printed.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import { buildStock, database, readAuthConfig } from './build-stock-data.mjs';
import { msGet, msSymbol } from './update-prices.mjs';

const Ranks = createRequire(import.meta.url)('../ranks.js');   // the scorecard, Graham number and fair value range, as on the stock page
const Chart = createRequire(import.meta.url)('../chart.js');   // the chart reading and the Elliott wave count, as on the stock page
export const UNIVERSE = 2000, KEEP = 500, WARM = 200;
export const CHART_DAYS = 183;   // the stock page's chart opens on six months of daily bars; the reading is of that view
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (iso) => { const p = String(iso).slice(0, 10).split('-'); return MON[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; };
const clamp = (v) => Math.max(0, Math.min(1, v));
const r = (v, n = 2) => Math.round(v * 10 ** n) / 10 ** n;

// The score for one company, or null when it is left out. d is a summary from buildStock; sic is the SEC industry code.
export function scoreOne(d, sic) {
  if (!d || d.noData || (d.cur || 'USD') !== 'USD' || !(d.price >= 5) || !d.hdr || !(d.hdr.mcap >= 1e9)) return null;
  if (sic >= 6000 && sic <= 6799) return null;
  let card = null, ranks = null; try { card = Ranks.scorecard(d); ranks = Ranks.compute(d); } catch (e) { return null; }
  if (!card || !card.overall || !ranks || !ranks.graham || ranks.graham.gap === null || !ranks.range || !(ranks.range.mid > 0)) return null;
  const ratio = d.price / ranks.graham.value, gScore = clamp(1 - Math.log(ratio / 0.6) / Math.log(4 / 0.6)) * 100;
  const disc = (1 - d.price / ranks.range.mid) * 100, dScore = clamp(disc / 60) * 100;
  return {
    t: d.t, n: String(d.name || d.t).slice(0, 80), ind: d.sic ? String(d.sic).slice(0, 60) : '', p: r(d.price), mc: Math.round(d.hdr.mcap),
    s: r((card.overall.score + gScore + dScore) / 3, 1),
    o: card.overall.score, ol: card.overall.light,
    g: r(ranks.graham.value), gp: r(ranks.graham.gap, 1), gs: Math.round(gScore),
    m: r(ranks.range.mid), d: r(disc, 1), ds: Math.round(dScore), y: ranks.range.years
  };
}

// ---- the Screener: one row of figures per company, as an array in the order of SCREEN_COLS (smaller than objects)
export const SCREEN_COLS = ['t', 'n', 'ind', 'sec', 'ex', 'p', 'mc', 'rev', 'ni',
  'pe', 'pb', 'ps', 'pfcf', 'evEbitda', 'yld', 'payout',
  'gm', 'om', 'nm', 'fcfm', 'roe', 'roa', 'roic',
  'rev1', 'rev3', 'rev5', 'ni1', 'ni3', 'ni5',
  'de', 'cur', 'ic', 'alt', 'fs',
  'ov', 'rS', 'rP', 'rG', 'rV', 'rM', 'saf', 'pred', 'pers',
  'g', 'gp', 'm', 'd', 'm6', 'y1', 's', 'q',
  'ta', 'tan', 'ew', 'ewn', 'ewq', 'ewt', 'ewi'];

// ---- the chart reading of one company, from its daily bars [[date, open, high, low, close], ...] in any order.
// It reads the last six months, the view the stock page's chart opens on, with the page's own rules (chart.js):
//   ta   1 when the trendline shape and the patterns found lean bullish and none leans bearish, -1 the other way round,
//        0 when there is nothing or they disagree          tan  the name of the pattern or shape behind it
//   ew   the Elliott wave count: 1 when the wave under way points up, -1 down, 0 for a pause (waves 4 and B); null without a count
//   ewn  the wave under way ('3', '4', '5', 'A', 'B', 'C')   ewq  how closely the count fits: 3 close, 2 fair, 1 loose
//   ewt  the price the wave under way usually reaches: the middle one of the count's targets
//   ewi  the price at which the count stops being valid
// Returns null when there are too few bars to read.
export function chartRead(rows) {
  let bars; try { bars = Chart.prepare(rows).bars; } catch (e) { return null; }
  const n = bars.length; if (n < 40) return null;
  const b = n - 1, t0 = bars[b].t - CHART_DAYS * 86400000; let a = 0; while (a < b && bars[a].t < t0) a++;
  if (b - a + 1 < 40) return null;
  const S = Chart.series(bars), out = { ta: null, tan: '', ew: null, ewn: '', ewq: null, ewt: null, ewi: null };
  let R = null, W = null;
  try { R = Chart.analyse(S, a, b); } catch (e) { R = null; }
  try { W = Chart.waves(S, a, b); } catch (e) { W = null; }
  if (R) {
    const items = (R.patterns || []).concat(R.shape ? [R.shape] : []), up = items.filter((x) => x.bias === 'bullish'), dn = items.filter((x) => x.bias === 'bearish');
    out.ta = up.length && !dn.length ? 1 : dn.length && !up.length ? -1 : 0;
    const named = out.ta === 1 ? up[0] : out.ta === -1 ? dn[0] : items[0];
    out.tan = named ? String(named.name).slice(0, 40) : '';
  }
  if (W && W.ok) {
    out.ew = W.bias === 'bullish' ? 1 : W.bias === 'bearish' ? -1 : 0;
    out.ewn = String(W.stage || '').slice(0, 2); out.ewq = W.quality === 'close' ? 3 : W.quality === 'fair' ? 2 : 1;
    const targets = (W.levels || []).filter((l) => l.kind !== 'invalid' && l.p > 0).map((l) => l.p).sort((x, y) => x - y), stop = (W.levels || []).filter((l) => l.kind === 'invalid' && l.p > 0)[0];
    if (targets.length) out.ewt = r(targets[Math.floor((targets.length - 1) / 2)], 2);
    if (stop) out.ewi = r(stop.p, 2);
  }
  return out;
}
// An approximate sector from the SEC's industry code, for one simple filter (the industry description is kept as well).
export function sectorOf(sic) {
  const c = +sic || 0, within = (a, b) => c >= a && c <= b;
  if (!c) return '';
  if (c === 6798 || within(6500, 6599)) return 'Real estate';
  if (within(6000, 6799)) return 'Financials';
  if (within(4900, 4999)) return 'Utilities';
  if (within(1200, 1399) || within(2900, 2999) || within(4610, 4619) || c === 5171 || c === 5172) return 'Energy';
  if (within(2830, 2836) || within(3840, 3851) || within(8000, 8099) || c === 5122 || c === 5047 || c === 8731 || c === 6324) return 'Health care';
  if (within(3570, 3579) || within(3660, 3679) || within(7370, 7379) || within(3810, 3829) || c === 3559 || c === 3690 || c === 5045 || c === 5065) return 'Technology';
  if (within(4800, 4899) || within(2700, 2799) || within(7800, 7841) || c === 7310 || c === 7311) return 'Communication';
  if (within(100, 999) || within(2000, 2199) || within(2840, 2844) || within(5400, 5499) || c === 5140 || c === 5141 || c === 5150 || c === 5912) return 'Consumer staples';
  if (within(1000, 1099) || within(1400, 1499) || within(2400, 2499) || within(2600, 2699) || within(2800, 2899) || within(3200, 3399)) return 'Materials';
  if (within(2200, 2399) || within(2500, 2599) || within(3000, 3199) || within(3630, 3659) || within(3700, 3716) || c === 3751 || within(3900, 3999) || within(5000, 5999) || within(7000, 7299) || within(7500, 7549) || within(7900, 7999) || within(8200, 8299)) return 'Consumer discretionary';
  if (within(1500, 1799) || within(3400, 3599) || within(3600, 3629) || within(3720, 3799) || within(4000, 4799) || within(7300, 7399) || within(8700, 8799) || within(8100, 8199) || within(8300, 8999)) return 'Industrials';
  return 'Other';
}
// A figure for the Screener: rounded, or null when there is none.
const fig = (v, n = 1) => (typeof v === 'number' && isFinite(v) ? r(v, n) : null);
export function screenRow(d, sic, top, chart) {
  if (!d || d.noData || !(d.price > 0)) return null;
  const h = d.hdr || {}, pf = d.profit || {}, g = d.growth || {}, st = d.strength || {}, dv = d.div || {}, liq = d.liq || {}, inc = d.income || {}, ch = (d.px && d.px.change) || {};
  let card = null, ranks = null; try { card = Ranks.scorecard(d); ranks = Ranks.compute(d); } catch (e) { /* the row keeps the plain figures */ }
  const rk = {}; for (const x of (card && card.ranks) || []) rk[x.key] = x.light === 'na' ? null : x.rank;
  const gr = ranks && ranks.graham && ranks.graham.gap !== null ? ranks.graham : null, range = ranks && ranks.range && ranks.range.mid > 0 ? ranks.range : null, usd = (d.cur || 'USD') === 'USD';
  // figures worth a second look before trusting the per-share numbers:
  //   s  the share count disagrees with reported earnings per share (a recent share split, or more than one share class)
  //   g  profit is far above operating profit, so it includes large one-off gains
  //   p  the projected price is more than six times the share price
  let q = '';
  if (h.epsOff) q += 's';
  else if (h.shares > 0 && h.eps > 0 && inc.ni > 0) { const ratio = h.shares / (inc.ni / h.eps); if (ratio < 0.8 || ratio > 1.25) q += 's'; }
  if (inc.ni > 0 && typeof inc.oi === 'number' && inc.ni > 1.8 * Math.max(inc.oi, 0)) q += 'g';
  if (range && range.mid > 6 * d.price) q += 'p';
  const o = {
    t: d.t, n: String(d.name || d.t).slice(0, 60), ind: d.sic ? String(d.sic).slice(0, 48) : '', sec: sectorOf(sic), ex: d.exch ? String(d.exch).slice(0, 8) : '',
    p: fig(d.price, 2), mc: h.mcap > 0 ? Math.round(h.mcap / 1e6) : null, rev: typeof inc.rev === 'number' ? Math.round(inc.rev / 1e6) : null, ni: typeof inc.ni === 'number' ? Math.round(inc.ni / 1e6) : null,
    pe: fig(h.pe), pb: fig(h.pb), ps: fig(h.ps), pfcf: fig(h.pfcf), evEbitda: fig(h.evEbitda), yld: fig(dv.yield, 2), payout: fig(dv.payout, 0),
    gm: fig(pf.gm), om: fig(pf.om), nm: fig(pf.nm), fcfm: fig(pf.fcfm), roe: fig(pf.roe), roa: fig(pf.roa), roic: fig(pf.roic),
    rev1: fig(g.rev && g.rev.y1), rev3: fig(g.rev && g.rev.y3), rev5: fig(g.rev && g.rev.y5), ni1: fig(g.ni && g.ni.y1), ni3: fig(g.ni && g.ni.y3), ni5: fig(g.ni && g.ni.y5),
    de: fig(st.debtEq, 2), cur: fig(liq.current, 2), ic: fig(st.intCov), alt: fig(st.altman), fs: typeof st.fscore === 'number' ? st.fscore : null,
    ov: card && card.overall ? card.overall.score : null, rS: rk.strength ?? null, rP: rk.profit ?? null, rG: rk.growth ?? null, rV: rk.value ?? null, rM: rk.momentum ?? null,
    saf: ranks && ranks.safety ? ranks.safety.rank : null, pred: ranks && ranks.predict ? ranks.predict.score : null, pers: ranks && ranks.persist ? ranks.persist.score : null,
    g: gr && usd ? fig(gr.value, 2) : null, gp: gr && usd ? fig(gr.gap) : null, m: range ? fig(range.mid, 2) : null, d: range ? fig((1 - d.price / range.mid) * 100) : null,
    m6: fig(ch.m6), y1: fig(ch.y1), s: top ? top.s : null, q,
    ta: chart ? chart.ta : null, tan: chart && chart.tan ? chart.tan : null, ew: chart ? chart.ew : null, ewn: chart && chart.ewn ? chart.ewn : null, ewq: chart ? chart.ewq : null,
    ewt: chart ? chart.ewt : null, ewi: chart ? chart.ewi : null,
  };
  return SCREEN_COLS.map((k) => (o[k] === undefined ? null : o[k]));
}

// The largest companies on the SEC's list, one share class each, with the ticker spelled the way the price source spells it.
export function universeOf(tickers, size = UNIVERSE) {
  const seen = new Set(), out = [];
  for (const o of Object.values(tickers || {})) {
    if (!o || !o.ticker || !o.cik_str || seen.has(o.cik_str)) continue;
    const t = String(o.ticker).toUpperCase(); if (!/^[A-Z][A-Z.\-]{0,7}$/.test(t)) continue;
    seen.add(o.cik_str); out.push({ t, cik: o.cik_str, name: String(o.title || '') });
    if (out.length >= size) break;
  }
  return out;
}

export async function run({ db, get, key, fetchFn = fetch, log = console.log, now = new Date(), size = UNIVERSE, keep = KEEP, workers = 4, pause = 350, warm = null, warmPause = 250, warmTop = WARM, charts = true }) {
  const list = universeOf(await get('https://www.sec.gov/files/company_tickers.json'), size);
  if (!list.length) throw new Error('The SEC list of companies could not be read.');
  // closing prices, a hundred tickers at a time
  const price = {}, adjNow = {}; let priceDate = '';
  const adj = (row) => (typeof row.adj_close === 'number' && row.adj_close > 0 ? row.adj_close : typeof row.close === 'number' && row.close > 0 ? row.close : null);   // split-adjusted, as the price history is
  for (let i = 0; i < list.length; i += 100) {
    const batch = list.slice(i, i + 100);
    try {
      const rows = (await msGet('/eod/latest', { symbols: batch.map((x) => msSymbol(x.t)).join(','), limit: 1000 }, key, fetchFn)).data || [];
      for (const row of rows) { const sym = String(row.symbol || '').toUpperCase(), c = typeof row.close === 'number' && row.close > 0 ? row.close : null, d = String(row.date || '').slice(0, 10);
        if (c !== null && !(sym in price)) { price[sym] = c; adjNow[sym] = adj(row); if (d > priceDate) priceDate = d; } }
    } catch (e) { log('Prices for ' + batch[0].t + ' to ' + batch[batch.length - 1].t + ' not available (' + e.message + ')'); }
    await new Promise((res) => setTimeout(res, 250));
  }
  // Momentum is part of the scorecard, and it needs the price six and twelve months ago. For each of those two dates
  // one request per hundred tickers asks for the week ending on it and keeps the last close on or before the date.
  const back = (iso, days) => new Date(Date.parse(iso + 'T00:00:00Z') - days * 86400000).toISOString().slice(0, 10);
  const then = { m6: {}, y1: {} };
  if (priceDate) for (const [k, days] of [['m6', 182], ['y1', 365]]) {
    const to = back(priceDate, days), from = back(to, 6);
    for (let i = 0; i < list.length; i += 100) {
      const batch = list.slice(i, i + 100).filter((x) => msSymbol(x.t) in price); if (!batch.length) continue;
      try {
        const rows = (await msGet('/eod', { symbols: batch.map((x) => msSymbol(x.t)).join(','), date_from: from, date_to: to, sort: 'DESC', limit: 1000 }, key, fetchFn)).data || [];
        for (const row of rows) { const sym = String(row.symbol || '').toUpperCase(), c = adj(row); if (c !== null && !(sym in then[k])) then[k][sym] = c; }
      } catch (e) { log('Prices ' + days + ' days back for ' + batch[0].t + ' to ' + batch[batch.length - 1].t + ' not available (' + e.message + ')'); }
      await new Promise((res) => setTimeout(res, 250));
    }
  }
  const change = (sym, k) => (then[k][sym] > 0 && adjNow[sym] > 0 ? Math.round((adjNow[sym] / then[k][sym] - 1) * 1000) / 10 : null);
  const priced = list.filter((x) => msSymbol(x.t) in price);
  log('Companies considered: ' + list.length + ', with a closing price: ' + priced.length + (priceDate ? ' (' + short(priceDate) + ')' : ''));
  if (priced.length < list.length * 0.25) throw new Error('Too few closing prices came back from Marketstack, so the list was left as it is.');
  // Six months of daily bars for every priced company, for the chart reading: a hundred tickers a request, a thousand
  // rows a page, newest first. Prices are the split-adjusted ones, as on the stock page's chart. If a batch cannot be
  // read in full, its companies simply get no chart reading this week.
  const hist = {}; let histAsked = 0;
  if (charts && priceDate) {
    const from = back(priceDate, CHART_DAYS + 7), pos = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
    for (let i = 0; i < priced.length; i += 100) {
      const batch = priced.slice(i, i + 100), syms = batch.map((x) => msSymbol(x.t));
      try {
        for (let offset = 0, page = 0; page < 40; page++) {
          const j = await msGet('/eod', { symbols: syms.join(','), date_from: from, date_to: priceDate, sort: 'DESC', limit: 1000, offset }, key, fetchFn); histAsked++;
          const got = j.data || [];
          for (const row of got) {
            const sym = String(row.symbol || '').toUpperCase(), day = String(row.date || '').slice(0, 10), c = adj(row); if (c === null || !day) continue;
            const f = pos(row.close) ? c / row.close : 1, o = pos(row.adj_open) || (pos(row.open) ? row.open * f : null), h = pos(row.adj_high) || (pos(row.high) ? row.high * f : null), l = pos(row.adj_low) || (pos(row.low) ? row.low * f : null);
            (hist[sym] = hist[sym] || []).push([day, o, h, l, c]);
          }
          offset += got.length; const total = j.pagination && +j.pagination.total;
          if (got.length < 1000 || (total > 0 && offset >= total)) break;
          await new Promise((res) => setTimeout(res, 250));
        }
      } catch (e) { for (const sym of syms) delete hist[sym]; log('Six months of prices for ' + batch[0].t + ' to ' + batch[batch.length - 1].t + ' not available (' + e.message + '), so those companies get no chart reading'); }
      await new Promise((res) => setTimeout(res, 250));
    }
  }
  // filings and figures, a few companies at a time and well under the SEC's request limit
  const asOf = priceDate ? short(priceDate) : '', rows = [], screen = []; let next = 0, failed = 0, built = 0, read = 0;
  const work = async () => {
    for (;;) {
      const x = priced[next++]; if (!x) return;
      try {
        const id = String(x.cik).padStart(10, '0');
        const subs = await get('https://data.sec.gov/submissions/CIK' + id + '.json'); await new Promise((res) => setTimeout(res, pause));
        const facts = await get('https://data.sec.gov/api/xbrl/companyfacts/CIK' + id + '.json'); await new Promise((res) => setTimeout(res, pause));
        if (!subs || !facts) continue;
        const d = buildStock({ t: x.t, n: x.name, price: price[msSymbol(x.t)], priceDate: asOf }, facts, subs); built++;
        const m6 = change(msSymbol(x.t), 'm6'), y1 = change(msSymbol(x.t), 'y1'); if (m6 !== null || y1 !== null) d.px = { change: { m6, y1 } };   // what the stock page's momentum rank reads
        const row = scoreOne(d, +subs.sic || 0); if (row) rows.push(row);
        let chart = null; try { const bars = hist[msSymbol(x.t)]; if (bars) chart = chartRead(bars); } catch (e) { chart = null; }
        if (chart) read++;
        const wide = screenRow(d, +subs.sic || 0, row, chart); if (wide) screen.push(wide);
      } catch (e) { failed++; }
    }
  };
  await Promise.all(Array.from({ length: workers }, work));
  rows.sort((a, b) => b.s - a.s || b.o - a.o || (a.t < b.t ? -1 : 1));
  const top = rows.slice(0, keep).map((row, i) => ({ r: i + 1, ...row }));
  log('Figures worked out for ' + built + ' companies (' + failed + ' could not be read), ' + rows.length + ' met the conditions, top ' + top.length + ' kept.');
  if (rows.length < Math.min(keep, 20)) throw new Error('Too few companies could be scored, so the list was left as it is.');
  await db.call('POST', 'top_stocks?on_conflict=id', [{ id: true, data: { built: now.toISOString(), priceDate: asOf, considered: list.length, priced: priced.length, scored: rows.length, rows: top }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  log('Top ranked stocks saved. First: ' + top.slice(0, 5).map((x) => x.t + ' ' + x.s).join(', '));
  if (charts) log('Chart readings worked out for ' + read + ' companies (' + histAsked + ' price requests).');
  // The Screener's figures: every company worked out above, largest first.
  let screened = 0;
  try {
    const mcAt = SCREEN_COLS.indexOf('mc'); screen.sort((a, b) => (b[mcAt] || 0) - (a[mcAt] || 0) || (a[0] < b[0] ? -1 : 1));
    await db.call('POST', 'screener?on_conflict=id', [{ id: true, data: { built: now.toISOString(), priceDate: asOf, cols: SCREEN_COLS, rows: screen }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    screened = screen.length; log('Screener figures saved for ' + screened + ' companies.');
  } catch (e) { log('The Screener figures were not saved (' + String(e.message || e).slice(0, 120) + '). If the Screener has not been set up yet, run supabase-step17-screener.sql.'); }
  // Have the pages of the first stocks on the list built now, two at a time, so they open at once for members.
  let ready = 0, already = 0, missed = 0;
  if (warm) {
    let at = 0, stop = false;
    const first = top.slice(0, Math.max(0, warmTop));
    const lane = async () => { for (;;) { const x = first[at++]; if (!x || stop) return;
      let res = null; try { res = await warm(x.t); } catch (e) { res = null; }
      if (res && res.ok) { if (res.cached) already++; else ready++; } else { missed++; if (missed >= 8 && ready + already === 0) stop = true; }   // the function is not answering: do not keep asking
      await new Promise((done) => setTimeout(done, warmPause)); } };
    await Promise.all([lane(), lane()]);
    log(stop ? 'The stock pages were not built ahead: the "stock-lookup" function did not accept the request (deploy its latest version).' : 'Stock pages built ahead: ' + ready + ' new, ' + already + ' already up to date' + (missed ? ', ' + missed + ' could not be built' : '') + '.');
  }
  return { considered: list.length, priced: priced.length, scored: rows.length, kept: top.length, screened, read, histAsked, ready, already, missed };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const contact = (process.env.SEC_CONTACT || '').trim(), key = (process.env.MARKETSTACK_KEY || '').trim(), secret = (process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!/@/.test(contact)) throw new Error('Set SEC_CONTACT to a contact email. The SEC asks automated visitors to identify themselves.');
  if (!key) { console.log('MARKETSTACK_KEY is not set, so the list was not updated.'); return; }
  if (!secret) { console.log('SUPABASE_SECRET_KEY is not set, so the list was not updated.'); return; }
  const cfg = readAuthConfig(await readFile(path.join(root, 'auth-config.js'), 'utf8').catch(() => ''));
  if (!cfg.url) throw new Error('auth-config.js does not name the database.');
  const headers = { 'User-Agent': 'HonestScreens top ranked stocks (' + contact + ')', 'Accept-Encoding': 'gzip, deflate' };
  const get = async (url) => {
    for (let i = 0; i < 4; i++) {
      const res = await fetch(url, { headers });
      if (res.ok) return res.json();
      if (res.status === 404) return null;
      await new Promise((done) => setTimeout(done, 2000 * (i + 1)));   // the SEC asks a visitor who is going too fast to wait
    }
    throw new Error('SEC request failed');
  };
  // the site's own lookup function, asked with the database key (it accepts that key for building a lookup and nothing else)
  const fnUrl = String(cfg.url).replace(/\/$/, '') + '/functions/v1/stock-lookup';
  const warm = async (t) => {
    const res = await fetch(fnUrl, { method: 'POST', headers: { apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stock', t, warm: true }), signal: AbortSignal.timeout(90000) });
    return res.ok ? res.json() : null;
  };
  await run({ db: database(cfg.url, secret), get, key, warm });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message || e).replace(/access_key=[^&\s]+/g, 'access_key=[hidden]')); process.exit(1); });
}
