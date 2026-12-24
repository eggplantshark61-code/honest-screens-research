// Honest Screens: fetching the history the neural reading is built on. Shared by the training job
// (train-neural.mjs) and the Friday scan (build-top-stocks.mjs), so both read the same data the same way.
//
//   dailyBars      years of daily bars from Marketstack, a hundred tickers a request, a thousand rows a page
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

// Daily bars for a list of tickers between two days. each(sym, rows) is called once per ticker as its batch
// finishes, so the caller can boil the rows down and let them go. A batch that cannot be read in full is skipped.
export async function dailyBars({ tickers, from, to, key, fetchFn = fetch, each, lanes = 3, pause = 200, log = () => {} }) {
  const batches = [], days = {}; for (let i = 0; i < tickers.length; i += 100) batches.push(tickers.slice(i, i + 100));
  let at = 0, asked = 0, failed = 0;
  const lane = async () => { for (;;) { const batch = batches[at++]; if (!batch) return; const got = {};
    try {
      for (let offset = 0, page = 0; page < 200; page++) {
        const j = await msGet('/eod', { symbols: batch.map(msSymbol).join(','), date_from: from, date_to: to, sort: 'DESC', limit: 1000, offset }, key, fetchFn); asked++;
        const rows = j.data || [];
        for (const row of rows) { const b = barOf(row, days); if (b) (got[String(row.symbol || '').toUpperCase()] = got[String(row.symbol || '').toUpperCase()] || []).push(b); }
        offset += rows.length; const total = j.pagination && +j.pagination.total;
        if (rows.length < 1000 || (total > 0 && offset >= total)) break;
        if (pause) await new Promise((res) => setTimeout(res, pause));
      }
      for (const t of batch) { const rows = got[msSymbol(t)]; if (rows) await each(t, rows); }
    } catch (e) { failed++; log('Prices for ' + batch[0] + ' to ' + batch[batch.length - 1] + ' not available (' + e.message + ')'); }
    if (pause) await new Promise((res) => setTimeout(res, pause)); } };
  await Promise.all(Array.from({ length: Math.max(1, lanes) }, lane));
  return { asked, failed };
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
