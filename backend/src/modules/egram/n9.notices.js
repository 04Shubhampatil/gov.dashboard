const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { idParam, optionalId } = require('../../utils/list');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const C = require('./constants');
const { insertId } = require('../../db/dialect');

/**
 * कर मागणी बिल नोटीस — कलम १२९ (२), and जप्तीचे अधिपत्र — कलम १२९ (३).
 * A notice goes to properties with a pending नमुना ९ demand; a जप्ती only to those that already got a १२९/२ notice.
 * The fee (एकरकमी नोटीस रक्कम) is added to each demand's नोटीस फी, and taken off again when the notice is deleted.
 */
const KINDS = ['notice', 'japti'];
/** The notice gives this many days to pay, so a warrant can only be dated after them. */
const NOTICE_DAYS = 30;
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const permOf = (kind) => (kind === 'japti' ? C.PERM.n9Japti : C.PERM.n9Notice);
const allowKind = (pick, action) => (req, res, next) => allow(permOf(pick(req)), action)(req, res, next);
const paise = (v) => Math.round(Number(v || 0) * 100);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const invalid = (field, message) => ApiError.validation([{ field, message }]);

/** Built by n9.js, which owns the demand figures. */
module.exports = ({ reportRows, collectedFor, demandTotalP }) => {
  const router = Router({ mergeParams: true });

  const base = (gpId) => db('n9_notices as x').join('financial_years as f', 'f.id', 'x.financial_year_id').leftJoin('gp_wards as w', 'w.id', 'x.ward_id').where('x.grampanchayat_id', gpId).whereNull('x.deleted_at');
  const SELECT = ['x.*', 'f.label as fy_label', 'w.ward_no', 'w.name as ward_name'];
  const toApi = (r) => ({ id: r.id, kind: r.kind, financialYearId: r.financial_year_id, financialYear: r.fy_label, noticeDate: r.notice_date, resolutionNo: r.resolution_no, fund: r.fund, fee: num(r.fee), ward: r.ward_no ? `${r.ward_no} · ${r.ward_name}` : 'सर्व वॉर्ड', createdAt: r.created_at });
  const query = z.object({ kind: z.enum(KINDS) });

  /** Date of the last notice of `kind` per demand of the year. */
  async function noticed(gpId, financialYearId, kind) {
    const rows = await base(gpId).join('n9_notice_items as i', 'i.notice_id', 'x.id').where({ 'x.financial_year_id': financialYearId, 'x.kind': kind }).orderBy('x.notice_date').select('i.demand_id', 'x.notice_date');
    return Object.fromEntries(rows.map((r) => [r.demand_id, String(r.notice_date).slice(0, 10)]));
  }

  router.get('/', allowKind((r) => r.query.kind, 'list'), validate({ query }), async (req, res) => {
    const rows = await base(req.gp.id).where('x.kind', req.valid.query.kind).orderBy('x.id', 'desc').select(SELECT);
    const items = rows.length ? await db('n9_notice_items').whereIn('notice_id', rows.map((r) => r.id)).groupBy('notice_id').select('notice_id', db.raw('count(*) as c'), db.raw('sum(amount) as a')) : [];
    const of = (id) => items.find((i) => i.notice_id === id);
    ok(res, rows.map((r) => ({ ...toApi(r), count: Number(of(r.id)?.c || 0), amount: num(of(r.id)?.a) || 0 })));
  });

  /** Demands that can get this notice now. */
  router.get('/eligible', allowKind((r) => r.query.kind, 'list'), validate({ query: query.extend({ financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'), wardId: optionalId }) }), async (req, res) => {
    const q = req.valid.query;
    const [rows, first, own] = await Promise.all([reportRows(req.gp.id, q), noticed(req.gp.id, q.financialYearId, 'notice'), noticed(req.gp.id, q.financialYearId, q.kind)]);
    ok(res, rows.filter((r) => r.pending > 0 && (q.kind === 'notice' || first[r.id])).map((r) => ({ id: r.id, propertyNo: r.propertyNo, ward: r.ward, owner: r.owner, total: r.total, collected: r.collected, pending: r.pending, noticeDate: first[r.id] || null, already: own[r.id] || null })));
  });

  router.get('/:id', (req, res, next) => allow([...C.PERM.n9Notice, ...C.PERM.n9Japti], 'view')(req, res, next), validate({ params: idParam }), async (req, res) => {
    const r = await base(req.gp.id).where('x.id', req.valid.params.id).first(SELECT);
    if (!r) throw ApiError.notFound('नोटीस सापडली नाही');
    const items = await db('n9_notice_items').where('notice_id', r.id).orderBy('id').select('amount', 'heads');
    ok(res, { gp: req.gp, ...toApi(r), rows: items.map((i) => ({ ...JSON.parse(i.heads), amount: num(i.amount) })) });
  });

  const body = z.object({
    kind: z.enum(KINDS),
    financialYearId: z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा'),
    wardId: z.preprocess((v) => (v === '' || v === null ? undefined : v), optionalId).transform((v) => v ?? null),
    noticeDate: z.string({ message: 'हुकुम दिनांक निवडा' }).regex(/^\d{4}-\d{2}-\d{2}$/, 'हुकुम दिनांक निवडा'),
    resolutionNo: z.string({ message: 'ठराव क्रमांक आवश्यक' }).trim().min(1, 'ठराव क्रमांक आवश्यक').max(60),
    fund: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(60).nullish()).transform((v) => v ?? null),
    fee: z.coerce.number({ message: 'नोटीस रक्कम भरा' }).min(0).max(100000).multipleOf(0.01).default(0),
    demandIds: z.array(z.coerce.number().int().positive()).min(1, 'किमान एक मालमत्ता निवडा').max(2000),
  });

  router.post('/', allowKind((r) => r.body?.kind, 'create'), validate({ body }), async (req, res) => {
    const b = req.valid.body;
    const gpId = req.gp.id;
    if (b.noticeDate > today()) throw invalid('noticeDate', 'हुकुम दिनांक पुढचा नको');
    const wanted = new Set(b.demandIds);
    const [all, first] = await Promise.all([reportRows(gpId, { financialYearId: b.financialYearId }), noticed(gpId, b.financialYearId, 'notice')]);
    const rows = all.filter((r) => wanted.has(r.id));
    if (rows.length !== wanted.size) throw invalid('demandIds', 'काही मागण्या या वर्षातील नाहीत — यादी पुन्हा उघडा');
    for (const r of rows) {
      if (r.pending <= 0) throw invalid('demandIds', `मालमत्ता ${r.propertyNo}: बाकी नाही`);
      if (b.kind === 'japti' && !first[r.id]) throw invalid('demandIds', `मालमत्ता ${r.propertyNo}: आधी १२९ (२) नोटीस काढा`);
      if (b.kind === 'japti' && b.noticeDate <= addDays(first[r.id], NOTICE_DAYS)) throw invalid('noticeDate', `मालमत्ता ${r.propertyNo}: नोटीसचे ${NOTICE_DAYS} दिवस पूर्ण झालेले नाहीत`);
    }
    const id = await db.transaction(async (trx) => {
      const nid = await insertId(trx('n9_notices').insert({ grampanchayat_id: gpId, kind: b.kind, financial_year_id: b.financialYearId, ward_id: b.wardId, notice_date: b.noticeDate, resolution_no: b.resolutionNo, fund: b.fund, fee: b.fee, created_by: req.user.id, updated_by: req.user.id }));
      const locked = await trx('n9_demands').whereIn('id', [...wanted]).forUpdate();
      const got = await collectedFor([...wanted], trx);
      for (const d of locked) {
        if (b.fee) {
          d.notice_fee = (paise(d.notice_fee) + paise(b.fee)) / 100;
          d.total = demandTotalP(d) / 100;
          await trx('n9_demands').where('id', d.id).update({ notice_fee: d.notice_fee, total: d.total, updated_by: req.user.id });
        }
        const r = rows.find((x) => x.id === d.id);
        const heads = { propertyNo: r.propertyNo, owner: r.owner, occupant: r.occupant, ward: r.ward, road: r.road, heads: r.heads.map((h) => ({ key: h.key, label: h.label, pending: h.pending })), penalty: (paise(r.penaltyOld.pending) + paise(r.penaltyCurrent.pending)) / 100, noticeFee: (paise(r.noticeFee.pending) + paise(b.fee)) / 100, discount: r.discount.pending, firstNotice: first[r.id] || null };
        await trx('n9_notice_items').insert({ grampanchayat_id: gpId, notice_id: nid, demand_id: d.id, amount: (paise(d.total) - (got[d.id]?.amount || 0)) / 100, heads: JSON.stringify(heads), created_by: req.user.id, updated_by: req.user.id });
      }
      return nid;
    });
    created(res, { id }, `${rows.length} ${b.kind === 'japti' ? 'जप्ती अधिपत्रे' : 'नोटिसा'} तयार झाल्या`);
  });

  router.delete('/:id', (req, res, next) => allow([...C.PERM.n9Notice, ...C.PERM.n9Japti], 'delete')(req, res, next), validate({ params: idParam }), async (req, res) => {
    await db.transaction(async (trx) => {
      const n = await trx('n9_notices').where({ id: req.valid.params.id, grampanchayat_id: req.gp.id }).whereNull('deleted_at').forUpdate().first();
      if (!n) throw ApiError.notFound('नोटीस सापडली नाही');
      const demandIds = await trx('n9_notice_items').where('notice_id', n.id).pluck('demand_id');
      if (n.kind === 'notice') {
        const later = await trx('n9_notice_items as i').join('n9_notices as x', 'x.id', 'i.notice_id').where({ 'x.kind': 'japti', 'x.financial_year_id': n.financial_year_id }).whereNull('x.deleted_at').whereIn('i.demand_id', demandIds).first('i.id');
        if (later) throw ApiError.conflict('या नोटीसवर जप्ती अधिपत्र काढलेले आहे — आधी ते हटवा');
      }
      if (num(n.fee)) {
        const got = await collectedFor(demandIds, trx);
        for (const d of await trx('n9_demands').whereIn('id', demandIds).forUpdate()) {
          const left = paise(d.notice_fee) - paise(n.fee);
          if (left < (got[d.id]?.notice_fee || 0)) throw ApiError.conflict('नोटीस फी वसूल झालेली आहे (किंवा मागणीत बदलली आहे); नोटीस हटवता येणार नाही');
          d.notice_fee = left / 100;
          await trx('n9_demands').where('id', d.id).update({ notice_fee: d.notice_fee, total: demandTotalP(d) / 100, updated_by: req.user.id });
        }
      }
      await trx('n9_notice_items').where('notice_id', n.id).del();
      await trx('n9_notices').where('id', n.id).update({ deleted_at: new Date(), updated_by: req.user.id });
    });
    ok(res, {}, undefined, 'Deleted');
  });

  return router;
};
