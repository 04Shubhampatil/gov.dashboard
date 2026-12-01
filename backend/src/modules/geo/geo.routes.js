const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { optionalId } = require('../../utils/list');

/**
 * Read-only geography lookups used by cascading dropdowns (Division -> District -> Block).
 * Available to any authenticated user. Mounted at the API root.
 */
const router = Router();

const geo = (r, parentKey, parentCol) => ({
  id: r.id,
  ...(parentKey ? { [parentKey]: r[parentCol] } : {}),
  nameEn: r.name_en,
  nameMr: r.name_mr,
  lgdCode: r.lgd_code,
});

router.get('/divisions', async (_req, res) => {
  const rows = await db('divisions').where('is_active', 1).orderBy('name_en').orderBy('id');
  ok(res, rows.map((r) => geo(r)));
});

router.get('/districts', validate({ query: z.object({ divisionId: optionalId }) }), async (req, res) => {
  const q = db('districts').where('is_active', 1).orderBy('name_en').orderBy('id');
  if (req.valid.query.divisionId) q.where('division_id', req.valid.query.divisionId);
  ok(res, (await q).map((r) => geo(r, 'divisionId', 'division_id')));
});

router.get('/blocks', validate({ query: z.object({ districtId: optionalId }) }), async (req, res) => {
  const q = db('blocks').where('is_active', 1).orderBy('name_en').orderBy('id');
  if (req.valid.query.districtId) q.where('district_id', req.valid.query.districtId);
  ok(res, (await q).map((r) => geo(r, 'districtId', 'district_id')));
});

module.exports = router;
