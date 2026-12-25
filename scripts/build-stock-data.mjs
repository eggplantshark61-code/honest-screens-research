// Honest Screens: builds one summary data file per open position.
//
// What it does, once a day (see .github/workflows/stock-data.yml):
//   1. reads the open positions out of portfolio.html (the GROUPS list), so a stock added there
//      gets a summary page automatically;
//   2. downloads each company's reported figures from the SEC's public EDGAR data service;
//   3. works out the ratios and scores (all public formulas, see METHOD below) and writes
//      data/stocks/<TICKER>.json plus data/stocks/index.json.
//
// Nothing here comes from GuruFocus or any other paid data service. Prices are the "last" prices
// already on portfolio.html.
//
// Run locally:  SEC_CONTACT="you@example.com" node scripts/build-stock-data.mjs

/*CORE-START*/
const DAY = 86400000;
const T = (s) => Date.parse(s + 'T00:00:00Z');
const days = (x) => Math.round((T(x.end) - T(x.start)) / DAY) + 1;
const r2 = (v, p = 2) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** p) / 10 ** p);
const div = (a, b) => (a == null || b == null || b === 0 ? null : a / b);
const pctOf = (a, b) => { const q = div(a, b); return q == null ? null : q * 100; };

// Tag names to look for, in order of preference. US GAAP first, then IFRS (foreign filers).
const TAGS = {
  rev: ['Revenues', 'RevenueFromContractWithCustomerExcludingAssessedTax', 'RevenueFromContractWithCustomerIncludingAssessedTax', 'SalesRevenueNet', 'SalesRevenueGoodsNet', 'Revenue', 'RevenueFromContractsWithCustomers'],
  cogs: ['CostOfRevenue', 'CostOfGoodsAndServicesSold', 'CostOfGoodsSold', 'CostOfSales'],
  gp: ['GrossProfit'],
  oi: ['OperatingIncomeLoss', 'ProfitLossFromOperatingActivities'],
  ni: ['NetIncomeLoss', 'ProfitLossAttributableToOwnersOfParent', 'ProfitLoss'],
  eps: ['EarningsPerShareDiluted', 'IncomeLossFromContinuingOperationsPerOutstandingLimitedPartnershipUnitDiluted', 'NetIncomeLossPerOutstandingLimitedPartnershipUnitDiluted', 'DilutedEarningsLossPerShare', 'EarningsPerShareBasicAndDiluted'],
  sharesDil: ['WeightedAverageNumberOfDilutedSharesOutstanding', 'WeightedAverageLimitedPartnershipUnitsOutstandingDiluted', 'AdjustedWeightedAverageShares', 'WeightedAverageNumberOfShareOutstandingBasicAndDiluted'],
  sharesOut: ['EntityCommonStockSharesOutstanding', 'CommonStockSharesOutstanding'],
  cfo: ['NetCashProvidedByUsedInOperatingActivities', 'CashFlowsFromUsedInOperatingActivities'],
  capex: ['PaymentsToAcquirePropertyPlantAndEquipment', 'PaymentsToAcquireProductiveAssets', 'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities'],
  da: ['DepreciationDepletionAndAmortization'], da2: ['DepreciationAndAmortization'], da3: ['DepreciationAmortizationAndAccretionNet', 'DepreciationAndAmortisationExpense'],
  dep: ['Depreciation'], amort: ['AmortizationOfIntangibleAssets'],
  intExp: ['InterestExpense', 'InterestExpenseNonoperating', 'InterestExpenseDebt', 'InterestAndDebtExpense', 'FinanceCosts'],
  tax: ['IncomeTaxExpenseBenefit', 'IncomeTaxExpenseContinuingOperations'],
  pretax: ['IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest', 'IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments', 'ProfitLossBeforeTax'],
  sga: ['SellingGeneralAndAdministrativeExpense', 'SellingGeneralAndAdministrativeExpenses'], ga: ['GeneralAndAdministrativeExpense'], sm: ['SellingAndMarketingExpense'],
  dps: ['CommonStockDividendsPerShareDeclared', 'CommonStockDividendsPerShareCashPaid', 'DistributionMadeToLimitedPartnerDistributionsDeclaredPerUnit', 'DistributionMadeToLimitedPartnerDistributionsPaidPerUnit'],
  divPaid: ['PaymentsOfDividendsCommonStock', 'PaymentsOfDividends', 'DividendsPaidClassifiedAsFinancingActivities'],
  buyback: ['PaymentsForRepurchaseOfCommonStock', 'PaymentsToAcquireOrRedeemEntitysShares'],
  assets: ['Assets'],
  curAssets: ['AssetsCurrent', 'CurrentAssets'],
  liab: ['Liabilities'],
  liabEq: ['LiabilitiesAndStockholdersEquity', 'EquityAndLiabilities'],
  curLiab: ['LiabilitiesCurrent', 'CurrentLiabilities'],
  equity: ['StockholdersEquity', 'PartnersCapital', 'EquityAttributableToOwnersOfParent', 'StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'PartnersCapitalIncludingPortionAttributableToNoncontrollingInterest', 'Equity'],
  equityAll: ['StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest', 'PartnersCapitalIncludingPortionAttributableToNoncontrollingInterest', 'Equity', 'StockholdersEquity', 'PartnersCapital'],
  cash: ['CashAndCashEquivalentsAtCarryingValue', 'CashAndCashEquivalents', 'CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents'],
  cashSti: ['CashCashEquivalentsAndShortTermInvestments', 'CashAndCashEquivalentsAndShortTermInvestments'],
  sti: ['MarketableSecuritiesCurrent', 'ShortTermInvestments', 'AvailableForSaleSecuritiesDebtSecuritiesCurrent', 'DebtSecuritiesCurrent', 'DebtSecuritiesAvailableForSaleExcludingAccruedInterestCurrent', 'OtherShortTermInvestments', 'CurrentInvestments'],
  recv: ['AccountsReceivableNetCurrent', 'ReceivablesNetCurrent', 'TradeAndOtherCurrentReceivables', 'CurrentTradeReceivables'],
  inv: ['InventoryNet', 'Inventories'],
  ap: ['AccountsPayableCurrent', 'AccountsPayableTradeCurrent', 'TradeAndOtherCurrentPayables', 'TradeAndOtherCurrentPayablesToTradeSuppliers'],
  retained: ['RetainedEarningsAccumulatedDeficit', 'RetainedEarnings'],
  ppe: ['PropertyPlantAndEquipmentNet', 'PropertyPlantAndEquipmentAndFinanceLeaseRightOfUseAssetAfterAccumulatedDepreciationAndAmortization', 'PropertyPlantAndEquipment'],
  debtComb: ['DebtLongtermAndShorttermCombinedAmount', 'DebtAndCapitalLeaseObligations', 'LongTermDebtAndCapitalLeaseObligationsIncludingCurrentMaturities', 'Borrowings'],
  debtLtd: ['LongTermDebt'],
  debtLt: ['LongTermDebtNoncurrent', 'LongTermDebtAndCapitalLeaseObligations', 'SeniorLongTermNotes', 'SeniorNotes', 'LongTermNotesPayable', 'ConvertibleNotesPayableNoncurrent', 'NoncurrentPortionOfNoncurrentBorrowings', 'LongtermBorrowings'],
  debtLoc: ['LineOfCredit', 'LongTermLineOfCredit'],
  debtCur: ['LongTermDebtCurrent', 'DebtCurrent', 'LongTermDebtAndCapitalLeaseObligationsCurrent', 'CurrentPortionOfNoncurrentBorrowings', 'ShorttermBorrowings'],
  debtSt: ['ShortTermBorrowings', 'CommercialPaper'],
  float: ['EntityPublicFloat'],
  rd: ['ResearchAndDevelopmentExpense', 'ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost', 'ResearchAndDevelopmentExpenseSoftwareExcludingAcquiredInProcessCost'],
  goodwill: ['Goodwill'],
  intang: ['IntangibleAssetsNetExcludingGoodwill', 'FiniteLivedIntangibleAssetsNet', 'IntangibleAssetsOtherThanGoodwill'],
  // used only by the statement tables further down
  sbc: ['ShareBasedCompensation', 'AllocatedShareBasedCompensationExpense', 'AdjustmentsForSharebasedPayments'],
  cfi: ['NetCashProvidedByUsedInInvestingActivities', 'CashFlowsFromUsedInInvestingActivities'],
  cff: ['NetCashProvidedByUsedInFinancingActivities', 'CashFlowsFromUsedInFinancingActivities'],
  acq: ['PaymentsToAcquireBusinessesNetOfCashAcquired', 'PaymentsToAcquireBusinessesGross'],
  debtIn: ['ProceedsFromIssuanceOfLongTermDebt', 'ProceedsFromIssuanceOfDebt', 'ProceedsFromIssuanceOfSeniorLongTermDebt', 'ProceedsFromBorrowingsClassifiedAsFinancingActivities'],
  debtOut: ['RepaymentsOfLongTermDebt', 'RepaymentsOfDebt', 'RepaymentsOfSeniorDebt', 'RepaymentsOfBorrowingsClassifiedAsFinancingActivities'],
};

// All facts for a list of tag names. The tag the company is using now comes first; older tags only fill gaps
// in the history. With mode 'max' the largest value reported for a date wins (used where tags overlap, as with debt).
function series(facts, names, mode) {
  const per = [];
  for (const tax of ['us-gaap', 'ifrs-full', 'dei']) {
    const f = (facts.facts || {})[tax]; if (!f) continue;
    names.forEach((name, rank) => {
      const tag = f[name]; if (!tag) return;
      for (const unit of Object.keys(tag.units)) {
        const m = new Map(); let last = '';
        for (const x of tag.units[unit]) {
          if (x.val == null || !x.end) continue;
          const key = (x.start || '') + '|' + x.end; const cur = m.get(key);
          if (!cur || (x.filed || '') > cur.filed) m.set(key, { start: x.start || null, end: x.end, val: x.val, filed: x.filed || '' });
          if (x.end > last) last = x.end;
        }
        if (m.size) per.push({ rank, unit, m, last });
      }
    });
  }
  if (!per.length) return { unit: null, items: [], last: '' };
  const newest = per.reduce((a, p) => (p.last > a ? p.last : a), '');
  const fresh = per.filter((p) => T(newest) - T(p.last) <= 120 * DAY).sort((a, b) => a.rank - b.rank);
  const unit = fresh[0].unit;
  const order = [fresh[0], ...per.filter((p) => p.unit === unit && p !== fresh[0]).sort((a, b) => a.rank - b.rank)];
  const out = new Map();
  for (const p of order) for (const [k, x] of p.m) { const cur = out.get(k); if (!cur || (mode === 'max' && x.val > cur.val)) out.set(k, x); }
  return { unit, items: [...out.values()], last: newest };
}
const annualOf = (s) => s.items.filter((x) => x.start && days(x) >= 350 && days(x) <= 380).sort((a, b) => (a.end < b.end ? -1 : 1));
// Trailing twelve months = last full fiscal year + this year to date - the same stretch a year earlier.
function ttm(s) {
  const ann = annualOf(s); if (!ann.length) return null;
  const fy = ann[ann.length - 1];
  const ytd = s.items.filter((x) => x.start && Math.abs(T(x.start) - (T(fy.end) + DAY)) <= 6 * DAY && x.end > fy.end && days(x) < 340)
    .sort((a, b) => (a.end < b.end ? -1 : 1)).pop();
  if (!ytd) return { val: fy.val, end: fy.end, basis: 'FY' };
  const prior = s.items.find((x) => x.start && Math.abs(T(x.end) - (T(ytd.end) - 365 * DAY)) <= 10 * DAY && Math.abs(days(x) - days(ytd)) <= 10);
  if (!prior) return { val: fy.val, end: fy.end, basis: 'FY' };
  return { val: fy.val + ytd.val - prior.val, end: ytd.end, basis: 'TTM' };
}
const instants = (s) => s.items.filter((x) => !x.start).sort((a, b) => (a.end < b.end ? -1 : 1));
function instAt(s, end, tol = 6) {
  if (!end) return null;
  let best = null;
  for (const x of instants(s)) { const g = Math.abs(T(x.end) - T(end)); if (g <= tol * DAY && (!best || g < best.g)) best = { g, val: x.val }; }
  return best ? best.val : null;
}
function cagr(a, b, years) { return a > 0 && b > 0 && years > 0 ? (Math.pow(b / a, 1 / years) - 1) * 100 : null; }

// Our own fair value estimate (not GuruFocus's GF Value, and not built from its data).
// Idea: what would the company be worth today if the market valued its sales, earnings and free cash flow the
// way it usually has over the past ten years? The yearly market values are the "public float" figures every
// US-listed company states on the cover of its annual report, so the whole thing comes from SEC filings.
//   1. For each fiscal year, divide that year's market value by sales, by net income and by free cash flow.
//   2. Take the middle (median) multiple for each measure, and keep the measures whose multiples have been
//      steadiest from year to year (a measure that swings wildly is a poor yardstick for that company).
//   3. Fair value = the average of (median multiple x the measure), for each year and for the latest twelve months.
//   4. The three-year projection grows today's figure at the slowest of the 3, 5 and 10-year sales growth
//      rates, held between -10% and +25% a year.
export function fairValue(floats, hist, income, growthRev, hdr, periodEnd, usd) {
  if (!usd || !hist || hist.length < 5 || !periodEnd) return null;
  const rows = hist.map((y) => { const f = floats.filter((x) => x[0] <= y.fy && T(y.fy) - T(x[0]) < 366 * DAY).pop(); return { y, mv: f ? f[1] : null, mvDate: f ? f[0] : null }; });
  const paired = rows.filter((r) => r.mv > 0);
  if (paired.length < 5) return null;
  const quant = (a, q) => { const v = [...a].sort((x, z) => x - z); const p = (v.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p); return v[lo] + (v[hi] - v[lo]) * (p - lo); };
  const stats = {};
  for (const k of ['rev', 'ni', 'fcf']) {
    const m = paired.filter((r) => r.y[k] > 0).map((r) => r.mv / r.y[k]);
    if (m.length >= 5) { const med = quant(m, 0.5); stats[k] = { med, spread: (quant(m, 0.75) - quant(m, 0.25)) / med }; }
  }
  const have = Object.keys(stats); if (!have.length) return null;
  const best = Math.min(...have.map((k) => stats[k].spread));
  const used = have.filter((k) => stats[k].spread <= Math.max(best * 1.5, best + 0.1));
  const est = (vals) => { const e = used.filter((k) => vals[k] > 0).map((k) => stats[k].med * vals[k]); return e.length ? e.reduce((a, b) => a + b, 0) / e.length : null; };
  const now = est(income); if (now == null) return null;
  const gs = ['y3', 'y5', 'y10'].map((k) => growthRev[k]).filter((x) => x != null);
  const g = Math.max(-10, Math.min(25, gs.length ? Math.min(...gs) : growthRev.y1 != null ? growthRev.y1 : 0));
  const addYears = (iso, n) => Number(iso.slice(0, 4)) + n + iso.slice(4);
  return {
    used, mult: Object.fromEntries(used.map((k) => [k, r2(stats[k].med)])), years: paired.length, g: r2(g, 1),
    hist: rows.map((r) => [r.y.fy, r2(est(r.y), 0), r.mvDate, r2(r.mv, 0)]),
    now: [periodEnd, r2(now, 0), r2(hdr.mcap, 0)],
    proj: [1, 2, 3].map((n) => [addYears(periodEnd, n), r2(now * Math.pow(1 + g / 100, n), 0)]),
    perShare: hdr.shares ? r2(now / hdr.shares) : null,
    gap: hdr.mcap ? r2((hdr.mcap / now - 1) * 100, 1) : null,
  };
}

export function buildStock(meta, facts, subs) {
  const MAXK = ['debtComb', 'debtLt', 'debtCur', 'debtSt', 'debtLoc', 'sti'];
  const S = {}; for (const k of Object.keys(TAGS)) S[k] = series(facts, TAGS[k], MAXK.includes(k) ? 'max' : null);
  const out = { t: meta.t, name: (subs && subs.name) || meta.n || meta.t, pos: meta.pos || null, price: meta.price ?? null, priceDate: meta.priceDate || null, notes: [] };
  if (subs) {
    out.cik = subs.cik; out.exch = (subs.exchanges || []).filter(Boolean).join(' / ') || null; out.sic = subs.sicDescription || null;
    out.fye = subs.fiscalYearEnd ? subs.fiscalYearEnd.slice(0, 2) + '-' + subs.fiscalYearEnd.slice(2) : null;
    out.cat = subs.category || null; out.state = subs.stateOfIncorporationDescription || subs.stateOfIncorporation || null;
    // more of the company's SEC record, for the details box and for matching the company to the commodities it depends on
    { const txt = (x, n) => (x == null || x === '' ? null : String(x).slice(0, n || 80)), ad = subs.addresses && subs.addresses.business;
      const place = ad ? [ad.city, ad.stateOrCountryDescription || ad.stateOrCountry].map((x) => txt(x, 40)).filter(Boolean).join(', ') : '';
      out.sicCode = /^\d{3,4}$/.test(String(subs.sic || '')) ? String(subs.sic) : null;
      out.co = { ein: /^\d{9}$/.test(String(subs.ein || '')) ? String(subs.ein).slice(0, 2) + '-' + String(subs.ein).slice(2) : null, phone: txt(subs.phone, 24), place: place || null,
        web: /^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(String(subs.website || '')) ? txt(subs.website, 80) : null, type: txt(subs.entityType, 30),
        tickers: (subs.tickers || []).filter(Boolean).slice(0, 6).map((x) => txt(x, 10)), was: (subs.formerNames || []).slice(0, 3).map((f) => ({ n: txt(f && f.name, 80), to: f && f.to ? String(f.to).slice(0, 10) : null })).filter((f) => f.n) }; }
    const R = subs.filings && subs.filings.recent; out.filings = [];
    if (R) {
      const want = { '10-K': 1, '20-F': 1, '40-F': 1, '10-Q': 2, '8-K': 3, '6-K': 3 }; const seen = {};
      for (let i = 0; i < R.form.length && out.filings.length < 6; i++) {
        const f = R.form[i]; if (!want[f]) continue; seen[f] = (seen[f] || 0) + 1; if (seen[f] > want[f]) continue;
        out.filings.push({ form: f, date: R.filingDate[i], url: 'https://www.sec.gov/Archives/edgar/data/' + Number(subs.cik) + '/' + R.accessionNumber[i].replace(/-/g, '') + '/' + R.primaryDocument[i] });
      }
      out.foreign = R.form.some((f) => f === '20-F' || f === '40-F') || !R.form.some((f) => f === '10-K');
    }
  }
  const revA = annualOf(S.rev);
  if (!revA.length) { out.noData = true; out.notes.push('This company has not filed financial statements with the SEC in data form, so no figures can be calculated here.'); return out; }
  out.cur = S.rev.unit;
  const A = (k) => { const m = new Map(); for (const x of annualOf(S[k])) m.set(x.end, x.val); return m; };
  // Depreciation and amortisation: companies tag this several ways, so take whichever reported total is largest.
  { const sum = (a, b) => { const o = { unit: a.unit, last: a.last, items: [] }; const m = new Map(b.items.map((x) => [(x.start || '') + '|' + x.end, x.val])); for (const x of a.items) { const y = m.get((x.start || '') + '|' + x.end); if (y != null) o.items.push({ ...x, val: x.val + y }); } return o; };
    const lastA = (q) => { const a = annualOf(q); return a.length ? a[a.length - 1].val : -Infinity; };
    S.da = [S.da, S.da2, S.da3, sum(S.dep, S.amort)].reduce((m, q) => (lastA(q) > lastA(m) ? q : m));
    if (!annualOf(S.sga).length) S.sga = sum(S.ga, S.sm); }
  const ann = {}; for (const k of ['rev', 'cogs', 'gp', 'oi', 'ni', 'eps', 'sharesDil', 'cfo', 'capex', 'da', 'sga']) ann[k] = A(k);
  const ends = revA.map((x) => x.end); const E0 = ends[ends.length - 1], E1 = ends[ends.length - 2];
  const near = (m, end) => { if (m.has(end)) return m.get(end); for (const [k, v] of m) if (Math.abs(T(k) - T(end)) <= 6 * DAY) return v; return null; };
  const gpAt = (e) => { const g = near(ann.gp, e); if (g != null) return g; const r = near(ann.rev, e), c = near(ann.cogs, e); return r != null && c != null ? r - c : null; };

  // ---- trailing twelve months
  const tt = {}; for (const k of ['rev', 'cogs', 'gp', 'oi', 'ni', 'eps', 'cfo', 'capex', 'da', 'intExp', 'tax', 'pretax', 'sga', 'rd', 'dps', 'divPaid', 'buyback']) tt[k] = ttm(S[k]);
  for (const k of Object.keys(tt)) if (tt[k] && T(tt.rev.end) - T(tt[k].end) > 300 * DAY) tt[k] = null;
  const v = (k) => (tt[k] ? tt[k].val : null);
  out.basis = tt.rev.basis; out.periodEnd = tt.rev.end; out.fyEnd = E0;
  const rev = v('rev'); let gp = v('gp'); if (gp == null && v('cogs') != null) gp = rev - v('cogs');
  const cogs = v('cogs') != null ? v('cogs') : gp != null ? rev - gp : null;
  let oi = v('oi'); const ni = v('ni'), cfo = v('cfo'), capex = v('capex'), da = v('da');
  const intExp = v('intExp') != null ? Math.abs(v('intExp')) : null;
  if (oi == null && v('pretax') != null) oi = v('pretax') + (intExp || 0);
  const fcf = cfo != null ? cfo - Math.abs(capex || 0) : null;
  const ebitda = oi != null && da != null ? oi + da : null;

  // ---- balance sheet, at the latest balance-sheet date
  const B = S.assets.last || null; out.balanceDate = B;
  const at = (k, e = B) => instAt(S[k], e);
  const bal = (e) => {
    const b = { assets: at('assets', e), curAssets: at('curAssets', e), curLiab: at('curLiab', e), equity: at('equity', e), cash: at('cash', e), sti: at('sti', e) || 0, recv: at('recv', e), inv: at('inv', e), ap: at('ap', e), retained: at('retained', e), ppe: at('ppe', e) };
    b.liab = at('liab', e); if (b.liab == null) { const le = at('liabEq', e), ea = at('equityAll', e); if (le != null && ea != null) b.liab = le - ea; else if (b.assets != null && ea != null) b.liab = b.assets - ea; }
    const cs = at('cashSti', e); b.cashAll = cs != null ? cs : b.cash != null ? b.cash + b.sti : null;
    // Borrowings only; lease liabilities are left out. Companies tag debt in different ways, so try the clearest first.
    const comb = at('debtComb', e), ltd = at('debtLtd', e), lt = at('debtLt', e), cu = at('debtCur', e), st = at('debtSt', e), loc = at('debtLoc', e);
    const isTotal = ltd != null && lt != null && Math.abs(lt - ltd) > 0.005 * Math.abs(ltd);
    const cands = [comb, ltd != null ? (isTotal ? ltd : ltd + (cu || 0)) + (st || 0) : null, lt != null || cu != null || st != null || loc != null ? (lt || 0) + (cu || 0) + (st || 0) + (loc || 0) : null].filter((x) => x != null);
    b.debt = cands.length ? Math.max(...cands) : null;
    b.ltDebt = lt != null ? lt + (loc || 0) : ltd != null ? ltd : comb != null ? comb - (cu || 0) : loc;
    return b;
  };
  const b0 = bal(B); const yearAgo = B ? new Date(T(B) - 365 * DAY).toISOString().slice(0, 10) : null; const bY = bal(yearAgo && instants(S.assets).reduce((m, x) => (Math.abs(T(x.end) - T(yearAgo)) < Math.abs(T(m) - T(yearAgo)) ? x.end : m), B));
  const cashAll = b0.cashAll;
  const debt = b0.debt; const noDebt = debt == null || debt === 0;
  const avg = (a, b) => (a != null && b != null ? (a + b) / 2 : a);

  // ---- shares, market value (US dollar reporters whose listed share equals one ordinary share)
  const sdItems = S.sharesDil.items.filter((x) => x.start).sort((a, b) => (a.end < b.end ? -1 : 1)); const sdTop = sdItems[sdItems.length - 1]; const sdLast = sdTop && T(tt.rev.end) - T(sdTop.end) <= 300 * DAY ? sdTop.val : null;
  // The overall share count must be a recent one. Companies with more than one class of share often stopped
  // reporting a single count years ago (each class is reported on its own after that), and the old figure is far
  // from today's. Without a recent count the average diluted count of the latest period is used; failing that,
  // the count implied by profit and reported earnings per share; failing that, no market value is worked out.
  const soI = instants(S.sharesOut), soTop = soI[soI.length - 1], soOld = !!soTop && T(tt.rev.end) - T(soTop.end) > 400 * DAY;
  let shares = soTop && !soOld ? soTop.val : null;
  if (shares == null || (sdLast && (shares < sdLast * 0.5 || shares > sdLast * 2))) shares = sdLast;
  const epsRep = v('eps');
  if (shares == null && ni > 0 && epsRep >= 0.05) { shares = ni / epsRep; out.notes.push('The share count is net income divided by reported earnings per share, because the SEC data has no recent share count for this company.'); }
  if (shares == null) out.notes.push('The SEC data has no recent overall share count for this company (companies with more than one class of share often report each class separately), so market value and ratios based on it are not calculated.');
  const priceOk = out.price != null && out.cur === 'USD' && (!out.foreign || meta.ads === 1);
  if (out.price != null && !priceOk) out.notes.push(out.cur !== 'USD' ? 'This company reports in ' + out.cur + ', so ratios that compare the US share price with reported figures are not calculated.' : 'This is a foreign listing and the number of ordinary shares per listed share is not confirmed, so price-based ratios are not calculated.');
  const mcap = priceOk && shares ? out.price * shares : null;
  const ev = mcap != null ? mcap + (debt || 0) - (cashAll || 0) : null;
  let eps = epsRep, epsOff = false;   // epsOff: the reported per-share figure and the share count disagree, so the per-share numbers deserve a second look
  { const calc = ni != null && shares ? ni / shares : null; if (calc != null && (eps == null || eps / calc > 2 || eps / calc < 0.5)) { epsOff = eps != null; eps = calc; out.notes.push('Earnings per share is net income divided by the share count, because the per-share figure in the SEC data was missing or did not match the current share count.'); } }

  out.hdr = { mcap: r2(mcap, 0), ev: r2(ev, 0), pe: priceOk && eps > 0 ? r2(out.price / eps) : null, pb: r2(div(mcap, b0.equity > 0 ? b0.equity : null)), ps: r2(div(mcap, rev)), pfcf: fcf > 0 ? r2(div(mcap, fcf)) : null, evEbitda: ebitda > 0 ? r2(div(ev, ebitda)) : null, evRev: r2(div(ev, rev)), ey: priceOk && eps != null ? r2(pctOf(eps, out.price)) : null, eps: r2(eps), shares: r2(shares, 0) };
  if (epsOff) out.hdr.epsOff = true;

  // ---- Piotroski F-Score on the last two full fiscal years
  const f0 = bal(E0), f1 = bal(E1); const P = [];
  const ni0 = near(ann.ni, E0), ni1 = near(ann.ni, E1), cfo0 = near(ann.cfo, E0), r0 = near(ann.rev, E0), r1 = near(ann.rev, E1), sh0 = near(ann.sharesDil, E0), sh1 = near(ann.sharesDil, E1), g0 = gpAt(E0), g1 = gpAt(E1);
  const test = (name, ok) => P.push({ name, ok: ok == null ? null : !!ok });
  const cmp = (a, b, f) => (a == null || b == null ? null : f(a, b));
  test('Net income is positive', ni0 == null ? null : ni0 > 0);
  test('Operating cash flow is positive', cfo0 == null ? null : cfo0 > 0);
  test('Return on assets improved', cmp(div(ni0, f0.assets), div(ni1, f1.assets), (a, b) => a > b));
  test('Cash flow is higher than net income', cmp(cfo0, ni0, (a, b) => a > b));
  test('Long-term debt fell relative to assets', E1 ? cmp(div(f0.ltDebt || 0, f0.assets), div(f1.ltDebt || 0, f1.assets), (a, b) => a <= b && (a < b || a === 0)) : null);
  test('Current ratio improved', cmp(div(f0.curAssets, f0.curLiab), div(f1.curAssets, f1.curLiab), (a, b) => a > b));
  test('No new shares issued', cmp(sh0, sh1, (a, b) => a <= b * 1.001));
  test('Gross margin improved', cmp(div(g0, r0), div(g1, r1), (a, b) => a > b));
  test('Asset turnover improved', cmp(div(r0, f0.assets), div(r1, f1.assets), (a, b) => a > b));
  const done = P.filter((x) => x.ok != null); const fscore = done.length >= 7 ? done.filter((x) => x.ok).length : null;

  // ---- Altman Z-Score (original 1968 form) and Beneish M-Score (eight-variable form)
  let altman = null;
  if (mcap != null && b0.assets && b0.liab && b0.curAssets != null && b0.curLiab != null && b0.retained != null && oi != null) altman = 1.2 * (b0.curAssets - b0.curLiab) / b0.assets + 1.4 * b0.retained / b0.assets + 3.3 * oi / b0.assets + 0.6 * mcap / b0.liab + rev / b0.assets;
  let beneish = null;
  { const da0 = near(ann.da, E0), da1 = near(ann.da, E1), sg0 = near(ann.sga, E0), sg1 = near(ann.sga, E1);
    const need = [f0.recv, f1.recv, r0, r1, g0, g1, f0.curAssets, f1.curAssets, f0.ppe, f1.ppe, f0.assets, f1.assets, da0, da1, sg0, sg1, f0.curLiab, f1.curLiab, ni0, cfo0];
    if (need.every((x) => x != null) && r1 > 0 && g0 > 0 && f1.recv > 0 && sg1 > 0 && da0 + f0.ppe > 0 && da1 + f1.ppe > 0) {
      const dsri = (f0.recv / r0) / (f1.recv / r1), gmi = (g1 / r1) / (g0 / r0), aq0 = 1 - (f0.curAssets + f0.ppe) / f0.assets, aq1 = 1 - (f1.curAssets + f1.ppe) / f1.assets, aqi = aq1 > 0 ? aq0 / aq1 : 1, sgi = r0 / r1;
      const depi = (da1 / (da1 + f1.ppe)) / (da0 / (da0 + f0.ppe)), sgai = (sg0 / r0) / (sg1 / r1), lv0 = (f0.curLiab + (f0.ltDebt || 0)) / f0.assets, lv1 = (f1.curLiab + (f1.ltDebt || 0)) / f1.assets, lvgi = lv1 > 0 ? lv0 / lv1 : 1, tata = (ni0 - cfo0) / f0.assets;
      beneish = -4.84 + 0.92 * dsri + 0.528 * gmi + 0.404 * aqi + 0.892 * sgi + 0.115 * depi - 0.172 * sgai + 4.679 * tata - 0.327 * lvgi;
    } }

  const intCov = oi != null && intExp ? oi / intExp : null;
  out.strength = { cashDebt: noDebt ? null : r2(div(cashAll, debt)), noDebt, eqAsset: r2(div(b0.equity, b0.assets)), debtEq: b0.equity > 0 ? r2(div(debt || 0, b0.equity)) : null, debtEbitda: ebitda > 0 ? r2(div(debt || 0, ebitda)) : null, intCov: r2(intCov), fscore, ftests: P.map((x) => (x.ok == null ? null : x.ok ? 1 : 0)), altman: r2(altman), beneish: r2(beneish) };

  const taxRate = v('tax') != null && v('pretax') > 0 ? Math.min(Math.max(v('tax') / v('pretax'), 0), 0.4) : 0.21;
  const invCap = b0.equity != null ? (debt || 0) + b0.equity - (cashAll || 0) : null;
  const profYears = ends.slice(-10).map((e) => near(ann.ni, e)).filter((x) => x != null);
  out.profit = { gm: r2(pctOf(gp, rev)), om: r2(pctOf(oi, rev)), nm: r2(pctOf(ni, rev)), fcfm: r2(pctOf(fcf, rev)), roe: avg(b0.equity, bY.equity) > 0 ? r2(pctOf(ni, avg(b0.equity, bY.equity))) : null, roa: r2(pctOf(ni, avg(b0.assets, bY.assets))), roic: invCap > 0 && oi != null ? r2(pctOf(oi * (1 - taxRate), invCap)) : null, yrsProfit: [profYears.filter((x) => x > 0).length, profYears.length] };

  const g = (m) => { const o = {}; for (const n of [1, 3, 5, 10]) { const e = ends[ends.length - 1 - n]; o['y' + n] = e ? r2(cagr(near(m, e), near(m, E0), n), 1) : null; } return o; };
  const fcfA = new Map(); for (const e of ends) { const c = near(ann.cfo, e); if (c != null) fcfA.set(e, c - Math.abs(near(ann.capex, e) || 0)); }
  out.growth = { rev: g(ann.rev), ni: g(ann.ni), fcf: g(fcfA) };

  out.liq = { current: r2(div(b0.curAssets, b0.curLiab)), quick: r2(div(b0.curAssets != null ? b0.curAssets - (b0.inv || 0) : null, b0.curLiab)), cash: r2(div(cashAll, b0.curLiab)), dso: r2(b0.recv != null ? div(b0.recv, rev) * 365 : null, 0), dio: r2(b0.inv != null && cogs ? div(b0.inv, cogs) * 365 : null, 0), dpo: r2(b0.ap != null && cogs ? div(b0.ap, cogs) * 365 : null, 0) };

  const dps = v('dps'); const shE = (n) => near(ann.sharesDil, ends[ends.length - 1 - n]);
  const shChg = (n) => { const a = shE(n); if (!sh0 || !a) return null; const c = (Math.pow(sh0 / a, 1 / n) - 1) * 100; return Math.abs(c) > 25 ? null : r2(c, 1); };
  out.div = { dps: r2(dps), yield: priceOk && dps ? r2(pctOf(dps, out.price)) : null, payout: dps && eps > 0 ? r2(pctOf(dps, eps), 0) : null, divPaid: r2(v('divPaid') != null ? Math.abs(v('divPaid')) : null, 0), buyback: r2(v('buyback') != null ? Math.abs(v('buyback')) : null, 0), sh1: shChg(1), sh3: shChg(3) };

  out.income = { rev: r2(rev, 0), cogs: r2(cogs, 0), gp: r2(gp, 0), oi: r2(oi, 0), ni: r2(ni, 0), fcf: r2(fcf, 0), cfo: r2(cfo, 0), ebitda: r2(ebitda, 0) };
  out.bal = { assets: r2(b0.assets, 0), liab: r2(b0.liab, 0), equity: r2(b0.equity, 0), cash: r2(cashAll, 0), debt: r2(debt, 0) };
  // ---- where the revenue goes (twelve months) and what the balance sheet is made of, for the charts on the page.
  // Each "other" line is what is left after the named lines, so every column adds up to its reported total.
  { const pos = (x) => (x != null && x > 0 ? x : null);
    out.flow = { rev: r2(rev, 0), cogs: r2(cogs, 0), gp: r2(gp, 0), rd: r2(pos(v('rd')), 0), sga: r2(pos(v('sga')), 0), oi: r2(oi, 0), int: r2(intExp, 0), tax: r2(v('tax'), 0), pretax: r2(v('pretax'), 0), ni: r2(ni, 0) };
    // named parts that fit inside a total, plus the remainder; a part that would push the sum past the total is dropped
    const fit = (total, parts) => { const o = {}; let left = total; for (const [k, x] of parts) { if (x != null && x > 0 && x <= left * 1.001) { o[k] = r2(Math.min(x, left), 0); left -= Math.min(x, left); } } return [o, r2(Math.max(left, 0), 0)]; };
    const gw = at('goodwill'), ig = at('intang');
    if (b0.assets > 0 && b0.liab != null) {
      const sh = { date: B, assets: r2(b0.assets, 0), liab: r2(b0.liab, 0), equity: r2(b0.assets - b0.liab, 0), split: b0.curAssets != null && b0.curLiab != null };
      const stDebt = debt != null && b0.ltDebt != null ? Math.max(debt - b0.ltDebt, 0) : null, ltDebt = debt != null ? (b0.ltDebt != null ? Math.min(b0.ltDebt, debt) : debt) : null;
      if (sh.split) {
        const [ca, caO] = fit(b0.curAssets, [['cash', cashAll], ['recv', b0.recv], ['inv', b0.inv]]);
        const [na, naO] = fit(b0.assets - b0.curAssets, [['ppe', b0.ppe], ['goodwill', gw], ['intang', ig]]);
        const [cl, clO] = fit(b0.curLiab, [['ap', b0.ap], ['stDebt', stDebt]]);
        const [nl, nlO] = fit(Math.max(b0.liab - b0.curLiab, 0), [['ltDebt', ltDebt]]);
        sh.own = { ...ca, curOther: caO, ...na, ncOther: naO }; sh.owe = { ...cl, curOther: clO, ...nl, ncOther: nlO };
      } else {
        const [a1, aO] = fit(b0.assets, [['cash', cashAll], ['recv', b0.recv], ['inv', b0.inv], ['ppe', b0.ppe], ['goodwill', gw], ['intang', ig]]);
        const [l1, lO] = fit(Math.max(b0.liab, 0), [['ap', b0.ap], ['ltDebt', debt]]);
        sh.own = { ...a1, ncOther: aO }; sh.owe = { ...l1, ncOther: lO };
      }
      out.sheet = sh;
    }
    out.byYear = ends.slice(-10).map((e) => { const y = bal(e); return { fy: e, assets: r2(y.assets, 0), liab: r2(y.liab, 0), cash: r2(y.cashAll, 0), debt: r2(y.debt, 0) }; }).filter((y) => y.assets != null && y.liab != null);
  }
  out.hist = ends.slice(-10).map((e) => { const r = near(ann.rev, e), n = near(ann.ni, e), o = near(ann.oi, e), gg = gpAt(e); return { fy: e, rev: r2(r, 0), ni: r2(n, 0), fcf: r2(fcfA.has(e) ? fcfA.get(e) : null, 0), gm: r2(pctOf(gg, r), 1), om: r2(pctOf(o, r), 1), eps: r2(near(ann.eps, e), 2) }; });

  // ---- the statements themselves, for the tables on the page: the last six fiscal years, as filed. A line the
  // company does not report in data form is left out; nothing here is estimated.
  { const ys = ends.slice(-6), flow = (k) => { const m = A(k); return ys.map((e) => r2(near(m, e), k === 'eps' ? 2 : 0)); };
    const paid = (k) => flow(k).map((x) => (x == null ? null : Math.abs(x)));
    const bs = ys.map((e) => bal(e)), pick = (f) => bs.map((y) => r2(f(y), 0)), inst = (k) => ys.map((e) => r2(at(k, e), 0));
    const keep = (rows) => rows.filter((r) => r[1].some((x) => x != null));
    out.stmt = { years: ys,
      inc: keep([['rev', flow('rev')], ['cogs', flow('cogs')], ['gp', ys.map((e) => r2(gpAt(e), 0))], ['rd', flow('rd')], ['sga', flow('sga')], ['oi', flow('oi')], ['int', paid('intExp')], ['pretax', flow('pretax')], ['tax', flow('tax')], ['ni', flow('ni')], ['eps', flow('eps')], ['shares', flow('sharesDil')]]),
      bs: keep([['cash', pick((y) => y.cashAll)], ['recv', pick((y) => y.recv)], ['inv', pick((y) => y.inv)], ['curAssets', pick((y) => y.curAssets)], ['ppe', pick((y) => y.ppe)], ['goodwill', inst('goodwill')], ['intang', inst('intang')], ['assets', pick((y) => y.assets)],
        ['ap', pick((y) => y.ap)], ['curLiab', pick((y) => y.curLiab)], ['debt', pick((y) => y.debt)], ['liab', pick((y) => y.liab)], ['retained', pick((y) => y.retained)], ['equity', pick((y) => y.equity)]]),
      cf: keep([['cfo', flow('cfo')], ['da', flow('da')], ['sbc', flow('sbc')], ['capex', paid('capex')], ['fcf', ys.map((e) => r2(fcfA.has(e) ? fcfA.get(e) : null, 0))], ['acq', paid('acq')], ['cfi', flow('cfi')], ['divPaid', paid('divPaid')], ['buyback', paid('buyback')], ['debtIn', paid('debtIn')], ['debtOut', paid('debtOut')], ['cff', flow('cff')]]) };
  }

  out.fv = fairValue(instants(S.float).map((x) => [x.end, x.val]), out.hist, out.income, out.growth.rev, out.hdr, out.periodEnd, out.cur === 'USD' && S.float.unit === 'USD');

  // ---- plain-rule checks (our own rules, listed in the method note on the page)
  const C = []; const add = (lvl, text) => C.push({ lvl, text });
  const H = out.hist, last3 = H.slice(-4);
  if (altman != null) { if (altman < 1.81) add('severe', 'Altman Z-Score of ' + r2(altman) + ' is in the distress zone (below 1.81).'); else if (altman > 2.99) add('good', 'Altman Z-Score of ' + r2(altman) + ' is in the safe zone (above 2.99).'); else add('warn', 'Altman Z-Score of ' + r2(altman) + ' is in the grey zone (1.81 to 2.99).'); }
  if (beneish != null) { if (beneish > -1.78) add('warn', 'Beneish M-Score of ' + r2(beneish) + ' is above -1.78. The model treats that as a reason for a closer look at the accounts; very fast growth alone can cause it.'); else add('good', 'Beneish M-Score of ' + r2(beneish) + ' is below -1.78.'); }
  if (fscore != null) { if (fscore >= 7) add('good', 'Piotroski F-Score of ' + fscore + ' out of 9.'); else if (fscore <= 3) add('warn', 'Piotroski F-Score of ' + fscore + ' out of 9 is low.'); }
  if (ni != null && ni < 0) add('severe', 'Net income over the last twelve months is negative.');
  if (fcf != null && fcf < 0) add('severe', 'Free cash flow over the last twelve months is negative.');
  if (b0.equity != null && b0.equity < 0) add('severe', 'Shareholders\u2019 equity is negative.');
  if (intCov != null) { if (intCov < 1.5) add('severe', 'Operating income covers interest only ' + r2(intCov) + ' times.'); else if (intCov > 10) add('good', 'Operating income covers interest ' + r2(intCov, 1) + ' times.'); }
  if (noDebt) add('good', 'No borrowings reported on the balance sheet.');
  else if (b0.equity > 0 && debt / b0.equity >= 1.5) add('warn', 'Debt is ' + r2(debt / b0.equity) + ' times shareholders\u2019 equity.');
  if (out.liq.current != null && out.liq.current < 1) add('warn', 'Current ratio of ' + out.liq.current + ' is below 1.');
  if (last3.length === 4 && last3.every((x) => x.rev != null)) { if (last3[1].rev > last3[0].rev && last3[2].rev > last3[1].rev && last3[3].rev > last3[2].rev) add('good', 'Revenue has grown three fiscal years in a row.'); if (last3[3].rev < last3[2].rev) add('warn', 'Revenue fell in the latest fiscal year.'); }
  if (last3.length === 4 && last3.every((x) => x.om != null)) { const d3 = last3[3].om - last3[0].om; if (d3 <= -3) add('warn', 'Operating margin is down ' + r2(-d3, 1) + ' points over three fiscal years.'); else if (d3 >= 3) add('good', 'Operating margin is up ' + r2(d3, 1) + ' points over three fiscal years.'); }
  if (last3.length === 4 && last3.every((x) => x.gm != null) && last3[1].gm < last3[0].gm && last3[2].gm < last3[1].gm && last3[3].gm < last3[2].gm) add('warn', 'Gross margin has fallen three fiscal years in a row.');
  if (out.div.sh1 != null) { if (out.div.sh1 >= 3) add('warn', 'Share count rose ' + out.div.sh1 + '% in the latest fiscal year.'); else if (out.div.sh1 <= -1) add('good', 'Share count fell ' + Math.abs(out.div.sh1) + '% in the latest fiscal year.'); }
  if (out.profit.yrsProfit[1] >= 5 && out.profit.yrsProfit[0] === out.profit.yrsProfit[1]) add('good', 'Profitable in each of the last ' + out.profit.yrsProfit[1] + ' fiscal years.');
  { const f5 = H.slice(-5); if (f5.length === 5 && f5.every((x) => x.fcf != null && x.fcf > 0)) add('good', 'Free cash flow has been positive five fiscal years in a row.'); }
  out.checks = C;
  if (out.basis === 'FY' && out.foreign) out.notes.push('Figures are for the latest full fiscal year. As a foreign company it files annual figures with the SEC in data form, and not quarterly ones.');
  return out;
}
/*CORE-END*/

// ------------------------------------------------------------------ everything below runs in Node only
import { readFile, writeFile, mkdir, readdir, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { prepareReports } from './build-research.mjs';
import { updateInsiders } from './build-insiders.mjs';

// Listed share = this many ordinary shares, for foreign companies that report in US dollars.
// Leave a foreign ticker out and its price-based ratios are simply not shown.
const ADS_RATIO = { DLO: 1 };

export function readPortfolio(html) {
  const a = html.indexOf('var GROUPS=['), b = html.indexOf('var CLOSED=');
  if (a < 0 || b < 0) throw new Error('Could not find the GROUPS list in portfolio.html');
  const asOf = (html.match(/var AS_OF='([^']*)'/) || [])[1] || null;
  const block = html.slice(a, b); const rows = []; let group = null;
  const re = /\{name:'((?:[^'\\]|\\.)*)'|\{n:'((?:[^'\\]|\\.)*)',s:'([A-Za-z.\-]+)',d:'([^']*)',open:([\d.]+),last:([\d.]+),w:([\d.]+)([^}]*)\}/g; let m;
  while ((m = re.exec(block))) {
    if (m[1] != null) { group = m[1]; continue; }
    const rest = m[8] || ''; const rep = (rest.match(/rep:'([^']*)'/) || [])[1] || null; const notes = (rest.match(/notes:'((?:[^'\\]|\\.)*)'/) || [])[1] || '';
    rows.push({ t: m[3].toUpperCase(), n: m[2], d: m[4], open: +m[5], last: +m[6], w: +m[7], rep, notes: notes.replace(/\\'/g, "'"), group });
  }
  return { asOf, rows };
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const contact = (process.env.SEC_CONTACT || '').trim();
  if (!/@/.test(contact)) throw new Error('Set SEC_CONTACT to a contact email. The SEC asks automated visitors to identify themselves.');
  const headers = { 'User-Agent': 'HonestScreens daily holdings summary (' + contact + ')', 'Accept-Encoding': 'gzip, deflate' };
  const getText = async (url) => {
    for (let i = 0; i < 3; i++) {
      const r = await fetch(url, { headers });
      if (r.ok) return r.text();
      if (r.status === 404) return '';
      await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    }
    throw new Error('SEC request failed: ' + url);
  };
  const built = {}, raw = {};   // what this run worked out, kept for the research step
  const get = async (url) => {
    for (let i = 0; i < 4; i++) {
      const r = await fetch(url, { headers });
      if (r.ok) return r.json();
      if (r.status === 404) return null;
      await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    }
    throw new Error('SEC request failed: ' + url);
  };
  // Where the positions come from, and where the summaries go:
  //   with SUPABASE_SECRET_KEY set  -> read the open positions from the database, write the summaries to it
  //   without it                    -> the old way: positions from portfolio.html, summaries to data/stocks
  const secret = (process.env.SUPABASE_SECRET_KEY || '').trim();
  const cfg = readAuthConfig(await readFile(path.join(root, 'auth-config.js'), 'utf8').catch(() => ''));
  const db = secret && cfg.url ? database(cfg.url, secret) : null;
  let asOf, rows;
  if (db) {
    ({ asOf, rows } = await db.positions());
    console.log('Positions read from the database: ' + rows.length);
  } else {
    try { ({ asOf, rows } = readPortfolio(await readFile(path.join(root, 'portfolio.html'), 'utf8'))); }
    catch (e) { asOf = ''; rows = []; }
    if (!rows.length) {
      console.log('portfolio.html no longer lists the positions, and SUPABASE_SECRET_KEY is not set, so there is nothing to build.');
      console.log('Add the SUPABASE_SECRET_KEY secret in GitHub so this job can read the positions from the database.');
      await pingDatabase(root);
      return;
    }
  }
  const tickers = await get('https://www.sec.gov/files/company_tickers.json');
  const cikOf = {}; for (const o of Object.values(tickers)) if (!(o.ticker in cikOf)) cikOf[o.ticker] = o.cik_str;
  const dir = path.join(root, 'data', 'stocks'); if (!db) await mkdir(dir, { recursive: true });
  const index = { checked: new Date().toISOString(), priceDate: asOf, stocks: [] };
  for (const row of rows) {
    const meta = { t: row.t, n: row.n, price: row.last, priceDate: asOf, ads: ADS_RATIO[row.t], pos: { n: row.n, d: row.d, open: row.open, last: row.last, w: row.w, rep: row.rep, notes: row.notes, group: row.group } };
    let data; const cik = cikOf[row.t];
    try {
      if (!cik) { data = { t: row.t, name: row.n || row.t, pos: meta.pos, price: meta.price, priceDate: asOf, noData: true, notes: ['No SEC registration was found for this ticker.'] }; }
      else {
        const id = String(cik).padStart(10, '0');
        const subs = await get('https://data.sec.gov/submissions/CIK' + id + '.json');
        const facts = (await get('https://data.sec.gov/api/xbrl/companyfacts/CIK' + id + '.json')) || { facts: {} };
        data = buildStock(meta, facts, subs);
        raw[row.t] = { facts, subs };
      }
    } catch (e) {
      // keep yesterday's file for this stock rather than publishing a broken one
      console.error(row.t + ': ' + e.message); index.stocks.push({ t: row.t, name: row.n, ok: false }); continue;
    }
    built[row.t] = data;
    if (db) await db.saveSummary(row.t, data, !data.noData);
    else await writeFile(path.join(dir, row.t + '.json'), JSON.stringify(data) + '\n');
    index.stocks.push({ t: row.t, name: data.name, ok: !data.noData });
    console.log(row.t + ': ' + (data.noData ? 'no SEC figures' : data.basis + ' to ' + data.periodEnd));
    await new Promise((res) => setTimeout(res, 300)); // stay well under the SEC's request limit
  }
  if (db) {
    await db.dropSummariesExcept(rows.map((r) => r.t));
    // the summaries live in the database now, so the old public data files are removed from the site
    const old = await readdir(dir).catch(() => []);
    for (const f of old) if (f.endsWith('.json')) await unlink(path.join(dir, f));
    if (old.length) console.log('Removed ' + old.filter((f) => f.endsWith('.json')).length + ' old data files from data/stocks.');
    // research reports that are waiting: gather their figures and filings, then hand them to the writer
    try { await prepareReports({ db, get, getText, cikOf, built, raw, buildStock, series, TAGS }); }
    catch (e) { console.error('Research step skipped: ' + e.message); }
    // insider buys and sells, from Form 4 filings
    try { await updateInsiders({ db, getText, raw }); }
    catch (e) { console.error('Insider step skipped: ' + e.message); }
    return;   // the database was just used, so no separate ping is needed
  }
  const held = new Set(rows.map((r) => r.t + '.json'));
  for (const f of await readdir(dir)) if (f.endsWith('.json') && f !== 'index.json' && !held.has(f)) await unlink(path.join(dir, f));
  await writeFile(path.join(dir, 'index.json'), JSON.stringify(index) + '\n');
  await pingDatabase(root);
}

// Talks to the database with the project's secret key. The key comes from a GitHub secret and is
// never written to the log or to any file.
export function database(url, secret, fetchFn = fetch) {
  const headers = { apikey: secret, Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' };
  const call = async (method, pathAndQuery, body, extra) => {
    const r = await fetchFn(url + '/rest/v1/' + pathAndQuery, { method, headers: { ...headers, ...(extra || {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error('Database ' + method + ' ' + pathAndQuery.split('?')[0] + ' answered ' + r.status + ': ' + (await r.text()).slice(0, 200));
    return r.status === 204 ? null : r.json().catch(() => null);
  };
  const short = (iso) => { const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; const p = String(iso).slice(0, 10).split('-'); return M[+p[1] - 1] + ' ' + (+p[2]) + ', ' + p[0]; };
  return {
    call,
    async positions() {
      // Option positions are priced by hand and have no filings, so every job leaves them alone.
      // Before supabase-step11-options.sql is run there is no kind column, and every position is a stock.
      const q = 'positions?status=eq.open&select=ticker,name,group_name,opened_on,open_price,last_price,weight,report_id,notes&order=sort.asc,id.asc';
      let pos;
      try { pos = await call('GET', q + '&kind=eq.stock'); } catch (e) { pos = await call('GET', q); }
      const set = await call('GET', 'portfolio_settings?select=as_of&limit=1');
      const asOf = set && set[0] ? short(set[0].as_of) : '';
      return { asOf, rows: (pos || []).map((p) => ({ t: p.ticker, n: p.name, d: short(p.opened_on), open: +p.open_price, last: +p.last_price, w: +p.weight, rep: p.report_id || null, notes: p.notes || '', group: p.group_name })) };
    },
    saveSummary(ticker, data, ok) {
      return call('POST', 'stock_summaries?on_conflict=ticker', [{ ticker, data, ok, updated_at: new Date().toISOString() }], { Prefer: 'resolution=merge-duplicates,return=minimal' });
    },
    async dropSummariesExcept(tickers) {
      if (!tickers.length) return;
      await call('DELETE', 'stock_summaries?ticker=not.in.(' + tickers.map((t) => '"' + t + '"').join(',') + ')', undefined, { Prefer: 'return=minimal' });
    }
  };
}

// Reads the public Supabase address and public key from auth-config.js (nothing secret).
export function readAuthConfig(text) {
  const url = (/\burl:\s*'(https:\/\/[a-z0-9]+\.supabase\.co)'/.exec(text) || [])[1] || '';
  const key = (/\bkey:\s*'(sb_publishable_[A-Za-z0-9_\-]+|eyJ[A-Za-z0-9_\-.]+)'/.exec(text) || [])[1] || '';
  return { url, key };
}

// A free Supabase project is paused after about a week with no activity, which would stop members
// signing in. This asks the database for the time once a day so that never happens. If it fails,
// the rest of the job still counts as done.
export async function pingDatabase(root, fetchFn = fetch) {
  try {
    const { url, key } = readAuthConfig(await readFile(path.join(root, 'auth-config.js'), 'utf8'));
    if (!url || !key) { console.log('Database ping skipped: sign-in is not set up in auth-config.js.'); return false; }
    const r = await fetchFn(url + '/rest/v1/rpc/ping', { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: '{}' });
    console.log('Database ping: ' + (r.ok ? 'ok' : 'answered ' + r.status));
    return r.ok;
  } catch (e) {
    console.log('Database ping failed: ' + e.message);
    return false;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
export { series, TAGS };
