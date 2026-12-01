const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const ApiError = require('../../utils/ApiError');
const { bool, num } = require('../../utils/helpers');
const { insertId } = require('../../db/dialect');

/** घसारा दर — depreciation by building age band and building type (मिळकत प्रकार). */
const router = Router();
const M = 'depreciation-rate';

const base = () => db('depreciation_rates as d').join('m_milkat_types as m', 'm.id', 'd.milkat_type_id');
const SELECT = ['d.*', 'm.name as m_name'];

const toDep = (r) => ({
  id: r.id,
  fromAge: r.from_age,
  toAge: r.to_age,
  milkatTypeId: r.milkat_type_id,
  milkatType: { id: r.milkat_type_id, name: r.m_name },
  percentage: num(r.percentage),
  calculationValue: num(r.calculation_value),
  description: r.description,
  isActive: bool(r.is_active),
});

const body = z
  .object({
    fromAge: z.coerce.number({ message: 'वय पासून आवश्यक' }).int().min(0).max(500),
    toAge: z.coerce.number({ message: 'वय पर्यंत आवश्यक' }).int().min(0).max(500),
    milkatTypeId: z.coerce.number({ message: 'इमारत प्रकार निवडा' }).int().positive('इमारत प्रकार निवडा'),
    percentage: z.coerce.number({ message: 'Percentage required' }).min(0).max(100),
    // Legacy "गणना (Calculation) मूल्य" — defaults to percentage / 100.
    calculationValue: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().min(0).max(1).optional()),
    description: z.string().trim().max(255).optional().nullable(),
  })
  .refine((b) => b.toAge >= b.fromAge, { path: ['toAge'], message: 'वय पर्यंत ≥ वय पासून' });

async function getDep(id) {
  const row = await base().where('d.id', id).first(SELECT);
  if (!row) throw ApiError.notFound('Depreciation rate not found');
  return toDep(row);
}

async function validateRow(b, excludeId) {
  if (!(await db('m_milkat_types').whereNull('deleted_at').where('id', b.milkatTypeId).first('id'))) {
    throw ApiError.validation([{ field: 'milkatTypeId', message: 'इमारत प्रकार अस्तित्वात नाही' }]);
  }
  // Age bands may not overlap within the same building type.
  const q = db('depreciation_rates').where('milkat_type_id', b.milkatTypeId).where('from_age', '<=', b.toAge).where('to_age', '>=', b.fromAge);
  if (excludeId) q.whereNot('id', excludeId);
  if (await q.first('id')) throw ApiError.conflict('Age range overlaps', [{ field: 'fromAge', message: 'या इमारत प्रकारासाठी वयोमर्यादा आधीच्या नोंदीशी जुळते (overlaps)' }]);
}

const cols = (b) => ({
  from_age: b.fromAge,
  to_age: b.toAge,
  milkat_type_id: b.milkatTypeId,
  percentage: b.percentage,
  calculation_value: b.calculationValue ?? Math.round(b.percentage * 100) / 10000,
  description: b.description ?? null,
});

router.get('/', authorize(M, 'list'), validate({ query: listQuerySchema.extend({ milkatTypeId: optionalId }) }), async (req, res) => {
  const q = req.valid.query;
  const { data, meta } = await runList(
    {
      base,
      select: SELECT,
      searchColumns: ['m.name', 'd.description'],
      sortMap: { id: 'd.id', fromAge: 'd.from_age', toAge: 'd.to_age', milkatType: 'm.name', percentage: 'd.percentage' },
      defaultSort: 'd.id',
      statusColumn: 'd.is_active',
      applyFilters: (qb) => q.milkatTypeId && qb.where('d.milkat_type_id', q.milkatTypeId),
      map: toDep,
    },
    q,
  );
  ok(res, data, meta);
});

router.get('/:id', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getDep(req.valid.params.id)));

router.post('/', authorize(M, 'create'), validate({ body }), async (req, res) => {
  await validateRow(req.valid.body);
  const id = await insertId(db('depreciation_rates').insert(cols(req.valid.body)));
  created(res, await getDep(id));
});

router.put('/:id', authorize(M, 'edit'), validate({ params: idParam, body }), async (req, res) => {
  await getDep(req.valid.params.id);
  await validateRow(req.valid.body, req.valid.params.id);
  await db('depreciation_rates').where('id', req.valid.params.id).update(cols(req.valid.body));
  ok(res, await getDep(req.valid.params.id), undefined, 'Updated');
});

router.patch('/:id/status', authorize(M, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  await getDep(req.valid.params.id);
  await db('depreciation_rates').where('id', req.valid.params.id).update({ is_active: req.valid.body.isActive });
  ok(res, await getDep(req.valid.params.id), undefined, 'Status updated');
});

router.delete('/:id', authorize(M, 'delete'), validate({ params: idParam }), async (req, res) => {
  await getDep(req.valid.params.id);
  await db('depreciation_rates').where('id', req.valid.params.id).del();
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
