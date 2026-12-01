const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { runList } = require('../../utils/list');
const { bool, isoOrNull } = require('../../utils/helpers');
const { insertId, likeOp } = require('../../db/dialect');

const base = () =>
  db('grampanchayats as g')
    .join('blocks as b', 'b.id', 'g.block_id')
    .join('districts as d', 'd.id', 'b.district_id')
    .join('divisions as v', 'v.id', 'd.division_id')
    .whereNull('g.deleted_at');

const userCount = () =>
  db('user_grampanchayats as ug')
    .join('users as u', 'u.id', 'ug.user_id')
    .whereRaw('ug.grampanchayat_id = g.id')
    .whereNull('u.deleted_at')
    .count('*')
    .as('user_count');

const SELECT = () => [
  'g.id', 'g.lgd_code', 'g.name_en', 'g.name_mr', 'g.is_active', 'g.block_id', 'g.created_at',
  'b.name_en as b_name_en', 'b.name_mr as b_name_mr', 'b.lgd_code as b_lgd', 'b.district_id',
  'd.name_en as d_name_en', 'd.name_mr as d_name_mr', 'd.lgd_code as d_lgd', 'd.division_id',
  'v.name_en as v_name_en', 'v.name_mr as v_name_mr', 'v.lgd_code as v_lgd',
  userCount(),
];

const toGp = (r) => ({
  id: r.id,
  lgdCode: r.lgd_code,
  nameEn: r.name_en,
  nameMr: r.name_mr,
  isActive: bool(r.is_active),
  blockId: r.block_id,
  block: { id: r.block_id, districtId: r.district_id, nameEn: r.b_name_en, nameMr: r.b_name_mr, lgdCode: r.b_lgd },
  district: { id: r.district_id, divisionId: r.division_id, nameEn: r.d_name_en, nameMr: r.d_name_mr, lgdCode: r.d_lgd },
  division: { id: r.division_id, nameEn: r.v_name_en, nameMr: r.v_name_mr, lgdCode: r.v_lgd },
  userCount: Number(r.user_count || 0),
  createdAt: isoOrNull(r.created_at),
});

const list = (q) =>
  runList(
    {
      base,
      select: SELECT(),
      searchColumns: ['g.name_en', 'g.name_mr', 'g.lgd_code', 'b.name_en', 'b.name_mr', 'd.name_en', 'd.name_mr'],
      sortMap: { id: 'g.id', lgdCode: 'g.lgd_code', nameEn: 'g.name_en', nameMr: 'g.name_mr', block: 'b.name_en', district: 'd.name_en', division: 'v.name_en' },
      defaultSort: 'g.id',
      statusColumn: 'g.is_active',
      applyFilters: (qb) => {
        if (q.blockId) qb.where('g.block_id', q.blockId);
        if (q.districtId) qb.where('b.district_id', q.districtId);
        if (q.divisionId) qb.where('d.division_id', q.divisionId);
      },
      map: toGp,
    },
    q,
  );

async function options({ blockId, search }) {
  const q = db('grampanchayats').whereNull('deleted_at').where('is_active', 1).orderBy('name_en').limit(50);
  if (blockId) q.where('block_id', blockId);
  if (search) q.where((w) => w.where('name_en', likeOp(db), `%${search}%`).orWhere('name_mr', likeOp(db), `%${search}%`).orWhere('lgd_code', search));
  return (await q.select('id', 'name_en', 'name_mr', 'lgd_code')).map((r) => ({ id: r.id, nameEn: r.name_en, nameMr: r.name_mr, lgdCode: r.lgd_code }));
}

async function get(id) {
  const row = await base().where('g.id', id).first(SELECT());
  if (!row) throw ApiError.notFound('Grampanchayat not found');
  return toGp(row);
}

/**
 * Resolves the block for a GP. Accepts either blockId, or the legacy free-text location
 * (division + district name/LGD + block name/LGD): district and block are matched by LGD code,
 * else by name within their parent, and created when missing.
 */
async function resolveBlock(trx, b) {
  if (b.blockId) {
    const block = await trx('blocks').where('id', b.blockId).first('id');
    if (!block) throw ApiError.validation([{ field: 'blockId', message: 'Block does not exist' }]);
    return b.blockId;
  }
  const division = await trx('divisions').where('id', b.divisionId).first('id');
  if (!division) throw ApiError.validation([{ field: 'divisionId', message: 'Division does not exist' }]);

  const findOrCreate = async (table, parentCol, parentId, nameEn, nameMr, lgd, field) => {
    let row = lgd ? await trx(table).where('lgd_code', lgd).first('id', parentCol) : null;
    if (row && row[parentCol] !== parentId) {
      throw ApiError.validation([{ field, message: 'This LGD code belongs to a different ' + (table === 'districts' ? 'division' : 'district') }]);
    }
    if (!row) row = await trx(table).where(parentCol, parentId).where('name_en', nameEn).first('id', parentCol);
    if (row) {
      // Keep names/LGD in sync with what the admin entered (legacy form edits them in place).
      await trx(table).where('id', row.id).update({ name_en: nameEn, ...(nameMr ? { name_mr: nameMr } : {}), ...(lgd ? { lgd_code: lgd } : {}) });
      return row.id;
    }
    const id = await insertId(trx(table).insert({ [parentCol]: parentId, name_en: nameEn, name_mr: nameMr || null, lgd_code: lgd || null }));
    return id;
  };

  const districtId = await findOrCreate('districts', 'division_id', b.divisionId, b.districtNameEn, b.districtNameMr, b.districtLgdCode, 'districtLgdCode');
  return findOrCreate('blocks', 'district_id', districtId, b.blockNameEn, b.blockNameMr, b.blockLgdCode, 'blockLgdCode');
}

async function assertLgdFree(trx, lgdCode, excludeId) {
  const dup = trx('grampanchayats').where('lgd_key', lgdCode);
  if (excludeId) dup.whereNot('id', excludeId);
  if (await dup.first('id')) throw ApiError.conflict('LGD code already exists', [{ field: 'lgdCode', message: 'हा LGD Code अगोदर अस्तित्वात आहे' }]);
}

const cols = (b, blockId) => ({ name_en: b.nameEn, name_mr: b.nameMr, lgd_code: b.lgdCode, lgd_key: b.lgdCode, block_id: blockId });

async function create(b, actorId) {
  const id = await db.transaction(async (trx) => {
    await assertLgdFree(trx, b.lgdCode);
    const blockId = await resolveBlock(trx, b);
    const newId = await insertId(trx('grampanchayats').insert({ ...cols(b, blockId), created_by: actorId, updated_by: actorId }));
    return newId;
  });
  return get(id);
}

async function update(id, b, actorId) {
  await get(id);
  await db.transaction(async (trx) => {
    await assertLgdFree(trx, b.lgdCode, id);
    const blockId = await resolveBlock(trx, b);
    await trx('grampanchayats').where('id', id).update({ ...cols(b, blockId), updated_by: actorId });
  });
  return get(id);
}

async function setStatus(id, isActive, actorId) {
  await get(id);
  await db('grampanchayats').where('id', id).update({ is_active: isActive, updated_by: actorId });
  return get(id);
}

async function remove(id, actorId) {
  await get(id);
  await db('grampanchayats').where('id', id).update({ deleted_at: new Date(), lgd_key: null, is_active: false, updated_by: actorId });
}

module.exports = { list, options, get, create, update, setStatus, remove };
