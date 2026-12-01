const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const { movements, net, openingOf } = require('./n5');
const { classify, bySide, yearAndFund } = require('./classify');
const C = require('./constants');

/**
 * नमुना ३ — ग्रामपंचायतीचे वार्षिक जमा-खर्च विवरण, for one financial year and fund.
 *
 * Receipts and payments by मुख्य / उप लेखाशीर्ष for the whole year, against the नमुना १ approved estimate
 * (classification rules in classify.js, shared with नमुना ६). प्रारंभीची शिल्लक is the year's opening
 * balance; अखेरची शिल्लक is opening + जमा − खर्च, split into cash and bank exactly as the नमुना ५ cash book
 * does — so both sides of the statement balance. Nothing is stored.
 */
const router = Router({ mergeParams: true });
const ID = (msg) => z.coerce.number({ message: msg }).int().positive({ message: msg });

router.get('/report', allow(C.PERM.n3, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('फंडाचे नाव निवडा') }) }), async (req, res) => {
  const { financialYearId, fundId } = req.valid.query;
  const gpId = req.gp.id;
  const { fy, fund } = await yearAndFund(financialYearId, fundId);
  const from = fy.start_date;
  const to = fy.end_date;
  const c = await classify({ gpId, financialYearId, fundId, periods: [{ key: 'year', from, to }] });
  const act = (l) => l.amounts.year;

  const out = (l) => ({ key: l.key, name: l.name, headNo: l.headNo, estimate: R(l.estimate), panchayatEstimate: R(l.panchayatEstimate), actual: R(act(l)), difference: R(act(l) - l.estimate), hasBudget: l.hasBudget, unmapped: l.unmapped });
  const tot = (list) => ({ estimate: R(list.reduce((s, l) => s + l.estimate, 0)), actual: R(list.reduce((s, l) => s + act(l), 0)), difference: R(list.reduce((s, l) => s + act(l) - l.estimate, 0)) });
  const sides = bySide(c.lines);
  const side = (k) => sides[k].map((g) => ({ id: g.id, name: g.name, unmapped: g.unmapped, lines: g.lines.map(out), totals: tot(g.lines) }));
  const totals = { jama: tot(c.lines.filter((l) => l.kind === 'jama')), kharch: tot(c.lines.filter((l) => l.kind === 'kharch')) };

  // balances (same basis as the नमुना ५ cash book)
  const open = await openingOf(gpId, fundId, fy.id);
  const moved = net(await movements(gpId, fundId, from, to, c.gram));
  const closing = { cash: open.cash + moved.cash, bank: open.bank + moved.bank };

  ok(res, {
    gp: req.gp,
    financialYear: fy.label,
    fund: fund.name,
    jama: side('jama'),
    kharch: side('kharch'),
    totals,
    opening: { cash: R(open.cash), bank: R(open.bank), total: R(open.cash + open.bank) },
    closing: { cash: R(closing.cash), bank: R(closing.bank), total: R(closing.cash + closing.bank) },
    // both sides of the statement: जमा + प्रारंभीची शिल्लक = खर्च + अखेरची शिल्लक
    grand: { jama: R(P(totals.jama.actual) + open.cash + open.bank), kharch: R(P(totals.kharch.actual) + closing.cash + closing.bank) },
    unmappedHeads: c.unmappedHeads,
    budgetLines: c.budgetLines,
  });
});

module.exports = { router };
