// Honest Screens: the daily list of top ranked stocks.
//
// Run by .github/workflows/top-stocks.yml after each market close. It takes the largest US-listed companies
// (the SEC's list of companies is in order of size), gets each one's closing price from Marketstack and its
// filings from the SEC, works out the same figures the stock pages show, and keeps the 200 with the best score.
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
// The Marketstack key and the database key come from GitHub secrets and are never printed.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import { buildStock, database, readAuthConfig } from './build-stock-data.mjs';
import { msGet, msSymbol } from './update-prices.mjs';

const Ranks = createRequire(import.meta.url)('../ranks.js');   // the scorecard, Graham number and fair value range, as on the stock page
export const UNIVERSE = 2000, KEEP = 200;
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

export async function run({ db, get, key, fetchFn = fetch, log = console.log, now = new Date(), size = UNIVERSE, keep = KEEP, workers = 4, pause = 350 }) {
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
  // filings and figures, a few companies at a time and well under the SEC's request limit
  const asOf = priceDate ? short(priceDate) : '', rows = []; let next = 0, failed = 0, built = 0;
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
  return { considered: list.length, priced: priced.length, scored: rows.length, kept: top.length };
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
  await run({ db: database(cfg.url, secret), get, key });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message || e).replace(/access_key=[^&\s]+/g, 'access_key=[hidden]')); process.exit(1); });
}
