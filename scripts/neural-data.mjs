// Honest Screens: fetching the history the neural reading is built on. Shared by the training job
// (train-neural.mjs) and the Friday scan (build-top-stocks.mjs), so both read the same data the same way.
//
//   dailyBars      up to four years of daily bars from Marketstack, one ticker a request (see HOW MARKETSTACK COUNTS)
//   shortVolume    the share of off-exchange volume sold short, from FINRA's daily files (only when switched on)
//   readModel      the saved model, from the database
import { msGet, msSymbol } from './update-prices.mjs';

const pos = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
export const back = (iso, days) => new Date(Date.parse(iso + 'T00:00:00Z') - days * 86400000).toISOString().slice(0, 10);

// One Marketstack row as [day, open, high, low, close, volume], adjusted for share splits (as the stock page's chart is).
export function barOf(row, days) {
  const day = String(row.date || '').slice(0, 10), c = pos(row.adj_close) || pos(row.close); if (!c || !day) return null;
  const f = pos(row.close) ? c / row.close : 1, o = pos(row.adj_open) || (pos(row.open) ? row.open * f : null), h = pos(row.adj_high) || (pos(row.high) ? row.high * f : null), l = pos(row.adj_low) || (pos(row.low) ? row.low * f : null);
  const v = pos(row.adj_volume) || (pos(row.volume) ? row.volume / f : null);
  return [days ? (days[day] || (days[day] = day)) : day, o, h, l, c, v];
}

// HOW MARKETSTACK COUNTS. Every ticker named in a call is counted as one request against the monthly allowance, and
// a call that names a hundred tickers and is read over many pages is counted a hundred times for every page. So the
// cheap way to read history is the opposite of batching: ONE ticker a call, up to the 1,000 rows a call may return
// (about four years of trading days), and never a second page. That is one counted request per company.
//
// each(ticker, rows, raw) is called as each company's rows arrive (newest first), so the caller can boil them down
// and let them go. rows are [day, open, high, low, close, volume] adjusted for splits; raw are the rows as Marketstack
// sent them. A company with no rows gets each(ticker, null). `budget` is the most counted requests this read may make:
// when it is used up, nothing more is asked for and `stopped` comes back true.
export async function dailyBars({ tickers, from, to, rows = 1000, key, fetchFn = fetch, each, lanes = 3, pause = 100, log = () => {}, budget = Infinity, used = { n: 0 }, rate = 0 }) {
  const days = {}; let at = 0, failed = 0, stopped = false, slot = 0; const gap = rate > 0 && isFinite(rate) ? 1000 / rate : 0;
  // with several lanes, no more than `rate` requests a second leave here
  const turn = async () => { if (!gap) return; const t = Date.now(), w = Math.max(t, slot); slot = w + gap; if (w > t) await new Promise((res) => setTimeout(res, w - t)); };
  // one page of at most 1,000 rows, newest first; tried once more after a rate or server hiccup
  const page = async (t, offset, limit) => { for (let tries = 0; ; tries++) {
    try { return await msGet('/eod', offset ? { symbols: msSymbol(t), date_from: from, date_to: to, sort: 'DESC', limit, offset } : { symbols: msSymbol(t), date_from: from, date_to: to, sort: 'DESC', limit }, key, fetchFn); }
    catch (e) { if (tries >= 1 || !/429|rate|too many|could not be reached|answered 5/i.test(e.message)) throw e; await new Promise((res) => setTimeout(res, 2500)); } } };
  // a history longer than 1,000 rows is read a page at a time. Each page after the first is one more Marketstack request,
  // counted like any other, and is not asked for once the run's limit is reached or a page comes back short.
  const one = async (t) => { const need = Math.max(1, Math.floor(rows)), data = [];
    for (let offset = 0; offset < need; offset += 1000) { const limit = Math.min(1000, need - offset);
      if (offset) { if (used.n >= budget) break; used.n++; await turn(); }
      const got = (await page(t, offset, limit)).data || []; for (const r of got) data.push(r); if (got.length < limit) break; }
    return { data }; };
  const lane = async () => { for (;;) {
    if (used.n >= budget) { stopped = true; return; }
    const t = tickers[at++]; if (t === undefined) return;
    used.n++;   // counted by Marketstack whether or not it answers with rows
    await turn();
    try { const raw = (await one(t)).data || [], bars = []; for (const row of raw) { const b = barOf(row, days); if (b) bars.push(b); }
      await each(t, bars.length ? bars : null, raw); }
    catch (e) {
      // a ticker Marketstack does not know is the same as one with no prices; anything else is a failure to be tried again another week
      if (/no_valid_symbols|invalid_symbol|not_found|validation_error|Marketstack (404|422)/i.test(e.message)) await each(t, null, null);
      else { failed++; if (failed <= 5) log('Prices for ' + t + ' not available (' + e.message + ')'); await each(t, null, null, e); } }
    if (pause) await new Promise((res) => setTimeout(res, pause)); } };
  await Promise.all(Array.from({ length: Math.max(1, lanes) }, lane));
  if (stopped) log('Stopped asking Marketstack for prices: the limit of ' + budget + ' requests for this run was reached.');
  return { asked: used.n, failed, stopped };
}

// FINRA's daily short sale volume file for one trading day: every trade reported off the exchanges (to a trade
// reporting facility or the ADF), with how many of the shares were sold short. Free for non-commercial use under
// FINRA's terms, which is why this input is switched off unless the site's owner turns it on.
export const finraUrl = (day) => 'https://cdn.finra.org/equity/regsho/daily/CNMSshvol' + String(day).replace(/-/g, '') + '.txt';
export function parseShortFile(text, want) {
  const out = {};
  for (const line of String(text || '').split('\n')) {
    const p = line.split('|'); if (p.length < 5 || !/^\d{8}$/.test(p[0])) continue;
    const sym = p[1].trim().toUpperCase().replace('/', '.'); if (want && !want.has(sym)) continue;
    const sh = +p[2], tot = +p[4]; if (!(tot > 0) || !(sh >= 0)) continue;
    const o = (out[sym] = out[sym] || [0, 0]); o[0] += sh; o[1] += tot;   // a symbol can have a line per reporting facility
  }
  return out;
}
// The short share of off-exchange volume for each wanted ticker on each given day: { TICKER: { d: [day numbers], r: [share] } }.
export async function shortVolume({ days, tickers, getText, lanes = 4, pause = 100, log = () => {} }) {
  const want = new Set(tickers.map(msSymbol)), byDay = {}, list = days.slice().sort(); let at = 0, missing = 0;
  const lane = async () => { for (;;) { const day = list[at++]; if (!day) return;
    let text = null; try { text = await getText(finraUrl(day)); } catch (e) { text = null; }
    if (text) byDay[day] = parseShortFile(text, want); else missing++;
    if (pause) await new Promise((res) => setTimeout(res, pause)); } };
  await Promise.all(Array.from({ length: Math.max(1, lanes) }, lane));
  const out = {};
  for (const day of list) { const got = byDay[day]; if (!got) continue; const n = Math.round(Date.parse(day + 'T00:00:00Z') / 86400000);
    for (const sym of Object.keys(got)) { const o = (out[sym] = out[sym] || { d: [], r: [] }); o.d.push(n); o.r.push(Math.round(got[sym][0] / got[sym][1] * 10000) / 10000); } }
  if (missing) log('Short sale volume files not available for ' + missing + ' of ' + list.length + ' days');
  const byTicker = {}; for (const t of tickers) if (out[msSymbol(t)]) byTicker[t] = out[msSymbol(t)];
  return byTicker;
}

// The saved model, or null when there is none yet (or the table has not been set up).
export async function readModel(db) {
  try { const rows = await db.call('GET', 'neural_model?select=data&limit=1'); return rows && rows[0] && rows[0].data ? rows[0].data : null; } catch (e) { return null; }
}
