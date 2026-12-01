/**
 * नमुना २९ — कर्ज परतफेड नोंदवही.
 *
 * Built from the loans and repayments already kept under नमुना १७ (n17_loans, n17_repayments), so a loan is
 * entered once. For a financial year, each loan shows what was outstanding at the start, the loan received in
 * the year, every repayment (principal / interest) with the running outstanding, and the closing balance.
 */
const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const C = require('./constants');

const router = Router({ mergeParams: true });
const PERM = C.PERM.n29;
const d10 = (v) => String(v).slice(0, 10);
const LOAN_SOURCES = {
  government: 'राज्य शासन', zilla_parishad: 'जिल्हा परिषद', bank: 'बँक', institution: 'वित्तीय संस्था', other: 'इतर',
};

const query = z.object({
  financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'),
  loanId: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().positive().optional()),
});

router.get('/register', allow(PERM, 'list'), validate({ query }), async (req, res) => {
  const gpId = req.gp.id;
  const { financialYearId, loanId } = req.valid.query;
  const fy = await db('financial_years').where('id', financialYearId).first('id', 'label', 'start_date', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const start = d10(fy.start_date);
  const end = d10(fy.end_date);

  const loanQ = db('n17_loans').where('grampanchayat_id', gpId).whereNull('deleted_at').where('received_date', '<=', end).orderBy('received_date').orderBy('sr_no');
  if (loanId) loanQ.where('id', loanId);
  const loans = await loanQ.select('id', 'sr_no', 'source', 'sanction_order', 'sanction_no', 'sanction_date', 'purpose', 'amount', 'interest_rate', 'received_date', 'installments', 'first_due_date', 'installment_principal', 'installment_interest');
  const reps = loans.length
    ? await db('n17_repayments').whereIn('loan_id', loans.map((l) => l.id)).whereNull('deleted_at').where('paid_date', '<=', end).orderBy('paid_date').orderBy('id').select('id', 'loan_id', 'paid_date', 'principal', 'interest', 'remarks')
    : [];

  const totals = { opening: 0, received: 0, principal: 0, interest: 0, closing: 0 };
  const out = [];
  for (const l of loans) {
    const mine = reps.filter((r) => r.loan_id === l.id);
    const received = d10(l.received_date);
    const amountP = P(l.amount);
    const before = mine.filter((r) => d10(r.paid_date) < start);
    const inYear = mine.filter((r) => d10(r.paid_date) >= start);
    const openingP = received < start ? amountP - before.reduce((s, r) => s + P(r.principal), 0) : 0;
    const receivedP = received >= start ? amountP : 0;
    // a loan already cleared before the year, with nothing in the year, isn't part of this year's register
    if (openingP === 0 && receivedP === 0 && inYear.length === 0) continue;
    let bal = openingP + receivedP;
    let principalP = 0;
    let interestP = 0;
    const rows = inYear.map((r) => {
      const p = P(r.principal);
      const i = P(r.interest);
      principalP += p;
      interestP += i;
      bal -= p;
      return { id: r.id, date: d10(r.paid_date), principal: R(p), interest: R(i), total: R(p + i), outstanding: R(bal), remarks: r.remarks };
    });
    const paidCount = mine.filter((r) => P(r.principal) > 0).length;
    totals.opening += openingP;
    totals.received += receivedP;
    totals.principal += principalP;
    totals.interest += interestP;
    totals.closing += bal;
    out.push({
      id: l.id, srNo: l.sr_no, source: LOAN_SOURCES[l.source] || l.source, sanctionOrder: l.sanction_order, sanctionNo: l.sanction_no, sanctionDate: d10(l.sanction_date),
      purpose: l.purpose, amount: R(amountP), interestRate: Number(l.interest_rate), receivedDate: received, installments: l.installments, firstDueDate: d10(l.first_due_date),
      installmentPrincipal: R(P(l.installment_principal)), installmentInterest: R(P(l.installment_interest)), installmentsPaid: paidCount,
      opening: R(openingP), received: R(receivedP), principal: R(principalP), interest: R(interestP), closing: R(bal), repayments: rows,
      cleared: bal === 0,
    });
  }

  ok(res, {
    gp: req.gp,
    financialYear: fy.label,
    loans: out,
    totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, R(v)])),
  });
});

module.exports = { router };
