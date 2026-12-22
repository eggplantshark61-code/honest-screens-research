// Honest Screens: keeps the prices of the open positions up to date, from Marketstack.
//
// Run by .github/workflows/prices.yml in one of two modes (MODE):
//   intraday  about every half hour in US market hours: the latest price of each open position
//   eod       after the close: the day's closing prices, a daily price history (up to ten years),
//             and the price-based scores worked out from that history
//
// The Marketstack key and the database key come from GitHub secrets. The Marketstack key travels in the
// request address, so no address is ever printed, and errors are reported by code and message only.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { database, readAuthConfig } from './build-stock-data.mjs';

const API = 'https://api.marketstack.com/v2';
const DAY = 86400000;
export const msSymbol = (t) => String(t).replace(/\./g, '-');
const ourTicker = (s) => String(s || '').toUpperCase();
const step5 = (v) => Math.max(5, Math.min(100, Math.round(v / 5) * 5));
// straight-line reading between anchor points [x, y], flat beyond the ends
const curve = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return pts[pts.length - 1][1]; };

// One Marketstack request. Never logs or throws the address (it carries the key).
export async function msGet(pathname, params, key, fetchFn = fetch) {
  const q = new URLSearchParams({ ...params, access_key: key });
  let r, j = null;
  try { r = await fetchFn(API + pathname + '?' + q.toString()); } catch (e) { throw new Error('Marketstack could not be reached'); }
  try { j = await r.json(); } catch (e) { /* not JSON */ }
  if (j && j.error) throw new Error('Marketstack ' + (j.error.code || r.status) + ': ' + String(j.error.message || '').slice(0, 160));
  if (!r.ok) throw new Error('Marketstack answered ' + r.status);
  return j || {};
}
export function pickPrice(row) { for (const k of ['last', 'close', 'mid', 'adj_close']) if (typeof row[k] === 'number' && isFinite(row[k]) && row[k] > 0) return row[k]; return null; }
const closeOf = (row) => (typeof row.adj_close === 'number' && row.adj_close > 0 ? row.adj_close : (typeof row.close === 'number' && row.close > 0 ? row.close : null));

// ---- scores from a daily history: rows = [{ d: 'YYYY-MM-DD', c: close }], oldest first ----
function weekly(rows) {   // the last close of each calendar week
  const out = []; let key = null;
  for (const r of rows) { const t = Date.parse(r.d + 'T00:00:00Z'), wk = Math.floor((t / DAY + 3) / 7); if (wk === key) out[out.length - 1] = r; else { out.push(r); key = wk; } }
  return out;
}
function closeOnOrBefore(rows, iso) { let lo = 0, hi = rows.length - 1, ans = null; while (lo <= hi) { const m = (lo + hi) >> 1; if (rows[m].d <= iso) { ans = rows[m]; lo = m + 1; } else hi = m - 1; } return ans; }
const back = (iso, days) => new Date(Date.parse(iso + 'T00:00:00Z') - days * DAY).toISOString().slice(0, 10);
// Scales, set on the real figures for the holdings so that the scores sit close to the published Value Line ones we know
// (price stability: CRM 45, AVGO 30, NVDA 20; price growth persistence: CRM 60, NVDA and AVGO 100).
const STABILITY = [[1.8, 100], [3, 80], [4.5, 60], [5.56, 45], [6.9, 20], [9, 5]];      // weekly swing in points -> score
const PERSISTENCE = [[20, 5], [35, 25], [52, 60], [68, 85], [78, 100]];                 // weighted share of "up" checks -> score
// A share split the price source did not adjust for shows up as a one-day fall to a quarter, a fifth, a tenth... of the price
// (or the reverse). Earlier prices are put on today's terms so that day does not count as a real move.
// Only clear cases are treated this way: 4-for-1 and larger, close to a usual split ratio.
const SPLITS = [4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100];
export function repairSplits(rows) {
  const out = rows.map((r) => ({ d: r.d, c: r.c })), splits = []; let f = 1;
  for (let i = out.length - 1; i >= 1; i--) {
    const a = rows[i - 1].c, b = rows[i].c;
    if (a > 0 && b > 0) { const down = a / b, up = b / a, n = SPLITS.find((x) => Math.abs(down - x) / x <= 0.07), m = SPLITS.find((x) => Math.abs(up - x) / x <= 0.07);
      if (n) { f /= n; splits.push({ d: rows[i].d, ratio: n + ' for 1' }); } else if (m) { f *= m; splits.push({ d: rows[i].d, ratio: '1 for ' + m }); } }
    out[i - 1].c = Math.round(rows[i - 1].c * f * 10000) / 10000;
  }
  return { rows: out, splits: splits.reverse() };
}
export function priceStats(input) {
  if (!input || input.length < 30) return null;
  const fixed = repairSplits(input), rows = fixed.rows;
  const last = rows[rows.length - 1], out = { from: rows[0].d, to: last.d, last: last.c, days: rows.length };
  if (fixed.splits.length) out.splits = fixed.splits;
  const chg = (days) => { const a = closeOnOrBefore(rows, back(last.d, days)); return a && Date.parse(last.d) - Date.parse(a.d) <= (days + 12) * DAY && a.d >= rows[0].d && a.c > 0 && a !== last ? Math.round((last.c / a.c - 1) * 1000) / 10 : null; };
  out.change = { w1: chg(7), m1: chg(30), m3: chg(91), m6: chg(182), y1: chg(365), y3: chg(1096), y5: chg(1826) };
  // price stability: how much the weekly change has varied over up to five years (needs two years)
  const wk = weekly(rows.filter((r) => r.d >= back(last.d, 1826)));
  if (wk.length >= 104) {
    const ch = []; for (let i = 1; i < wk.length; i++) ch.push((wk[i].c / wk[i - 1].c - 1) * 100);
    const mean = ch.reduce((a, b) => a + b, 0) / ch.length, sd = Math.sqrt(ch.reduce((a, b) => a + (b - mean) * (b - mean), 0) / ch.length);
    out.stability = { score: step5(curve(STABILITY, sd)), swing: Math.round(sd * 100) / 100, weeks: ch.length };
  }
  // price growth persistence: how often the price was higher than a year before, checked every quarter over up to ten years (needs three)
  const checks = []; for (let k = 0; ; k++) { const end = back(last.d, k * 91), a = closeOnOrBefore(rows, back(end, 365)), b = closeOnOrBefore(rows, end); if (!a || !b || a.d < rows[0].d || Date.parse(end) - Date.parse(a.d) > 400 * DAY) break; checks.push(b.c > a.c ? 1 : 0); if (checks.length >= 40) break; }
  if (checks.length >= 8) { let w = 0, up = 0; checks.forEach((v, i) => { const wt = checks.length - i; w += wt; up += wt * v; }); out.persistence = { score: step5(curve(PERSISTENCE, 100 * up / w)), up: checks.reduce((a, b) => a + b, 0), of: checks.length }; }
  // price momentum: the last six and twelve months together, 1 (strongest) to 5
  if (out.change.m6 !== null && out.change.y1 !== null) { const m = 0.5 * out.change.m6 + 0.5 * out.change.y1; out.momentum = { rank: m >= 40 ? 1 : m >= 15 ? 2 : m >= -5 ? 3 : m >= -25 ? 4 : 5, blend: Math.round(m * 10) / 10 }; }
  // a year of weekly closes for a small chart
  out.spark = weekly(rows.filter((r) => r.d >= back(last.d, 371))).map((r) => [r.d, r.c]);
  return out;
}

const BENCH = ['SPY'], BENCH_FROM = '2026-04-01';

// ---- the job ----
export async function run({ mode, key, db, fetchFn = fetch, log = console.log, now = new Date() }) {
  const { rows } = await db.positions(); const tickers = [...new Set(rows.map((r) => r.t))];
  if (!tickers.length) { log('No open positions, so there is nothing to price.'); return { updated: 0 }; }
  const min = { Prefer: 'return=minimal' }, symbols = tickers.map(msSymbol).join(',');
  const byTicker = (list) => { const m = {}; for (const row of list || []) { const t = tickers.find((x) => msSymbol(x) === ourTicker(row.symbol)); if (t && !(t in m)) m[t] = row; } return m; };
  // latest prices: intraday first (during the day), closing prices otherwise or for anything intraday did not return
  let latest = {}, source = 'closing prices';
  if (mode === 'intraday') {
    try { latest = byTicker((await msGet('/intraday/latest', { symbols, interval: '15min' }, key, fetchFn)).data); source = 'intraday prices'; }
    catch (e) { log('Intraday prices not available (' + e.message + '); using closing prices.'); }
  }
  const missing = tickers.filter((t) => !latest[t] || pickPrice(latest[t]) === null);
  if (missing.length) { const eod = byTicker((await msGet('/eod/latest', { symbols: missing.map(msSymbol).join(',') }, key, fetchFn)).data); for (const t of missing) if (eod[t]) latest[t] = eod[t]; }
  let updated = 0, newest = '';
  for (const t of tickers) {
    const row = latest[t], price = row ? pickPrice(row) : null;
    if (price === null) { log(t + ': no price from Marketstack, left as it is'); continue; }
    await db.call('PATCH', 'positions?ticker=eq.' + encodeURIComponent(t) + '&status=eq.open', { last_price: Math.round(price * 10000) / 10000 }, min);
    updated++; const d = String(row.date || '').slice(0, 10); if (d > newest) newest = d;
  }
  if (updated) await db.call('PATCH', 'portfolio_settings?id=eq.true', { as_of: /^\d{4}-\d{2}-\d{2}$/.test(newest) ? newest : now.toISOString().slice(0, 10), priced_at: now.toISOString() }, min);
  log('Prices updated for ' + updated + ' of ' + tickers.length + ' positions (' + source + ').');
  if (mode !== 'eod') return { updated };

  // history and scores
  const today = now.toISOString().slice(0, 10); let scored = 0;
  // Charts need each day's open, high, low and volume as well as the close. Those columns arrive with
  // supabase-step14-charts.sql; until that file has been run the job carries on with closing prices only.
  let bars = true; try { await db.call('GET', 'price_history?select=o&limit=1'); } catch (e) { bars = false; log('Chart columns are not in the database yet (run supabase-step14-charts.sql), so only closing prices are saved.'); }
  const r4 = (x) => Math.round(x * 10000) / 10000;
  for (const t of tickers) {
    try {
      const have = await db.call('GET', 'price_history?ticker=eq.' + encodeURIComponent(t) + '&select=d' + (bars ? ',o' : '') + '&order=d.desc&limit=1');
      let from = have && have[0] ? have[0].d : back(today, 3660);   // top up from the last saved day, or start ten years back
      // days saved before the chart columns existed have no high or low: load the whole history once more to fill them in
      if (bars && have && have[0] && have[0].o === null) { from = back(today, 3660); log(t + ': loading the price history again to add each day\'s open, high, low and volume'); }
      let fresh = [], split = false;
      const load = async () => { fresh = []; split = false;
        for (let offset = 0; offset < 4000; offset += 1000) {
          const page = (await msGet('/eod', { symbols: msSymbol(t), date_from: from, date_to: today, limit: 1000, offset, sort: 'ASC' }, key, fetchFn)).data || [];
          for (const r of page) { const c = closeOf(r), d = String(r.date || '').slice(0, 10); if (c === null || !/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
            const row = { ticker: t, d, c: r4(c) };
            if (bars) { // put the day's open, high and low on the same split-adjusted terms as the close; a missing one falls back to the close
              const f = typeof r.close === 'number' && r.close > 0 ? c / r.close : 1, px = (x) => (typeof x === 'number' && x > 0 ? r4(x * f) : row.c);
              row.o = px(r.open); row.h = Math.max(px(r.high), row.o, row.c); row.l = Math.min(px(r.low), row.o, row.c); row.v = typeof r.volume === 'number' && r.volume > 0 ? Math.round(r.volume) : 0; }
            fresh.push(row);
            if (d > from && typeof r.split_factor === 'number' && r.split_factor > 0 && Math.abs(r.split_factor - 1) > 0.01) split = true; }
          if (page.length < 1000) break;
        } };
      await load();
      // a split since the last saved day changes every earlier adjusted price, so the whole history is loaded again
      if (split && have && have[0]) { log(t + ': a share split since ' + from + ', so the whole price history is loaded again'); from = back(today, 3660); await load(); }
      for (let i = 0; i < fresh.length; i += 500) await db.call('POST', 'price_history?on_conflict=ticker,d', fresh.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
      const all = [];
      for (let offset = 0; offset < 4000; offset += 1000) { const page = (await db.call('GET', 'price_history?ticker=eq.' + encodeURIComponent(t) + '&select=d,c' + (bars ? ',o,h,l,v' : '') + '&order=d.asc&limit=1000&offset=' + offset)) || []; for (const r of page) all.push(bars ? { d: r.d, c: +r.c, o: r.o === null ? null : +r.o, h: r.h === null ? null : +r.h, l: r.l === null ? null : +r.l, v: r.v === null ? 0 : +r.v } : { d: r.d, c: +r.c }); if (page.length < 1000) break; }
      // the series the stock page draws: [date, open, high, low, close, volume], oldest first
      if (bars && all.length) await db.call('POST', 'price_charts?on_conflict=ticker', [{ ticker: t, data: { rows: all.slice(-2600).map((r) => [r.d, r.o, r.h, r.l, r.c, r.v]) }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
      const stats = priceStats(all);
      if (stats) { await db.call('POST', 'price_stats?on_conflict=ticker', [{ ticker: t, data: stats, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' }); scored++; }
      log(t + ': ' + fresh.length + ' new days, ' + all.length + ' in all' + (stats ? '' : ', too few for scores') + (stats && stats.splits ? '; earlier prices put on today\'s terms for a split the price source had not adjusted (' + stats.splits.map((x) => x.ratio + ' on ' + x.d).join(', ') + ')' : ''));
    } catch (e) { log(t + ': history not updated (' + e.message + ')'); }
    await new Promise((res) => setTimeout(res, 250));   // stay under five requests a second
  }
  // The benchmark for the S&P 500 comparison: SPY's plain closing prices since the spring of 2026. Plain, not adjusted,
  // so the series stays consistent as a day is added each evening. The database works the comparison out from these.
  for (const t of BENCH.filter((b) => !tickers.includes(b))) {
    try {
      const have = await db.call('GET', 'price_history?ticker=eq.' + encodeURIComponent(t) + '&select=d&order=d.desc&limit=1');
      const from = have && have[0] ? have[0].d : BENCH_FROM, fresh = [];
      for (let offset = 0; offset < 4000; offset += 1000) {
        const page = (await msGet('/eod', { symbols: msSymbol(t), date_from: from, date_to: today, limit: 1000, offset, sort: 'ASC' }, key, fetchFn)).data || [];
        for (const r of page) { const d = String(r.date || '').slice(0, 10); if (typeof r.close === 'number' && r.close > 0 && /^\d{4}-\d{2}-\d{2}$/.test(d)) fresh.push({ ticker: t, d, c: Math.round(r.close * 10000) / 10000 }); }
        if (page.length < 1000) break;
      }
      for (let i = 0; i < fresh.length; i += 500) await db.call('POST', 'price_history?on_conflict=ticker,d', fresh.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
      log(t + ' (benchmark): ' + fresh.length + ' days saved' + (fresh.length ? ', latest ' + fresh[fresh.length - 1].d : ''));
    } catch (e) { log(t + ' (benchmark): not updated (' + e.message + ')'); }
  }
  if (tickers.length) await db.call('DELETE', 'price_stats?ticker=not.in.(' + tickers.map((t) => '"' + t + '"').join(',') + ')', undefined, min);
  if (tickers.length && bars) await db.call('DELETE', 'price_charts?ticker=not.in.(' + tickers.map((t) => '"' + t + '"').join(',') + ')', undefined, min).catch(() => {});
  log('Price scores worked out for ' + scored + ' of ' + tickers.length + ' positions.');
  return { updated, scored };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const key = (process.env.MARKETSTACK_KEY || '').trim(), secret = (process.env.SUPABASE_SECRET_KEY || '').trim();
  const mode = (process.env.MODE || 'eod').trim() === 'intraday' ? 'intraday' : 'eod';
  if (!key) { console.log('MARKETSTACK_KEY is not set, so prices were not updated. Add it under Settings > Secrets and variables > Actions.'); return; }
  if (!secret) { console.log('SUPABASE_SECRET_KEY is not set, so prices were not updated.'); return; }
  const cfg = readAuthConfig(await readFile(path.join(root, 'auth-config.js'), 'utf8'));
  if (!cfg.url) throw new Error('auth-config.js has no database address.');
  await run({ mode, key, db: database(cfg.url, secret) });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message || e).replace(/access_key=[^&\s]+/g, 'access_key=[hidden]')); process.exit(1); });
}
