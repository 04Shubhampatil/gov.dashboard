const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/auth');
const { ok } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const ApiError = require('../../utils/ApiError');
const { num } = require('../../utils/helpers');

/**
 * आरोग्य व दिवाबत्ती कर — health & street-light tax rates.
 * One entry per district × financial year × tax type × area slab, with min/max rate,
 * recorded against a Gram Sabha resolution (ठराव दिनांक / क्रमांक). Same as the legacy form.
 */
const router = Router();
const M = 'light-water-tax';

const SLABS = [
  { fromSqft: 1, toSqft: 300 },
  { fromSqft: 301, toSqft: 700 },
  { fromSqft: 701, toSqft: 9999 },
];
const TAX_TYPES = { arogya: 'आरोग्य कर', light: 'दिवाबत्ती कर' };

const base = () =>
  db('light_water_taxes as l')
    .join('districts as d', 'd.id', 'l.district_id')
    .join('financial_years as f', 'f.id', 'l.financial_year_id');

const SELECT = ['l.*', 'd.name_en as d_name_en', 'd.name_mr as d_name_mr', 'f.label as fy_label'];

const toRow = (r) => ({
  id: r.id,
  districtId: r.district_id,
  district: { id: r.district_id, nameEn: r.d_name_en, nameMr: r.d_name_mr },
  financialYearId: r.financial_year_id,
  financialYear: { id: r.financial_year_id, label: r.fy_label },
  resolutionDate: r.resolution_date,
  resolutionNo: r.resolution_no,
  taxType: r.tax_type,
  taxTypeLabel: TAX_TYPES[r.tax_type],
  fromSqft: r.from_sqft,
  toSqft: r.to_sqft,
  minRate: num(r.min_rate),
  maxRate: num(r.max_rate),
});

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const money = z.coerce.number({ message: 'Enter a rate' }).min(0).max(9_999_999_999);
const resolutionNo = z.string().trim().min(1, 'ठराव क्रमांक आवश्यक').max(60).regex(/^[ऀ-ॿa-zA-Z0-9\s\-/]+$/, 'Invalid resolution number');
const minMax = (s) => s.refine((r) => r.minRate <= r.maxRate, { path: ['maxRate'], message: 'कमाल दर किमान दरापेक्षा कमी असू शकत नाही' });

const bulkBody = z.object({
  districtId: z.coerce.number().int().positive(),
  financialYearId: z.coerce.number().int().positive(),
  resolutionDate: date,
  resolutionNo,
  rates: z
    .array(minMax(z.object({ taxType: z.enum(['arogya', 'light']), fromSqft: z.coerce.number().int(), toSqft: z.coerce.number().int(), minRate: money, maxRate: money })))
    .min(1)
    .max(SLABS.length * 2),
});

async function getRow(id) {
  const row = await base().where('l.id', id).first(SELECT);
  if (!row) throw ApiError.notFound('Rate not found');
  return toRow(row);
}

router.get('/slabs', (_req, res) => ok(res, SLABS));

router.get('/', authorize(M, 'list'), validate({ query: listQuerySchema.extend({ districtId: optionalId, financialYearId: optionalId, taxType: z.enum(['arogya', 'light']).optional() }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base,
      select: SELECT,
      searchColumns: ['d.name_en', 'd.name_mr', 'f.label', 'l.resolution_no'],
      sortMap: { id: 'l.id', district: 'd.name_en', financialYear: 'f.label', taxType: 'l.tax_type', fromSqft: 'l.from_sqft', minRate: 'l.min_rate', maxRate: 'l.max_rate' },
      defaultSort: 'l.id',
      statusColumn: db.raw('1'),
      applyFilters: (qb) => {
        if (q.districtId) qb.where('l.district_id', q.districtId);
        if (q.financialYearId) qb.where('l.financial_year_id', q.financialYearId);
        if (q.taxType) qb.where('l.tax_type', q.taxType);
      },
      map: toRow,
    },
    { ...q, status: 'all' },
  );
  ok(res, data, meta);
});

router.get('/:id', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getRow(req.valid.params.id)));

/** Saves the whole grid (both tax types × 3 slabs) for one district + year in one call; re-saving updates. */
router.post('/bulk', authorize(M, 'create'), validate({ body: bulkBody }), async (req, res) => {
  const b = req.valid.body;
  const details = [];
  if (!(await db('districts').where('id', b.districtId).first('id'))) details.push({ field: 'districtId', message: 'जिल्हा निवडा' });
  if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) details.push({ field: 'financialYearId', message: 'आर्थिक वर्ष निवडा' });
  b.rates.forEach((r, i) => {
    if (!SLABS.some((s) => s.fromSqft === r.fromSqft && s.toSqft === r.toSqft)) details.push({ field: `rates.${i}.fromSqft`, message: 'Unknown area slab' });
  });
  if (details.length) throw ApiError.validation(details);

  const rows = b.rates.map((r) => ({
    district_id: b.districtId,
    financial_year_id: b.financialYearId,
    resolution_date: b.resolutionDate,
    resolution_no: b.resolutionNo,
    tax_type: r.taxType,
    from_sqft: r.fromSqft,
    to_sqft: r.toSqft,
    min_rate: r.minRate,
    max_rate: r.maxRate,
    created_by: req.user.id,
    updated_by: req.user.id,
  }));
  await db('light_water_taxes')
    .insert(rows)
    .onConflict(['district_id', 'financial_year_id', 'tax_type', 'from_sqft'])
    .merge(['to_sqft', 'min_rate', 'max_rate', 'resolution_date', 'resolution_no', 'updated_by']);
  ok(res, { saved: rows.length }, undefined, 'Saved');
});

router.put(
  '/:id',
  authorize(M, 'edit'),
  validate({ params: idParam, body: minMax(z.object({ resolutionDate: date, resolutionNo, minRate: money, maxRate: money })) }),
  async (req, res) => {
    await getRow(req.valid.params.id);
    const b = req.valid.body;
    await db('light_water_taxes').where('id', req.valid.params.id).update({
      resolution_date: b.resolutionDate, resolution_no: b.resolutionNo, min_rate: b.minRate, max_rate: b.maxRate, updated_by: req.user.id,
    });
    ok(res, await getRow(req.valid.params.id), undefined, 'Updated');
  },
);

router.delete('/:id', authorize(M, 'delete'), validate({ params: idParam }), async (req, res) => {
  await getRow(req.valid.params.id);
  await db('light_water_taxes').where('id', req.valid.params.id).del();
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
