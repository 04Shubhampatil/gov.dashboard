const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { allow } = require('./gpAccess');
const { live, LISTS } = require('./gpRegisters');
const { monthEnd, nextMonth, monthLabel } = require('./n5');
const { P, R } = require('./n9');
const C = require('./constants');

/**
 * मासिक प्रगती अहवाल — प्रपत्र १ ते २२ and १५ वा वित्त आयोग निधी, for one month of a financial year.
 *
 * Nothing is stored here. Each report is worked out from the नमुने already kept (नमुना ८ ते २७, सभा, सदस्य, पाणी मीटर);
 * only what no नमुना holds has its own register (gpRegisters.js: pr-*). Cancelled receipts and vouchers never count.
 *
 *   GET /progress/:slug?financialYearId=&month=YYYY-MM
 *     → { figures: [[label, value, unit]], tables: [{ title, heads: [[label, unit]], rows, total, empty }], notes: [text] }
 *   unit = rs | n | qty | pct | date; none = text.  Amounts are in rupees.
 */
const router = Router({ mergeParams: true });
const d10 = (v) => (v ? String(v).slice(0, 10) : null);
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
const pct = (part, whole) => (whole > 0 ? Math.round((part * 10000) / whole) / 100 : null);
const label = (list, v) => C.labelOf(LISTS[list], v);

/* ------------------------------------------------------------------ */
/* demand and recovery (प्रपत्र १, २, १३-१४, १५)                          */
/* ------------------------------------------------------------------ */
const RECOVERY_HEADS = (first) => [
  [first], ['मागणी — मागील', 'rs'], ['मागणी — चालू', 'rs'], ['एकूण मागणी', 'rs'], ['वसुली — मागील महिन्याअखेर', 'rs'], ['वसुली — या महिन्यात', 'rs'], ['एकूण वसुली', 'rs'], ['शिल्लक', 'rs'], ['वसुली %', 'pct'],
];
/** l = { name, old, current, before, now } in paise. */
const recoveryRow = (l) => {
  const demand = l.old + l.current;
  const got = l.before + l.now;
  return [l.name, R(l.old), R(l.current), R(demand), R(l.before), R(l.now), R(got), R(demand - got), pct(got, demand)];
};
function recovery(first, lines, title, empty) {
  const all = { name: 'एकूण', ...Object.fromEntries(['old', 'current', 'before', 'now'].map((k) => [k, sum(lines, (l) => l[k])])) };
  const total = recoveryRow(all);
  return {
    total: all,
    table: { title, heads: RECOVERY_HEADS(first), rows: lines.map(recoveryRow), total, empty },
    figures: [['एकूण मागणी', total[3], 'rs'], ['या महिन्यातील वसुली', total[5], 'rs'], ['एकूण वसुली', total[6], 'rs'], ['शिल्लक', total[7], 'rs']],
  };
}

const HEAD_KEYS = C.HEADS.map((h) => h.key);
const TAX_COLS = [...HEAD_KEYS.flatMap((k) => [`${k}_old`, `${k}_current`]), 'penalty_old', 'penalty_current', 'notice_fee', 'discount'];
const sums = (alias, cols) => cols.map((c) => db.raw('coalesce(sum(??),0) as ??', [`${alias}.${c}`, c]));
/** नमुना ९ demand and नमुना १० receipts (before / in the month), each grouped by `by` and limited by `only(query)`. */
async function propertyTax(ctx, { by, only = () => {} } = {}) {
  const key = by ? [`x.${by} as grp`] : [db.raw("'' as grp")];
  const group = (q) => (by ? q.groupBy(`x.${by}`) : q);
  const receipts = (from, to) =>
    group(
      db('n10_receipts as r').join('properties as x', 'x.id', 'r.property_id').where({ 'r.grampanchayat_id': ctx.gpId, 'r.financial_year_id': ctx.fy.id }).whereNull('r.cancelled_at')
        .modify((q) => { if (from) q.where('r.receipt_date', '>=', from); q.where('r.receipt_date', from ? '<=' : '<', to); only(q); }),
    ).select(...key, ...sums('r', TAX_COLS));
  const [demand, before, now] = await Promise.all([
    group(db('n9_demands as d').join('properties as x', 'x.id', 'd.property_id').where({ 'd.grampanchayat_id': ctx.gpId, 'd.financial_year_id': ctx.fy.id }).modify(only)).select(...key, ...sums('d', TAX_COLS)),
    receipts(null, ctx.from),
    receipts(ctx.from, ctx.to),
  ]);
  const of = (rows) => (grp, col) => P(rows.find((r) => (r.grp ?? '') === (grp ?? ''))?.[col]);
  return { groups: [...new Set([...demand, ...before, ...now].map((r) => r.grp ?? ''))], demand: of(demand), before: of(before), now: of(now) };
}

/** One tax head of property tax as a recovery line. */
const headLine = (t, grp, key, name) => ({
  name,
  old: t.demand(grp, `${key}_old`), current: t.demand(grp, `${key}_current`),
  before: t.before(grp, `${key}_old`) + t.before(grp, `${key}_current`), now: t.now(grp, `${key}_old`) + t.now(grp, `${key}_current`),
});
/** Several lines added up; a discount is taken off. */
const addLines = (name, lines, less = []) => ({ name, ...Object.fromEntries(['old', 'current', 'before', 'now'].map((k) => [k, sum(lines, (l) => l[k]) - sum(less, (l) => l[k])])) });
const extraLines = (t, grp) => {
  const one = (name, key) => ({ name, old: 0, current: t.demand(grp, key), before: t.before(grp, key), now: t.now(grp, key) });
  return { penalty: headLine(t, grp, 'penalty', 'दंड'), fee: one('नोटीस फी', 'notice_fee'), discount: one('सूट', 'discount') };
};

async function taxReport(ctx) {
  const t = await propertyTax(ctx);
  const x = extraLines(t, '');
  const lines = C.HEADS.filter((h) => h.key !== 'water').map((h) => headLine(t, '', h.key, h.label));
  lines.push(x.penalty, x.fee);
  if (['old', 'current', 'before', 'now'].some((k) => x.discount[k])) lines.push(addLines('वजा: सूट', [], [x.discount]));
  const r = recovery('कराचा प्रकार', lines, 'करनिहाय मागणी व वसुली');
  return {
    figures: r.figures,
    tables: [r.table],
    notes: [
      'पाणीपट्टी प्रपत्र २ मध्ये दाखवली आहे. दंड, नोटीस फी व सूट येथेच आहेत.',
      ...(r.total.old + r.total.current === 0 ? ['या वर्षाची नमुना ९ कर मागणी तयार केलेली नाही.'] : []),
    ],
  };
}

const WATER_NAMES = { general: 'सर्वसाधारण पाणीपट्टी', special_domestic: 'खाजगी नळ — घरगुती', special_commercial: 'खाजगी नळ — बिगर घरगुती', none: 'नळ वापर नाही (जुनी बाकी)' };
async function waterReport(ctx) {
  const [t, meters, bills, got] = await Promise.all([
    propertyTax(ctx, { by: 'water_type' }),
    live('meters', ctx.gpId).where('connection_date', '<=', ctx.to).select('opening_due'),
    live('meter_bills', ctx.gpId).where('reading_date', '<=', ctx.to).select('reading_date', 'total'),
    live('meter_receipts', ctx.gpId).where('receipt_date', '<=', ctx.to).select('receipt_date', 'amount'),
  ]);
  const shown = (l) => l.old || l.current || l.before || l.now;
  const lines = Object.entries(WATER_NAMES).map(([k, name]) => [k, headLine(t, k, 'water', name)]).filter(([k, l]) => k !== 'none' || shown(l)).map(([, l]) => l);
  if (meters.length || bills.length) {
    const past = (d) => d10(d) < ctx.start;
    const inYear = got.filter((r) => !past(r.receipt_date));
    lines.push({
      name: 'मीटर पाणीपट्टी',
      old: sum(meters, (m) => P(m.opening_due)) + sum(bills.filter((b) => past(b.reading_date)), (b) => P(b.total)) - sum(got.filter((r) => past(r.receipt_date)), (r) => P(r.amount)),
      current: sum(bills.filter((b) => !past(b.reading_date)), (b) => P(b.total)),
      before: sum(inYear.filter((r) => d10(r.receipt_date) < ctx.from), (r) => P(r.amount)),
      now: sum(inYear.filter((r) => d10(r.receipt_date) >= ctx.from), (r) => P(r.amount)),
    });
  }
  const r = recovery('पाणीपट्टीचा प्रकार', lines, 'पाणीपट्टी मागणी व वसुली');
  return { figures: r.figures, tables: [r.table], notes: ['पाणीपट्टीचा प्रकार नमुना ८ मधील सध्याच्या नोंदीवरून घेतला आहे.'] };
}

/** किरकोळ मागणी (नमुना ११) grouped by its type. */
async function miscLines(ctx, wanted) {
  const [types, demands, receipts] = await Promise.all([
    db('n11_types').where('grampanchayat_id', ctx.gpId).orderBy('type_no').select('id', 'name'),
    db('n11_demands as d').join('n11_demandants as p', 'p.id', 'd.demandant_id').where({ 'd.grampanchayat_id': ctx.gpId, 'd.financial_year_id': ctx.fy.id }).select('d.id', 'p.type_id', 'd.old_amount', 'd.current_amount'),
    db('n11_receipts').where({ grampanchayat_id: ctx.gpId, financial_year_id: ctx.fy.id }).whereNull('cancelled_at').where('receipt_date', '<=', ctx.to).select('demand_id', 'receipt_date', 'amount'),
  ]);
  return types.filter((t) => wanted(t.name)).map((t) => {
    const mine = demands.filter((d) => d.type_id === t.id);
    const ids = new Set(mine.map((d) => d.id));
    const got = receipts.filter((r) => ids.has(r.demand_id));
    return {
      name: t.name, count: mine.length,
      old: sum(mine, (d) => P(d.old_amount)), current: sum(mine, (d) => P(d.current_amount)),
      before: sum(got.filter((r) => d10(r.receipt_date) < ctx.from), (r) => P(r.amount)), now: sum(got.filter((r) => d10(r.receipt_date) >= ctx.from), (r) => P(r.amount)),
    };
  }).filter((l) => l.count);
}
const isTower = (name) => /टॉवर|टाॅवर|मनोरा|tower/i.test(name);
const isWindmill = (name) => /पवन\s*च[कक्]*ी|wind\s*mill/i.test(name);

async function otherIncome(ctx) {
  const lines = await miscLines(ctx, (n) => !isTower(n) && !isWindmill(n));
  const r = recovery('उत्पन्नाचा प्रकार', lines, 'इतर उत्पन्नाची मागणी व वसुली', 'या वर्षाची नमुना ११ किरकोळ मागणी नोंदवलेली नाही');
  return { figures: r.figures, tables: [r.table], notes: ['पवनचक्की व मोबाईल टॉवर कर प्रपत्र १३, १४ मध्ये दाखवला आहे.'] };
}

async function towerReport(ctx) {
  const masts = (q) => q.whereExists(db('property_floors as f').join('m_milkat_types as m', 'm.id', 'f.milkat_type_id').whereRaw('f.property_id = x.id').where('m.name', 'like', '%मनोरा%').select(db.raw('1')));
  const [t, misc] = await Promise.all([propertyTax(ctx, { only: masts }), miscLines(ctx, (n) => isTower(n) || isWindmill(n))]);
  const x = extraLines(t, '');
  const property = addLines('मनोरा असलेल्या मालमत्ता (नमुना ८ व ९)', [...C.HEADS.map((h) => headLine(t, '', h.key, h.label)), x.penalty, x.fee], [x.discount]);
  const lines = [
    ...misc.filter((l) => isWindmill(l.name)).map((l) => ({ ...l, name: `पवनचक्की — ${l.name}` })),
    ...(property.old || property.current || property.before || property.now ? [{ ...property, name: `मोबाईल टॉवर — ${property.name}` }] : []),
    ...misc.filter((l) => !isWindmill(l.name)).map((l) => ({ ...l, name: `मोबाईल टॉवर — ${l.name}` })),
  ];
  const r = recovery('कराचा प्रकार', lines, 'पवनचक्की व मोबाईल टॉवर कराची मागणी व वसुली', 'या वर्षाची पवनचक्की किंवा मोबाईल टॉवरची मागणी नाही');
  return {
    figures: r.figures,
    tables: [r.table],
    notes: [
      'मोबाईल टॉवर नमुना ८ मध्ये मिळकत प्रकार "मनोरा" म्हणून, किंवा नमुना ११ मध्ये "मोबाईल टॉवर" / "पवनचक्की" नावाच्या मागणी स्वरूपात नोंदवा.',
      ...(property.old || property.current ? ['मनोरा असलेल्या मालमत्तेचा कर प्रपत्र १ मध्येही मोजलेला आहे.'] : []),
    ],
  };
}

/* ------------------------------------------------------------------ */
/* vouchers of one expense type (प्रपत्र ३, १६, १७, १८)                     */
/* ------------------------------------------------------------------ */
const vouchersOf = (ctx, type) =>
  db('n12_vouchers as v').join('m_fund_names as fd', 'fd.id', 'v.fund_id').leftJoin('m_up_lekhashirsh as a', 'a.id', 'v.account_id')
    .where({ 'v.grampanchayat_id': ctx.gpId, 'v.expense_type': type }).whereNull('v.cancelled_at').whereNotNull('v.issued_date')
    .where('v.issued_date', '>=', ctx.start).where('v.issued_date', '<=', ctx.to).orderBy('v.issued_date').orderBy('v.voucher_no')
    .select('v.voucher_no', 'v.issued_date', 'v.payee_name', 'v.purpose', 'v.resolution_no', 'v.paid_amount', 'fd.name as fund', 'a.name as account');
const voucherTable = (title, rows, empty) => ({
  title,
  heads: [['दिनांक', 'date'], ['व्हा. क्र.'], ['कोणास अदा केले'], ['कोणत्या कारणासाठी'], ['निधी'], ['लेखाशीर्ष'], ['ठराव'], ['रक्कम', 'rs']],
  rows: rows.map((v) => [d10(v.issued_date), v.voucher_no, v.payee_name, v.purpose, v.fund, v.account, v.resolution_no, R(P(v.paid_amount))]),
  total: ['एकूण', '', '', '', '', '', '', R(sum(rows, (v) => P(v.paid_amount)))],
  empty,
});
/** Approved खर्च estimate of the year (नमुना १); drafts and rejected lines are not counted. */
const approvedBudget = async (ctx) =>
  P((await live('n1_budget_lines', ctx.gpId).where({ financial_year_id: ctx.fy.id, kind: 'kharch', status: 'approved' }).sum({ s: 'approved_estimate' }).first()).s);

const reserveReport = (type, reserveKey) => async (ctx) => {
  const reserve = C.BUDGET_RESERVES.find((x) => x.key === reserveKey);
  const typeLabel = C.labelOf(C.EXPENSE_TYPES, type);
  const [base, rows] = await Promise.all([approvedBudget(ctx), vouchersOf(ctx, type)]);
  const required = Math.round((base * reserve.pct) / 100);
  let done = 0;
  const months = ctx.months.map((m) => {
    const mine = rows.filter((v) => d10(v.issued_date).slice(0, 7) === m);
    const p = sum(mine, (v) => P(v.paid_amount));
    done += p;
    return [monthLabel(m), mine.length, R(p), R(done), base ? R(required - done) : null, pct(done, required)];
  });
  return {
    figures: [['मंजूर खर्च अंदाज (नमुना १)', R(base), 'rs'], [`खर्च करावयाची रक्कम (${reserve.pct}%)`, R(required), 'rs'], ['आतापर्यंतचा खर्च', R(done), 'rs'], ['खर्च करावयाची शिल्लक', base ? R(required - done) : null, 'rs']],
    tables: [
      { title: 'महिनानिहाय खर्च', heads: [['महिना'], ['प्रमाणके', 'n'], ['या महिन्यातील खर्च', 'rs'], ['एकूण खर्च', 'rs'], ['शिल्लक', 'rs'], ['पूर्तता %', 'pct']], rows: months },
      voucherTable('खर्चाचा तपशील', rows, `नमुना १२ मध्ये खर्च प्रकार "${typeLabel}" निवडून प्रमाणक दिल्यावर ते येथे दिसेल`),
    ],
    notes: base ? [] : ['या वर्षाचा नमुना १ मंजूर केलेला नाही, म्हणून खर्च करावयाची रक्कम काढता येत नाही.'],
  };
};

async function dvdfContribution(ctx) {
  const reserve = C.BUDGET_RESERVES.find((x) => x.key === 'dvdf');
  const [d, base, rows] = await Promise.all([live('pr_dvdf_demands', ctx.gpId).where({ financial_year_id: ctx.fy.id, is_active: 1 }).first(), approvedBudget(ctx), vouchersOf(ctx, 'jgvv')]);
  const paid = (f) => sum(rows.filter(f), (v) => P(v.paid_amount));
  const line = { name: 'जिल्हा ग्राम विकास निधी अंशदान', old: P(d?.arrears), current: P(d?.current_amount), before: paid((v) => d10(v.issued_date) < ctx.from), now: paid((v) => d10(v.issued_date) >= ctx.from) };
  const r = recovery('तपशील', [line], 'अंशदान मागणी व भरणा');
  r.table.heads = r.table.heads.map(([h, u]) => [h.replace('वसुली', 'भरणा'), u]);
  delete r.table.total;
  return {
    figures: [['एकूण मागणी', R(line.old + line.current), 'rs'], ['या महिन्यातील भरणा', R(line.now), 'rs'], ['एकूण भरणा', R(line.before + line.now), 'rs'], ['शिल्लक', R(line.old + line.current - line.before - line.now), 'rs']],
    tables: [r.table, voucherTable('भरणा तपशील', rows, 'नमुना १२ मध्ये खर्च प्रकार "जिल्हा ग्राम विकास वर्गणी रजिस्टर" निवडून प्रमाणक दिल्यावर ते येथे दिसेल')],
    notes: [
      ...(d ? [] : ['या वर्षाची अंशदान मागणी अजून नोंदवलेली नाही.']),
      ...(base ? [`नमुना १ मधील मंजूर खर्च अंदाजाच्या ${reserve.pct}% रक्कम: ₹${R(Math.round((base * reserve.pct) / 100)).toLocaleString('en-IN', { minimumFractionDigits: 2 })} (फक्त माहितीसाठी).`] : []),
    ],
  };
}

/* ------------------------------------------------------------------ */
/* loans, audit, inspection (प्रपत्र ४, ७, ९)                             */
/* ------------------------------------------------------------------ */
async function dvdfLoans(ctx) {
  const loans = await live('n17_loans', ctx.gpId).where({ source: 'zilla_parishad', is_active: 1 }).where('received_date', '<=', ctx.to).orderBy('received_date');
  const paid = loans.length ? await db('n17_repayments').whereIn('loan_id', loans.map((l) => l.id)).whereNull('deleted_at').where('paid_date', '<=', ctx.to) : [];
  const rows = loans.map((l) => {
    const mine = paid.filter((p) => p.loan_id === l.id);
    const past = mine.filter((p) => d10(p.paid_date) < ctx.start);
    const before = mine.filter((p) => d10(p.paid_date) >= ctx.start && d10(p.paid_date) < ctx.from);
    const now = mine.filter((p) => d10(p.paid_date) >= ctx.from);
    const principal = (list) => sum(list, (p) => P(p.principal));
    const interest = (list) => sum(list, (p) => P(p.interest));
    const opening = d10(l.received_date) < ctx.start ? P(l.amount) - principal(past) : 0;
    const received = d10(l.received_date) < ctx.start ? 0 : P(l.amount);
    return { l, opening, received, before: principal(before) + interest(before), nowP: principal(now), nowI: interest(now), balance: opening + received - principal([...before, ...now]), any: mine.length > past.length };
  }).filter((r) => r.opening || r.received || r.any);
  const t = (k) => R(sum(rows, (r) => r[k]));
  return {
    figures: [['वर्षारंभीची कर्ज बाकी', t('opening'), 'rs'], ['या वर्षात मिळालेले कर्ज', t('received'), 'rs'], ['या महिन्यातील परतफेड', R(sum(rows, (r) => r.nowP + r.nowI)), 'rs'], ['शिल्लक मुद्दल', t('balance'), 'rs']],
    tables: [{
      title: 'कर्ज व परतफेड',
      heads: [['कर्जाचा उद्देश'], ['मंजुरी क्र.'], ['कर्ज मिळाले', 'date'], ['कर्ज रक्कम', 'rs'], ['हप्ते', 'n'], ['प्रति हप्ता (मुद्दल + व्याज)', 'rs'], ['वर्षारंभीची बाकी', 'rs'], ['परतफेड — मागील महिन्याअखेर', 'rs'], ['या महिन्यात — मुद्दल', 'rs'], ['या महिन्यात — व्याज', 'rs'], ['शिल्लक मुद्दल', 'rs']],
      rows: rows.map((r) => [r.l.purpose, r.l.sanction_no, d10(r.l.received_date), R(P(r.l.amount)), r.l.installments, R(P(r.l.installment_principal) + P(r.l.installment_interest)), R(r.opening), R(r.before), R(r.nowP), R(r.nowI), R(r.balance)]),
      total: ['एकूण', '', null, R(sum(rows, (r) => P(r.l.amount))), null, null, t('opening'), t('before'), t('nowP'), t('nowI'), t('balance')],
      empty: 'नमुना १७ मध्ये "जिल्हा परिषद" स्रोताचे कर्ज नोंदवलेले नाही',
    }],
    notes: ['नमुना १७ मध्ये कर्जाचा स्रोत "जिल्हा परिषद" असलेली कर्जे येथे येतात. मागील महिन्याअखेरची परतफेड मुद्दल व व्याज मिळून आहे.'],
  };
}

async function auditReport(ctx) {
  const audits = await db('n27_audits as a').join('financial_years as f', 'f.id', 'a.financial_year_id').where({ 'a.grampanchayat_id': ctx.gpId, 'a.is_active': 1 }).whereNull('a.deleted_at').where('a.report_date', '<=', ctx.to).orderBy('f.start_date').select('a.*', 'f.label as fy_label');
  const monthly = audits.length ? await live('n27_monthly', ctx.gpId).where('is_active', 1).whereIn('audit_id', audits.map((a) => a.id)).where('month', '<=', ctx.month) : [];
  const rows = audits.map((a) => {
    const of = (k, now) => sum(monthly.filter((m) => m.audit_id === a.id && (m.month === ctx.month) === now), (m) => (k === 'recovered_amount' ? P(m[k]) : Number(m[k])));
    const [cb, cn, rb, rn] = [of('complied_count', false), of('complied_count', true), of('recovered_amount', false), of('recovered_amount', true)];
    const points = Number(a.total_objections);
    return { name: a.fy_label, no: a.report_no, points, cb, cn, left: points - cb - cn, due: P(a.recoverable_amount), rb, rn, bal: P(a.recoverable_amount) - rb - rn };
  });
  const t = (k) => sum(rows, (r) => r[k]);
  const cells = (r) => [r.points, r.cb, r.cn, r.cb + r.cn, r.left, pct(r.cb + r.cn, r.points), R(r.due), R(r.rb + r.rn), R(r.bal)];
  const all = Object.fromEntries(['points', 'cb', 'cn', 'left', 'due', 'rb', 'rn', 'bal'].map((k) => [k, t(k)]));
  return {
    figures: [['एकूण शक', all.points, 'n'], ['या महिन्यातील पूर्तता', all.cn, 'n'], ['एकूण पूर्तता', all.cb + all.cn, 'n'], ['शिल्लक शक', all.left, 'n']],
    tables: [{
      title: 'लेखापरीक्षण वर्षनिहाय शक पूर्तता',
      heads: [['लेखापरीक्षण वर्ष'], ['अहवाल क्र.'], ['एकूण शक', 'n'], ['पूर्तता — मागील महिन्याअखेर', 'n'], ['पूर्तता — या महिन्यात', 'n'], ['एकूण पूर्तता', 'n'], ['शिल्लक', 'n'], ['पूर्तता %', 'pct'], ['वसूलपात्र रक्कम', 'rs'], ['वसूल रक्कम', 'rs'], ['वसुली शिल्लक', 'rs']],
      rows: rows.map((r) => [r.name, r.no, ...cells(r)]),
      total: ['एकूण', '', ...cells(all)],
      empty: 'नमुना २७ मध्ये लेखापरीक्षण अहवाल नोंदवलेला नाही',
    }],
  };
}

async function inspectionReport(ctx) {
  const list = (await live('pr_inspections', ctx.gpId).where('is_active', 1).where('inspection_date', '<=', ctx.to).orderBy('inspection_date')).map((r) => ({
    ...r, date: d10(r.inspection_date), points: Number(r.points), done: r.complied_date && d10(r.complied_date) <= ctx.to ? Number(r.complied) : 0,
  }));
  const year = list.filter((r) => r.date >= ctx.start);
  const older = list.filter((r) => r.date < ctx.start);
  const rows = [...older.filter((r) => r.points > r.done), ...year];
  return {
    figures: [['या महिन्यातील तपासण्या', year.filter((r) => r.date >= ctx.from).length, 'n'], ['वर्षातील तपासण्या', year.length, 'n'], ['पूर्तता केलेले मुद्दे', sum(rows, (r) => r.done), 'n'], ['शिल्लक मुद्दे', sum(rows, (r) => r.points - r.done), 'n']],
    tables: [{
      title: 'दफ्तर तपासणी तपशील',
      heads: [['तपासणी दिनांक', 'date'], ['अधिकाऱ्यांचे पद'], ['अधिकाऱ्यांचे नाव'], ['मुद्दे', 'n'], ['पूर्तता', 'n'], ['शिल्लक', 'n'], ['पूर्तता दिनांक', 'date'], ['शेरा']],
      rows: rows.map((r) => [r.date, label('INSPECTORS', r.officer_post), r.officer_name, r.points, r.done, r.points - r.done, r.done ? d10(r.complied_date) : null, r.remarks]),
      total: ['एकूण', '', '', sum(rows, (r) => r.points), sum(rows, (r) => r.done), sum(rows, (r) => r.points - r.done), null, ''],
      empty: 'या वर्षात तपासणीची नोंद नाही',
    }],
    notes: older.some((r) => r.points > r.done) ? ['मागील वर्षांच्या अपूर्ण तपासण्याही यादीत आहेत.'] : [],
  };
}

/* ------------------------------------------------------------------ */
/* water quality (प्रपत्र १०, ११, १२)                                     */
/* ------------------------------------------------------------------ */
/** Month-wise counts of samples by the month they were taken; a result counts once its report date has come. */
function samplesByMonth(ctx, rows, good, bad, goodLabel, badLabel) {
  const seen = rows.map((r) => ({ ...r, date: d10(r.sample_date), now: r.report_date && d10(r.report_date) <= ctx.to ? r.result : 'pending' }));
  const cells = (list) => {
    const n = (v) => list.filter((r) => r.now === v).length;
    return [list.length, n(good) + n(bad), n(good), n(bad), n('pending'), pct(n(bad), n(good) + n(bad))];
  };
  const month = cells(seen.filter((r) => r.date >= ctx.from));
  const all = cells(seen);
  return {
    seen,
    figures: [['या महिन्यातील नमुने', month[0], 'n'], ['वर्षातील नमुने', all[0], 'n'], [`${badLabel} नमुने`, all[3], 'n'], ['अहवाल बाकी', all[4], 'n']],
    table: {
      title: 'महिनानिहाय नमुने',
      heads: [['महिना'], ['घेतलेले नमुने', 'n'], ['तपासलेले', 'n'], [goodLabel, 'n'], [badLabel, 'n'], ['अहवाल बाकी', 'n'], [`${badLabel} %`, 'pct']],
      rows: ctx.months.map((m) => [monthLabel(m), ...cells(seen.filter((r) => r.date.slice(0, 7) === m))]),
      total: ['एकूण', ...all],
    },
  };
}
const yearSamples = (table, ctx) => live(table, ctx.gpId).where('is_active', 1).where('sample_date', '>=', ctx.start).where('sample_date', '<=', ctx.to).orderBy('sample_date').orderBy('id');

async function tclSamples(ctx) {
  const s = samplesByMonth(ctx, await yearSamples('pr_tcl_samples', ctx), 'good', 'poor', 'योग्य', 'अयोग्य');
  return {
    figures: s.figures,
    tables: [s.table, {
      title: 'नमुन्यांचा तपशील',
      heads: [['नमुना दिनांक', 'date'], ['नमुना क्र.'], ['कोठून घेतला'], ['प्रयोगशाळा'], ['अहवाल दिनांक', 'date'], ['क्लोरीन %', 'qty'], ['निष्कर्ष'], ['कार्यवाही']],
      rows: s.seen.map((r) => [r.date, r.sample_no, r.place, r.lab_name, r.now === 'pending' ? null : d10(r.report_date), r.now === 'pending' || r.chlorine_pct === null ? null : Number(r.chlorine_pct), label('TCL_RESULT', r.now), r.action_taken]),
      empty: 'या वर्षात टी.सी.एल. नमुन्याची नोंद नाही',
    }],
  };
}

async function waterSamples(ctx) {
  const s = samplesByMonth(ctx, await yearSamples('pr_water_samples', ctx), 'potable', 'contaminated', 'पिण्यास योग्य', 'दूषित');
  const acted = (r) => (r.action_date && d10(r.action_date) <= ctx.to ? r.action_taken : null);
  const open = s.seen.filter((r) => r.now === 'contaminated' && !acted(r)).length;
  return {
    figures: s.figures,
    tables: [s.table, {
      title: 'नमुन्यांचा तपशील',
      heads: [['नमुना दिनांक', 'date'], ['नमुना क्र.'], ['स्रोत'], ['स्रोत / ठिकाण'], ['प्रयोगशाळा'], ['अहवाल दिनांक', 'date'], ['निष्कर्ष'], ['कार्यवाही'], ['कार्यवाही दिनांक', 'date']],
      rows: s.seen.map((r) => [r.date, r.sample_no, label('WATER_SOURCES', r.source_type), r.source_name, r.lab_name, r.now === 'pending' ? null : d10(r.report_date), label('WATER_RESULT', r.now), acted(r), acted(r) ? d10(r.action_date) : null]),
      empty: 'या वर्षात पाणी नमुन्याची नोंद नाही',
    }],
    notes: open ? [`${open} दूषित नमुन्यावर केलेली कार्यवाही नोंदवलेली नाही.`] : [],
  };
}

async function tclStock(ctx) {
  const all = (await live('pr_tcl_stock', ctx.gpId).where('is_active', 1).where('entry_date', '<=', ctx.to).orderBy('entry_date').orderBy('id')).map((r) => ({ ...r, date: d10(r.entry_date), q: P(r.quantity), a: P(r.amount) }));
  const qty = (list, ...kinds) => sum(list.filter((r) => kinds.includes(r.kind)), (r) => r.q);
  const cost = (list, kind) => sum(list.filter((r) => r.kind === kind), (r) => r.a);
  const year = all.filter((r) => r.date >= ctx.start);
  const past = all.filter((r) => r.date < ctx.start);
  const start = qty(past, 'opening', 'purchase') - qty(past, 'used');
  let bal = start;
  const rows = ctx.months.map((m) => {
    const mine = year.filter((r) => r.date.slice(0, 7) === m);
    const open = bal;
    bal += qty(mine, 'opening', 'purchase') - qty(mine, 'used');
    return [monthLabel(m), R(open), R(qty(mine, 'opening', 'purchase')), R(qty(mine, 'used')), R(bal), R(cost(mine, 'purchase'))];
  });
  const provision = cost(year, 'provision');
  const spent = cost(year, 'purchase');
  return {
    figures: [['वर्षाची तरतूद', R(provision), 'rs'], ['खरेदीवरील खर्च', R(spent), 'rs'], ['तरतूद शिल्लक', provision ? R(provision - spent) : null, 'rs'], ['पावडर शिल्लक (किलो)', R(bal), 'qty']],
    tables: [
      { title: 'महिनानिहाय साठा (किलो)', heads: [['महिना'], ['आरंभीचा साठा', 'qty'], ['खरेदी / जमा', 'qty'], ['वापर', 'qty'], ['अखेरचा साठा', 'qty'], ['खरेदी खर्च', 'rs']], rows, total: ['एकूण', R(start), R(qty(year, 'opening', 'purchase')), R(qty(year, 'used')), R(bal), R(spent)] },
      {
        title: 'नोंदींचा तपशील',
        heads: [['दिनांक', 'date'], ['प्रकार'], ['परिमाण (किलो)', 'qty'], ['रक्कम', 'rs'], ['पुरवठादार'], ['बिल / प्रमाणक क्र.'], ['शेरा']],
        rows: year.map((r) => [r.date, label('TCL_KINDS', r.kind), r.q ? R(r.q) : null, r.a ? R(r.a) : null, r.supplier, r.bill_no, r.remarks]),
        empty: 'या वर्षात टी.सी.एल. पावडरची नोंद नाही',
      },
    ],
  };
}

/* ------------------------------------------------------------------ */
/* sabha, staff, members, finance commission (प्रपत्र १९, २१, २२, १५ वा वि. आ.) */
/* ------------------------------------------------------------------ */
const SABHA_STATUS = { scheduled: 'नियोजित', completed: 'पूर्ण', cancelled: 'रद्द' };
async function sabhaReport(ctx) {
  const list = await db('sabhas').where({ grampanchayat_id: ctx.gpId, type: 'gram_sabha' }).where('sabha_date', '>=', ctx.start).where('sabha_date', '<=', ctx.to).orderBy('sabha_date');
  const res = list.length ? await db('sabha_resolutions').whereIn('sabha_id', list.map((s) => s.id)).select('sabha_id', 'status') : [];
  const held = list.filter((s) => s.status === 'completed');
  const present = held.filter((s) => s.present_count !== null);
  const n = (id, status) => res.filter((r) => r.sabha_id === id && (!status || r.status === status)).length;
  return {
    figures: [['या महिन्यात झालेल्या ग्रामसभा', held.filter((s) => d10(s.sabha_date) >= ctx.from).length, 'n'], ['वर्षात झालेल्या ग्रामसभा', held.length, 'n'], ['सरासरी उपस्थिती', present.length ? Math.round(sum(present, (s) => Number(s.present_count)) / present.length) : null, 'n'], ['मंजूर ठराव', sum(held, (s) => n(s.id, 'approved')), 'n']],
    tables: [{
      title: 'ग्रामसभा तपशील',
      heads: [['दिनांक', 'date'], ['ग्रामसभा'], ['ठिकाण'], ['स्थिती'], ['उपस्थिती', 'n'], ['ठराव', 'n'], ['मंजूर ठराव', 'n'], ['इतिवृत्त']],
      rows: list.map((s) => [d10(s.sabha_date), s.title, s.venue, SABHA_STATUS[s.status] || s.status, s.present_count, n(s.id), n(s.id, 'approved'), s.minutes ? 'लिहिले' : 'बाकी']),
      empty: 'या वर्षात ग्रामसभेची नोंद नाही',
    }],
  };
}

const APPOINTMENT = { full: 'पूर्णकालीक', part: 'अंशकालीक' };
async function staffReport(ctx) {
  const [posts, staff, salaries] = await Promise.all([
    live('n13_sanctioned_posts', ctx.gpId).where('is_active', 1).orderBy('sr_no'),
    live('n13_appointments', ctx.gpId).where('is_active', 1).where('appointment_date', '<=', ctx.to).orderBy('sr_no'),
    db('n21_salaries as s').join('n13_employees as e', 'e.id', 's.employee_id').where({ 's.grampanchayat_id': ctx.gpId, 's.month': ctx.month }).whereNull('s.cancelled_at').orderBy('s.voucher_no').select('s.voucher_no', 's.pay_date', 's.gross', 's.deductions', 's.net', 'e.name'),
  ]);
  const same = (a, b) => String(a).trim() === String(b).trim();
  const names = [...new Set([...posts.map((p) => String(p.post_name).trim()), ...staff.map((a) => String(a.post_name).trim())])];
  const rows = names.map((name) => {
    const mine = posts.filter((p) => same(p.post_name, name));
    const sanctioned = sum(mine, (p) => Number(p.sanctioned_posts));
    const filled = staff.filter((a) => same(a.post_name, name)).length;
    return [name, mine[0]?.pay_scale ?? null, sanctioned, filled, Math.max(0, sanctioned - filled)];
  });
  const t = (i) => sum(rows, (r) => r[i]);
  const money = (k) => R(sum(salaries, (s) => P(s[k])));
  return {
    figures: [['मंजूर पदे', t(2), 'n'], ['भरलेली पदे', t(3), 'n'], ['रिक्त पदे', t(4), 'n'], ['या महिन्याचे वेतन (निव्वळ)', money('net'), 'rs']],
    tables: [
      { title: 'पदनिहाय माहिती', heads: [['पदनाम'], ['वेतनश्रेणी'], ['मंजूर पदे', 'n'], ['भरलेली पदे', 'n'], ['रिक्त पदे', 'n']], rows, total: ['एकूण', '', t(2), t(3), t(4)], empty: 'नमुना १३ मध्ये पदांची नोंद नाही' },
      { title: 'कर्मचारी यादी', heads: [['कर्मचाऱ्याचे नाव'], ['पदनाम'], ['नेमणूक प्रकार'], ['नेमणूक दिनांक', 'date'], ['वेतन', 'rs']], rows: staff.map((a) => [a.employee_name, a.post_name, APPOINTMENT[a.appointment_type], d10(a.appointment_date), R(P(a.pay))]), empty: 'नमुना १३ मध्ये कर्मचारी वर्गाची श्रेणी नोंदवलेली नाही' },
      { title: 'या महिन्याचे वेतन', heads: [['व्हा. क्र.'], ['कर्मचाऱ्याचे नाव'], ['दिनांक', 'date'], ['एकूण वेतन', 'rs'], ['कपात', 'rs'], ['निव्वळ वेतन', 'rs']], rows: salaries.map((s) => [s.voucher_no, s.name, d10(s.pay_date), R(P(s.gross)), R(P(s.deductions)), R(P(s.net))]), total: ['एकूण', '', null, money('gross'), money('deductions'), money('net')], empty: 'या महिन्याचे वेतन नमुना २१ मध्ये नोंदवलेले नाही' },
    ],
  };
}

async function vacancyReport(ctx) {
  const [members, list] = await Promise.all([
    live('gp_members', ctx.gpId).where('is_active', 1).where('from_date', '<=', ctx.to).where((q) => q.whereNull('to_date').orWhere('to_date', '>=', ctx.to)).select('designation'),
    db('gp_vacancies as v').leftJoin('gp_wards as w', 'w.id', 'v.ward_id').where({ 'v.grampanchayat_id': ctx.gpId, 'v.is_active': 1 }).whereNull('v.deleted_at').where('v.vacant_date', '<=', ctx.to).orderBy('v.vacant_date').select('v.*', 'w.ward_no', 'w.name as ward_name'),
  ]);
  const told = (v) => (v.reported_date && d10(v.reported_date) <= ctx.to ? d10(v.reported_date) : null);
  return {
    figures: [['कार्यरत सदस्य (सरपंच व उपसरपंचासह)', members.length, 'n'], ['रिक्त पदे', list.length, 'n'], ['या महिन्यात रिक्त झालेली', list.filter((v) => d10(v.vacant_date) >= ctx.from).length, 'n'], ['कळवणे बाकी', list.filter((v) => !told(v)).length, 'n']],
    tables: [{
      title: 'रिक्त पदांचा तपशील',
      heads: [['सदस्याचे नाव'], ['वॉर्ड'], ['संवर्ग'], ['रिक्त दिनांक', 'date'], ['कारण'], ['जिल्हाधिकारी यांना कळवले', 'date'], ['शेरा']],
      rows: list.map((v) => [v.member_name, v.ward_no ? `${v.ward_no} · ${v.ward_name}` : null, label('RESERVATIONS', v.category), d10(v.vacant_date), v.reason, told(v), v.remarks]),
      empty: 'रिक्त पदाची नोंद नाही',
    }],
    notes: ['पद भरल्यावर "रिक्त पदे" मधील नोंद निष्क्रिय करा, म्हणजे ती या अहवालात येणार नाही.'],
  };
}

async function financeCommission(ctx) {
  const all = (await db('pr_fc15_entries as x').leftJoin('n20_works as k', 'k.id', 'x.work_id').where({ 'x.grampanchayat_id': ctx.gpId, 'x.is_active': 1 }).whereNull('x.deleted_at').where('x.entry_date', '<=', ctx.to).orderBy('x.entry_date').orderBy('x.id').select('x.*', 'k.name as work')).map((r) => ({ ...r, date: d10(r.entry_date), p: P(r.amount) }));
  const of = (list, ...kinds) => sum(list.filter((r) => kinds.includes(r.kind)), (r) => r.p);
  const IN = ['opening', 'received', 'interest'];
  const line = (part) => {
    const mine = all.filter((r) => !part || r.part === part);
    const past = mine.filter((r) => r.date < ctx.start);
    const year = mine.filter((r) => r.date >= ctx.start);
    const opening = of(past, ...IN) - of(past, 'spent') + of(year, 'opening');
    const before = of(year.filter((r) => r.date < ctx.from), 'spent');
    const now = of(year.filter((r) => r.date >= ctx.from), 'spent');
    const received = of(year, 'received');
    const interest = of(year, 'interest');
    const available = opening + received + interest;
    return [R(opening), R(received), R(interest), R(available), R(before), R(now), R(before + now), R(available - before - now), pct(before + now, available)];
  };
  const total = line();
  const year = all.filter((r) => r.date >= ctx.start);
  return {
    figures: [['उपलब्ध निधी', total[3], 'rs'], ['या महिन्यातील खर्च', total[5], 'rs'], ['एकूण खर्च', total[6], 'rs'], ['शिल्लक निधी', total[7], 'rs']],
    tables: [
      {
        title: 'निधी व खर्च',
        heads: [['निधीचा प्रकार'], ['आरंभीची शिल्लक', 'rs'], ['प्राप्त निधी', 'rs'], ['व्याज', 'rs'], ['एकूण उपलब्ध', 'rs'], ['खर्च — मागील महिन्याअखेर', 'rs'], ['खर्च — या महिन्यात', 'rs'], ['एकूण खर्च', 'rs'], ['शिल्लक', 'rs'], ['खर्च %', 'pct']],
        rows: LISTS.FC15_PARTS.map((x) => [x.label, ...line(x.value)]),
        total: ['एकूण', ...total],
      },
      {
        title: 'नोंदींचा तपशील',
        heads: [['दिनांक', 'date'], ['प्रकार'], ['निधी'], ['काम / तपशील'], ['पावती / प्रमाणक क्र.'], ['जमा', 'rs'], ['खर्च', 'rs']],
        rows: year.map((r) => [r.date, label('FC15_KINDS', r.kind), label('FC15_PARTS', r.part), [r.work, r.purpose].filter(Boolean).join(' — ') || null, r.ref_no, r.kind === 'spent' ? null : R(r.p), r.kind === 'spent' ? R(r.p) : null]),
        total: ['एकूण', '', '', '', '', R(of(year, ...IN)), R(of(year, 'spent'))],
        empty: 'या वर्षात नोंद नाही',
      },
    ],
  };
}

const REPORTS = {
  pr1: taxReport,
  pr2: waterReport,
  pr3: dvdfContribution,
  pr4: dvdfLoans,
  pr7: auditReport,
  pr9: inspectionReport,
  pr10: tclSamples,
  pr11: waterSamples,
  pr12: tclStock,
  pr13: towerReport,
  pr15: otherIncome,
  pr16: reserveReport('magaswargiy_15', 'backward'),
  pr17: reserveReport('mahila_10', 'women'),
  pr18: reserveReport('divyang_5', 'apang'),
  pr19: sabhaReport,
  pr21: staffReport,
  pr22: vacancyReport,
  'vitta-aayog-15': financeCommission,
};

router.get(
  '/:slug',
  allow(C.PERM.progress, 'list'),
  validate({
    params: z.object({ slug: z.enum(Object.keys(REPORTS), { message: 'अहवाल सापडला नाही' }) }).loose(),
    query: z.object({
      financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'),
      month: z.string({ message: 'महिना निवडा' }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'महिना निवडा'),
    }),
  }),
  async (req, res) => {
    const { financialYearId, month } = req.valid.query;
    const fy = await db('financial_years').where('id', financialYearId).first('id', 'label', 'start_date', 'end_date');
    if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
    const [start, end] = [d10(fy.start_date), d10(fy.end_date)];
    if (month < start.slice(0, 7) || month > end.slice(0, 7)) throw ApiError.validation([{ field: 'month', message: `महिना आर्थिक वर्ष ${fy.label} मधील निवडा` }]);
    const months = [];
    for (let m = start.slice(0, 7); m <= month; m = nextMonth(m)) months.push(m);
    const ctx = { gpId: req.gp.id, fy, start, month, months, from: `${month}-01`, to: monthEnd(month) };
    ok(res, { gp: req.gp, financialYear: fy.label, month, monthLabel: monthLabel(month), upTo: ctx.to, figures: [], tables: [], notes: [], ...(await REPORTS[req.valid.params.slug](ctx)) });
  },
);

module.exports = router;
