const { Router } = require('express');
const { z } = require('zod');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const { movements, net, openingOf, gramFundId, addDays, monthEnd, nextMonth, monthLabel } = require('./n5');
const { classify, bySide, yearAndFund } = require('./classify');
const C = require('./constants');

/**
 * नमुना २६ — मासिक जमा (२६-क) व खर्च (२६-ख) विवरण, sent to the panchayat samiti each month.
 *
 * Nothing is stored. For a fund and a month:
 *   - each account head's approved estimate, the amount up to the previous month, this month, the progressive
 *     total and the estimate still unused — the same classification as नमुना ३ / ६ (classify.js);
 *   - the month's opening balance, receipts, payments and closing balance (cash and bank) from the रोकड वही
 *     (नमुना ५ movements), and whether the classified totals agree with the cash book.
 */
const router = Router({ mergeParams: true });
const ID = (msg) => z.coerce.number({ message: msg }).int().positive({ message: msg });
const MONTH = z.string({ message: 'महिना निवडा' }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'महिना निवडा');
const sumBy = (list, f) => list.reduce((s, l) => s + f(l), 0);

router.get('/statement', allow(C.PERM.n26, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('फंडाचे नाव निवडा'), month: MONTH }) }), async (req, res) => {
  const gpId = req.gp.id;
  const { financialYearId, fundId, month } = req.valid.query;
  const { fy, fund } = await yearAndFund(financialYearId, fundId);
  const first = `${month}-01`;
  const last = monthEnd(month);
  const months = [];
  for (let m = fy.start_date.slice(0, 7); m <= fy.end_date.slice(0, 7); m = nextMonth(m)) months.push(m);
  if (!months.includes(month)) throw ApiError.validation([{ field: 'month', message: `महिना आर्थिक वर्ष ${fy.label} मधील निवडा` }]);

  // classified heads: up to last month + this month
  const periods = [{ key: 'cur', from: first, to: last }];
  if (first > fy.start_date) periods.unshift({ key: 'prev', from: fy.start_date, to: addDays(first, -1) });
  const gram = await gramFundId();
  const [c, open, before, rows] = await Promise.all([
    classify({ gpId, financialYearId, fundId, periods }),
    openingOf(gpId, fundId, fy.id),
    first > fy.start_date ? movements(gpId, fundId, fy.start_date, addDays(first, -1), gram) : Promise.resolve([]),
    movements(gpId, fundId, first, last, gram),
  ]);

  const prev = (l) => l.amounts.prev || 0;
  const cur = (l) => l.amounts.cur;
  const out = (l) => ({
    key: l.key, name: l.name, headNo: l.headNo, hasBudget: l.hasBudget, unmapped: l.unmapped,
    estimate: R(l.estimate), previous: R(prev(l)), current: R(cur(l)), total: R(prev(l) + cur(l)), remaining: l.hasBudget ? R(l.estimate - prev(l) - cur(l)) : null,
  });
  const tot = (list) => ({
    estimate: R(sumBy(list, (l) => l.estimate)), previous: R(sumBy(list, prev)), current: R(sumBy(list, cur)), total: R(sumBy(list, (l) => prev(l) + cur(l))),
    remaining: R(sumBy(list.filter((l) => l.hasBudget), (l) => l.estimate - prev(l) - cur(l))),
  });
  const sides = bySide(c.lines);
  const side = (k) => sides[k].map((g) => ({ id: g.id, name: g.name, unmapped: g.unmapped, lines: g.lines.map(out), totals: tot(g.lines) }));
  const jama = c.lines.filter((l) => l.kind === 'jama');
  const kharch = c.lines.filter((l) => l.kind === 'kharch');

  // रोकड वही balances (paise)
  const nb = net(before);
  const opening = { cash: open.cash + nb.cash, bank: open.bank + nb.bank };
  const nm = net(rows);
  const closing = { cash: opening.cash + nm.cash, bank: opening.bank + nm.bank };
  const receiptsP = rows.filter((r) => r.kind === 'receipt').reduce((s, r) => s + P(r.inAmt), 0);
  const paymentsP = rows.filter((r) => r.kind === 'payment').reduce((s, r) => s + P(r.outAmt), 0);
  const classifiedJama = sumBy(jama, cur);
  const classifiedKharch = sumBy(kharch, cur);
  const bal = (b) => ({ cash: R(b.cash), bank: R(b.bank), total: R(b.cash + b.bank) });

  ok(res, {
    gp: req.gp, financialYear: fy.label, fund: fund.name, month, monthLabel: monthLabel(month),
    jama: side('jama'), kharch: side('kharch'),
    totals: { jama: tot(jama), kharch: tot(kharch) },
    cashbook: {
      opening: bal(opening), receipts: R(receiptsP), payments: R(paymentsP), closing: bal(closing),
      agrees: receiptsP === classifiedJama && paymentsP === classifiedKharch,
      difference: { jama: R(receiptsP - classifiedJama), kharch: R(paymentsP - classifiedKharch) },
    },
    unmappedHeads: c.unmappedHeads, budgetLines: c.budgetLines,
  });
});

module.exports = { router };
