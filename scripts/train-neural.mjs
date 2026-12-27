// Honest Screens: training the two neural networks behind Research > Neural screens.
//
// Run by .github/workflows/neural.yml (once a month, and by hand from the Actions tab). It:
//
//   1. takes the 2,000 largest US-listed companies on the SEC's list and reads about ten years of their daily prices
//      and volume from Marketstack, with the S&P 500 fund SPY for the market. Ten years is about 2,500 rows, read a
//      thousand at a time, so that is up to THREE Marketstack requests per company, about 6,000 in all, and the job
//      stops itself if it would ever use more than BUDGET. (Until December 2026 it read four years. Tested side by side
//      on the same year, the networks trained on ten years picked out rises and falls a little better.)
//   2. reads each company's recent SEC filings (when it filed news on Form 8-K, results, and insiders' Form 4s);
//   3. cuts that history into examples: what a stock's picture looked like on a given day (the inputs in neural.js),
//      and whether the stock went on to rise 8% or more, or fall 8% or more, over the next 21 trading days;
//   4. trains one small network on the rises and one on the falls;
//   5. TESTS them honestly. The last year is split into three periods. For each, networks are trained only on examples
//      whose outcome was known before that period began, and then scored on the period itself. Those out-of-sample
//      results (how often the highest-scored tenth went on to make the move, against how often any stock did) are
//      saved with the model and shown on the site as they are, good or bad;
//   6. trains the final networks on everything and saves them to the database (neural_model).
//
// What the numbers do not show: the examples are today's largest companies, so companies that failed or were bought
// along the way are missing, which flatters the past. No costs are counted. A pattern that held in the test year can
// stop holding. The site says so.
//
// Optional input, off unless the repository variable NEURAL_SHORT is "on": the share of off-exchange volume sold
// short, from FINRA's daily short sale volume files. FINRA's terms make that data free for non-commercial use only.
//
// Secrets, as for the other jobs: MARKETSTACK_KEY, SUPABASE_SECRET_KEY, and the SEC_CONTACT variable.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import { database, readAuthConfig } from './build-stock-data.mjs';
import { universeOf } from './build-top-stocks.mjs';
import { dailyBars, shortVolume, back } from './neural-data.mjs';

const N = createRequire(import.meta.url)('../neural.js');
export const BUDGET = 7500;   // the most Marketstack requests one training run may make (about three for each company)
export const STOCKS = 2000, YEARS = 10, STEP = 5, FOLDS = 3, FOLD_DAYS = 122, EMBARGO_DAYS = 31, MIN_PRICE = 2, MIN_DOLLARS = 1e6;

// a repeatable source of random numbers, so the same history trains the same network
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---- examples: one row of inputs per stock per sampled day, with what happened next
// stocks: [{ t, P (prepared bars), E (events), S (short volume) }]; M: SPY's prepared bars.
export function examplesOf(stocks, M, groups, { step = STEP } = {}) {
  const F = N.names(groups).length, model = { groups }, X = [], yu = [], yd = [], day = [], fwd = [], sid = [];
  stocks.forEach((s, k) => {
    const P = s.P; if (!P || P.n < N.YEAR + N.HORIZON + 2) return;
    // a day's move of more than threefold either way is a data fault (a split not adjusted for): examples near one are left out
    const bad = new Int32Array(P.n + 1); for (let i = 0; i < P.n; i++) bad[i + 1] = bad[i] + (Math.abs(P.lr[i]) > 1.1 ? 1 : 0);
    for (let i = N.YEAR + (k % step); i + N.HORIZON < P.n; i += step) {
      if (P.c[i] < MIN_PRICE || bad[i + N.HORIZON + 1] - bad[i - N.YEAR] > 0) continue;
      const dollars = (P.vs[i + 1] - P.vs[i - 20]) / 21 * P.c[i]; if (!(dollars >= MIN_DOLLARS)) continue;   // thinly traded: its moves are mostly noise
      const x = N.inputs(model, P, i, M, s.E, s.S); if (!x || x.length !== F || x.some((v) => !isFinite(v))) continue;
      const f = P.c[i + N.HORIZON] / P.c[i] - 1;
      X.push(x); yu.push(f >= N.MOVE ? 1 : 0); yd.push(f <= -N.MOVE ? 1 : 0); day.push(N.dayNum(P.day[i])); fwd.push(f); sid.push(k);
    }
  });
  const n = X.length, flat = new Float32Array(n * F); for (let i = 0; i < n; i++) flat.set(X[i], i * F);
  return { n, F, X: flat, yu: Uint8Array.from(yu), yd: Uint8Array.from(yd), day: Int32Array.from(day), fwd: Float32Array.from(fwd), sid: Int32Array.from(sid) };
}

// the average and spread of each input over the given examples, to bring every input onto the same scale
export function scaler(D, idx) {
  const F = D.F, mean = new Float64Array(F), sq = new Float64Array(F);
  for (const i of idx) for (let f = 0; f < F; f++) { const v = D.X[i * F + f]; mean[f] += v; sq[f] += v * v; }
  const n = Math.max(1, idx.length), std = new Float64Array(F);
  for (let f = 0; f < F; f++) { mean[f] /= n; std[f] = Math.sqrt(Math.max(0, sq[f] / n - mean[f] * mean[f])); if (!(std[f] > 1e-9)) std[f] = 0; }
  return { mean, std };
}
function scaled(D, sc) { const F = D.F, Z = new Float32Array(D.n * F); for (let i = 0; i < D.n; i++) for (let f = 0; f < F; f++) { const s = sc.std[f] > 0 ? (D.X[i * F + f] - sc.mean[f]) / sc.std[f] : 0; Z[i * F + f] = s > 5 ? 5 : s < -5 ? -5 : s; } return Z; }

// ---- one network: inputs -> 24 -> 12 -> 1, trained by gradient descent (Adam) on the examples in `train`, stopping when
// its error on `hold` (later examples it is not trained on) stops improving
export function fit(Z, y, F, train, hold, { seed = 1, epochs = 30, patience = 4, lr = 0.002, batch = 256, decay = 1e-4, h1 = 24, h2 = 12 } = {}) {
  const rnd = rng(seed), gauss = () => { let u = 0; for (let k = 0; k < 6; k++) u += rnd(); return (u - 3) / 0.7071; };
  const n1 = F * h1, n2 = h1 * h2, size = n1 + h1 + n2 + h2 + h2 + 1, W = new Float64Array(size), oW1 = 0, oB1 = n1, oW2 = oB1 + h1, oB2 = oW2 + n2, oW3 = oB2 + h2, oB3 = oW3 + h2;
  for (let i = 0; i < n1; i++) W[oW1 + i] = gauss() / Math.sqrt(F); for (let i = 0; i < n2; i++) W[oW2 + i] = gauss() / Math.sqrt(h1); for (let i = 0; i < h2; i++) W[oW3 + i] = gauss() / Math.sqrt(h2);
  const G = new Float64Array(size), m = new Float64Array(size), v = new Float64Array(size), a1 = new Float64Array(h1), a2 = new Float64Array(h2), d1 = new Float64Array(h1), d2 = new Float64Array(h2);
  const out = (i) => {
    const o = i * F;
    for (let r = 0; r < h1; r++) { let s = W[oB1 + r]; const w = oW1 + r * F; for (let q = 0; q < F; q++) s += W[w + q] * Z[o + q]; a1[r] = Math.tanh(s); }
    for (let r = 0; r < h2; r++) { let s = W[oB2 + r]; const w = oW2 + r * h1; for (let q = 0; q < h1; q++) s += W[w + q] * a1[q]; a2[r] = Math.tanh(s); }
    let s = W[oB3]; for (let q = 0; q < h2; q++) s += W[oW3 + q] * a2[q];
    return 1 / (1 + Math.exp(-s));
  };
  const loss = (idx) => { let L = 0; for (const i of idx) { const p = Math.min(1 - 1e-7, Math.max(1e-7, out(i))); L -= y[i] ? Math.log(p) : Math.log(1 - p); } return idx.length ? L / idx.length : Infinity; };
  const order = Array.from(train); let best = Infinity, bestW = W.slice(), stale = 0, step = 0, ran = 0;
  for (let ep = 0; ep < epochs; ep++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
    for (let b = 0; b < order.length; b += batch) {
      const end = Math.min(order.length, b + batch), nb = end - b; G.fill(0);
      for (let k = b; k < end; k++) {
        const i = order[k], o = i * F, e = out(i) - y[i];
        G[oB3] += e; for (let q = 0; q < h2; q++) { G[oW3 + q] += e * a2[q]; d2[q] = e * W[oW3 + q] * (1 - a2[q] * a2[q]); }
        d1.fill(0);
        for (let r = 0; r < h2; r++) { const g = d2[r], w = oW2 + r * h1; G[oB2 + r] += g; for (let q = 0; q < h1; q++) { G[w + q] += g * a1[q]; d1[q] += g * W[w + q]; } }
        for (let r = 0; r < h1; r++) { const g = d1[r] * (1 - a1[r] * a1[r]), w = oW1 + r * F; G[oB1 + r] += g; for (let q = 0; q < F; q++) G[w + q] += g * Z[o + q]; }
      }
      step++; const c1 = 1 - Math.pow(0.9, step), c2 = 1 - Math.pow(0.999, step);
      for (let p = 0; p < size; p++) { const isW = p < oB1 || (p >= oW2 && p < oB2) || (p >= oW3 && p < oB3), g = G[p] / nb + (isW ? decay * W[p] : 0);
        m[p] = 0.9 * m[p] + 0.1 * g; v[p] = 0.999 * v[p] + 0.001 * g * g; W[p] -= lr * (m[p] / c1) / (Math.sqrt(v[p] / c2) + 1e-8); }
    }
    ran = ep + 1; const L = loss(hold.length ? hold : train);
    if (L < best - 1e-5) { best = L; bestW = W.slice(); stale = 0; } else if (++stale >= patience) break;
  }
  W.set(bestW);
  const r5 = (x) => Math.round(x * 1e5) / 1e5, rows = (off, r, c) => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => r5(W[off + i * c + j]))), vec = (off, k) => Array.from({ length: k }, (_, i) => r5(W[off + i]));
  return { net: { layers: [{ w: rows(oW1, h1, F), b: vec(oB1, h1) }, { w: rows(oW2, h2, h1), b: vec(oB2, h2) }, { w: rows(oW3, 1, h2), b: vec(oB3, 1) }] }, predict: out, epochs: ran, loss: best };
}

// ---- how a set of scored examples did: how often any of them made the move, how often the highest-scored tenth did
// (ranked among the examples of the same week), and how well the scores sort the movers from the rest (AUC; 0.5 is chance)
export function measure(pred, y, fwd, day, idx) {
  const n = idx.length; if (!n) return null;
  let hits = 0, sum = 0; for (const i of idx) { hits += y[i]; sum += fwd[i]; }
  // rank within each week's examples
  const byWeek = new Map(); for (const i of idx) { const w = Math.floor(day[i] / 7); if (!byWeek.has(w)) byWeek.set(w, []); byWeek.get(w).push(i); }
  const dec = Array.from({ length: 10 }, () => [0, 0]); let n5 = 0, h5 = 0, n10 = 0, f10 = 0;
  for (const list of byWeek.values()) { if (list.length < 20) continue; list.sort((a, b) => pred[a] - pred[b]);
    list.forEach((i, r) => { const q = Math.min(9, Math.floor(r * 10 / list.length)); dec[q][0]++; dec[q][1] += y[i]; if (q === 9) { n10++; f10 += fwd[i]; } if (r >= list.length * 0.95) { n5++; h5 += y[i]; } }); }
  // AUC from ranks
  const order = Array.from(idx).sort((a, b) => pred[a] - pred[b]); let rankSum = 0; for (let r = 0; r < n; ) { let e = r; while (e + 1 < n && pred[order[e + 1]] === pred[order[r]]) e++; const avg = (r + e) / 2 + 1; for (let k = r; k <= e; k++) if (y[order[k]]) rankSum += avg; r = e + 1; }
  const neg = n - hits, auc = hits && neg ? (rankSum - hits * (hits + 1) / 2) / (hits * neg) : null, pc = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
  return { n, base: pc(hits, n), top10: pc(dec[9][1], dec[9][0]), n10: dec[9][0], top5: pc(h5, n5), n5, bottom10: pc(dec[0][1], dec[0][0]), deciles: dec.map((d) => pc(d[1], d[0])),
    auc: auc === null ? null : Math.round(auc * 1000) / 1000, avgAll: Math.round(sum / n * 1000) / 10, avgTop10: n10 ? Math.round(f10 / n10 * 1000) / 10 : null };
}

// ---- training and testing on a set of examples. Returns the model as it is saved.
export function train(D, groups, { log = () => {}, seed = 1, epochs = 30, folds = FOLDS, foldDays = FOLD_DAYS, embargo = EMBARGO_DAYS, now = new Date() } = {}) {
  if (D.n < 2000) throw new Error('Too few examples to train on (' + D.n + ').');
  const all = Array.from({ length: D.n }, (_, i) => i), last = D.day.reduce((a, b) => Math.max(a, b), 0), first = D.day.reduce((a, b) => Math.min(a, b), Infinity);
  const iso = (d) => new Date(d * 86400000).toISOString().slice(0, 10);
  // the stretch a network is not trained on but watched against while it trains: the last 15% of its days
  const split = (idx) => { const days = idx.map((i) => D.day[i]).sort((a, b) => a - b), cut = days[Math.floor(days.length * 0.85)]; return [idx.filter((i) => D.day[i] < cut - embargo), idx.filter((i) => D.day[i] >= cut)]; };
  const predUp = new Float32Array(D.n).fill(-1), predDn = new Float32Array(D.n).fill(-1), tested = [];
  for (let k = folds - 1; k >= 0; k--) {
    const to = last - k * foldDays, from = to - foldDays, test = all.filter((i) => D.day[i] > from && D.day[i] <= to), before = all.filter((i) => D.day[i] <= from - embargo);
    if (test.length < 200 || before.length < 1500) { log('Test period ' + iso(from) + ' to ' + iso(to) + ' skipped: not enough history before it.'); continue; }
    const [tr, hold] = split(before), sc = scaler(D, tr), Z = scaled(D, sc);
    const up = fit(Z, D.yu, D.F, tr, hold, { seed: seed + k * 2, epochs }), dn = fit(Z, D.yd, D.F, tr, hold, { seed: seed + k * 2 + 1, epochs });
    for (const i of test) { predUp[i] = up.predict(i); predDn[i] = dn.predict(i); tested.push(i); }
    log('Tested on ' + iso(from + 1) + ' to ' + iso(to) + ': ' + test.length + ' examples, trained on ' + tr.length + ' earlier ones.');
  }
  const stats = { horizon: N.HORIZON, move: N.MOVE * 100, examples: D.n, stocks: new Set(D.sid).size, from: iso(first), to: iso(last), tested: tested.length,
    testFrom: tested.length ? iso(tested.reduce((a, i) => Math.min(a, D.day[i]), Infinity)) : null, testTo: tested.length ? iso(tested.reduce((a, i) => Math.max(a, D.day[i]), 0)) : null,
    up: measure(predUp, D.yu, D.fwd, D.day, tested), dn: measure(predDn, D.yd, D.fwd, D.day, tested) };
  // the networks that are saved: trained on everything
  const [tr, hold] = split(all), sc = scaler(D, tr), Z = scaled(D, sc);
  const up = fit(Z, D.yu, D.F, tr, hold, { seed: seed + 100, epochs }), dn = fit(Z, D.yd, D.F, tr, hold, { seed: seed + 101, epochs });
  // where a probability stands, from the last six months of examples (the scan saves its own table each Friday)
  const recent = all.filter((i) => D.day[i] > last - 183), qu = N.table(recent.map((i) => up.predict(i))), qd = N.table(recent.map((i) => dn.predict(i)));
  const r6 = (x) => Math.round(x * 1e6) / 1e6;
  return { v: 1, built: now.toISOString(), horizon: N.HORIZON, move: N.MOVE, groups: { events: !!groups.events, short: !!groups.short }, features: N.names(groups),
    mean: Array.from(sc.mean, r6), std: Array.from(sc.std, r6), nets: { up: up.net, dn: dn.net }, q: { up: qu, dn: qd }, stats };
}

export async function run({ db, get, getText = null, key, fetchFn = fetch, log = console.log, now = new Date(), stocks = STOCKS, years = YEARS, step = STEP, short = false, secRate = 8, lanes = 3, pause = 100, seed = 1, epochs = 30, budget = BUDGET }) {
  const list = universeOf(await get('https://www.sec.gov/files/company_tickers.json'), stocks);
  if (!list.length) throw new Error('The SEC list of companies could not be read.');
  const today = now.toISOString().slice(0, 10), from = back(today, Math.round(years * 365.25) + 10);
  const rows = Math.round(years * 253) + 30;   // trading days in that many years, and a little over
  // the market first: without SPY there is nothing to measure a stock against
  const used = { n: 0 };   // Marketstack requests made, counted the way Marketstack counts them
  let M = null; await dailyBars({ tickers: ['SPY'], from, to: today, rows, key, fetchFn, lanes: 1, pause, log, budget, used, each: (t, rows) => { if (rows) M = N.prepare(rows); } });
  if (!M || M.n < N.YEAR * 2) throw new Error('The market history (SPY) could not be read, so the model was left as it is.');
  const byT = {}; const got = await dailyBars({ tickers: list.map((x) => x.t).filter((t) => t !== 'SPY'), from, to: today, rows, key, fetchFn, lanes, pause, log, budget, used, each: (t, rows) => { if (!rows) return; const P = N.prepare(rows); if (P.n >= N.YEAR + N.HORIZON + 2) byT[t] = P; } });
  const have = list.filter((x) => byT[x.t]);
  log('Companies considered: ' + list.length + ', with enough price history: ' + have.length + '. Marketstack requests used: ' + used.n + '.');
  if (got.stopped) throw new Error('The run reached its limit of ' + budget + ' Marketstack requests, so the model was left as it is.');
  if (have.length < Math.min(200, list.length * 0.25)) throw new Error('Too few price histories came back from Marketstack, so the model was left as it is.');
  // when each company filed news with the SEC, no faster than the SEC allows
  let slot = 0; const gap = secRate > 0 && isFinite(secRate) ? 1000 / secRate : 0, E = {}; let at = 0, noFilings = 0;
  const sec = async (u) => { if (gap) { const t = Date.now(), w = Math.max(t, slot); slot = w + gap; if (w > t) await new Promise((res) => setTimeout(res, w - t)); } return get(u); };
  const worker = async () => { for (;;) { const x = have[at++]; if (!x) return; try { const subs = await sec('https://data.sec.gov/submissions/CIK' + String(x.cik).padStart(10, '0') + '.json'); E[x.t] = N.eventsOf(N.filingsOf(subs)); } catch (e) { noFilings++; } } };
  await Promise.all(Array.from({ length: 8 }, worker));
  log('Filing dates read for ' + (have.length - noFilings) + ' companies.');
  let S = {};
  if (short && getText) { S = await shortVolume({ days: M.day.slice(), tickers: have.map((x) => x.t), getText, log }); log('Short sale volume read for ' + Object.keys(S).length + ' companies.'); }
  const groups = { events: true, short: !!(short && getText && Object.keys(S).length > have.length * 0.5) };
  const D = examplesOf(have.map((x) => ({ t: x.t, P: byT[x.t], E: E[x.t] || null, S: S[x.t] || null })), M, groups, { step });
  log('Examples: ' + D.n + ' from ' + new Set(D.sid).size + ' companies (' + N.names(groups).length + ' inputs each).');
  const model = train(D, groups, { log, seed, epochs, now });
  const s = model.stats, line = (name, m) => (m ? name + ': the highest-scored tenth made the move ' + m.top10 + '% of the time, against ' + m.base + '% for all (' + m.n + ' examples, AUC ' + m.auc + ')' : name + ': not tested');
  log('Out of sample, ' + s.testFrom + ' to ' + s.testTo + '. ' + line('Rises', s.up) + '. ' + line('Falls', s.dn) + '.');
  await db.call('POST', 'neural_model?on_conflict=id', [{ id: true, data: model, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
  log('Model saved.');
  return { considered: list.length, have: have.length, examples: D.n, groups, stats: s, asked: used.n };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const contact = (process.env.SEC_CONTACT || '').trim(), key = (process.env.MARKETSTACK_KEY || '').trim(), secret = (process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!/@/.test(contact)) throw new Error('Set SEC_CONTACT to a contact email. The SEC asks automated visitors to identify themselves.');
  if (!key) { console.log('MARKETSTACK_KEY is not set, so the model was not trained.'); return; }
  if (!secret) { console.log('SUPABASE_SECRET_KEY is not set, so the model was not trained.'); return; }
  const cfg = readAuthConfig(await readFile(path.join(root, 'auth-config.js'), 'utf8').catch(() => ''));
  if (!cfg.url) throw new Error('auth-config.js does not name the database.');
  const headers = { 'User-Agent': 'HonestScreens neural training (' + contact + ')', 'Accept-Encoding': 'gzip, deflate' };
  const fetchOnce = async (url) => { try { return await fetch(url, { headers, signal: AbortSignal.timeout(60000) }); } catch (e) { return null; } };
  const get = async (url) => {
    for (let i = 0; i < 4; i++) {
      const res = await fetchOnce(url);
      if (res && res.ok) { try { return await res.json(); } catch (e) { /* try again */ } }
      if (res && res.status === 404) return null;
      await new Promise((done) => setTimeout(done, 2000 * (i + 1)));
    }
    throw new Error('SEC request failed');
  };
  const getText = async (url) => { for (let i = 0; i < 3; i++) { const res = await fetchOnce(url); if (res && res.ok) return res.text(); if (res && (res.status === 404 || res.status === 403)) return null; await new Promise((done) => setTimeout(done, 1500 * (i + 1))); } return null; };
  await run({ db: database(cfg.url, secret), get, getText, key, short: String(process.env.NEURAL_SHORT || '').trim().toLowerCase() === 'on' });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message || e).replace(/access_key=[^&\s]+/g, 'access_key=[hidden]')); process.exit(1); });
}
