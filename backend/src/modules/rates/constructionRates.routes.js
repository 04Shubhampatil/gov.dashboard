const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const ApiError = require('../../utils/ApiError');
const { bool, num } = require('../../utils/helpers');

const router = Router();
const M = 'construction-rate';

const base = () =>
  db('construction_rates as c')
    .join('financial_years as f', 'f.id', 'c.financial_year_id')
    .join('districts as d', 'd.id', 'c.district_id')
    .join('m_milkat_types as m', 'm.id', 'c.milkat_type_id');

const SELECT = ['c.*', 'f.label as fy_label', 'd.name_en as d_name_en', 'd.name_mr as d_name_mr', 'm.name as m_name'];

const toRate = (r) => ({
  id: r.id,
  financialYearId: r.financial_year_id,
  financialYear: { id: r.financial_year_id, label: r.fy_label },
  districtId: r.district_id,
  district: { id: r.district_id, nameEn: r.d_name_en, nameMr: r.d_name_mr },
  milkatTypeId: r.milkat_type_id,
  milkatType: { id: r.milkat_type_id, name: r.m_name },
  minRate: num(r.min_rate),
  maxRate: num(r.max_rate),
  rate: num(r.rate),
  isActive: bool(r.is_active),
});

const money = z.coerce.number().min(0).max(9_999_999_999);
const rateFields = z
  .object({ rate: money, minRate: money, maxRate: money })
  .refine((r) => r.minRate <= r.maxRate, { path: ['maxRate'], message: 'Max rate must be ≥ min rate' });

const bulkBody = z.object({
  financialYearId: z.coerce.number().int().positive(),
  districtId: z.coerce.number().int().positive(),
  rates: z.array(z.object({ milkatTypeId: z.coerce.number().int().positive() }).and(rateFields)).min(1).max(200),
});

async function getRate(id) {
  const row = await base().where('c.id', id).first(SELECT);
  if (!row) throw ApiError.notFound('Construction rate not found');
  return toRate(row);
}

router.get('/', authorize(M, 'list'), validate({ query: listQuerySchema.extend({ financialYearId: optionalId, districtId: optionalId, milkatTypeId: optionalId }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base,
      select: SELECT,
      searchColumns: ['f.label', 'd.name_en', 'd.name_mr', 'm.name'],
      sortMap: { id: 'c.id', financialYear: 'f.label', district: 'd.name_en', milkatType: 'm.name', rate: 'c.rate' },
      defaultSort: 'c.id',
      statusColumn: 'c.is_active',
      applyFilters: (qb) => {
        if (q.financialYearId) qb.where('c.financial_year_id', q.financialYearId);
        if (q.districtId) qb.where('c.district_id', q.districtId);
        if (q.milkatTypeId) qb.where('c.milkat_type_id', q.milkatTypeId);
      },
      map: toRate,
    },
    q,
  );
  ok(res, data, meta);
});

router.get('/:id', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getRate(req.valid.params.id)));

/** Upsert one rate per milkat type for a (year, district) pair — mirrors the original single-form entry. */
router.post('/bulk', authorize(M, 'create'), validate({ body: bulkBody }), async (req, res) => {
  const { financialYearId, districtId, rates } = req.valid.body;
  const [fy, district] = await Promise.all([db('financial_years').where('id', financialYearId).first('id'), db('districts').where('id', districtId).first('id')]);
  const details = [];
  if (!fy) details.push({ field: 'financialYearId', message: 'Financial year does not exist' });
  if (!district) details.push({ field: 'districtId', message: 'District does not exist' });
  if (details.length) throw ApiError.validation(details);

  const rows = rates.map((r) => ({
    financial_year_id: financialYearId,
    district_id: districtId,
    milkat_type_id: r.milkatTypeId,
    rate: r.rate,
    min_rate: r.minRate ?? null,
    max_rate: r.maxRate ?? null,
    created_by: req.user.id,
    updated_by: req.user.id,
  }));
  await db('construction_rates').insert(rows).onConflict(['financial_year_id', 'district_id', 'milkat_type_id']).merge(['rate', 'min_rate', 'max_rate', 'updated_by']);
  ok(res, { saved: rows.length }, undefined, 'Saved');
});

router.put('/:id', authorize(M, 'edit'), validate({ params: idParam, body: rateFields }), async (req, res) => {
  await getRate(req.valid.params.id);
  const b = req.valid.body;
  await db('construction_rates').where('id', req.valid.params.id).update({ rate: b.rate, min_rate: b.minRate ?? null, max_rate: b.maxRate ?? null, updated_by: req.user.id });
  ok(res, await getRate(req.valid.params.id), undefined, 'Updated');
});

router.delete('/:id', authorize(M, 'delete'), validate({ params: idParam }), async (req, res) => {
  await getRate(req.valid.params.id);
  await db('construction_rates').where('id', req.valid.params.id).del();
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
