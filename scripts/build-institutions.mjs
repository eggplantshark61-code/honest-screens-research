// Honest Screens: institutional ownership of each holding, from the SEC's quarterly Form 13F data sets.
//
// Large investment managers report their holdings to the SEC every quarter. The SEC publishes all of those
// reports as one zip file per quarter (about 100 MB each). This job downloads the newest few, keeps only the rows
// for the stocks in the portfolio, and works out for each quarter: how many institutions held the stock, how many
// shares, how many added to their position ("buyers") and how many cut it ("sellers"), and the largest holders.
//
// Run by .github/workflows/institutions.yml once a week. It only does the heavy work when the SEC has posted a new
// data set or a new stock has been added; otherwise it finishes in a few seconds.

import { createWriteStream } from 'node:fs';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { database, readAuthConfig } from './build-stock-data.mjs';

const INDEX = 'https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets';
const QUARTERS = 5;   // five data sets give four quarter-to-quarter comparisons
const MON = { JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06', JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12' };
const iso = (s) => { const m = String(s || '').trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/); return m && MON[m[2].toUpperCase()] ? m[3] + '-' + MON[m[2].toUpperCase()] + '-' + m[1].padStart(2, '0') : (/^\d{4}-\d{2}-\d{2}/.test(String(s)) ? String(s).slice(0, 10) : ''); };
const qLabel = (d) => { const p = d.split('-'); return Math.ceil(+p[1] / 3) + 'Q ' + p[0]; };

// newest first, as the SEC lists them
export function datasetLinks(html) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/href="([^"]*?([0-9a-z\-]+_form13f\.zip))"/gi)) { const url = m[1].startsWith('http') ? m[1] : 'https://www.sec.gov' + m[1]; if (!/^https:\/\/www\.sec\.gov\/files\//.test(url) || seen.has(m[2])) continue; seen.add(m[2]); out.push({ url, name: m[2].toLowerCase() }); }
  return out;
}
// the CUSIP printed on a Schedule 13G or 13D about the company
export function findCusip(text) {
  const t = String(text || ''); let m = t.match(/<issuerCusip>\s*([0-9A-Za-z]{9})\s*</i); if (m) return m[1].toUpperCase();
  m = t.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').match(/CUSIP[^0-9A-Za-z]{0,12}(?:No\.?|Number|#)?[^0-9A-Za-z]{0,40}([0-9A-Z]{6})[ \-]?([0-9A-Z]{2})[ \-]?([0-9])(?![0-9A-Za-z])/i);
  return m ? (m[1] + m[2] + m[3]).toUpperCase() : null;
}
function unzipLines(zip, entry, onLine) {
  return new Promise((resolve, reject) => { const p = spawn('unzip', ['-p', zip, entry]); const rl = createInterface({ input: p.stdout, crlfDelay: Infinity }); let err = '';
    rl.on('line', onLine); p.stderr.on('data', (d) => { err += d; }); p.on('error', reject); rl.on('close', () => resolve()); p.on('close', (code) => { if (code > 1) reject(new Error('unzip failed: ' + err.slice(0, 120))); }); });
}
function unzipList(zip) { return new Promise((resolve, reject) => { const p = spawn('unzip', ['-Z1', zip]); let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('error', reject); p.on('close', () => resolve(out.split('\n').map((s) => s.trim()).filter(Boolean))); }); }
async function table(zip, entry, wanted, onRow) {   // calls onRow with an object holding just the wanted columns
  let idx = null;
  await unzipLines(zip, entry, (line) => { const c = line.split('\t'); if (!idx) { idx = {}; c.forEach((h, i) => { idx[h.trim().toUpperCase()] = i; }); for (const w of wanted) if (!(w in idx)) throw new Error(entry + ' has no ' + w + ' column'); return; } const o = {}; for (const w of wanted) o[w] = (c[idx[w]] || '').trim(); onRow(o); });
}
// One data set -> for each wanted CUSIP, the holdings of every filer for the quarter the data set mainly covers.
export async function readDataset(zip, cusips) {
  const names = await unzipList(zip), pick = (re) => names.find((n) => re.test(n)); const fS = pick(/SUBMISSION/i), fC = pick(/COVERPAGE/i), fI = pick(/INFOTABLE/i);
  if (!fS || !fC || !fI) throw new Error('the data set is missing a table (' + names.join(', ').slice(0, 100) + ')');
  const sub = new Map(), periods = {};
  await table(zip, fS, ['ACCESSION_NUMBER', 'FILING_DATE', 'SUBMISSIONTYPE', 'CIK', 'PERIODOFREPORT'], (r) => { if (!/^13F-HR/i.test(r.SUBMISSIONTYPE)) return; const period = iso(r.PERIODOFREPORT); sub.set(r.ACCESSION_NUMBER, { cik: r.CIK.replace(/^0+/, ''), filed: iso(r.FILING_DATE), period }); periods[period] = (periods[period] || 0) + 1; });
  const period = Object.keys(periods).sort((a, b) => periods[b] - periods[a])[0]; if (!period) throw new Error('no 13F-HR filings found');
  const mgr = new Map(); await table(zip, fC, ['ACCESSION_NUMBER', 'FILINGMANAGER_NAME'], (r) => { mgr.set(r.ACCESSION_NUMBER, r.FILINGMANAGER_NAME); });
  const want = new Set(cusips), acc = new Map();   // accession -> cusip -> { sh, v }
  await table(zip, fI, ['ACCESSION_NUMBER', 'CUSIP', 'VALUE', 'SSHPRNAMT', 'SSHPRNAMTTYPE', 'PUTCALL'], (r) => {
    const cu = r.CUSIP.toUpperCase().padStart(9, '0'); if (!want.has(cu) || r.SSHPRNAMTTYPE.toUpperCase() !== 'SH' || r.PUTCALL) return;
    const s = sub.get(r.ACCESSION_NUMBER); if (!s || s.period !== period) return;
    let a = acc.get(r.ACCESSION_NUMBER); if (!a) acc.set(r.ACCESSION_NUMBER, a = {}); const h = a[cu] || (a[cu] = { sh: 0, v: 0 }); h.sh += parseFloat(r.SSHPRNAMT) || 0; h.v += parseFloat(r.VALUE) || 0;
  });
  // one filing per manager: the latest one filed for the period that lists any of our stocks
  const best = new Map(); for (const [a, rows] of acc) { const s = sub.get(a), cur = best.get(s.cik); if (!cur || s.filed > cur.filed) best.set(s.cik, { filed: s.filed, rows, name: mgr.get(a) || 'Manager ' + s.cik }); }
  const out = {}; for (const cu of cusips) out[cu] = {};
  for (const [cik, b] of best) for (const cu in b.rows) if (b.rows[cu].sh > 0) out[cu][cik] = { sh: Math.round(b.rows[cu].sh), v: Math.round(b.rows[cu].v), n: b.name };
  return { period, filers: sub.size, holdings: out };
}
// Quarter-by-quarter figures for one stock, from its holdings in each data set (oldest first).
export function ownership(series, sharesOutstanding) {
  const quarters = []; let prev = null, top = [];
  for (const s of series) {
    const cur = s.holdings || {}, ciks = Object.keys(cur); let shares = 0, value = 0; for (const c of ciks) { shares += cur[c].sh; value += cur[c].v; }
    const q = { q: s.period, label: qLabel(s.period), holders: ciks.length, shares, value };
    if (prev) { let buyers = 0, sellers = 0; const all = new Set(ciks.concat(Object.keys(prev))); for (const c of all) { const a = prev[c] ? prev[c].sh : 0, b = cur[c] ? cur[c].sh : 0; if (b > a * 1.005) buyers++; else if (b < a * 0.995) sellers++; } q.buyers = buyers; q.sellers = sellers; }
    if (sharesOutstanding > 0) { const pct = shares / sharesOutstanding * 100; if (pct > 0 && pct <= 110) q.pct = Math.round(pct * 10) / 10; }
    top = ciks.sort((a, b) => cur[b].sh - cur[a].sh).slice(0, 10).map((c) => ({ n: String(cur[c].n).slice(0, 70), sh: cur[c].sh, v: cur[c].v, ch: prev ? (prev[c] ? Math.round((cur[c].sh / prev[c].sh - 1) * 1000) / 10 : null) : undefined }));
    quarters.push(q); prev = cur;
  }
  return { quarters, top };
}

export async function run({ db, get, getText, download, log = console.log, now = new Date(), keep = QUARTERS }) {
  const pos = (await db.positions()).rows.map((r) => r.t), tickers = [...new Set(pos)];
  if (!tickers.length) { log('No open positions.'); return { processed: 0 }; }
  const saved = {}; for (const r of (await db.call('GET', 'inst_stats?select=ticker,data')) || []) saved[r.ticker] = r.data;
  const sets = datasetLinks(await getText(INDEX)).slice(0, keep).reverse(); if (!sets.length) throw new Error('No 13F data sets were found on the SEC page.');
  const stamp = sets.map((s) => s.name).join(',');
  if (tickers.every((t) => saved[t] && saved[t].sets === stamp)) { log('Institutional ownership is up to date (' + sets[sets.length - 1].name + ').'); return { processed: 0 }; }
  // the CUSIP of each stock: remembered from last time, or read from a Schedule 13G/13D filed about the company
  const tickerMap = await get('https://www.sec.gov/files/company_tickers.json'), cikOf = {}; for (const o of Object.values(tickerMap || {})) if (!(o.ticker in cikOf)) cikOf[o.ticker] = o.cik_str;
  const sums = {}; for (const r of (await db.call('GET', 'stock_summaries?select=ticker,data')) || []) sums[r.ticker] = r.data;
  const cusip = {};
  for (const t of tickers) {
    if (saved[t] && /^[0-9A-Z]{9}$/.test(saved[t].cusip || '')) { cusip[t] = saved[t].cusip; continue; }
    try {
      const cik = cikOf[t]; if (!cik) throw new Error('not registered'); const subs = await get('https://data.sec.gov/submissions/CIK' + String(cik).padStart(10, '0') + '.json'), R = subs && subs.filings && subs.filings.recent; let tries = 0;
      for (let i = 0; R && i < R.form.length && tries < 4 && !cusip[t]; i++) { if (!/^(SC|SCHEDULE) 13[GD]/i.test(R.form[i]) || !R.primaryDocument[i]) continue; tries++;
        const found = findCusip(await getText('https://www.sec.gov/Archives/edgar/data/' + Number(cik) + '/' + R.accessionNumber[i].replace(/-/g, '') + '/' + R.primaryDocument[i].replace(/^xsl[^/]*\//i, ''))); if (found) cusip[t] = found; }
    } catch (e) { /* reported below */ }
    if (!cusip[t]) log(t + ': no CUSIP found in its Schedule 13G/13D filings, so it is left out');
  }
  const list = [...new Set(Object.values(cusip))]; if (!list.length) { log('No CUSIPs to look for.'); return { processed: 0 }; }
  const dir = await mkdtemp(path.join(tmpdir(), 'hs13f-')), series = {}; for (const cu of list) series[cu] = [];
  try {
    for (const s of sets) {
      const file = path.join(dir, s.name); await download(s.url, file);
      const d = await readDataset(file, list); for (const cu of list) series[cu].push({ period: d.period, holdings: d.holdings[cu] });
      log('Read ' + s.name + ': quarter to ' + d.period + ', ' + d.filers + ' reports'); await rm(file, { force: true });
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
  for (const t of tickers) {
    const cu = cusip[t];
    if (!cu) { await db.call('POST', 'inst_stats?on_conflict=ticker', [{ ticker: t, data: { cusip: null, sets: stamp, quarters: [], top: [], checked: now.toISOString().slice(0, 10) }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' }); continue; }
    const o = ownership(series[cu], sums[t] && sums[t].hdr ? sums[t].hdr.shares : 0), last = o.quarters[o.quarters.length - 1];
    await db.call('POST', 'inst_stats?on_conflict=ticker', [{ ticker: t, data: { cusip: cu, sets: stamp, ...o, checked: now.toISOString().slice(0, 10) }, updated_at: now.toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    log(t + ': ' + (last ? last.holders + ' institutions held it at ' + last.q + (last.buyers !== undefined ? ' (' + last.buyers + ' added, ' + last.sellers + ' cut)' : '') : 'no holdings found'));
  }
  await db.call('DELETE', 'inst_stats?ticker=not.in.(' + tickers.map((t) => '"' + t + '"').join(',') + ')', undefined, { Prefer: 'return=minimal' }).catch(() => {});
  return { processed: sets.length };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const contact = (process.env.SEC_CONTACT || '').trim(), secret = (process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!/@/.test(contact)) throw new Error('Set SEC_CONTACT to a contact email. The SEC asks automated visitors to identify themselves.');
  if (!secret) { console.log('SUPABASE_SECRET_KEY is not set, so nothing was done.'); return; }
  const cfg = readAuthConfig(await readFile(path.join(root, 'auth-config.js'), 'utf8'));
  const headers = { 'User-Agent': 'HonestScreens institutional ownership (' + contact + ')', 'Accept-Encoding': 'gzip, deflate' };
  const req = async (url) => { for (let i = 0; i < 4; i++) { const r = await fetch(url, { headers }); if (r.ok || r.status === 404) return r; await new Promise((res) => setTimeout(res, 1500 * (i + 1))); } throw new Error('SEC request failed: ' + url); };
  await run({ db: database(cfg.url, secret), get: async (u) => { const r = await req(u); return r.ok ? r.json() : null; }, getText: async (u) => { const r = await req(u); return r.ok ? r.text() : ''; },
    download: async (u, file) => { const r = await req(u); if (!r.ok || !r.body) throw new Error('could not download ' + u); await pipeline(Readable.fromWeb(r.body), createWriteStream(file)); } });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
