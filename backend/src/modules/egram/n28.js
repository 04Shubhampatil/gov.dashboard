/**
 * नमुना २८ — मागासवर्गीय करीता खर्चाचे मासिक विवरण.
 *
 * Nothing is entered here. The figures come from what is already recorded:
 *   - the amount to be spent is the नमुना १ "मागासवर्ग कल्याण" reservation — 15% of the year's approved खर्च
 *     estimate, worked out exactly as the budget does;
 *   - the spending is every issued, uncancelled नमुना १२ payment voucher whose खर्च प्रकार is
 *     "मागासवर्गीय १५%", counted in the month it was issued.
 */
const express = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { ok } = require('../../utils/response');
const { validate } = require('../../middleware/validate');
const C = require('./constants');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');

const router = express.Router({ mergeParams: true });
const PERM = C.PERM.n28;
const RESERVE = C.BUDGET_RESERVES.find((x) => x.key === 'backward');

const d10 = (v) => String(v).slice(0, 10);
const monthsOf = (start, end) => {
  const out = [];
  let y = Number(start.slice(0, 4));
  let m = Number(start.slice(5, 7));
  const last = end.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > last) break;
    out.push({ key, label: `${C.MONTHS_MR[m - 1]} ${y}` });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
};

router.get('/statement', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा') }) }), async (req, res) => {
  const gpId = req.gp.id;
  const fy = await db('financial_years').where('id', req.valid.query.financialYearId).first('id', 'label', 'start_date', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const start = d10(fy.start_date);
  const end = d10(fy.end_date);

  const [budget, rows] = await Promise.all([
    db('n1_budget_lines').where({ grampanchayat_id: gpId, financial_year_id: fy.id, kind: 'kharch' }).whereNull('deleted_at').sum('approved_estimate as a').first(),
    db('n12_vouchers as v')
      .join('m_fund_names as fd', 'fd.id', 'v.fund_id')
      .leftJoin('m_up_lekhashirsh as a', 'a.id', 'v.account_id')
      .where({ 'v.grampanchayat_id': gpId, 'v.expense_type': 'magaswargiy_15' })
      .whereNull('v.cancelled_at').whereNotNull('v.issued_date')
      .where('v.issued_date', '>=', start).where('v.issued_date', '<=', end)
      .orderBy('v.issued_date').orderBy('v.voucher_no')
      .select('v.id', 'v.voucher_no', 'v.issued_date', 'v.payee_name', 'v.purpose', 'v.paid_amount', 'v.resolution_no', 'fd.name as fund_name', 'a.name as account_name'),
  ]);

  const baseP = P(budget?.a);
  const requiredP = Math.round((baseP * RESERVE.pct) / 100);
  const byMonth = new Map();
  for (const v of rows) {
    const k = d10(v.issued_date).slice(0, 7);
    const m = byMonth.get(k) || { count: 0, p: 0 };
    m.count += 1;
    m.p += P(v.paid_amount);
    byMonth.set(k, m);
  }
  const pctOf = (p) => (requiredP > 0 ? Math.round((p * 10000) / requiredP) / 100 : null);
  let cumP = 0;
  const months = monthsOf(start, end).map(({ key, label }) => {
    const m = byMonth.get(key) || { count: 0, p: 0 };
    cumP += m.p;
    return { month: key, label, count: m.count, amount: R(m.p), cumulative: R(cumP), balance: R(requiredP - cumP), pctDone: pctOf(cumP) };
  });

  ok(res, {
    gp: req.gp,
    financialYear: fy.label,
    pct: RESERVE.pct,
    budgetBase: R(baseP),
    required: R(requiredP),
    spent: R(cumP),
    balance: R(requiredP - cumP),
    pctDone: pctOf(cumP),
    months,
    vouchers: rows.map((v) => ({
      id: v.id, voucherNo: v.voucher_no, date: d10(v.issued_date), payee: v.payee_name, purpose: v.purpose, fund: v.fund_name, account: v.account_name,
      resolutionNo: v.resolution_no, amount: R(P(v.paid_amount)),
    })),
  });
});

module.exports = { router };
