const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, runList } = require('../../utils/list');
const ApiError = require('../../utils/ApiError');
const { bool } = require('../../utils/helpers');
const { insertId } = require('../../db/dialect');

const router = Router();
const M = 'financial-year';

const toFy = (r) => ({ id: r.id, label: r.label, startDate: r.start_date, endDate: r.end_date, isCurrent: bool(r.is_current), isActive: bool(r.is_active) });

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const body = z
  .object({
    label: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Use the form 2025-26'),
    startDate: date,
    endDate: date,
    isCurrent: z.boolean().optional().default(false),
  })
  .refine((b) => b.endDate > b.startDate, { path: ['endDate'], message: 'End date must be after start date' });

async function getFy(id) {
  const row = await db('financial_years').where('id', id).first();
  if (!row) throw ApiError.notFound('Financial year not found');
  return toFy(row);
}

async function save(id, b) {
  return db.transaction(async (trx) => {
    const dup = trx('financial_years').where('label', b.label);
    if (id) dup.whereNot('id', id);
    if (await dup.first('id')) throw ApiError.conflict('Financial year already exists', [{ field: 'label', message: 'आर्थिक वर्ष अगोदर अस्तित्वात आहे' }]);
    if (b.isCurrent) await trx('financial_years').update({ is_current: false }); // only one current year
    const cols = { label: b.label, start_date: b.startDate, end_date: b.endDate, is_current: b.isCurrent };
    if (id) {
      await trx('financial_years').where('id', id).update(cols);
      return id;
    }
    const newId = await insertId(trx('financial_years').insert(cols));
    return newId;
  });
}

router.get('/', authorize(M, 'list'), validate({ query: listQuerySchema }), async (req, res) => {
  const { data, meta } = await runList(
    { base: () => db('financial_years'), select: '*', searchColumns: ['label'], sortMap: { label: 'label', startDate: 'start_date' }, defaultSort: 'start_date', naturalSort: 'id', statusColumn: 'is_active', map: toFy },
    req.valid.query,
  );
  ok(res, data, meta);
});

router.get('/options', async (_req, res) => {
  const rows = await db('financial_years').where('is_active', 1).orderBy('start_date', 'desc');
  ok(res, rows.map(toFy));
});

router.get('/:id', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await getFy(req.valid.params.id)));
router.post('/', authorize(M, 'create'), validate({ body }), async (req, res) => created(res, await getFy(await save(null, req.valid.body))));
router.put('/:id', authorize(M, 'edit'), validate({ params: idParam, body }), async (req, res) => {
  await getFy(req.valid.params.id);
  ok(res, await getFy(await save(req.valid.params.id, req.valid.body)), undefined, 'Updated');
});
router.delete('/:id', authorize(M, 'delete'), validate({ params: idParam }), async (req, res) => {
  await getFy(req.valid.params.id);
  await db('financial_years').where('id', req.valid.params.id).del(); // FK RESTRICT protects years in use
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
