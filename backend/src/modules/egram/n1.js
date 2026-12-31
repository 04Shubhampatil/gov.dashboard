const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const { yearActuals, fundsInUse } = require('./classify');
const C = require('./constants');
const { insertId } = require('../../db/dialect');

/**
 * नमुना १ — अंदाजपत्रक. Budget lines are drafted per account head, then certified with the
 * monthly-meeting and gram-sabha resolutions (or rejected). The report also shows what has actually
 * come in or gone out against each head this year, by the same rules as नमुना ३ (classify.js).
 */
const router = Router({ mergeParams: true });

const blank = (v) => (v === '' || v === null ? undefined : v);
const amt = z.preprocess((v) => (v === '' || v === null || v === undefined ? 0 : v), z.coerce.number().min(0, 'रक्कम ० किंवा जास्त').max(9_999_999_999));
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const optId = z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null);
const date = (msg) => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);

const lineSchema = z
  .object({
    financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'),
    fundId: z.coerce.number({ message: 'फंडाचे नाव निवडा' }).int().positive('फंडाचे नाव निवडा'),
    kind: z.enum(['jama', 'kharch'], { message: 'जमा / खर्च निवडा' }),
    mukhyaId: z.coerce.number({ message: 'मुख्य लेखाशीर्ष निवडा' }).int().positive('मुख्य लेखाशीर्ष निवडा'),
    upId: optId,
    subAccount: optStr(150),
    accountHeadNo: optStr(50),
    prev2Actual: amt,
    prevActual: amt,
    panchayatEstimate: amt,
    approvedEstimate: amt,
    openingBalance: amt,
    bdoRemark: optStr(255),
  })
  .superRefine((b, ctx) => {
    if (!b.upId && !b.subAccount) ctx.addIssue({ code: 'custom', path: ['upId'], message: 'उप लेखाशीर्ष निवडा किंवा पोटखाते नाव लिहा' });
  });

const base = (gpId) =>
  db('n1_budget_lines as l')
    .join('financial_years as f', 'f.id', 'l.financial_year_id')
    .join('m_fund_names as fd', 'fd.id', 'l.fund_id')
    .leftJoin('m_mukhya_lekhashirsh as mk', 'mk.id', 'l.mukhya_id') // lines migrated from the old system may have none
    .leftJoin('m_up_lekhashirsh as up', 'up.id', 'l.up_id')
    .where('l.grampanchayat_id', gpId)
    .whereNull('l.deleted_at');
const SELECT = ['l.*', 'f.label as fy_label', 'fd.name as fund_name', 'mk.name as mukhya_name', 'up.name as up_name', 'up.account_head_no as up_head_no'];

const reserves = (r) => (r.kind === 'kharch' ? C.BUDGET_RESERVES.map((x) => ({ key: x.key, label: x.label, pct: x.pct, amount: R(Math.round((P(r.approved_estimate) * x.pct) / 100)) })) : []);

const toLine = (r, actual = null) => ({
  id: r.id,
  financialYearId: r.financial_year_id,
  financialYear: r.fy_label,
  fundId: r.fund_id,
  fund: r.fund_name,
  kind: r.kind,
  kindLabel: r.kind === 'jama' ? 'जमा' : 'खर्च',
  mukhyaId: r.mukhya_id,
  mukhya: r.mukhya_name,
  upId: r.up_id,
  up: r.up_name,
  subAccount: r.sub_account,
  account: r.up_name || r.sub_account,
  accountHeadNo: r.account_head_no || r.up_head_no,
  isNewAccount: !r.up_id,
  prev2Actual: num(r.prev2_actual),
  prevActual: num(r.prev_actual),
  panchayatEstimate: num(r.panchayat_estimate),
  approvedEstimate: num(r.approved_estimate),
  openingBalance: num(r.opening_balance),
  reserves: reserves(r),
  actual, // this year's receipts (जमा) or payments (खर्च) on the account, when known
  bdoRemark: r.bdo_remark,
  status: r.status,
  statusLabel: { draft: 'प्रमाणित नाही', approved: 'प्रमाणित', rejected: 'फेटाळले' }[r.status],
  meetingDate: r.meeting_date,
  meetingResolutionNo: r.meeting_resolution_no,
  meetingRemark: r.meeting_remark,
  sabhaDate: r.sabha_date,
  sabhaResolutionNo: r.sabha_resolution_no,
  sabhaRemark: r.sabha_remark,
  decidedAt: r.decided_at,
  updatedAt: r.updated_at,
});

const pairKey = (r) => `${r.financial_year_id}:${r.fund_id}`;

/** Actual of a line's own account head, year and fund; null when the line has no उप लेखाशीर्ष to match on. */
const lineActual = (actuals, r) => (r.up_id ? R(actuals.get(pairKey(r)).get(`${r.kind}:${r.up_id}`)?.paise || 0) : null);

/** Lines with their actual amount (classify.js, same rules as नमुना ३) — works when the list spans several years and funds. */
async function withActuals(gpId, rows) {
  const pairs = new Map(rows.map((r) => [pairKey(r), { financialYearId: r.financial_year_id, fundId: r.fund_id }]));
  const actuals = await yearActuals(gpId, [...pairs.values()]);
  return rows.map((r) => toLine(r, lineActual(actuals, r)));
}

/**
 * Money in `actuals` that belongs to none of the counted `rows`: heads (or whole funds) without a budget
 * line, and receipts with no account head (न११, दंड, नोटिस फी, सूट). One entry per fund and head.
 */
async function otherActuals(actuals, rows, kind) {
  const listed = new Set(rows.filter((r) => r.up_id && r.status !== 'rejected').map((r) => `${pairKey(r)}:${r.kind}:${r.up_id}`));
  const found = new Map();
  for (const [pair, actual] of actuals) {
    const fundId = Number(pair.split(':')[1]);
    for (const [key, a] of actual) {
      if ((kind && a.kind !== kind) || listed.has(`${pair}:${key}`)) continue;
      const id = `${fundId}:${key}`;
      const cur = found.get(id) || { ...a, fundId, paise: 0 };
      cur.paise += a.paise;
      found.set(id, cur);
    }
  }
  const all = [...found.values()];
  const namesOf = async (table, ids) => Object.fromEntries((await db(table).whereIn('id', ids).select('id', 'name')).map((x) => [x.id, x.name]));
  const [names, funds] = await Promise.all([namesOf('m_up_lekhashirsh', all.map((a) => a.upId).filter(Boolean)), namesOf('m_fund_names', all.map((a) => a.fundId))]);
  return [...found.entries()]
    .map(([key, a]) => ({ key, kind: a.kind, kindLabel: a.kind === 'jama' ? 'जमा' : 'खर्च', name: a.upId ? names[a.upId] || `खाते #${a.upId}` : a.label, fund: funds[a.fundId], amount: R(a.paise) }))
    .sort((x, y) => x.kind.localeCompare(y.kind));
}

async function getLine(gpId, id) {
  const r = await base(gpId).where('l.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('अंदाजपत्रक नोंद सापडली नाही');
  return (await withActuals(gpId, [r]))[0];
}

async function checkRefs(gpId, b, excludeId) {
  if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  if (!(await db('m_fund_names').where('id', b.fundId).whereNull('deleted_at').first('id'))) throw ApiError.validation([{ field: 'fundId', message: 'फंड सापडला नाही' }]);
  const mk = await db('m_mukhya_lekhashirsh').where('id', b.mukhyaId).whereNull('deleted_at').first('id', 'transaction_type');
  if (!mk) throw ApiError.validation([{ field: 'mukhyaId', message: 'मुख्य लेखाशीर्ष सापडले नाही' }]);
  if (mk.transaction_type && mk.transaction_type !== b.kind) throw ApiError.validation([{ field: 'mukhyaId', message: `${b.kind === 'jama' ? 'जमा' : 'खर्च'} प्रकारचे मुख्य लेखाशीर्ष निवडा` }]);
  if (b.upId) {
    const up = await db('m_up_lekhashirsh').where('id', b.upId).whereNull('deleted_at').first('id', 'mukhya_id');
    if (!up) throw ApiError.validation([{ field: 'upId', message: 'उप लेखाशीर्ष सापडले नाही' }]);
    if (up.mukhya_id && up.mukhya_id !== b.mukhyaId) throw ApiError.validation([{ field: 'upId', message: 'हे उप लेखाशीर्ष निवडलेल्या मुख्य लेखाशीर्षाचे नाही' }]);
  }
  // one line per account head per year / fund / side
  const dup = db('n1_budget_lines').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId, fund_id: b.fundId, kind: b.kind, mukhya_id: b.mukhyaId }).whereNull('deleted_at');
  if (b.upId) dup.where('up_id', b.upId);
  else dup.whereNull('up_id').where('sub_account', b.subAccount);
  if (excludeId) dup.whereNot('id', excludeId);
  if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: b.upId ? 'upId' : 'subAccount', message: 'या खात्याची या वर्षाची अंदाजपत्रक नोंद आधीच आहे' }]);
}

const cols = (b) => ({
  financial_year_id: b.financialYearId, fund_id: b.fundId, kind: b.kind, mukhya_id: b.mukhyaId, up_id: b.upId, sub_account: b.upId ? null : b.subAccount, account_head_no: b.upId ? null : b.accountHeadNo,
  prev2_actual: b.prev2Actual, prev_actual: b.prevActual, panchayat_estimate: b.panchayatEstimate, approved_estimate: b.approvedEstimate, opening_balance: b.openingBalance, bdo_remark: b.bdoRemark,
});

/* ---- routes ---- */
const listQuery = listQuerySchema.extend({ financialYearId: optionalId, fundId: optionalId, kind: z.preprocess(blank, z.enum(['jama', 'kharch']).optional()), lineStatus: z.preprocess(blank, z.enum(['draft', 'approved', 'rejected']).optional()) });
const applyFilters = (q) => (qb) => {
  if (q.financialYearId) qb.where('l.financial_year_id', q.financialYearId);
  if (q.fundId) qb.where('l.fund_id', q.fundId);
  if (q.kind) qb.where('l.kind', q.kind);
  if (q.lineStatus) qb.where('l.status', q.lineStatus);
};

router.get('/lines', allow([...C.PERM.n1Budget, ...C.PERM.n1Approve], 'list'), validate({ query: listQuery }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base: () => base(req.gp.id),
      select: SELECT,
      searchColumns: ['mk.name', 'up.name', 'l.sub_account', 'fd.name'],
      sortMap: { id: 'l.id', mukhya: 'mk.name', account: db.raw('coalesce(up.name, l.sub_account)'), approvedEstimate: 'l.approved_estimate', status: 'l.status', fund: 'fd.name' },
      defaultSort: 'l.id',
      statusColumn: 'l.is_active',
      applyFilters: applyFilters(q),
      mapRows: (rows) => withActuals(req.gp.id, rows),
    },
    q,
  );
  ok(res, data, meta);
});

router.get('/lines/:id', allow([...C.PERM.n1Budget, ...C.PERM.n1Approve], 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getLine(req.gp.id, req.valid.params.id)));

router.post('/lines', allow(C.PERM.n1Budget, 'create'), validate({ body: lineSchema }), async (req, res) => {
  const b = req.valid.body;
  await checkRefs(req.gp.id, b);
  const id = await insertId(db('n1_budget_lines').insert({ ...cols(b), grampanchayat_id: req.gp.id, created_by: req.user.id, updated_by: req.user.id }));
  created(res, await getLine(req.gp.id, id), 'अंदाजपत्रक नोंद जोडली');
});

router.put('/lines/:id', allow(C.PERM.n1Budget, 'edit'), validate({ params: idParam, body: lineSchema }), async (req, res) => {
  const id = req.valid.params.id;
  const cur = await db('n1_budget_lines').where({ id, grampanchayat_id: req.gp.id }).whereNull('deleted_at').first('id', 'status');
  if (!cur) throw ApiError.notFound('अंदाजपत्रक नोंद सापडली नाही');
  if (cur.status === 'approved') throw ApiError.conflict('प्रमाणित केलेली नोंद बदलता येत नाही');
  await checkRefs(req.gp.id, req.valid.body, id);
  // an edited line goes back to draft so it is certified again
  await db('n1_budget_lines').where('id', id).update({ ...cols(req.valid.body), status: 'draft', decided_at: null, decided_by: null, updated_by: req.user.id });
  ok(res, await getLine(req.gp.id, id), undefined, 'अंदाजपत्रक नोंद अद्ययावत केली');
});

router.delete('/lines/:id', allow(C.PERM.n1Budget, 'delete'), validate({ params: idParam }), async (req, res) => {
  const id = req.valid.params.id;
  const cur = await db('n1_budget_lines').where({ id, grampanchayat_id: req.gp.id }).whereNull('deleted_at').first('id', 'status');
  if (!cur) throw ApiError.notFound('अंदाजपत्रक नोंद सापडली नाही');
  if (cur.status === 'approved') throw ApiError.conflict('प्रमाणित केलेली नोंद हटवता येत नाही');
  await db('n1_budget_lines').where('id', id).update({ deleted_at: new Date(), updated_by: req.user.id });
  ok(res, {}, undefined, 'Deleted');
});

const approveSchema = z.object({
  meetingDate: date('ग्रामपंचायत मासिक सभा दिनांक आवश्यक'),
  meetingResolutionNo: z.string({ message: 'मासिक सभा ठराव क्रमांक आवश्यक' }).trim().min(1, 'मासिक सभा ठराव क्रमांक आवश्यक').max(60),
  meetingRemark: optStr(255),
  sabhaDate: date('ग्रामसभा दिनांक आवश्यक'),
  sabhaResolutionNo: z.string({ message: 'ग्रामसभा ठराव क्रमांक आवश्यक' }).trim().min(1, 'ग्रामसभा ठराव क्रमांक आवश्यक').max(60),
  sabhaRemark: optStr(255),
  ids: z.array(z.coerce.number().int().positive()).min(1, 'किमान एक नोंद निवडा').max(500),
});

/** अंदाजपत्रक प्रमाणित — certify the chosen draft lines with the two resolutions. */
router.post('/approve', allow(C.PERM.n1Approve, 'edit'), validate({ body: approveSchema }), async (req, res) => {
  const b = req.valid.body;
  const n = await db('n1_budget_lines')
    .where({ grampanchayat_id: req.gp.id, status: 'draft' })
    .whereNull('deleted_at')
    .whereIn('id', b.ids)
    .update({
      status: 'approved', meeting_date: b.meetingDate, meeting_resolution_no: b.meetingResolutionNo, meeting_remark: b.meetingRemark,
      sabha_date: b.sabhaDate, sabha_resolution_no: b.sabhaResolutionNo, sabha_remark: b.sabhaRemark, decided_at: new Date(), decided_by: req.user.id, updated_by: req.user.id,
    });
  ok(res, { approved: n }, undefined, `${n} नोंदी प्रमाणित केल्या`);
});

router.post('/reject', allow(C.PERM.n1Approve, 'edit'), validate({ body: z.object({ ids: z.array(z.coerce.number().int().positive()).min(1).max(500), remark: z.string({ message: 'कारण आवश्यक' }).trim().min(3, 'फेटाळण्याचे कारण लिहा').max(255) }) }), async (req, res) => {
  const b = req.valid.body;
  const n = await db('n1_budget_lines').where({ grampanchayat_id: req.gp.id, status: 'draft' }).whereNull('deleted_at').whereIn('id', b.ids).update({ status: 'rejected', meeting_remark: b.remark, decided_at: new Date(), decided_by: req.user.id, updated_by: req.user.id });
  ok(res, { rejected: n }, undefined, `${n} नोंदी फेटाळल्या`);
});

/** अंदाजपत्रकातील विवरणपत्रक — lines of a year grouped by मुख्य लेखाशीर्ष with totals and actuals. */
router.get('/report', allow(C.PERM.n1Report, 'list'), validate({ query: z.object({ financialYearId: optionalId, kind: z.preprocess(blank, z.enum(['jama', 'kharch']).optional()), fundId: optionalId, approvedOnly: z.enum(['true', 'false']).optional() }) }), async (req, res) => {
  const q = req.valid.query;
  // no year chosen → every year, one block per year
  const rows = await base(req.gp.id)
    .modify((qb) => {
      if (q.financialYearId) qb.where('l.financial_year_id', q.financialYearId);
      if (q.kind) qb.where('l.kind', q.kind);
      if (q.fundId) qb.where('l.fund_id', q.fundId);
      // like the old report, rejected lines are listed too (marked); they are left out of every total below
      if (q.approvedOnly === 'true') qb.where('l.status', 'approved');
    })
    .orderBy('f.start_date')
    .orderBy('l.kind')
    .orderBy('mk.sort_order')
    .orderBy('mk.name')
    .orderBy('up.sort_order')
    .orderBy('l.id')
    .select(SELECT, 'mk.sort_order as mk_sort', 'up.sort_order as up_sort');
  // every fund with money in it, so spending from a fund that has no budget lines still shows (otherActuals)
  const fundIds = q.fundId ? [q.fundId] : [...new Set([...rows.map((r) => r.fund_id), ...(await fundsInUse(req.gp.id))])];
  const yearIds = [...new Set(rows.map((r) => r.financial_year_id))];
  const actuals = await yearActuals(req.gp.id, yearIds.flatMap((financialYearId) => fundIds.map((fundId) => ({ financialYearId, fundId }))));
  const lines = rows.map((r) => toLine(r, lineActual(actuals, r)));
  const KEYS = ['prev2Actual', 'prevActual', 'panchayatEstimate', 'approvedEstimate', 'openingBalance'];
  const sum = (list, k) => R(list.reduce((s, l) => s + P(l[k]), 0));
  const counted = (list) => list.filter((l) => l.status !== 'rejected');
  const totalsOf = (all) => { const list = counted(all); return { ...Object.fromEntries(KEYS.map((k) => [k, sum(list, k)])), actual: R(list.reduce((s, l) => s + P(l.actual || 0), 0)) }; };
  const groups = [];
  for (const l of lines) {
    let g = groups.find((x) => x.financialYearId === l.financialYearId && x.kind === l.kind && x.mukhyaId === l.mukhyaId);
    if (!g) groups.push((g = { financialYearId: l.financialYearId, financialYear: l.financialYear, kind: l.kind, kindLabel: l.kindLabel, mukhyaId: l.mukhyaId, mukhya: l.mukhya, lines: [] }));
    g.lines.push(l);
  }
  for (const g of groups) g.totals = totalsOf(g.lines);
  ok(res, {
    gp: req.gp,
    groups,
    totals: { jama: totalsOf(lines.filter((l) => l.kind === 'jama')), kharch: totalsOf(lines.filter((l) => l.kind === 'kharch')), all: totalsOf(lines) },
    otherActuals: await otherActuals(actuals, rows, q.kind), // not part of any total above
    reserves: C.BUDGET_RESERVES.map((x) => ({ ...x, amount: R(Math.round((P(sum(counted(lines.filter((l) => l.kind === 'kharch')), 'approvedEstimate')) * x.pct) / 100)) })),
  });
});

module.exports = { router };
