// Honest Screens: keep the stock pages of the largest companies ready, then ask for the week's Neural 2.0 ranking.
//
// Run by .github/workflows/neural2.yml (Saturday morning, and by hand from the Actions tab). It:
//   1. reads the Screener's own list of companies and takes the UNIVERSE largest by market value, plus the S&P 500 fund SPY;
//   2. asks the site's lookup function to build each one's stock page, one at a time and no faster than one a second, so
//      Marketstack is never asked too quickly. A page already built since the last close is left as it is;
//   3. asks the function to rank them (the "n2rank" request). The ranking itself, its inputs and its weights live inside
//      the function and the database, not in this repository.
//
// Marketstack requests: about three for each page that has to be built again, so about 9,000 for 3,000 companies. The job
// stops building once it has built BUDGET pages (the ranking is then made from what is fresh).
//
// Secret, as for the other jobs: SUPABASE_SECRET_KEY. It is never written to the log.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { database, readAuthConfig } from './build-stock-data.mjs';

export const UNIVERSE = 3000, BUDGET = 3300, GAP_MS = 1100;

// the largest companies by market value, from the Screener's saved table
export function universeFrom(screener, size = UNIVERSE) {
  const cols = (screener && screener.cols) || [], iT = cols.indexOf('t'), iM = cols.indexOf('mc'); if (iT < 0 || iM < 0) return [];
  const rows = ((screener && screener.rows) || []).filter((r) => Array.isArray(r) && typeof r[iT] === 'string' && r[iM] > 0).sort((a, b) => b[iM] - a[iM] || (a[iT] < b[iT] ? -1 : 1));
  const seen = new Set(['SPY']), out = ['SPY']; for (const r of rows) { if (out.length > size) break; if (!seen.has(r[iT])) { seen.add(r[iT]); out.push(r[iT]); } }
  return out;
}

export async function run({ db, ask, log = console.log, size = UNIVERSE, budget = BUDGET, gap = GAP_MS, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const row = ((await db.call('GET', 'screener?select=data&limit=1')) || [])[0];
  const list = universeFrom(row && row.data, size); if (list.length < 50) throw new Error('The Screener has no list of companies yet, so nothing was refreshed.');
  let built = 0, kept = 0, failed = 0, stopped = false; const again = [];
  const one = async (t, last) => { const t0 = Date.now(); let j = null; try { j = await ask({ action: 'stock', t, warm: true }); } catch (e) { j = null; }
    if (j && j.ok) { if (j.cached) kept++; else built++; } else if (!last) again.push(t); else failed++;
    const wait = (j && j.ok && j.cached ? 100 : gap) - (Date.now() - t0); if (wait > 0) await sleep(wait); };
  for (const t of list) { if (built >= budget) { stopped = true; break; } await one(t, false); if ((built + kept) % 500 === 0 && built + kept > 0) log('Pages ready so far: ' + (built + kept) + ' of ' + list.length + '.'); }
  for (const t of again) { if (built >= budget) { stopped = true; break; } await one(t, true); }
  log('Stock pages: ' + built + ' built, ' + kept + ' already fresh, ' + failed + ' failed' + (stopped ? '. Stopped at the limit of ' + budget + ' builds.' : '.') + ' About ' + built * 3 + ' Marketstack requests.');
  let rank = null; try { rank = await ask({ action: 'n2rank' }); } catch (e) { rank = null; }
  if (rank && rank.ok && rank.ready) log('Neural 2.0 ranking for ' + rank.day + ': ' + rank.scored + ' stocks scored of ' + rank.considered + ' considered.');
  else log('Neural 2.0 ranking was not made' + (rank && rank.why ? ' (' + rank.why + ')' : '') + '. The last one stays on the site.');
  return { listed: list.length, built, kept, failed, stopped, ranked: !!(rank && rank.ok && rank.ready), day: rank && rank.day ? rank.day : null };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), secret = (process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!secret) { console.log('SUPABASE_SECRET_KEY is not set, so nothing was refreshed.'); return; }
  const cfg = readAuthConfig(await readFile(path.join(root, 'auth-config.js'), 'utf8').catch(() => '')); if (!cfg.url) throw new Error('auth-config.js does not name the database.');
  const fnUrl = String(cfg.url).replace(/\/$/, '') + '/functions/v1/stock-lookup';
  const ask = async (body) => { const res = await fetch(fnUrl, { method: 'POST', headers: { apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(120000) }); return res.ok ? res.json() : null; };
  await run({ db: database(cfg.url, secret), ask });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(String(e.message || e)); process.exit(1); });
}
