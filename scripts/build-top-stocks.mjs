// Honest Screens: the list of top ranked stocks, and the figures behind the Screener page.
//
// Run by .github/workflows/top-stocks.yml (weekly, after the close). It takes every US-listed company on the SEC's
// list (about 6,000 have a closing price), gets each one's prices from Marketstack and its filings from the SEC,
// works out the same figures the stock pages show, and keeps the 1,000 with the best score.
//
// ONE SCAN FEEDS EVERY SCREEN, AND EACH COMPANY COSTS ONE MARKETSTACK REQUEST. Marketstack counts every ticker named
// in a call, on every page of the answer, so prices are asked for one company at a time: a single call returns up to
// 1,000 daily bars (about four years), and that one answer gives everything the scan needs from prices: the latest
// close, the price six and twelve months ago, the 52-week high and low, the last three year-end closes, the chart
// reading and the neural inputs. The Top ranked list, the Screener and its ready-made screens (the bargain screens and
// the chart screens) and the Neural screens all read the rows this one run saves.
//
// Tickers found to have no prices at Marketstack, or no figures at the SEC (funds, warrants, shells), are remembered
// with the day they were tried and left alone for SKIP_DAYS, so they do not cost a request every week. The first run
// asks about every ticker on the SEC's list (about 9,000 requests); later runs ask about the 6,000 or so that have
// prices and figures, plus anything new. The run stops itself, saving nothing, if it would ever pass SCAN_BUDGET.
//
// THE NEURAL READING. If a trained model is saved (the Neural training job saves one), each company with a year of
// bars, a price of $2 or more and at least $1 million a day traded gets two scores from 0 to 100: how it stands among
// every company scanned for the network's "rise of 8% or more in 21 trading days" and for its "fall of 8% or more".
// What the stock page needs to work the reading out again by the minute (each company's filing dates, and the table
// that turns a probability into a score) is saved beside it (neural_ctx).
//
// THE LIVE RECORD. Each week's scores are also kept as they were published (neural_log). Once 21 trading days have
// passed, a later scan measures that week from the bars it already has: how often the companies scored 90 or more
// went on to make the 8% move, against how often any scored company did. Nothing is revised afterwards.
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
//   chart reading  the last six months of those daily bars, read by the same rules as the chart on a stock's page: whether its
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
import { dailyBars, shortVolume, readModel } from './neural-data.mjs';

const Ranks = createRequire(import.meta.url)('../ranks.js');   // the scorecard, Graham number and fair value range, as on the stock page
const Chart = createRequire(import.meta.url)('../chart.js');
const Neural = createRequire(import.meta.url)('../neural.js'); // the neural reading's inputs and networks, as on the stock page   // the chart reading and the Elliott wave count, as on the stock page
const PublicScreens = createRequire(import.meta.url)('../screens-public.js'); // the few leaders of each public screen, for the pages anyone can read
export const UNIVERSE = 9000, KEEP = 1000, WARM = 200;
export const HIST_DAYS = 1480;   // how far back the one call per company reaches: about four years, which is the 1,000 bars a call may return
export const SCAN_BUDGET = 12000; // the most Marketstack requests one scan may make
export const SKIP_DAYS = 28;      // how long a ticker with no prices or no figures is left alone before it is tried again
export const PUBLIC_KEEP = 5;   // how many leaders of each public screen a visitor who is not signed in can see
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

// ---- the dashboard's heat map: the HEAT largest companies scanned, by market value. That is close to the S&P 500 but not
// its exact membership (the index is chosen by a committee, and leaves out some large companies). Each row is
// [ticker, name, sector, market value in $ millions, 1 day %, 3 months %, 6 months %, 1 year %], saved with the ranked list.
//
// A market value is the share price times the share count, and now and then one of the two is wrong (a share count
// filed in the wrong units, a price not adjusted for a reverse split), which would put a tiny company at the head of
// the map. So a company is left out unless its value is believable (heatOk): it is listed on an exchange, it has
// sales, its value is not out of all proportion to them, and on a usual day it trades at least 0.01% of its value
// (every real large company trades far more).
export const HEAT = 500, HEAT_TURNOVER = 0.0001;
// the usual day's trading in dollars: the middle value of price times volume over the last n bars ([date, o, h, l, c, v])
export function dollarVolume(bars, n = 20) {
  const v = (bars || []).filter((b) => Array.isArray(b)).slice().sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(-n).map((b) => (b[4] > 0 && b[5] > 0 ? b[4] * b[5] : 0)).sort((a, b) => a - b);
  return v.length >= 5 ? v[Math.floor(v.length / 2)] : null;
}
export function heatOk(obj, dv) {
  if (!obj || !(obj.mc > 0)) return false;
  if (/OTC/i.test(String(obj.ex || ''))) return false;              // not listed on an exchange
  if (!(obj.rev > 0)) return false;                                  // a fund or trust, or a company with no sales
  // worth more than 100 times its sales without the profits to go with it: either a share count in another unit than
  // the listed share (a foreign company whose listed share stands for several ordinary ones), or a company with almost
  // no sales yet. (A bank's sales figure can be understated in the filings, so ordinary earnings clear it.)
  if (obj.mc / obj.rev > 100 && !(obj.pe > 0 && obj.pe <= 60)) return false;
  if (typeof dv === 'number' && isFinite(dv)) return dv >= obj.mc * 1e6 * HEAT_TURNOVER;
  return true;
}
export function heatRows(screen, n = HEAT) {
  const f = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : null);
  return (screen || []).filter((o) => o && typeof o.t === 'string' && typeof o.mc === 'number' && o.mc > 0 && o.sec && o.hv !== false)
    .slice().sort((a, b) => b.mc - a.mc || (a.t < b.t ? -1 : 1)).slice(0, n)
    .map((o) => [o.t, String(o.n || '').slice(0, 60), String(o.sec), Math.round(o.mc), f(o.d1), f(o.m3), f(o.m6), f(o.y1)]);
}

// ---- the Screener: one row of figures per company, as an array in the order of SCREEN_COLS (smaller than objects)
export const SCREEN_COLS = ['t', 'n', 'ind', 'sec', 'ex', 'p', 'mc', 'rev', 'ni',
  'pe', 'pb', 'ps', 'pfcf', 'evEbitda', 'yld', 'payout',
  'gm', 'om', 'nm', 'fcfm', 'roe', 'roa', 'roic',
  'rev1', 'rev3', 'rev5', 'ni1', 'ni3', 'ni5',
  'de', 'cur', 'ic', 'alt', 'fs',
  'ov', 'rS', 'rP', 'rG', 'rV', 'rM', 'saf', 'pred', 'pers',
  'g', 'gp', 'm', 'd', 'm6', 'y1', 's', 'q',
  // for the bargain screens: enterprise value to free cash flow; years in a row free cash flow has risen; debt to free
  // cash flow, and whether that fell over the year (1) or not (0); market value as a percentage of net current asset
  // value; price to tangible book; the P/E as a percentage of its highest year-end P/E in the last three years; how far the
  // price is above its 52-week low and below its 52-week high, in percent
  'evfcf', 'fcfup', 'dfcf', 'dfcfdn', 'ncav', 'ptb', 'pe5', 'l52', 'h52',
  // the neural scores, 0 to 100: for a rise, and for a fall
  'nu', 'nd',
  'ta', 'tan', 'ew', 'ewn', 'ewq', 'ewt', 'ewi',
  // the price change over the last trading day and over three months, in percent (kept last, so older rows still line up)
  'd1', 'm3',
  // research and development: the last twelve months' spending as a percentage of sales, and how fast the yearly
  // spending has grown over three fiscal years, in percent a year
  'rd', 'rdg',
  // more of the stock page's own figures, so they can be screened on: valuation and per-share figures; free cash flow
  // growth and the share of recent years with a profit; balance-sheet and liquidity ratios; days of sales, inventory
  // and payables; the change in the share count, buybacks against market value, and selling costs against sales
  'evRev', 'ey', 'eps', 'dps', 'fcf1', 'fcf3', 'ypp', 'cd', 'ea', 'dEb', 'ben', 'qk', 'cashr', 'dso', 'dio', 'dpo', 'sh1', 'sh3', 'bby', 'sga'];
// the figures of a Screener row that the Top ranked list carries too, so its columns can be chosen
export const TOP_EXTRA = ['sec', 'pe', 'pb', 'ps', 'yld', 'roic', 'fs', 'rS', 'rP', 'rG', 'rV', 'rM', 'saf', 'd1', 'm3', 'm6', 'y1', 'evfcf', 'l52', 'ta', 'tan', 'ew', 'ewn', 'nu', 'nd',
  'rd', 'rdg', 'evRev', 'ey', 'eps', 'dps', 'fcf1', 'fcf3', 'ypp', 'sga', 'cd', 'ea', 'dEb', 'qk', 'cashr', 'ben', 'dso', 'dio', 'dpo', 'sh1', 'sh3', 'bby'];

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
export function screenRow(d, sic, top, chart, more) { const o = screenObj(d, sic, top, chart, more); return o ? SCREEN_COLS.map((k) => (o[k] === undefined ? null : o[k])) : null; }
// more: { l52, h52, yearEnd: { 2025: close, ... } } from the year of daily bars and the year-end closes
export function screenObj(d, sic, top, chart, more) {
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
  // ---- the bargain screens' figures
  const isN = (v) => typeof v === 'number' && isFinite(v), hs = Array.isArray(d.hist) ? d.hist : [], yrs = Array.isArray(d.byYear) ? d.byYear : [], sh = d.sheet || {}, own = sh.own || {};
  let fcfup = 0; for (let i = hs.length - 1; i > 0; i--) { if (isN(hs[i].fcf) && isN(hs[i - 1].fcf) && hs[i].fcf > hs[i - 1].fcf) fcfup++; else break; }
  // ---- research and development, as the company files it: what it spends against its sales over the last twelve
  // months, and how fast the yearly spending has grown over three fiscal years. It measures money put into new
  // products, not what came of it. Blank for a company that reports no such line, or that has no sales to measure against.
  const fl = d.flow || {}, rdYears = (() => { const row = d.stmt && Array.isArray(d.stmt.inc) ? d.stmt.inc.find((x) => Array.isArray(x) && x[0] === 'rd') : null; return row && Array.isArray(row[1]) ? row[1] : []; })();
  const salesNow = isN(fl.rev) && fl.rev > 0 ? fl.rev : (isN(inc.rev) && inc.rev > 0 ? inc.rev : null);
  const rdPct = isN(fl.rd) && fl.rd > 0 && salesNow !== null ? Math.min(fl.rd / salesNow * 100, 999) : null;
  const rdLast = rdYears.length >= 4 ? rdYears[rdYears.length - 1] : null, rdThen = rdYears.length >= 4 ? rdYears[rdYears.length - 4] : null;
  const rdGrow = isN(rdLast) && isN(rdThen) && rdLast > 0 && rdThen > 0 ? Math.max(-99, Math.min((Math.pow(rdLast / rdThen, 1 / 3) - 1) * 100, 999)) : null;
  // ---- more of the stock page's figures, worked out the way the page shows them
  const yrsP = Array.isArray(pf.yrsProfit) && pf.yrsProfit[1] >= 5 ? pf.yrsProfit[0] / pf.yrsProfit[1] * 100 : null;   // of the fiscal years on record (up to ten), the share that ended in a profit
  const sgaPct = isN(fl.sga) && fl.sga > 0 && salesNow !== null ? Math.min(fl.sga / salesNow * 100, 999) : null;
  const buyYield = isN(dv.buyback) && dv.buyback > 0 && h.mcap > 0 ? Math.min(dv.buyback / h.mcap * 100, 99) : null;   // the last twelve months' buybacks against today's market value
  const debtIn = (fy) => { const y = yrs.find((b) => b.fy === fy); return y && isN(y.debt) ? y.debt : null; };
  const ratio = (x) => (x && x.fcf > 0 && debtIn(x.fy) !== null ? debtIn(x.fy) / x.fcf : null), dNow = ratio(hs[hs.length - 1]), dWas = ratio(hs[hs.length - 2]);
  const curAssets = sh.split && isN(own.cash) && isN(own.recv) && isN(own.curOther) ? own.cash + own.recv + own.curOther : null;
  const ncavVal = curAssets !== null && isN(sh.liab) ? curAssets - sh.liab : null;
  const tangible = isN(sh.equity) ? sh.equity - (isN(own.goodwill) ? own.goodwill : 0) - (isN(own.intang) ? own.intang : 0) : null;
  // the highest P/E at a year end in the last three years: that year's last close over the earnings per share of the
  // fiscal year that ended in it. An approximation of the peak, from year-end closes rather than every day.
  let peak = null; const ye = (more && more.yearEnd) || {};
  // (where a year's earnings per share were not reported as such, profit over today's share count stands in)
  for (const x of hs) { const y = String(x.fy || '').slice(0, 4), e = x.eps > 0 ? x.eps : (x.ni > 0 && h.shares > 0 ? x.ni / h.shares : null); if (ye[y] > 0 && e > 0) { const v = ye[y] / e; if (peak === null || v > peak) peak = v; } }  const o = {
    t: d.t, n: String(d.name || d.t).slice(0, 60), ind: d.sic ? String(d.sic).slice(0, 48) : '', sec: sectorOf(sic), ex: d.exch ? String(d.exch).slice(0, 8) : '',
    p: fig(d.price, 2), mc: h.mcap > 0 ? Math.round(h.mcap / 1e6) : null, rev: typeof inc.rev === 'number' ? Math.round(inc.rev / 1e6) : null, ni: typeof inc.ni === 'number' ? Math.round(inc.ni / 1e6) : null,
    pe: fig(h.pe), pb: fig(h.pb), ps: fig(h.ps), pfcf: fig(h.pfcf), evEbitda: fig(h.evEbitda), yld: fig(dv.yield, 2), payout: fig(dv.payout, 0),
    gm: fig(pf.gm), om: fig(pf.om), nm: fig(pf.nm), fcfm: fig(pf.fcfm), roe: fig(pf.roe), roa: fig(pf.roa), roic: fig(pf.roic),
    rev1: fig(g.rev && g.rev.y1), rev3: fig(g.rev && g.rev.y3), rev5: fig(g.rev && g.rev.y5), ni1: fig(g.ni && g.ni.y1), ni3: fig(g.ni && g.ni.y3), ni5: fig(g.ni && g.ni.y5),
    de: fig(st.debtEq, 2), cur: fig(liq.current, 2), ic: fig(st.intCov), alt: fig(st.altman), fs: typeof st.fscore === 'number' ? st.fscore : null,
    ov: card && card.overall ? card.overall.score : null, rS: rk.strength ?? null, rP: rk.profit ?? null, rG: rk.growth ?? null, rV: rk.value ?? null, rM: rk.momentum ?? null,
    saf: ranks && ranks.safety ? ranks.safety.rank : null, pred: ranks && ranks.predict ? ranks.predict.score : null, pers: ranks && ranks.persist ? ranks.persist.score : null,
    g: gr && usd ? fig(gr.value, 2) : null, gp: gr && usd ? fig(gr.gap) : null, m: range ? fig(range.mid, 2) : null, d: range ? fig((1 - d.price / range.mid) * 100) : null,
    m6: fig(ch.m6), y1: fig(ch.y1), d1: fig(ch.d1), m3: fig(ch.m3), s: top ? top.s : null, q,
    evfcf: h.ev > 0 && inc.fcf > 0 ? fig(h.ev / inc.fcf) : null, fcfup: hs.length > 1 ? fcfup : null,
    dfcf: dNow !== null ? fig(dNow, 2) : null, dfcfdn: dNow !== null && dWas !== null ? (dNow < dWas || (dNow === 0 && dWas === 0) ? 1 : 0) : null,
    ncav: ncavVal > 0 && h.mcap > 0 && usd ? fig(h.mcap / ncavVal * 100, 0) : null, ptb: tangible > 0 && h.mcap > 0 && usd ? fig(h.mcap / tangible, 2) : null,
    pe5: h.pe > 0 && peak > 0 ? fig(h.pe / peak * 100, 0) : null, l52: more && isN(more.l52) ? fig(more.l52) : null, h52: more && isN(more.h52) ? fig(more.h52) : null,
    rd: fig(rdPct), rdg: fig(rdGrow),
    evRev: fig(h.evRev), ey: fig(h.ey), eps: usd ? fig(h.eps, 2) : null, dps: usd ? fig(dv.dps, 2) : null,
    fcf1: fig(g.fcf && g.fcf.y1), fcf3: fig(g.fcf && g.fcf.y3), ypp: fig(yrsP, 0),
    cd: fig(st.cashDebt, 2), ea: isN(st.eqAsset) ? fig(st.eqAsset * 100) : null, dEb: fig(st.debtEbitda), ben: fig(st.beneish, 2),
    qk: fig(liq.quick, 2), cashr: fig(liq.cash, 2), dso: fig(liq.dso, 0), dio: fig(liq.dio, 0), dpo: fig(liq.dpo, 0),
    sh1: fig(dv.sh1), sh3: fig(dv.sh3), bby: fig(buyYield), sga: fig(sgaPct),
    ta: chart ? chart.ta : null, tan: chart && chart.tan ? chart.tan : null, ew: chart ? chart.ew : null, ewn: chart && chart.ewn ? chart.ewn : null, ewq: chart ? chart.ewq : null,
    ewt: chart ? chart.ewt : null, ewi: chart ? chart.ewi : null,
  };
  return o;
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

export async function run({ db, get, key, fetchFn = fetch, log = console.log, now = new Date(), size = UNIVERSE, keep = KEEP, workers = 8, pause = 0, secRate = 8, msRate = 4, warm = null, warmPause = 250, warmTop = WARM, charts = true, getText = null, neural = true, budget = SCAN_BUDGET }) {
  const list = universeOf(await get('https://www.sec.gov/files/company_tickers.json'), size);
  if (!list.length) throw new Error('The SEC list of companies could not be read.');
  const back = (iso, days) => new Date(Date.parse(iso + 'T00:00:00Z') - days * 86400000).toISOString().slice(0, 10);
  const pos = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : null);
  const used = { n: 0 }, today = now.toISOString().slice(0, 10);   // used.n: Marketstack requests made, counted the way Marketstack counts them
  // The market first (SPY): its newest bar is the day the whole scan is priced at, and its days are the trading calendar.
  let spy = null; await dailyBars({ tickers: ['SPY'], from: back(today, HIST_DAYS), to: today, key, fetchFn, lanes: 1, pause: 0, log, budget, used, each: (t, bars) => { spy = bars; } });
  if (!spy || spy.length < 30) throw new Error('The market history (SPY) could not be read from Marketstack, so the list was left as it is.');
  const priceDate = spy.reduce((m, b) => (b[0] > m ? b[0] : m), ''), asOf = short(priceDate), recent = back(priceDate, 7);
  // The tickers found before to have no prices or no figures, and when. Those tried in the last SKIP_DAYS are left alone.
  let skipped = {}; try { const r = await db.call('GET', 'screener?select=skip:data->skip&limit=1'); if (r && r[0] && r[0].skip && typeof r[0].skip === 'object') skipped = r[0].skip; } catch (e) { skipped = {}; }
  const freshFrom = back(priceDate, SKIP_DAYS), skip = {}, byT = {};
  for (const x of list) { byT[x.t] = x; if (typeof skipped[x.t] === 'string' && skipped[x.t] > freshFrom) skip[x.t] = skipped[x.t]; }
  const todo = list.filter((x) => !skip[x.t] && x.t !== 'SPY');
  log('Companies on the SEC list: ' + list.length + '. Left alone this week (no prices or no figures when last tried): ' + Object.keys(skip).length + '. To read: ' + todo.length + '.');
  if (todo.length + used.n > budget) throw new Error('Reading ' + todo.length + ' companies would pass this run\'s limit of ' + budget + ' Marketstack requests, so nothing was asked for and the list was left as it is.');
  // from one company's bars: the close on or just before a date (within a week of it), the year's high and low, the
  // last close of each of the three years before this one (as it traded, to sit beside the earnings reported then)
  const closeOn = (bars, iso) => { let best = null; for (const b of bars) if (b[0] <= iso && (!best || b[0] > best[0])) best = b; return best && best[0] >= back(iso, 6) ? best[4] : null; };
  const changeOf = (bars, adjNow, days) => { const was = closeOn(bars, back(priceDate, days)); return was > 0 && adjNow > 0 ? Math.round((adjNow / was - 1) * 1000) / 10 : null; };
  const range52 = (bars, adjNow) => { const from = back(priceDate, 365); let hi = 0, lo = Infinity, n = 0;
    for (const b of bars) { if (b[0] < from) continue; n++; const h = b[2] > 0 ? b[2] : b[4], l = b[3] > 0 ? b[3] : b[4]; if (h > hi) hi = h; if (l < lo) lo = l; }
    return n >= 120 && hi > 0 && lo > 0 && lo < Infinity ? { l52: (adjNow / lo - 1) * 100, h52: (adjNow / hi - 1) * 100 } : {}; };
  const yearEnds = (raw) => { const out = {}, y0 = +priceDate.slice(0, 4), best = {};
    for (const row of raw || []) { const d = String(row.date || '').slice(0, 10), y = +d.slice(0, 4), c = pos(row.close); if (!c || y >= y0 || y < y0 - 3 || d < y + '-12-24') continue; if (!best[y] || d > best[y]) { best[y] = d; out[y] = c; } }
    return out; };
  // ---- the neural reading: the saved model, the market's bars, and short sale volume if the model was trained with it
  let model = null, MKT = null, shorts = {}, neuralWhy = '';
  if (neural && charts) {
    model = await readModel(db);
    if (!Neural.usable(model)) { model = null; neuralWhy = 'no trained model is saved yet (run the Neural training workflow once)'; }
    else {
      MKT = Neural.prepare(spy);
      if (MKT.n <= Neural.YEAR) { model = null; neuralWhy = 'the market history (SPY) is too short'; }
      else if (model.groups && model.groups.short) {
        if (getText) shorts = await shortVolume({ days: MKT.day.slice(-70), tickers: todo.map((x) => x.t), getText, log });
        if (Object.keys(shorts).length < todo.length * 0.3) log('Short sale volume was read for only ' + Object.keys(shorts).length + ' companies; the rest get a reading without it.');
      }
    }
  }
  // the weeks of published scores whose 21 trading days are now up, to be measured in this pass
  const pend = [];
  if (model && MKT && MKT.n > Neural.HORIZON + 1) {
    try {
      const due = await db.call('GET', 'neural_log?out=is.null&day=lte.' + MKT.day[MKT.n - 1 - Neural.HORIZON] + '&select=day,rows&order=day.asc&limit=8');
      for (const r of due || []) { const i0 = Neural.at(MKT, String(r.day)); if (i0 < 0 || MKT.day[i0] !== String(r.day) || i0 + Neural.HORIZON >= MKT.n || !Array.isArray(r.rows)) continue;
        const by = new Map(); for (const x of r.rows) if (Array.isArray(x)) by.set(x[0], [x[1], x[2]]);
        pend.push({ day: String(r.day), d1: MKT.day[i0 + Neural.HORIZON], by, a: { n: 0, f: 0, up: 0, dn: 0, nu: 0, hu: 0, fu: 0, nd: 0, hd: 0, fd: 0 } }); }
    } catch (e) { /* the record's table has not been set up yet */ }
  }
  const scoredNow = [];   // [the Screener row, the Top ranked row, the rise probability, the fall probability]
  const ctxRows = [];     // what the stock page needs to work a company's reading out again
  // The SEC allows ten requests a second; however many companies are in hand at once, no more than secRate requests a
  // second leave here, each one taking the next free slot.
  let slot = 0; const gap = secRate > 0 && isFinite(secRate) ? 1000 / secRate : 0;
  const sec = async (u) => { if (gap) { const t = Date.now(), at = Math.max(t, slot); slot = at + gap; if (at > t) await new Promise((res) => setTimeout(res, at - t)); } return get(u); };
  const rows = [], screen = []; let failed = 0, built = 0, read = 0, priced = 0;
  // One company: its bars (one Marketstack request), its filings and figures from the SEC, and everything worked out
  // from them. Its bars are let go as soon as it is done.
  const one = async (t, bars, raw, err) => {
    const x = byT[t]; if (!x) return;
    if (!bars) { if (!err) skip[t] = priceDate; return; }                 // Marketstack has no prices for it
    let last = bars[0]; for (const b of bars) if (b[0] > last[0]) last = b;
    if (last[0] < recent) { skip[t] = priceDate; return; }                 // it has stopped trading
    const lastRaw = (raw || []).find((r) => String(r.date || '').slice(0, 10) === last[0]), price = lastRaw && pos(lastRaw.close) ? lastRaw.close : last[4], adjNow = last[4];
    priced++;
    try {
      const id = String(x.cik).padStart(10, '0');
      const subs = await sec('https://data.sec.gov/submissions/CIK' + id + '.json'); if (pause) await new Promise((res) => setTimeout(res, pause));
      const facts = await sec('https://data.sec.gov/api/xbrl/companyfacts/CIK' + id + '.json'); if (pause) await new Promise((res) => setTimeout(res, pause));
      if (!subs || !facts) { skip[t] = priceDate; return; }               // a fund, a trust or a shell: nothing to work out
      const d = buildStock({ t: x.t, n: x.name, price, priceDate: asOf }, facts, subs); built++;
      const m6 = changeOf(bars, adjNow, 182), y1 = changeOf(bars, adjNow, 365), d1 = changeOf(bars, adjNow, 1), m3 = changeOf(bars, adjNow, 91); if (m6 !== null || y1 !== null || d1 !== null || m3 !== null) d.px = { change: { m6, y1, d1, m3 } };   // what the stock page's momentum rank reads
      const row = scoreOne(d, +subs.sic || 0); if (row) rows.push(row);
      let chart = null; if (charts) { try { chart = chartRead(bars); } catch (e) { chart = null; } }
      if (chart) read++;
      const obj = screenObj(d, +subs.sic || 0, row, chart, charts ? { ...range52(bars, adjNow), yearEnd: yearEnds(raw) } : null);
      if (!obj) { skip[t] = priceDate; return; }
      try { obj.hv = heatOk(obj, dollarVolume(bars)); } catch (e) { obj.hv = false; }   // for the heat map only: not one of the Screener's columns, so it is not saved there
      screen.push(obj); if (row) for (const k of TOP_EXTRA) if (obj[k] !== null && obj[k] !== undefined && obj[k] !== '') row[k] = obj[k];
      if (model) {
        try {
          const P = Neural.prepare(bars), i = P.n - 1, E = Neural.eventsOf(Neural.filingsOf(subs)), S = shorts[x.t] || null;
          const liquid = i >= 21 && P.day[i] === priceDate && P.c[i] >= 2 && (P.vs[i + 1] - P.vs[i - 20]) / 21 * P.c[i] >= 1e6;   // as in the training: thinly traded stocks are left out
          const pr = liquid ? Neural.probs(model, Neural.inputs(model, P, i, MKT, E, S)) : null;
          if (pr) scoredNow.push([obj, row, pr.up, pr.dn]);
          // the filing days of the last 200 days and the short share of the last 63: enough for the page's reading
          const from = Neural.dayNum(priceDate) - 200, keepE = { first: E.first, k8: E.k8.filter((d) => d > from), er: E.er.filter((d) => d > from), f4: E.f4.filter((d) => d > from) };
          ctxRows.push({ t: x.t, data: S ? { E: keepE, S: { d: S.d.slice(-63), r: S.r.slice(-63) } } : { E: keepE } });
        } catch (e) { /* no reading for this one */ }
      }
      if (pend.length) {   // how this company did after an earlier week's scores
        const due = pend.filter((p) => p.by.has(x.t));
        if (due.length) { const cl = {}; for (const b of bars) cl[b[0]] = b[4];
          for (const p of due) { const c0 = cl[p.day], c1 = cl[p.d1]; if (!(c0 > 0) || !(c1 > 0)) continue;
            const f = c1 / c0 - 1, sc = p.by.get(x.t), a = p.a, up = f >= Neural.MOVE, dn = f <= -Neural.MOVE;
            a.n++; a.f += f; if (up) a.up++; if (dn) a.dn++;
            if (sc[0] >= 90) { a.nu++; a.fu += f; if (up) a.hu++; }
            if (sc[1] >= 90) { a.nd++; a.fd += f; if (dn) a.hd++; } } }
      }
    } catch (e) { failed++; }
  };
  const got = await dailyBars({ tickers: todo.map((x) => x.t), from: back(priceDate, HIST_DAYS), to: priceDate, key, fetchFn, lanes: workers, pause: 0, rate: msRate, log, budget, used, each: one });
  log('Marketstack requests used: ' + used.n + ' (one for each company asked about, and one for SPY). With a recent price: ' + priced + (priceDate ? ' (' + asOf + ')' : '') + '.');
  if (got.stopped) throw new Error('The run reached its limit of ' + budget + ' Marketstack requests, so the list was left as it is.');
  if (priced < todo.length * 0.25) throw new Error('Too few closing prices came back from Marketstack, so the list was left as it is.');
  // every company's probability becomes a score: where it stands among all the companies read this week
  let star = null;
  if (model && scoredNow.length >= 20) {
    const q = { up: Neural.table(scoredNow.map((r) => r[2])), dn: Neural.table(scoredNow.map((r) => r[3])) };
    for (const [obj, row, up, dn] of scoredNow) { obj.nu = Neural.score(q.up, up); obj.nd = Neural.score(q.dn, dn); if (row) { row.nu = obj.nu; row.nd = obj.nd; } }
    star = { q, built: now.toISOString(), priceDate: asOf, model: model.built || null, scored: scoredNow.length };
  }
  rows.sort((a, b) => b.s - a.s || b.o - a.o || (a.t < b.t ? -1 : 1));
  const top = rows.slice(0, keep).map((row, i) => ({ r: i + 1, ...row }));
  log('Figures worked out for ' + built + ' companies (' + failed + ' could not be read), ' + rows.length + ' met the conditions, top ' + top.length + ' kept.');
  if (rows.length < Math.min(keep, 20)) throw new Error('Too few companies could be scored, so the list was left as it is.');
  // the dashboard's heat map: the largest companies by market value, whether or not they made the ranked list
  let heat = []; try { heat = heatRows(screen); } catch (e) { heat = []; }
  await db.call('POST', 'top_stocks?on_conflict=id', [{ id: true, data: { built: now.toISOString(), priceDate: asOf, considered: list.length, priced: built, scored: rows.length, rows: top, heat }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  log('Top ranked stocks saved. First: ' + top.slice(0, 5).map((x) => x.t + ' ' + x.s).join(', '));
  if (charts) log('Chart readings worked out for ' + read + ' companies.');
  // The Screener's figures: every company worked out above, largest first.
  let screened = 0;
  try {
    screen.sort((a, b) => (b.mc || 0) - (a.mc || 0) || (a.t < b.t ? -1 : 1));
    const wide = screen.map((obj) => SCREEN_COLS.map((k) => (obj[k] === undefined ? null : obj[k])));
    await db.call('POST', 'screener?on_conflict=id', [{ id: true, data: { built: now.toISOString(), priceDate: asOf, cols: SCREEN_COLS, rows: wide, skip }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    screened = screen.length; log('Screener figures saved for ' + screened + ' companies.');
  } catch (e) { log('The Screener figures were not saved (' + String(e.message || e).slice(0, 120) + '). If the Screener has not been set up yet, run supabase-step17-screener.sql.'); }
  // The public screen pages: how many companies pass each public screen and its first few, without share prices.
  let publicSaved = 0;
  if (screened) {
    try {
      const wide = screen.map((obj) => SCREEN_COLS.map((k) => (obj[k] === undefined ? null : obj[k])));
      const t = PublicScreens.teasersOf(SCREEN_COLS, wide, PUBLIC_KEEP);
      await db.call('POST', 'public_screens?on_conflict=id', [{ id: true, data: { built: now.toISOString(), priceDate: asOf, scanned: t.scanned, screens: t.screens }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
      publicSaved = Object.keys(t.screens).length; log('Public screen pages updated: ' + Object.keys(t.screens).map((k) => k + ' ' + t.screens[k].total).join(', ') + '.');
    } catch (e) { log('The public screen pages were not updated (' + String(e.message || e).slice(0, 120) + '). Run supabase-step30-public-screens.sql.'); }
  }
  // The neural reading's leftovers, for the stock page: the score table, and each company's filing days.
  let neuralSaved = 0;
  if (star) {
    try {
      const stamp = now.toISOString(), all = [{ t: '*', data: star, updated_at: stamp }].concat(ctxRows.map((r) => ({ ...r, updated_at: stamp })));
      for (let i = 0; i < all.length; i += 500) await db.call('POST', 'neural_ctx?on_conflict=t', all.slice(i, i + 500), { Prefer: 'resolution=merge-duplicates,return=minimal' });
      neuralSaved = scoredNow.length; log('Neural scores worked out for ' + neuralSaved + ' companies.');
    } catch (e) { log('The neural scores are in the Screener figures, but what the stock page needs was not saved (' + String(e.message || e).slice(0, 120) + '). Run supabase-step28-neural.sql.'); }
  } else if (neural && charts) log('No neural scores this week: ' + (neuralWhy || 'too few companies could be read') + '.');
  // The live record: this week's scores as published, and the outcome of each earlier week that is now due.
  let recorded = 0, measured = 0;
  if (star) {
    try { await db.call('POST', 'neural_log?on_conflict=day', [{ day: priceDate, scored: scoredNow.length, model: model.built || null, rows: scoredNow.map((r) => [r[0].t, r[0].nu, r[0].nd]), updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' }); recorded = scoredNow.length; }
    catch (e) { log('This week\'s neural scores were not added to the live record (' + String(e.message || e).slice(0, 100) + '). Run supabase-step29-paper-and-record.sql.'); }
  }
  for (const p of pend) {
    const a = p.a; if (a.n < 20) continue;
    const pc = (x, y) => (y ? Math.round(x / y * 1000) / 10 : null);
    const out = { measured: priceDate, to: p.d1, n: a.n, avg: pc(a.f, a.n), up: { base: pc(a.up, a.n), top: pc(a.hu, a.nu), n: a.nu, hits: a.hu, avg: pc(a.fu, a.nu) }, dn: { base: pc(a.dn, a.n), top: pc(a.hd, a.nd), n: a.nd, hits: a.hd, avg: pc(a.fd, a.nd) } };
    try { await db.call('PATCH', 'neural_log?day=eq.' + p.day, { out, updated_at: now.toISOString() }, { Prefer: 'return=minimal' }); measured++;
      log('Neural record, scores of ' + p.day + ' measured to ' + p.d1 + ': rises ' + out.up.top + '% of the ' + out.up.n + ' scored 90 or more against ' + out.up.base + '% of all ' + out.n + '; falls ' + out.dn.top + '% of ' + out.dn.n + ' against ' + out.dn.base + '%.'); }
    catch (e) { log('The neural record for ' + p.day + ' could not be saved (' + String(e.message || e).slice(0, 100) + ').'); }
  }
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
  return { considered: list.length, asked: used.n, left: Object.keys(skip).length, priced, built, scored: rows.length, kept: top.length, screened, read, ready, already, missed, neural: neuralSaved, recorded, measured, public: publicSaved };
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
      let res = null; try { res = await fetch(url, { headers, signal: AbortSignal.timeout(60000) }); } catch (e) { res = null; }   // a request that hangs is given up on after a minute and tried again
      if (res && res.ok) { try { return await res.json(); } catch (e) { res = null; } }
      if (res && res.status === 404) return null;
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
  // FINRA's short sale volume files, read only when the saved model was trained with them
  const getText = async (url) => { for (let i = 0; i < 3; i++) { let res = null; try { res = await fetch(url, { headers, signal: AbortSignal.timeout(60000) }); } catch (e) { res = null; } if (res && res.ok) return res.text(); if (res && (res.status === 404 || res.status === 403)) return null; await new Promise((done) => setTimeout(done, 1500 * (i + 1))); } return null; };
  await run({ db: database(cfg.url, secret), get, key, warm, getText });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message || e).replace(/access_key=[^&\s]+/g, 'access_key=[hidden]')); process.exit(1); });
}
