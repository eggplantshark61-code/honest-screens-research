// Honest Screens: insider buys and sells for each holding, from the Form 4 filings insiders make with the SEC.
//
// Runs at the end of the morning job. For each stock it looks at the Form 4 filings of the last twelve months,
// downloads the ones it has not read before, and keeps the open-market purchases (code P) and sales (code S).
// Awards, option exercises, gifts and shares withheld for tax are left out: they are not buying or selling decisions.

const DAY = 86400000;
const decode = (s) => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").trim();
// the text of a tag; Form 4 wraps most values as <tag><value>..</value><footnoteId/></tag>
function field(block, name) {
  const m = block.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>')); if (!m) return '';
  const v = m[1].match(/<value>([\s\S]*?)<\/value>/); return decode((v ? v[1] : m[1]).replace(/<[^>]*>/g, ''));
}
const yes = (block, name) => /^(1|true)$/i.test(field(block, name));
export function parseForm4(xml) {
  const x = String(xml || ''); if (!/<ownershipDocument/.test(x)) return null;
  const owners = x.split(/<reportingOwner>/).slice(1).map((o) => { o = o.split('</reportingOwner>')[0];
    const title = field(o, 'officerTitle'); return { name: field(o, 'rptOwnerName'), role: yes(o, 'isOfficer') && title ? title : yes(o, 'isDirector') ? 'Director' : yes(o, 'isTenPercentOwner') ? '10% owner' : (title || field(o, 'otherText') || 'Insider') }; });
  const table = (x.match(/<nonDerivativeTable>([\s\S]*?)<\/nonDerivativeTable>/) || [, ''])[1];
  const tx = [...table.matchAll(/<nonDerivativeTransaction>([\s\S]*?)<\/nonDerivativeTransaction>/g)].map((m) => { const b = m[1];
    return { date: field(b, 'transactionDate').slice(0, 10), code: field(b, 'transactionCode').toUpperCase(), shares: parseFloat(field(b, 'transactionShares')) || 0, price: parseFloat(field(b, 'transactionPricePerShare')) || 0, side: field(b, 'transactionAcquiredDisposedCode').toUpperCase() }; });
  return { issuer: field(x, 'issuerTradingSymbol').toUpperCase(), owners, tx };
}
// Open-market buys and sells from one filing, one row per insider, day and side (a sale filled at many prices is one row).
export function tradesOf(parsed, acc) {
  if (!parsed || !parsed.owners.length) return [];
  const who = parsed.owners[0], names = parsed.owners.length > 1 ? who.name + ' and ' + (parsed.owners.length - 1) + ' more' : who.name, by = new Map();
  for (const t of parsed.tx) {
    if ((t.code !== 'P' && t.code !== 'S') || !(t.shares > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(t.date)) continue;
    const k = t.date + '|' + t.code, cur = by.get(k) || { d: t.date, k: t.code === 'P' ? 'B' : 'S', sh: 0, v: 0 };
    cur.sh += t.shares; cur.v += t.shares * t.price; by.set(k, cur);
  }
  return [...by.values()].map((r) => ({ d: r.d, n: names.slice(0, 60), r: who.role.slice(0, 60), k: r.k, sh: Math.round(r.sh), px: r.sh > 0 && r.v > 0 ? Math.round(r.v / r.sh * 100) / 100 : null, v: Math.round(r.v), a: acc }));
}
// Form 4 filings of the last year, newest first, with the address of the raw XML (not the styled view)
export function form4List(subs, today) {
  const R = subs && subs.filings && subs.filings.recent; if (!R || !R.form) return [];
  const since = new Date(Date.parse(today + 'T00:00:00Z') - 370 * DAY).toISOString().slice(0, 10), out = [];
  for (let i = 0; i < R.form.length; i++) {
    if (R.form[i] !== '4' || R.filingDate[i] < since || !R.primaryDocument[i]) continue;
    const acc = R.accessionNumber[i], doc = R.primaryDocument[i].replace(/^xsl[^/]*\//i, '');
    if (!/\.xml$/i.test(doc)) continue;
    out.push({ acc, filed: R.filingDate[i], url: 'https://www.sec.gov/Archives/edgar/data/' + Number(subs.cik) + '/' + acc.replace(/-/g, '') + '/' + doc });
  }
  return out;
}
export function summarise(trades, today) {
  const since = new Date(Date.parse(today + 'T00:00:00Z') - 366 * DAY).toISOString().slice(0, 10);
  const tx = trades.filter((t) => t.d >= since).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.v - a.v)).slice(0, 200), months = [];
  const end = new Date(today + 'T00:00:00Z');
  for (let i = 11; i >= 0; i--) { const d = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1)), m = d.toISOString().slice(0, 7); months.push({ m, b: 0, s: 0, vb: 0, vs: 0 }); }
  for (const t of tx) { const mo = months.find((x) => x.m === t.d.slice(0, 7)); if (!mo) continue; if (t.k === 'B') { mo.b += t.sh; mo.vb += t.v; } else { mo.s += t.sh; mo.vs += t.v; } }
  const sum = (k) => tx.filter((t) => t.k === k).reduce((a, t) => a + t.sh, 0), val = (k) => tx.filter((t) => t.k === k).reduce((a, t) => a + t.v, 0);
  return { tx, months, totals: { buys: tx.filter((t) => t.k === 'B').length, sells: tx.filter((t) => t.k === 'S').length, bought: sum('B'), sold: sum('S'), vBought: val('B'), vSold: val('S') } };
}

// For every stock the morning job handled: read new Form 4s, merge with what is saved, save again.
export async function updateInsiders({ db, getText, raw, log = console.log, now = new Date(), perRun = 30 }) {
  const today = now.toISOString().slice(0, 10), min = { Prefer: 'resolution=merge-duplicates,return=minimal' };
  const saved = {}; for (const r of (await db.call('GET', 'insider_stats?select=ticker,data')) || []) saved[r.ticker] = r.data;
  const tickers = Object.keys(raw); let total = 0;
  for (const t of tickers) {
    try {
      const old = saved[t] || {}, seen = new Set(old.seen || []), list = form4List(raw[t].subs, today);
      const fresh = list.filter((f) => !seen.has(f.acc)).slice(0, perRun); let trades = (old.tx || []).slice(), read = 0;
      for (const f of fresh) {
        try { const parsed = parseForm4(await getText(f.url)); if (parsed) trades = trades.concat(tradesOf(parsed, f.acc)); seen.add(f.acc); read++; }
        catch (e) { /* try this filing again tomorrow */ }
        await new Promise((res) => setTimeout(res, 150));   // well under the SEC's request limit
      }
      const keep = new Set(list.map((f) => f.acc)), s = summarise(trades.filter((x) => keep.has(x.a)), today);
      const data = { ...s, filings: list.length, pending: list.filter((f) => !seen.has(f.acc)).length, seen: [...seen].filter((a) => keep.has(a)), checked: today };
      await db.call('POST', 'insider_stats?on_conflict=ticker', [{ ticker: t, data, updated_at: now.toISOString() }], min);
      total += read; log('Insiders ' + t + ': ' + list.length + ' Form 4 filings in the last year, ' + read + ' newly read, ' + s.totals.buys + ' buys and ' + s.totals.sells + ' sells' + (data.pending ? ' (' + data.pending + ' more to read on the next run)' : ''));
    } catch (e) { log('Insiders ' + t + ': not updated (' + String(e.message || e).slice(0, 120) + ')'); }
  }
  if (tickers.length) await db.call('DELETE', 'insider_stats?ticker=not.in.(' + tickers.map((t) => '"' + t + '"').join(',') + ')', undefined, { Prefer: 'return=minimal' }).catch(() => {});
  return total;
}
