const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const { classify, bySide, yearAndFund } = require('./classify');
const C = require('./constants');
const { insertId, textSql, serialLock, forUpdateMysql } = require('../../db/dialect');

/**
 * नमुना २ — पुरवणी अंदाजपत्रक and पुनर्विनियोजन व नियतवाटप.
 *
 *   /heads          budget position of every head of a year / fund / side: नमुना १ approved, moved in / out,
 *                   revised estimate, actual to date, balance — the "available accounts" of the legacy form
 *   /entries        re-appropriation register (CRUD). An entry moves budget from one head to another of the
 *                   same side; it can never take more than the "from" head still has unused, and can't be
 *                   removed or reduced once the money moved into the "to" head has been spent.
 *   /supplementary  पुरवणी अंदाजपत्रक: original → re-appropriation → revised estimate, with actuals
 *
 * Actuals use the नमुना ३ / ६ classification (classify.js) over the whole financial year.
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n2;
const ID = (msg) => z.coerce.number({ message: msg }).int().positive(msg);
const DATE = (msg) => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);
const KIND = z.enum(['jama', 'kharch'], { message: 'जमा / खर्च निवडा' });
const KIND_LABEL = { jama: 'जमा', kharch: 'खर्च' };
const blank = (v) => (v === '' || v === null ? undefined : v);

/** Budget position (paise) of every head with a budget, for one year / fund (both sides). */
async function positions(gpId, financialYearId, fundId) {
  const { fy } = await yearAndFund(financialYearId, fundId);
  const c = await classify({ gpId, financialYearId, fundId, periods: [{ key: 'year', from: fy.start_date, to: fy.end_date }] });
  return { fy, lines: c.lines, budgetLines: c.budgetLines };
}
const headOut = (l) => ({
  upId: l.upId, key: l.key, kind: l.kind, name: l.name, headNo: l.headNo, mukhya: l.group,
  original: R(l.originalEstimate), moveIn: R(l.moveIn), moveOut: R(l.moveOut), revised: R(l.estimate), actual: R(l.amounts.year), balance: R(l.estimate - l.amounts.year),
});

router.get('/heads', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('योजनेचे नाव निवडा'), kind: KIND }) }), async (req, res) => {
  const q = req.valid.query;
  const { lines } = await positions(req.gp.id, q.financialYearId, q.fundId);
  ok(res, lines.filter((l) => l.kind === q.kind && l.upId && l.hasBudget).map(headOut));
});

/* ------------------------------------------------------------------ */
/* register                                                            */
/* ------------------------------------------------------------------ */

const base = (gpId) =>
  db('n2_reappropriations as e')
    .join('financial_years as f', 'f.id', 'e.financial_year_id')
    .join('m_fund_names as fn', 'fn.id', 'e.fund_id')
    .join('m_up_lekhashirsh as fu', 'fu.id', 'e.from_up_id')
    .leftJoin('m_mukhya_lekhashirsh as fm', 'fm.id', 'fu.mukhya_id')
    .join('m_up_lekhashirsh as tu', 'tu.id', 'e.to_up_id')
    .leftJoin('m_mukhya_lekhashirsh as tm', 'tm.id', 'tu.mukhya_id')
    .where('e.grampanchayat_id', gpId)
    .whereNull('e.deleted_at');
const SELECT = ['e.*', 'f.label as fy_label', 'fn.name as fund_name', 'fu.name as from_name', 'fu.account_head_no as from_no', 'fm.name as from_mukhya', 'tu.name as to_name', 'tu.account_head_no as to_no', 'tm.name as to_mukhya'];
const toEntry = (r) => ({
  id: r.id, srNo: r.sr_no, entryDate: r.entry_date, kind: r.kind, kindLabel: KIND_LABEL[r.kind],
  financialYearId: r.financial_year_id, financialYear: r.fy_label, fundId: r.fund_id, fund: r.fund_name,
  fromUpId: r.from_up_id, fromName: r.from_name, fromHeadNo: r.from_no, fromMukhya: r.from_mukhya,
  toUpId: r.to_up_id, toName: r.to_name, toHeadNo: r.to_no, toMukhya: r.to_mukhya,
  amount: Number(r.amount), resolutionNo: r.resolution_no, resolutionDate: r.resolution_date, remarks: r.remarks,
  createdAt: r.created_at, updatedAt: r.updated_at,
});
async function getEntry(gpId, id) {
  const r = await base(gpId).where('e.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('पुनर्विनियोजन नोंद सापडली नाही');
  return toEntry(r);
}

const listQuery = listQuerySchema.extend({ financialYearId: optionalId, fundId: optionalId, kind: z.preprocess(blank, KIND.optional()) });
router.get('/entries', allow(PERM, 'list'), validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['fu.name', 'tu.name', 'e.resolution_no', 'e.remarks', db.raw(textSql(db, 'e.sr_no'))],
      sortMap: { id: 'e.id', srNo: 'e.sr_no', entryDate: 'e.entry_date', amount: 'e.amount', fromName: 'fu.name', toName: 'tu.name' },
      defaultSort: 'e.id',
      statusColumn: db.raw('(e.deleted_at is null)'),
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('e.financial_year_id', q.financialYearId);
        if (q.fundId) qb.where('e.fund_id', q.fundId);
        if (q.kind) qb.where('e.kind', q.kind);
      },
      map: toEntry,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});
router.get('/entries/:id', allow(PERM, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getEntry(req.gp.id, req.valid.params.id)));

const amt = z.coerce.number({ message: 'रक्कम लिहा' }).positive('रक्कम शून्यापेक्षा जास्त हवी').max(999999999999, 'रक्कम खूप मोठी आहे').multipleOf(0.01, 'जास्तीत जास्त २ दशांश');
const entrySchema = z.object({
  financialYearId: ID('आर्थिक वर्ष निवडा'),
  fundId: ID('योजनेचे नाव निवडा'),
  kind: KIND,
  entryDate: DATE('दिनांक निवडा'),
  fromUpId: ID('ज्या खात्यातून रक्कम वळवायची ते निवडा'),
  toUpId: ID('ज्या खात्यात रक्कम वळवायची ते निवडा'),
  amount: amt,
  resolutionNo: z.preprocess(blank, z.string().trim().max(60).optional()),
  resolutionDate: DATE('ठराव दिनांक निवडा'),
  remarks: z.preprocess(blank, z.string().trim().max(255).optional()),
});

/**
 * Checks an entry against the budget. `previous` is the stored entry being edited / removed (its effect is
 * taken out first). Throws 422 with the field and the amounts involved.
 */
async function checkEntry(gpId, b, previous) {
  const { fy, lines } = await positions(gpId, b.financialYearId, b.fundId);
  if (b.entryDate < fy.start_date || b.entryDate > fy.end_date) throw ApiError.validation([{ field: 'entryDate', message: `दिनांक आर्थिक वर्ष ${fy.label} मधील हवा` }]);
  if (b.fromUpId === b.toUpId) throw ApiError.validation([{ field: 'toUpId', message: 'दोन्ही खाती वेगळी निवडा' }]);
  const ups = await db('m_up_lekhashirsh').whereIn('id', [b.fromUpId, b.toUpId]).whereNull('deleted_at').select('id', 'transaction_type');
  for (const [field, id] of [['fromUpId', b.fromUpId], ['toUpId', b.toUpId]]) {
    const up = ups.find((u) => u.id === id);
    if (!up) throw ApiError.validation([{ field, message: 'खाते सापडले नाही' }]);
    if (up.transaction_type && up.transaction_type !== b.kind) throw ApiError.validation([{ field, message: `${KIND_LABEL[b.kind]} प्रकारचे खाते निवडा` }]);
  }
  // balance of a head with the edited entry's own effect removed
  const balanceOf = (upId) => {
    const l = lines.find((x) => x.kind === b.kind && x.upId === upId);
    let bal = l ? l.estimate - l.amounts.year : 0;
    if (previous && previous.kind === b.kind && previous.financialYearId === b.financialYearId && previous.fundId === b.fundId) {
      if (previous.fromUpId === upId) bal += P(previous.amount);
      if (previous.toUpId === upId) bal -= P(previous.amount);
    }
    return { l, bal };
  };
  const from = balanceOf(b.fromUpId);
  if (!from.l || !from.l.hasBudget) throw ApiError.validation([{ field: 'fromUpId', message: 'या खात्याची नमुना १ अंदाजपत्रकात तरतूद नाही' }]);
  if (P(b.amount) > from.bal) throw ApiError.validation([{ field: 'amount', message: `या खात्यात फक्त ₹${R(Math.max(0, from.bal)).toLocaleString('en-IN')} शिल्लक आहे` }]);
  if (previous) await checkUndo(gpId, previous, b);
}

/** Taking back (part of) an earlier move must not leave its "to" head spent beyond its budget. */
async function checkUndo(gpId, previous, next) {
  const stillMoved = next && next.toUpId === previous.toUpId && next.kind === previous.kind && next.financialYearId === previous.financialYearId && next.fundId === previous.fundId ? P(next.amount) : 0;
  const taken = P(previous.amount) - stillMoved;
  if (taken <= 0) return;
  const { lines } = await positions(gpId, previous.financialYearId, previous.fundId);
  const to = lines.find((x) => x.kind === previous.kind && x.upId === previous.toUpId);
  const bal = to ? to.estimate - to.amounts.year : 0;
  if (taken > bal) {
    const msg = `"${previous.toName}" खात्यात वळवलेल्या रकमेतून खर्च झाला आहे — फक्त ₹${R(Math.max(0, bal)).toLocaleString('en-IN')} परत घेता येईल`;
    throw ApiError.conflict(msg, [{ field: next ? 'amount' : 'id', message: msg }]);
  }
}

const cols = (b) => ({
  financial_year_id: b.financialYearId, fund_id: b.fundId, kind: b.kind, entry_date: b.entryDate, from_up_id: b.fromUpId, to_up_id: b.toUpId,
  amount: b.amount, resolution_no: b.resolutionNo ?? null, resolution_date: b.resolutionDate, remarks: b.remarks ?? null,
});

router.post('/entries', allow(PERM, 'create'), validate({ body: entrySchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  await checkEntry(gpId, b);
  const id = await db.transaction(async (trx) => {
    await serialLock(trx, `n2_reappropriations:${gpId}`);
    const last = await trx('n2_reappropriations').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId }).modify(forUpdateMysql).max('sr_no as m').first();
    const newId = await insertId(trx('n2_reappropriations').insert({ grampanchayat_id: gpId, sr_no: (last?.m || 0) + 1, ...cols(b), created_by: req.user.id, updated_by: req.user.id }));
    return newId;
  });
  res.status(201);
  ok(res, await getEntry(gpId, id));
});

router.put('/entries/:id', allow(PERM, 'edit'), validate({ params: idParam, body: entrySchema }), async (req, res) => {
  const gpId = req.gp.id;
  const previous = await getEntry(gpId, req.valid.params.id);
  const b = req.valid.body;
  await checkEntry(gpId, b, previous);
  await db('n2_reappropriations').where({ id: previous.id, grampanchayat_id: gpId }).update({ ...cols(b), updated_by: req.user.id });
  ok(res, await getEntry(gpId, previous.id));
});

router.delete('/entries/:id', allow(PERM, 'delete'), validate({ params: idParam }), async (req, res) => {
  const gpId = req.gp.id;
  const previous = await getEntry(gpId, req.valid.params.id);
  await checkUndo(gpId, previous, null);
  await db('n2_reappropriations').where({ id: previous.id, grampanchayat_id: gpId }).update({ deleted_at: new Date(), updated_by: req.user.id });
  ok(res, { id: previous.id });
});

/* ------------------------------------------------------------------ */
/* पुरवणी अंदाजपत्रक                                                   */
/* ------------------------------------------------------------------ */

router.get('/supplementary', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: ID('आर्थिक वर्ष निवडा'), fundId: ID('योजनेचे नाव निवडा') }) }), async (req, res) => {
  const { financialYearId, fundId } = req.valid.query;
  const { fund } = await yearAndFund(financialYearId, fundId);
  const { fy, lines, budgetLines } = await positions(req.gp.id, financialYearId, fundId);
  const shown = lines.filter((l) => l.hasBudget);
  const KEYS = [['original', 'originalEstimate'], ['moveIn', 'moveIn'], ['moveOut', 'moveOut'], ['revised', 'estimate'], ['actual', null]];
  const val = (l, k) => (k ? l[k] : l.amounts.year);
  const tot = (list) => ({ ...Object.fromEntries(KEYS.map(([o, k]) => [o, R(list.reduce((s, l) => s + val(l, k), 0))])), balance: R(list.reduce((s, l) => s + l.estimate - l.amounts.year, 0)) });
  const sides = bySide(shown);
  const side = (k) => sides[k].map((g) => ({ id: g.id, name: g.name, lines: g.lines.map(headOut), totals: tot(g.lines) }));
  ok(res, {
    gp: req.gp, financialYear: fy.label, fund: fund.name,
    jama: side('jama'), kharch: side('kharch'),
    totals: { jama: tot(shown.filter((l) => l.kind === 'jama')), kharch: tot(shown.filter((l) => l.kind === 'kharch')) },
    budgetLines,
    entries: await base(req.gp.id).where({ 'e.financial_year_id': financialYearId, 'e.fund_id': fundId }).orderBy('e.sr_no').select(SELECT).then((r) => r.map(toEntry)),
  });
});

module.exports = { router };
