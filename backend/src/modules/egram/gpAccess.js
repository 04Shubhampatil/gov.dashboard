const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { authorizeAny } = require('../../middleware/auth');

const gpIdSchema = z.coerce.number().int().positive();

/** Gram panchayat with its taluka / district / division names. */
function gpQuery() {
  return db('grampanchayats as g')
    .join('blocks as b', 'b.id', 'g.block_id')
    .join('districts as d', 'd.id', 'b.district_id')
    .join('divisions as v', 'v.id', 'd.division_id')
    .whereNull('g.deleted_at')
    .select(
      'g.id', 'g.name_en', 'g.name_mr', 'g.lgd_code', 'g.is_active',
      'b.id as block_id', 'b.name_en as block_en', 'b.name_mr as block_mr',
      'd.id as district_id', 'd.name_en as district_en', 'd.name_mr as district_mr',
      'v.name_mr as division_mr',
    );
}

const toGp = (r) => ({
  id: r.id,
  nameEn: r.name_en,
  nameMr: r.name_mr,
  lgdCode: r.lgd_code,
  blockId: r.block_id,
  blockEn: r.block_en,
  blockMr: r.block_mr,
  districtId: r.district_id,
  districtEn: r.district_en,
  districtMr: r.district_mr,
  divisionMr: r.division_mr,
});

/**
 * Loads `:gpId` and checks the signed-in user is assigned to it (gram panchayat portal only).
 * Sets `req.gp`.
 */
async function gpAccess(req, _res, next) {
  const parsed = gpIdSchema.safeParse(req.params.gpId);
  if (!parsed.success) return next(ApiError.validation([{ field: 'gpId', message: 'Invalid gram panchayat' }]));
  const gpId = parsed.data;
  const row = await gpQuery().where('g.id', gpId).first();
  if (!row) return next(ApiError.notFound('Gram panchayat not found'));
  const linked = await db('user_grampanchayats').where({ user_id: req.user.id, grampanchayat_id: gpId }).first('user_id');
  if (!linked) return next(ApiError.forbidden('You are not assigned to this gram panchayat'));
  req.gp = toGp(row);
  return next();
}

/** Route guard for a set of legacy permission keys: allow(PERM.wards, 'create'). */
const allow = (keys, action) => authorizeAny(keys.map((k) => [k, action]));

module.exports = { gpAccess, gpQuery, toGp, allow };
