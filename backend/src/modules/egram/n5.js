const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const C = require('./constants');
const { likeOp } = require('../../db/dialect');

/**
 * नमुना ५ / ५ क — रोकड वही (cash book) and ताळमेळ पत्रक (bank reconciliation), computed from the
 * registers already kept here:
 *   opening   न७ वर्षाच्या सुरुवातीची शिल्लक (हात / बँक, per fund)
 *   receipts  न७ सामान्य पावती (fund) · न११ किरकोळ (fund) · न१० घरपट्टी (no fund → ग्रामनिधी)
 *   payments  न१२ issued vouchers (fund)
 *   movements न७ बँक भरणा (cash ↔ bank) · खाते ट्रान्सफर (bank → bank)
 *   cheques   न७ आलेल्या चेकची स्थिती (cleared / pending), for the reconciliation
 * Cash = रोख receipts and payments; bank = everything paid by cheque / NEFT / RTGS / card.
 * Nothing here is stored — every figure is recalculated from the registers on each request.
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n5;
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'दिनांक YYYY-MM-DD');
const ID = z.coerce.number().int().positive();

/** Property-tax (न१०) and fund-less न११ receipts belong to the gram fund (ग्रामनिधी). */
async function gramFundId() {
  const f = (await db('m_fund_names').whereNull('deleted_at').where('name', likeOp(db), '%ग्रामनिधी%').orderBy('id').first('id')) || (await db('m_fund_names').whereNull('deleted_at').orderBy('id').first('id'));
  return f?.id ?? null;
}

async function fyOf(fyId) {
  const fy = await db('financial_years').where('id', fyId).first('id', 'label', 'start_date', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  return fy;
}
/* Calendar helpers on 'YYYY-MM-DD' strings, done in UTC so the server's time zone never shifts a day. */
const ymd = (d) => d.toISOString().slice(0, 10);
const addDays = (date, n) => { const [y, m, d] = date.split('-').map(Number); return ymd(new Date(Date.UTC(y, m - 1, d + n))); };
const monthEnd = (month) => { const [y, m] = month.split('-').map(Number); return ymd(new Date(Date.UTC(y, m, 0))); };
const nextMonth = (month) => { const [y, m] = month.split('-').map(Number); return ymd(new Date(Date.UTC(y, m, 1))).slice(0, 7); };
const monthLabel = (month) => { const [y, m] = month.split('-').map(Number); return `${C.MONTHS_MR[m - 1]} ${y}`; };
/** Today in India (the panchayat's calendar), whatever the server clock's zone. */
const todayIst = () => ymd(new Date(Date.now() + 330 * 60 * 1000));
const channel = (mode) => (mode === 'cash' ? 'cash' : 'bank');

/**
 * Every cash/bank movement of a fund between two dates (inclusive), oldest first.
 * Each: { date, kind, label, channel, inAmt, outAmt, ref, party, detail, chequeNo, bank }
 */
async function movements(gpId, fundId, from, to, gramFund) {
  const inRange = (col) => (qb) => qb.where(col, '>=', from).where(col, '<=', to);
  const [n7, n11, n10, vouchers, entries, transfers, wages, salaries] = await Promise.all([
    db('n7_receipts as r').leftJoin('gp_banks as b', 'b.id', 'r.bank_id').leftJoin('m_up_lekhashirsh as a', 'a.id', 'r.account_id').join('gp_receipt_books as bk', 'bk.id', 'r.book_id')
      .where({ 'r.grampanchayat_id': gpId, 'r.fund_id': fundId }).whereNull('r.cancelled_at').modify(inRange('r.receipt_date'))
      .select('r.receipt_date as date', 'r.receipt_no', 'bk.book_no', 'r.payer_name', 'r.amount', 'r.payment_mode', 'r.cheque_no', 'r.cheque_date', 'b.bank_name', 'a.name as account'),
    db('n11_receipts as r').join('n11_demands as d', 'd.id', 'r.demand_id').join('n11_demandants as m', 'm.id', 'd.demandant_id').join('gp_persons as p', 'p.id', 'm.person_id').join('n11_types as t', 't.id', 'm.type_id').join('gp_receipt_books as bk', 'bk.id', 'r.book_id').leftJoin('gp_banks as b', 'b.id', 'r.bank_id')
      .where('r.grampanchayat_id', gpId).whereNull('r.cancelled_at').modify(inRange('r.receipt_date'))
      .modify((qb) => (fundId === gramFund ? qb.where((w) => w.where('r.fund_id', fundId).orWhereNull('r.fund_id')) : qb.where('r.fund_id', fundId)))
      .select('r.receipt_date as date', 'r.receipt_no', 'bk.book_no', 'p.name as payer_name', 't.name as type_name', 'r.amount', 'r.payment_mode', 'r.cheque_no', 'r.cheque_date', 'b.bank_name'),
    fundId === gramFund
      ? db('n10_receipts as r').join('properties as x', 'x.id', 'r.property_id').join('gp_receipt_books as bk', 'bk.id', 'r.book_id').leftJoin('gp_banks as b', 'b.id', 'r.bank_id')
          .where('r.grampanchayat_id', gpId).whereNull('r.cancelled_at').modify(inRange('r.receipt_date'))
          .select('r.receipt_date as date', 'r.receipt_no', 'bk.book_no', 'r.payer_name', 'x.property_no', 'r.amount', 'r.payment_mode', 'r.cheque_no', 'r.cheque_date', 'b.bank_name')
      : [],
    db('n12_vouchers as v').leftJoin('gp_banks as b', 'b.id', 'v.bank_id').leftJoin('m_up_lekhashirsh as a', 'a.id', 'v.account_id')
      .where({ 'v.grampanchayat_id': gpId, 'v.fund_id': fundId }).whereNull('v.cancelled_at').whereNotNull('v.issued_date').modify(inRange('v.issued_date'))
      .select('v.issued_date as date', 'v.voucher_no', 'v.payee_name', 'v.purpose', 'v.paid_amount', 'v.payment_mode', 'v.cheque_no', 'v.payment_date', 'b.bank_name', 'a.name as account'),
    db('n7_bank_entries as e').join('gp_banks as b', 'b.id', 'e.bank_id').where({ 'e.grampanchayat_id': gpId, 'e.fund_id': fundId }).whereNull('e.deleted_at').where('e.is_active', 1).modify(inRange('e.entry_date'))
      .select('e.entry_date as date', 'e.direction', 'e.amount', 'e.payer_name', 'e.ref_no', 'b.bank_name'),
    db('n7_transfers as t').join('gp_banks as fb', 'fb.id', 't.from_bank_id').join('gp_banks as tb', 'tb.id', 't.to_bank_id').where({ 't.grampanchayat_id': gpId, 't.fund_id': fundId }).whereNull('t.deleted_at').where('t.is_active', 1).modify(inRange('t.transfer_date'))
      .select('t.transfer_date as date', 't.amount', 't.cheque_no', 'fb.bank_name as from_bank', 'tb.bank_name as to_bank'),
    db('n19_vouchers as v').join('n19_workers as w', 'w.id', 'v.worker_id').leftJoin('gp_banks as b', 'b.id', 'v.bank_id')
      .where({ 'v.grampanchayat_id': gpId, 'v.fund_id': fundId }).whereNull('v.cancelled_at').modify(inRange('v.pay_date'))
      .select('v.pay_date as date', 'v.voucher_no', 'w.name as worker', 'v.work', 'v.month', 'v.net', 'v.payment_mode', 'v.cheque_no', 'v.cheque_date', 'b.bank_name'),
    db('n21_salaries as s').join('n13_employees as e', 'e.id', 's.employee_id').leftJoin('gp_banks as b', 'b.id', 's.bank_id')
      .where({ 's.grampanchayat_id': gpId, 's.fund_id': fundId }).whereNull('s.cancelled_at').modify(inRange('s.pay_date'))
      .select('s.pay_date as date', 's.voucher_no', 'e.name as employee', 's.month', 's.net', 's.payment_mode', 's.cheque_no', 's.cheque_date', 'b.bank_name'),
  ]);
  const rows = [
    ...n7.map((r) => ({ date: r.date, kind: 'receipt', label: 'न७ सामान्य पावती', channel: channel(r.payment_mode), inAmt: num(r.amount), outAmt: 0, ref: `${r.book_no}/${r.receipt_no}`, party: r.payer_name, detail: r.account, mode: r.payment_mode, chequeNo: r.cheque_no, chequeDate: r.cheque_date, bank: r.bank_name })),
    ...n11.map((r) => ({ date: r.date, kind: 'receipt', label: 'न११ किरकोळ मागणी', channel: channel(r.payment_mode), inAmt: num(r.amount), outAmt: 0, ref: `${r.book_no}/${r.receipt_no}`, party: r.payer_name, detail: r.type_name, mode: r.payment_mode, chequeNo: r.cheque_no, chequeDate: r.cheque_date, bank: r.bank_name })),
    ...n10.map((r) => ({ date: r.date, kind: 'receipt', label: 'न१० कर व फी', channel: channel(r.payment_mode), inAmt: num(r.amount), outAmt: 0, ref: `${r.book_no}/${r.receipt_no}`, party: r.payer_name, detail: `मालमत्ता क्र. ${r.property_no}`, mode: r.payment_mode, chequeNo: r.cheque_no, chequeDate: r.cheque_date, bank: r.bank_name })),
    ...salaries.map((v) => ({ date: v.date, kind: 'payment', label: 'न२१ पगार', channel: channel(v.payment_mode), inAmt: 0, outAmt: num(v.net), ref: `पगार व्हा. ${v.voucher_no}`, party: v.employee, detail: `पगार ${v.month}`, mode: v.payment_mode, chequeNo: v.cheque_no, chequeDate: v.cheque_date, bank: v.bank_name })),
    ...wages.map((v) => ({ date: v.date, kind: 'payment', label: 'न१९ मजुरी', channel: channel(v.payment_mode), inAmt: 0, outAmt: num(v.net), ref: `मजुरी व्हा. ${v.voucher_no}`, party: v.worker, detail: `${v.work} (${v.month})`, mode: v.payment_mode, chequeNo: v.cheque_no, chequeDate: v.cheque_date, bank: v.bank_name })),
    ...vouchers.map((v) => ({ date: v.date, kind: 'payment', label: 'न१२ प्रमाणक', channel: channel(v.payment_mode), inAmt: 0, outAmt: num(v.paid_amount), ref: `व्हा. ${v.voucher_no}`, party: v.payee_name, detail: v.purpose, mode: v.payment_mode, chequeNo: v.cheque_no, chequeDate: v.payment_date, bank: v.bank_name })),
    ...entries.map((e) => (e.direction === 'deposit'
      ? { date: e.date, kind: 'deposit', label: 'बँक भरणा (ठेव)', channel: 'cash', inAmt: 0, outAmt: num(e.amount), toBank: num(e.amount), ref: e.ref_no, party: e.payer_name, detail: e.bank_name, bank: e.bank_name }
      : { date: e.date, kind: 'withdrawal', label: 'बँक भरणा (काढणे)', channel: 'cash', inAmt: num(e.amount), outAmt: 0, fromBank: num(e.amount), ref: e.ref_no, party: e.payer_name, detail: e.bank_name, bank: e.bank_name })),
    ...transfers.map((t) => ({ date: t.date, kind: 'transfer', label: 'खाते ट्रान्सफर', channel: 'bank', inAmt: 0, outAmt: 0, ref: t.cheque_no ? `चेक ${t.cheque_no}` : '', party: '', detail: `${t.from_bank} → ${t.to_bank}`, amount: num(t.amount), bank: t.to_bank })),
  ];
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Net cash / bank change of a set of movements (paise). */
function net(rows) {
  let cash = 0;
  let bank = 0;
  for (const r of rows) {
    if (r.kind === 'receipt') (r.channel === 'cash' ? (cash += P(r.inAmt)) : (bank += P(r.inAmt)));
    else if (r.kind === 'payment') (r.channel === 'cash' ? (cash -= P(r.outAmt)) : (bank -= P(r.outAmt)));
    else if (r.kind === 'deposit') { cash -= P(r.toBank); bank += P(r.toBank); }
    else if (r.kind === 'withdrawal') { cash += P(r.fromBank); bank -= P(r.fromBank); }
  }
  return { cash, bank };
}

async function openingOf(gpId, fundId, fyId) {
  const rows = await db('n7_opening_balances').where({ grampanchayat_id: gpId, fund_id: fundId, financial_year_id: fyId, is_active: 1 }).whereNull('deleted_at').select('kind', 'amount');
  const sum = (k) => rows.filter((r) => r.kind === k).reduce((s, r) => s + P(r.amount), 0);
  return { cash: sum('cash'), bank: sum('bank') + sum('post') + sum('deposit') };
}

/** Balance (paise) at the start of `date` = opening of the year + all movements before it. */
async function balanceBefore(gpId, fundId, fy, date, gramFund) {
  const open = await openingOf(gpId, fundId, fy.id);
  const before = date > fy.start_date ? await movements(gpId, fundId, fy.start_date, addDays(date, -1), gramFund) : [];
  const n = net(before);
  return { cash: open.cash + n.cash, bank: open.bank + n.bank };
}

const sums = (rows) => ({
  receiptsCash: R(rows.filter((r) => r.kind === 'receipt' && r.channel === 'cash').reduce((s, r) => s + P(r.inAmt), 0)),
  receiptsBank: R(rows.filter((r) => r.kind === 'receipt' && r.channel === 'bank').reduce((s, r) => s + P(r.inAmt), 0)),
  paymentsCash: R(rows.filter((r) => r.kind === 'payment' && r.channel === 'cash').reduce((s, r) => s + P(r.outAmt), 0)),
  paymentsBank: R(rows.filter((r) => r.kind === 'payment' && r.channel === 'bank').reduce((s, r) => s + P(r.outAmt), 0)),
  deposits: R(rows.filter((r) => r.kind === 'deposit').reduce((s, r) => s + P(r.toBank), 0)),
  withdrawals: R(rows.filter((r) => r.kind === 'withdrawal').reduce((s, r) => s + P(r.fromBank), 0)),
});

async function chequeStats(gpId, fundId, from, to) {
  const rows = await db('n7_cheques').where({ grampanchayat_id: gpId, fund_id: fundId, is_active: 1 }).whereNull('deleted_at').where('received_date', '>=', from).where('received_date', '<=', to).select('kind', 'status', 'amount');
  const g = (kind, status) => rows.filter((r) => r.kind === kind && r.status === status);
  const stat = (list) => ({ count: list.length, amount: R(list.reduce((s, r) => s + P(r.amount), 0)) });
  return { receipt: { pending: stat(g('receipt', 'pending')), cleared: stat(g('receipt', 'cleared')), bounced: stat(g('receipt', 'bounced')) }, payment: { pending: stat(g('payment', 'pending')), cleared: stat(g('payment', 'cleared')), bounced: stat(g('payment', 'bounced')) } };
}

const fyForDate = async (date) => {
  const fy = await db('financial_years').where('start_date', '<=', date).where('end_date', '>=', date).first('id', 'label', 'start_date', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'date', message: 'या दिनांकाचे आर्थिक वर्ष नोंदवलेले नाही' }]);
  return fy;
};

/* ------------------------------------------------------------------ */
/* routes                                                              */
/* ------------------------------------------------------------------ */

/** सामान्य रोकड वही (दैनंदिन) — one day of a fund, with every entry. */
router.get('/daybook', allow(PERM, 'list'), validate({ query: z.object({ fundId: ID, date: DATE }) }), async (req, res) => {
  const { fundId, date } = req.valid.query;
  const gpId = req.gp.id;
  const fy = await fyForDate(date);
  const gram = await gramFundId();
  const open = await balanceBefore(gpId, fundId, fy, date, gram);
  const rows = await movements(gpId, fundId, date, date, gram);
  const n = net(rows);
  const close = { cash: open.cash + n.cash, bank: open.bank + n.bank };
  const cheques = await chequeStats(gpId, fundId, date, date);
  ok(res, {
    gp: req.gp, financialYear: fy.label, date,
    opening: { cash: R(open.cash), bank: R(open.bank), total: R(open.cash + open.bank) },
    ...sums(rows),
    closing: { cash: R(close.cash), bank: R(close.bank), total: R(close.cash + close.bank) },
    cheques,
    rows,
    note: fundId === gram ? 'नमुना १० (घरपट्टी) व फंड नसलेल्या नमुना ११ पावत्या ग्रामनिधीत दाखवल्या आहेत.' : null,
  });
});

/** सामान्य रोकड वही (मासिक) — one row per day of a month. */
router.get('/monthly', allow(PERM, 'list'), validate({ query: z.object({ fundId: ID, month: z.string().regex(/^\d{4}-\d{2}$/, 'महिना YYYY-MM') }) }), async (req, res) => {
  const { fundId, month } = req.valid.query;
  const gpId = req.gp.id;
  const first = `${month}-01`;
  const fy = await fyForDate(first);
  const gram = await gramFundId();
  const last = monthEnd(month);
  const open = await balanceBefore(gpId, fundId, fy, first, gram);
  const rows = await movements(gpId, fundId, first, last, gram);
  const days = [];
  let cash = open.cash;
  let bank = open.bank;
  const byDay = rows.reduce((m, r) => { (m[r.date] ||= []).push(r); return m; }, {});
  for (const day of Object.keys(byDay).sort()) {
    const list = byDay[day];
    const n = net(list);
    const o = { cash, bank };
    cash += n.cash;
    bank += n.bank;
    days.push({ date: day, opening: { cash: R(o.cash), bank: R(o.bank) }, ...sums(list), closing: { cash: R(cash), bank: R(bank) }, entries: list.length });
  }
  ok(res, {
    gp: req.gp, financialYear: fy.label, month, monthLabel: monthLabel(month),
    opening: { cash: R(open.cash), bank: R(open.bank), total: R(open.cash + open.bank) },
    ...sums(rows),
    closing: { cash: R(cash), bank: R(bank), total: R(cash + bank) },
    days,
  });
});

/** रोकड वही ५ क (दैनंदिन) — receipts of the day: cash vs cheque, deposit and clearance dates. */
router.get('/receipts-register', allow(PERM, 'list'), validate({ query: z.object({ fundId: ID, from: DATE, to: DATE }) }), async (req, res) => {
  const { fundId, from, to } = req.valid.query;
  const gram = await gramFundId();
  const rows = (await movements(req.gp.id, fundId, from, to, gram)).filter((r) => r.kind === 'receipt');
  const cheques = await db('n7_cheques').where({ grampanchayat_id: req.gp.id, fund_id: fundId, kind: 'receipt' }).whereNull('deleted_at').select('cheque_no', 'status', 'status_date', 'received_date');
  const data = rows.map((r) => {
    const c = r.chequeNo ? cheques.find((x) => x.cheque_no === String(r.chequeNo)) : null;
    return { ...r, cash: r.channel === 'cash' ? r.inAmt : 0, cheque: r.channel === 'cash' ? 0 : r.inAmt, depositedOn: r.channel === 'cash' ? r.date : r.chequeDate || r.date, clearedOn: c && c.status === 'cleared' ? c.status_date : null, chequeStatus: c ? C.labelOf(C.CHEQUE_STATUS, c.status) : null };
  });
  ok(res, { gp: req.gp, from, to, rows: data, totals: { cash: R(data.reduce((s, r) => s + P(r.cash), 0)), cheque: R(data.reduce((s, r) => s + P(r.cheque), 0)), total: R(data.reduce((s, r) => s + P(r.inAmt), 0)) } });
});

/** रोकड वही ५ क — tax collection (न१०) of a day, head by head, arrears and current. */
router.get('/tax-register', allow(PERM, 'list'), validate({ query: z.object({ from: DATE, to: DATE }) }), async (req, res) => {
  const { from, to } = req.valid.query;
  const rows = await db('n10_receipts as r').join('gp_receipt_books as bk', 'bk.id', 'r.book_id').join('properties as x', 'x.id', 'r.property_id')
    .where('r.grampanchayat_id', req.gp.id).whereNull('r.cancelled_at').where('r.receipt_date', '>=', from).where('r.receipt_date', '<=', to)
    .orderBy('r.receipt_date').orderBy('r.receipt_no').select('r.*', 'bk.book_no', 'x.property_no');
  const H = ['building', 'light', 'health', 'water', 'open_land'];
  const data = rows.map((r) => ({
    date: r.receipt_date, ref: `${r.book_no}/${r.receipt_no}`, propertyNo: r.property_no, payer: r.payer_name,
    heads: Object.fromEntries(H.map((h) => [h, { old: num(r[`${h}_old`]), current: num(r[`${h}_current`]) }])),
    discount: num(r.discount), penalty: R(P(r.penalty_old) + P(r.penalty_current)), noticeFee: num(r.notice_fee), amount: num(r.amount),
  }));
  const t = {};
  for (const h of H) t[h] = { old: R(data.reduce((s, r) => s + P(r.heads[h].old), 0)), current: R(data.reduce((s, r) => s + P(r.heads[h].current), 0)) };
  ok(res, { gp: req.gp, from, to, rows: data, totals: { ...t, discount: R(data.reduce((s, r) => s + P(r.discount), 0)), penalty: R(data.reduce((s, r) => s + P(r.penalty), 0)), noticeFee: R(data.reduce((s, r) => s + P(r.noticeFee), 0)), amount: R(data.reduce((s, r) => s + P(r.amount), 0)) } });
});

/** Book bank balance at month end, passbook estimate (adjusted for cheques not yet cleared), and those cheques. */
async function reconcileMonth(gpId, fundId, fy, month, gram) {
  const last = monthEnd(month);
  const book = await balanceBefore(gpId, fundId, fy, addDays(last, 1), gram);
  // cheques received / issued up to month end that the bank had not yet cleared by then
  const cheques = await db('n7_cheques').where({ grampanchayat_id: gpId, fund_id: fundId }).whereNull('deleted_at').where('received_date', '<=', last)
    .where((w) => w.where('status', 'pending').orWhere((x) => x.where('status', 'cleared').where('status_date', '>', last)))
    .orderBy('received_date').select('kind', 'cheque_no', 'cheque_date', 'received_date', 'amount', 'status', 'status_date', 'party_name', 'drawee_bank');
  const unclearedIn = cheques.filter((c) => c.kind === 'receipt').reduce((s, c) => s + P(c.amount), 0);
  const unclearedOut = cheques.filter((c) => c.kind === 'payment').reduce((s, c) => s + P(c.amount), 0);
  const passbook = book.bank - unclearedIn + unclearedOut;
  return {
    month, monthLabel: monthLabel(month), last,
    bookBalance: R(book.bank), passbookBalance: R(passbook), difference: R(book.bank - passbook),
    unclearedReceipts: { count: cheques.filter((c) => c.kind === 'receipt').length, amount: R(unclearedIn) },
    unclearedPayments: { count: cheques.filter((c) => c.kind === 'payment').length, amount: R(unclearedOut) },
    cheques: cheques.map((c) => ({ kind: c.kind, kindLabel: C.labelOf(C.CHEQUE_KINDS, c.kind), chequeNo: c.cheque_no, chequeDate: c.cheque_date, receivedDate: c.received_date, amount: num(c.amount), status: c.status, statusLabel: C.labelOf(C.CHEQUE_STATUS, c.status), clearedOn: c.status === 'cleared' ? c.status_date : null, party: c.party_name, bank: c.drawee_bank })),
  };
}

/** महिन्यानुसार ताळमेळ पत्रक */
router.get('/reconcile', allow(PERM, 'list'), validate({ query: z.object({ fundId: ID, month: z.string().regex(/^\d{4}-\d{2}$/, 'महिना YYYY-MM') }) }), async (req, res) => {
  const { fundId, month } = req.valid.query;
  const fy = await fyForDate(`${month}-01`);
  ok(res, { gp: req.gp, financialYear: fy.label, ...(await reconcileMonth(req.gp.id, fundId, fy, month, await gramFundId())) });
});

/** वार्षिक ताळमेळ पत्रक — one row per month of the financial year. */
router.get('/reconcile-yearly', allow(PERM, 'list'), validate({ query: z.object({ fundId: ID, financialYearId: ID }) }), async (req, res) => {
  const { fundId, financialYearId } = req.valid.query;
  const fy = await fyOf(financialYearId);
  const gram = await gramFundId();
  const months = [];
  const today = todayIst();
  const lastMonth = String(fy.end_date).slice(0, 7);
  for (let month = String(fy.start_date).slice(0, 7); month <= lastMonth; month = nextMonth(month)) {
    if (`${month}-01` > today) break;
    const { cheques, ...m } = await reconcileMonth(req.gp.id, fundId, fy, month, gram);
    months.push(m);
  }
  ok(res, { gp: req.gp, financialYear: fy.label, months });
});

module.exports = { router, movements, net, openingOf, gramFundId, addDays, monthEnd, nextMonth, monthLabel };
