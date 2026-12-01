const { Router } = require('express');
const { z } = require('zod');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { allow } = require('./gpAccess');
const { R } = require('./n9');
const { addDays, monthEnd, nextMonth, monthLabel } = require('./n5');
const { classify, bySide, yearAndFund } = require('./classify');
const C = require('./constants');

/**
 * नमुना ६ — जमा-खर्चाचे वर्गीकरण (classified register of receipts and payments).
 *
 *   /monthly  one month: for each account head the approved estimate, the amount up to the previous
 *             month, this month, the progressive total and the estimate still unused (शिल्लक तरतूद)
 *   /yearly   the financial year month by month (एप्रिल … मार्च), one column per month
 *
 * Classification rules are those of नमुना ३ (classify.js), so the yearly total of every head here equals
 * the नमुना ३ actual. Nothing is stored.
 */
const router = Router({ mergeParams: true });
const ID = (msg) => z.coerce.number({ message: msg }).int().positive({ message: msg });
const MONTH = z.string({ message: 'महिना निवडा' }).regex(/^\d{4}-\d{2}$/, 'महिना निवडा');

/** Months (YYYY-MM) of a financial year. */
const monthsOf = (fy) => {
  const out = [];
  for (let m = fy.start_date.slice(0, 7); m <= fy.end_date.slice(0, 7); m = nextMonth(m)) out.push(m);
  return out;
};
const sumBy = (list, f) => list.reduce((s, l) => s + f(l), 0);

router.get('/monthly', allow(C.PERM.n6, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('फंडाचे नाव निवडा'), month: MONTH }) }), async (req, res) => {
  const { financialYearId, fundId, month } = req.valid.query;
  const { fy, fund } = await yearAndFund(financialYearId, fundId);
  if (!monthsOf(fy).includes(month)) throw ApiError.validation([{ field: 'month', message: `महिना आर्थिक वर्ष ${fy.label} मधील निवडा` }]);
  const first = `${month}-01`;
  const periods = [{ key: 'cur', from: first, to: monthEnd(month) }];
  // no "up to last month" period in the first month of the year
  if (first > fy.start_date) periods.unshift({ key: 'prev', from: fy.start_date, to: addDays(first, -1) });
  const c = await classify({ gpId: req.gp.id, financialYearId, fundId, periods });

  const prev = (l) => l.amounts.prev || 0;
  const cur = (l) => l.amounts.cur;
  const out = (l) => ({
    key: l.key, name: l.name, headNo: l.headNo, hasBudget: l.hasBudget, unmapped: l.unmapped,
    estimate: R(l.estimate), previous: R(prev(l)), current: R(cur(l)), total: R(prev(l) + cur(l)), remaining: l.hasBudget ? R(l.estimate - prev(l) - cur(l)) : null,
  });
  const tot = (list) => ({ estimate: R(sumBy(list, (l) => l.estimate)), previous: R(sumBy(list, prev)), current: R(sumBy(list, cur)), total: R(sumBy(list, (l) => prev(l) + cur(l))), remaining: R(sumBy(list.filter((l) => l.hasBudget), (l) => l.estimate - prev(l) - cur(l))) });
  const sides = bySide(c.lines);
  const side = (k) => sides[k].map((g) => ({ id: g.id, name: g.name, unmapped: g.unmapped, lines: g.lines.map(out), totals: tot(g.lines) }));

  ok(res, {
    gp: req.gp, financialYear: fy.label, fund: fund.name, month, monthLabel: monthLabel(month),
    jama: side('jama'), kharch: side('kharch'),
    totals: { jama: tot(c.lines.filter((l) => l.kind === 'jama')), kharch: tot(c.lines.filter((l) => l.kind === 'kharch')) },
    unmappedHeads: c.unmappedHeads, budgetLines: c.budgetLines,
  });
});

router.get('/yearly', allow(C.PERM.n6, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('फंडाचे नाव निवडा') }) }), async (req, res) => {
  const { financialYearId, fundId } = req.valid.query;
  const { fy, fund } = await yearAndFund(financialYearId, fundId);
  const months = monthsOf(fy);
  const c = await classify({ gpId: req.gp.id, financialYearId, fundId, periods: months.map((m) => ({ key: m, from: `${m}-01`, to: monthEnd(m) })) });

  const total = (l) => sumBy(months, (m) => l.amounts[m]);
  const out = (l) => ({ key: l.key, name: l.name, headNo: l.headNo, hasBudget: l.hasBudget, unmapped: l.unmapped, estimate: R(l.estimate), months: months.map((m) => R(l.amounts[m])), total: R(total(l)) });
  const tot = (list) => ({ estimate: R(sumBy(list, (l) => l.estimate)), months: months.map((m) => R(sumBy(list, (l) => l.amounts[m]))), total: R(sumBy(list, total)) });
  const sides = bySide(c.lines);
  const side = (k) => sides[k].map((g) => ({ id: g.id, name: g.name, unmapped: g.unmapped, lines: g.lines.map(out), totals: tot(g.lines) }));
  const jama = c.lines.filter((l) => l.kind === 'jama');
  const kharch = c.lines.filter((l) => l.kind === 'kharch');

  ok(res, {
    gp: req.gp, financialYear: fy.label, fund: fund.name,
    months: months.map((m) => ({ key: m, label: monthLabel(m) })),
    jama: side('jama'), kharch: side('kharch'),
    totals: { jama: tot(jama), kharch: tot(kharch), net: months.map((m) => R(sumBy(jama, (l) => l.amounts[m]) - sumBy(kharch, (l) => l.amounts[m]))) },
    unmappedHeads: c.unmappedHeads, budgetLines: c.budgetLines,
  });
});

module.exports = { router };
