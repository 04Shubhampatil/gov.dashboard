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
const C = require('./constants');
const { insertId } = require('../../db/dialect');

/**
 * नमुना १ — अंदाजपत्रक. Budget lines are drafted per account head, then certified with the
 * monthly-meeting and gram-sabha resolutions (or rejected). The report also shows what has actually
 * come in (नमुना ७ receipts) or gone out (नमुना १२ issued vouchers) against each head this year.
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
  actual, // this year's receipts (जमा) or issued vouchers (खर्च) on the account, when known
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

/** Actual money on each account head this year: receipts for जमा, issued vouchers for खर्च. */
async function actualsFor(gpId, fyId, rows) {
  const upIds = [...new Set(rows.map((r) => r.up_id).filter(Boolean))];
  if (!upIds.length) return {};
  const [rec, vou] = await Promise.all([
    db('n7_receipts').where({ grampanchayat_id: gpId, financial_year_id: fyId }).whereNull('cancelled_at').whereIn('account_id', upIds).groupBy('account_id').select('account_id', db.raw('coalesce(sum(amount),0) as a')),
    db('n12_vouchers').where({ grampanchayat_id: gpId, financial_year_id: fyId }).whereNull('cancelled_at').whereNotNull('issued_date').whereIn('account_id', upIds).groupBy('account_id').select('account_id', db.raw('coalesce(sum(paid_amount),0) as a')),
  ]);
  const m = {};
  for (const r of rec) m[`jama:${r.account_id}`] = num(r.a);
  for (const v of vou) m[`kharch:${v.account_id}`] = num(v.a);
  return m;
}

/** Lines with their own year's actual amount — works when the list spans several years. */
async function withActuals(gpId, rows) {
  const years = [...new Set(rows.map((r) => r.financial_year_id))];
  const maps = Object.fromEntries(await Promise.all(years.map(async (fy) => [fy, await actualsFor(gpId, fy, rows.filter((r) => r.financial_year_id === fy))])));
  return rows.map((r) => toLine(r, r.up_id ? maps[r.financial_year_id][`${r.kind}:${r.up_id}`] ?? 0 : null));
}

async function getLine(gpId, id) {
  const r = await base(gpId).where('l.id', id).first(SELECT);
  if (!r) throw ApiError.notFound('अंदाजपत्रक नोंद सापडली नाही');
  const act = await actualsFor(gpId, r.financial_year_id, [r]);
  return toLine(r, r.up_id ? act[`${r.kind}:${r.up_id}`] ?? 0 : null);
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
  const lines = await withActuals(req.gp.id, rows);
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
    reserves: C.BUDGET_RESERVES.map((x) => ({ ...x, amount: R(Math.round((P(sum(counted(lines.filter((l) => l.kind === 'kharch')), 'approvedEstimate')) * x.pct) / 100)) })),
  });
});

module.exports = { router };
