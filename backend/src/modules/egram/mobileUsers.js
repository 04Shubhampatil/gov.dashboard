const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { listQuerySchema, idParam, runList } = require('../../utils/list');
const { allow } = require('./gpAccess');

/**
 * ॲप वापरकर्ते — citizens of this village who signed in to the mobile app: /egram/:gpId/mobile/users
 *   GET   /              list (state = active | inactive | all) + counts per state in meta.counts
 *   PATCH /:id/status    { isActive } — switch an account on or off; switching off also ends its sessions
 */
const router = Router();
const PERM = ['mobile-users'];
const base = (gpId) => db('citizens as c').where('c.grampanchayat_id', gpId);

/** Adds what the village already knows about each mobile number: registered names and their properties. */
async function shape(gpId, rows) {
  const mobiles = rows.map((r) => r.mobile);
  const persons = mobiles.length ? await db('gp_persons').where('grampanchayat_id', gpId).whereNull('deleted_at').whereIn('mobile', mobiles).orderBy('id').select('id', 'name', 'mobile') : [];
  const ids = persons.map((p) => p.id);
  const props = ids.length
    ? await db('properties')
        .where('grampanchayat_id', gpId)
        .whereNull('deleted_at')
        .where((q) => q.whereIn('owner_id', ids).orWhereIn('occupant_id', ids))
        .orderBy('id')
        .select('id', 'property_no', 'owner_id', 'occupant_id')
    : [];
  return rows.map((c) => {
    const mine = persons.filter((p) => p.mobile === c.mobile);
    const mineIds = new Set(mine.map((p) => p.id));
    return {
      id: c.id,
      mobile: c.mobile,
      nameMr: c.name_mr,
      nameEn: c.name_en,
      email: c.email,
      address: c.address,
      registeredNames: [...new Set(mine.map((p) => p.name.trim()))],
      properties: props.filter((x) => mineIds.has(x.owner_id) || mineIds.has(x.occupant_id)).map((x) => x.property_no),
      isActive: Boolean(c.is_active),
      lastLoginAt: c.last_login_at,
      createdAt: c.created_at,
    };
  });
}

router.get(
  '/',
  allow(PERM, 'list'),
  validate({ query: listQuerySchema.extend({ state: z.enum(['active', 'inactive', 'all']).optional().default('all') }) }),
  async (req, res) => {
    const q = req.valid.query;
    const gpId = req.gp.id;
    const { data, meta } = await runList(
      {
        base: () => base(gpId),
        select: ['c.*'],
        searchColumns: ['c.mobile', 'c.name_en', 'c.name_mr'],
        sortMap: { id: 'c.id', createdAt: 'c.created_at', lastLoginAt: 'c.last_login_at' },
        naturalSort: 'c.id',
        statusColumn: 'c.is_active',
        mapRows: (rows) => shape(gpId, rows),
      },
      { ...q, sort: q.sort || 'createdAt', order: q.order || 'desc', status: q.state },
    );
    ok(res, data, { ...meta, counts: { all: meta.total, active: meta.active, inactive: meta.inactive } });
  },
);

router.patch('/:id/status', allow(PERM, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
  const { id } = req.valid.params;
  const { isActive } = req.valid.body;
  const gpId = req.gp.id;
  await db.transaction(async (trx) => {
    const c = await trx('citizens').where({ id, grampanchayat_id: gpId }).forUpdate().first();
    if (!c) throw ApiError.notFound('वापरकर्ता सापडला नाही');
    await trx('citizens').where('id', id).update({ is_active: isActive });
    if (!isActive) await trx('citizen_sessions').where('citizen_id', id).whereNull('revoked_at').update({ revoked_at: new Date() });
  });
  const row = await base(gpId).where('c.id', id).first('c.*');
  ok(res, (await shape(gpId, [row]))[0], undefined, isActive ? 'वापरकर्ता सक्रिय केला' : 'वापरकर्ता निष्क्रिय केला');
});

module.exports = router;
