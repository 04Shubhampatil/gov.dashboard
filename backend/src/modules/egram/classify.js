const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { P } = require('./n9');
const { gramFundId } = require('./n5');

/**
 * Receipts and payments of one fund classified by account head (मुख्य / उप लेखाशीर्ष), over any number of
 * date periods, set against the नमुना १ budget. Shared by नमुना ३ (one period: the year) and नमुना ६
 * (months / progressive totals), and by नमुना १ for its "प्रत्यक्ष" column, so all use the same rules:
 *   जमा  न७ सामान्य पावती → its own account head
 *        न१० कर व फी → each tax head goes to the account chosen in "वसूल खाते ठरवणे"; दंड, नोटिस फी,
 *                      सूट (minus) and unmapped heads become lines under "खाते न ठरवलेली जमा"
 *        न११ किरकोळ → one line per किरकोळ type under "खाते न ठरवलेली जमा"
 *   खर्च न१२ issued vouchers → their own account head
 * `estimate` is the revised estimate: नमुना १ approved + नमुना २ re-appropriations in − out
 * (`originalEstimate`, `moveIn`, `moveOut` keep the parts).
 * नमुना १० and fund-less नमुना ११ receipts belong to the gram fund (ग्रामनिधी), as in the cash book.
 * All amounts are paise.
 */

/** न१० tax heads → the "वसूल खाते ठरवणे" tax type they are collected into (matched by name). */
const N10_HEADS = [
  { key: 'building', label: 'घरपट्टी (इमारत कर)', match: 'मालमत्ता' },
  { key: 'open_land', label: 'खुली जागा कर', match: 'मालमत्ता' },
  { key: 'light', label: 'दिवाबत्ती कर', match: 'दिवाबत्ती' },
  { key: 'health', label: 'आरोग्य कर', match: 'आरोग्य' },
  { key: 'water', label: 'सामान्य पाणीपट्टी', match: 'पाणीपट्टी' },
];
const UNMAPPED_JAMA = { id: 'u-jama', name: 'खाते न ठरवलेली जमा' };

/** Validated financial year and fund rows (throws 422 when missing). */
async function yearAndFund(financialYearId, fundId) {
  const fy = await db('financial_years').where('id', financialYearId).first('id', 'label', 'start_date', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const fund = await db('m_fund_names').where('id', fundId).whereNull('deleted_at').first('id', 'name');
  if (!fund) throw ApiError.validation([{ field: 'fundId', message: 'फंड सापडला नाही' }]);
  return { fy: { ...fy, start_date: String(fy.start_date).slice(0, 10), end_date: String(fy.end_date).slice(0, 10) }, fund };
}

/** Actual amounts of one period: Map key → { kind, upId? | group+label, paise }, plus unmapped tax heads. */
async function periodActuals(gpId, fundId, from, to, isGram, collect) {
  const inRange = (col) => (qb) => qb.where(col, '>=', from).where(col, '<=', to);
  const [n7, vouchers, n10, n11, wages, salaries] = await Promise.all([
    db('n7_receipts').where({ grampanchayat_id: gpId, fund_id: fundId }).whereNull('cancelled_at').modify(inRange('receipt_date')).groupBy('account_id').select('account_id', db.raw('sum(amount) as a')),
    db('n12_vouchers').where({ grampanchayat_id: gpId, fund_id: fundId }).whereNull('cancelled_at').whereNotNull('issued_date').modify(inRange('issued_date')).groupBy('account_id').select('account_id', db.raw('sum(paid_amount) as a')),
    isGram
      ? db('n10_receipts').where('grampanchayat_id', gpId).whereNull('cancelled_at').modify(inRange('receipt_date')).first(
          ...N10_HEADS.map((h) => db.raw(`coalesce(sum(${h.key}_old + ${h.key}_current),0) as ${h.key}`)),
          db.raw('coalesce(sum(penalty_old + penalty_current),0) as penalty'), db.raw('coalesce(sum(notice_fee),0) as notice_fee'), db.raw('coalesce(sum(discount),0) as discount'), db.raw('count(*) as n'))
      : null,
    db('n11_receipts as r').join('n11_demands as d', 'd.id', 'r.demand_id').join('n11_demandants as m', 'm.id', 'd.demandant_id').join('n11_types as t', 't.id', 'm.type_id')
      .where('r.grampanchayat_id', gpId).whereNull('r.cancelled_at').modify(inRange('r.receipt_date'))
      .modify((qb) => (isGram ? qb.where((w) => w.where('r.fund_id', fundId).orWhereNull('r.fund_id')) : qb.where('r.fund_id', fundId)))
      .groupBy('t.id', 't.name').select('t.id', 't.name', db.raw('sum(r.amount) as a')),
    db('n19_vouchers').where({ grampanchayat_id: gpId, fund_id: fundId }).whereNull('cancelled_at').modify(inRange('pay_date')).groupBy('account_id').select('account_id', db.raw('sum(net) as a')),
    db('n21_salaries').where({ grampanchayat_id: gpId, fund_id: fundId }).whereNull('cancelled_at').modify(inRange('pay_date')).groupBy('account_id').select('account_id', db.raw('sum(net) as a')),
  ]);
  const actual = new Map();
  const unmapped = [];
  const add = (key, base, paise) => {
    if (!paise) return;
    const cur = actual.get(key) || { ...base, paise: 0 };
    cur.paise += paise;
    actual.set(key, cur);
  };
  for (const r of n7) add(`jama:${r.account_id}`, { kind: 'jama', upId: r.account_id }, P(r.a));
  for (const v of vouchers) add(`kharch:${v.account_id}`, { kind: 'kharch', upId: v.account_id }, P(v.a));
  for (const v of wages) add(`kharch:${v.account_id}`, { kind: 'kharch', upId: v.account_id }, P(v.a)); // नमुना १९ मजुरी
  for (const v of salaries) add(`kharch:${v.account_id}`, { kind: 'kharch', upId: v.account_id }, P(v.a)); // नमुना २१ पगार
  if (n10 && Number(n10.n) > 0) {
    for (const h of N10_HEADS) {
      const acc = collect.find((c) => c.name.includes(h.match));
      if (acc) add(`jama:${acc.account_id}`, { kind: 'jama', upId: acc.account_id }, P(n10[h.key]));
      else if (P(n10[h.key])) { add(`n10:${h.key}`, { kind: 'jama', group: UNMAPPED_JAMA, label: `${h.label} (नमुना १०)` }, P(n10[h.key])); unmapped.push(h.label); }
    }
    add('n10:penalty', { kind: 'jama', group: UNMAPPED_JAMA, label: 'दंड (नमुना १०)' }, P(n10.penalty));
    add('n10:notice', { kind: 'jama', group: UNMAPPED_JAMA, label: 'नोटिस फी (नमुना १०)' }, P(n10.notice_fee));
    add('n10:discount', { kind: 'jama', group: UNMAPPED_JAMA, label: 'सूट — वजा (नमुना १०)' }, -P(n10.discount));
  }
  for (const t of n11) add(`n11:${t.id}`, { kind: 'jama', group: UNMAPPED_JAMA, label: `${t.name} (नमुना ११ किरकोळ)` }, P(t.a));
  return { actual, unmapped };
}

/** "वसूल खाते ठरवणे": the account head each tax type is collected into. */
const collectAccounts = (gpId) =>
  db('n7_collection_accounts as c').join('m_tax_types as t', 't.id', 'c.tax_type_id').where('c.grampanchayat_id', gpId).whereNull('c.deleted_at').where('c.is_active', 1).select('t.name', 'c.account_id');

/** Ids of the funds a gram panchayat has any receipt or payment in, plus the gram fund (न१० tax has no fund of its own). */
async function fundsInUse(gpId) {
  const [gram, ...used] = await Promise.all([
    gramFundId(),
    ...['n7_receipts', 'n11_receipts', 'n12_vouchers', 'n19_vouchers', 'n21_salaries'].map((t) => db(t).where('grampanchayat_id', gpId).whereNull('cancelled_at').whereNotNull('fund_id').distinct().pluck('fund_id')),
  ]);
  return [...new Set([gram, ...used.flat()].filter(Boolean))];
}

/**
 * Whole-year actuals for several year + fund pairs: Map `${financialYearId}:${fundId}` → the Map of
 * periodActuals (key `${kind}:${upId}` for an account head → { paise, … }).
 */
async function yearActuals(gpId, pairs) {
  const [gram, collect, years] = await Promise.all([
    gramFundId(),
    collectAccounts(gpId),
    db('financial_years').whereIn('id', [...new Set(pairs.map((p) => p.financialYearId))]).select('id', 'start_date', 'end_date'),
  ]);
  const day = (d) => String(d).slice(0, 10);
  const entries = await Promise.all(
    pairs.map(async ({ financialYearId, fundId }) => {
      const fy = years.find((y) => y.id === financialYearId);
      const { actual } = await periodActuals(gpId, fundId, day(fy.start_date), day(fy.end_date), fundId === gram, collect);
      return [`${financialYearId}:${fundId}`, actual];
    }),
  );
  return new Map(entries);
}

/**
 * Classified lines of a fund for a year.
 * `periods` = [{ key, from, to }]; each line carries `amounts[key]` (paise) for every period.
 * Returns { lines (sorted), unmappedHeads, budgetLines, isGram, gram }.
 */
async function classify({ gpId, financialYearId, fundId, periods }) {
  const gram = await gramFundId();
  const isGram = fundId === gram;
  const [budget, collect, moves] = await Promise.all([
    db('n1_budget_lines').where({ grampanchayat_id: gpId, financial_year_id: financialYearId, fund_id: fundId }).whereNull('deleted_at').whereNot('status', 'rejected')
      .select('kind', 'mukhya_id', 'up_id', 'sub_account', 'approved_estimate', 'panchayat_estimate'),
    collectAccounts(gpId),
    db('n2_reappropriations').where({ grampanchayat_id: gpId, financial_year_id: financialYearId, fund_id: fundId }).whereNull('deleted_at').select('id', 'kind', 'from_up_id', 'to_up_id', 'amount'),
  ]);
  const perPeriod = await Promise.all(periods.map((p) => periodActuals(gpId, fundId, p.from, p.to, isGram, collect)));

  // account heads used by the actuals or by the budget
  const upIds = new Set(budget.map((b) => b.up_id).filter(Boolean));
  for (const { actual } of perPeriod) for (const a of actual.values()) if (a.upId) upIds.add(a.upId);
  for (const m of moves) { upIds.add(m.from_up_id); upIds.add(m.to_up_id); }
  const ups = upIds.size ? await db('m_up_lekhashirsh').whereIn('id', [...upIds]).select('id', 'name', 'account_head_no', 'mukhya_id', 'sort_order') : [];
  const mkIds = [...new Set([...ups.map((u) => u.mukhya_id), ...budget.map((b) => b.mukhya_id)].filter(Boolean))];
  const mks = mkIds.length ? await db('m_mukhya_lekhashirsh').whereIn('id', mkIds).select('id', 'name', 'sort_order') : [];
  const upOf = (id) => ups.find((u) => u.id === id);
  const mkOf = (id) => mks.find((m) => m.id === id);

  const lines = new Map();
  const line = (key, init) => {
    if (!lines.has(key)) lines.set(key, { key, upId: null, estimate: 0, originalEstimate: 0, moveIn: 0, moveOut: 0, panchayatEstimate: 0, hasBudget: false, unmapped: false, amounts: Object.fromEntries(periods.map((p) => [p.key, 0])), ...init });
    return lines.get(key);
  };
  /** Line of an उप लेखाशीर्ष on one side. */
  const upLine = (kind, upId) => {
    const up = upOf(upId);
    const mk = up ? mkOf(up.mukhya_id) : null;
    return line(`${kind}:${upId}`, { kind, upId, groupId: mk?.id ?? 'none', group: mk?.name || 'मुख्य लेखाशीर्ष नसलेली खाती', groupSort: mk?.sort_order ?? 998, name: up?.name || `खाते #${upId}`, headNo: up?.account_head_no || null, sort: up?.sort_order ?? 999 });
  };
  for (const b of budget) {
    const up = b.up_id ? upOf(b.up_id) : null;
    const mk = mkOf(b.mukhya_id);
    const l = line(b.up_id ? `${b.kind}:${b.up_id}` : `${b.kind}:sub:${b.mukhya_id}:${b.sub_account}`, {
      kind: b.kind, upId: b.up_id || null, groupId: b.mukhya_id, group: mk?.name || '—', groupSort: mk?.sort_order ?? 999, name: up ? up.name : b.sub_account, headNo: up?.account_head_no || null, sort: up?.sort_order ?? 999,
    });
    l.estimate += P(b.approved_estimate);
    l.originalEstimate += P(b.approved_estimate);
    l.panchayatEstimate += P(b.panchayat_estimate);
    l.hasBudget = true;
  }
  // नमुना २ re-appropriations move estimate between heads of the same side
  for (const m of moves) {
    const from = upLine(m.kind, m.from_up_id);
    const to = upLine(m.kind, m.to_up_id);
    from.moveOut += P(m.amount);
    from.estimate -= P(m.amount);
    to.moveIn += P(m.amount);
    to.estimate += P(m.amount);
    from.hasBudget = true;
    to.hasBudget = true;
  }
  periods.forEach((p, i) => {
    for (const [key, a] of perPeriod[i].actual) {
      let l;
      if (a.upId) {
        l = upLine(a.kind, a.upId);
      } else {
        l = line(key, { kind: a.kind, groupId: a.group.id, group: a.group.name, groupSort: 1000, name: a.label, headNo: null, sort: 999, unmapped: true });
      }
      l.amounts[p.key] += a.paise;
    }
  });
  const sorted = [...lines.values()].sort((a, b) => a.groupSort - b.groupSort || String(a.group).localeCompare(String(b.group), 'mr') || a.sort - b.sort || String(a.name).localeCompare(String(b.name), 'mr'));
  return { lines: sorted, unmappedHeads: [...new Set(perPeriod.flatMap((x) => x.unmapped))], budgetLines: budget.length, moves: moves.length, isGram, gram };
}

/** Groups sorted lines into { jama: [group], kharch: [group] } by मुख्य लेखाशीर्ष. */
function bySide(lines) {
  const sides = { jama: [], kharch: [] };
  for (const l of lines) {
    let g = sides[l.kind].find((x) => x.id === l.groupId);
    if (!g) sides[l.kind].push((g = { id: l.groupId, name: l.group, unmapped: l.unmapped, lines: [] }));
    g.lines.push(l);
  }
  return sides;
}

module.exports = { classify, yearActuals, fundsInUse, bySide, yearAndFund, N10_HEADS };
