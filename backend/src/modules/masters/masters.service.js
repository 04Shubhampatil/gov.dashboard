const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { runList } = require('../../utils/list');
const { bool, num, isoOrNull } = require('../../utils/helpers');
const { getMaster } = require('../../config/masters');
const { insertId } = require('../../db/dialect');

/** Normalised key used for case/space-insensitive uniqueness. */
const nameKey = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase();

// Legacy validators: marathiAlphanumbericwithdash / marathiTextWithBrackets
const NAME_RE = /^[ऀ-ॿa-zA-Z0-9\s\-,.()/&]+$/;
const NAME_MSG = 'Only Marathi/English letters, digits and - , . ( ) / & allowed';

/** Builds the zod body schema for a master from its `extra` field config. */
function bodySchema(master) {
  const shape = {
    name: z.string().trim().min(1, 'आवश्यक (required)').max(200).regex(NAME_RE, NAME_MSG),
    nameEn: z.string().trim().max(200).optional().nullable(),
    sortOrder: z.coerce.number().int().min(0).max(100000).optional(),
  };
  for (const f of master.extra) {
    let s;
    if (f.type === 'decimal') s = z.coerce.number({ message: `${f.label} must be a number` }).min(0).max(9_999_999_999);
    else if (f.type === 'boolean') s = z.boolean();
    else if (f.type === 'select' && f.options) s = z.enum(f.options.map((o) => o.value), { message: `Select ${f.label}` });
    else if (f.type === 'select') s = z.coerce.number({ message: `Select ${f.label}` }).int().positive(`Select ${f.label}`);
    else {
      s = z.string().trim().min(1, `${f.label} is required`).max(200);
      if (f.pattern) s = s.regex(new RegExp(f.pattern), `Invalid ${f.label}`);
    }
    shape[f.name] = f.required ? s : s.optional().nullable();
  }
  return z.object(shape);
}

const forMaster = (master) => {
  const t = master.table;
  const refs = master.extra.filter((f) => f.ref);
  const live = () => db(`${t} as m`).whereNull('m.deleted_at');
  const withRefs = (qb) => {
    for (const f of refs) qb.leftJoin(`${f.ref.table} as ${f.ref.as}`, `${f.ref.as}.id`, `m.${f.column}`);
    return qb;
  };
  const base = () => withRefs(live());
  const SELECT = [
    'm.id', 'm.name', 'm.name_en', 'm.sort_order', 'm.is_active', 'm.created_at', 'm.updated_at',
    ...master.extra.map((f) => `m.${f.column}`),
    ...refs.map((f) => `${f.ref.as}.name as ${f.ref.as}_name`),
  ];

  const toValue = (r) => {
    const v = {
      id: r.id,
      name: r.name,
      nameEn: r.name_en,
      sortOrder: r.sort_order,
      isActive: bool(r.is_active),
      createdAt: isoOrNull(r.created_at),
      updatedAt: isoOrNull(r.updated_at),
    };
    for (const f of master.extra) {
      const raw = r[f.column];
      v[f.name] = f.type === 'decimal' ? num(raw) : f.type === 'boolean' ? bool(raw) : raw ?? null;
      if (f.ref) v[f.ref.as] = raw ? { id: raw, name: r[`${f.ref.as}_name`] } : null;
    }
    return v;
  };

  const selectFilters = master.extra.filter((f) => f.type === 'select');
  const filterSchema = z.object(
    Object.fromEntries(selectFilters.map((f) => [f.name, f.options ? z.enum(f.options.map((o) => o.value)).optional() : z.coerce.number().int().positive().optional()])),
  );
  const applyFilters = (qb, q) => {
    for (const f of selectFilters) if (q[f.name] !== undefined) qb.where(`m.${f.column}`, q[f.name]);
  };

  const list = (q) =>
    runList(
      {
        base,
        select: SELECT,
        searchColumns: ['m.name', 'm.name_en', ...master.extra.filter((f) => f.type === 'text').map((f) => `m.${f.column}`), ...refs.map((f) => `${f.ref.as}.name`)],
        sortMap: {
          id: 'm.id', name: 'm.name', sortOrder: 'm.sort_order', createdAt: 'm.created_at',
          ...Object.fromEntries(master.extra.map((f) => [f.ref ? f.ref.as : f.name, f.ref ? `${f.ref.as}.name` : `m.${f.column}`])),
        },
        defaultSort: 'm.id',
        statusColumn: 'm.is_active',
        applyFilters: (qb) => applyFilters(qb, q),
        map: toValue,
      },
      q,
    );

  const options = async (q = {}) => {
    const qb = base().where('m.is_active', 1).orderBy([{ column: 'm.sort_order' }, { column: 'm.id' }]);
    applyFilters(qb, q);
    return (await qb.select(SELECT)).map(toValue);
  };

  async function get(id) {
    const row = await base().where('m.id', id).first(SELECT);
    if (!row) throw ApiError.notFound(`${master.titleMr} not found`);
    return toValue(row);
  }

  async function nameExists(name, excludeId) {
    const q = db(t).where('name_key', nameKey(name));
    if (excludeId) q.whereNot('id', excludeId);
    return !!(await q.first('id'));
  }

  /** Checks uniqueness and that referenced rows exist and are consistent (sub head ↔ main head). */
  async function validateRefs(b, excludeId) {
    if (await nameExists(b.name, excludeId)) {
      throw ApiError.conflict('माहिती अगोदर अस्तित्वात आहे', [{ field: 'name', message: '*माहिती अगोदर अस्तित्वात आहे (already exists)' }]);
    }
    const details = [];
    for (const f of refs) {
      if (b[f.name] == null) continue;
      const row = await db(f.ref.table).whereNull('deleted_at').where('id', b[f.name]).first();
      if (!row) {
        details.push({ field: f.name, message: `${f.label} does not exist` });
        continue;
      }
      // Main head must belong to the chosen transaction type + fund.
      if (f.dependsOn) {
        for (const dep of f.dependsOn) {
          const depField = master.extra.find((x) => x.name === dep);
          if (b[dep] != null && String(row[depField.column]) !== String(b[dep])) {
            details.push({ field: f.name, message: `${f.label} does not match the selected ${depField.label}` });
          }
        }
      }
    }
    if (master.key === 'milkat-type' && b.minRate != null && b.maxRate != null && b.minRate > b.maxRate) {
      details.push({ field: 'maxRate', message: 'कमाल दर किमान दरापेक्षा कमी असू शकत नाही (max ≥ min)' });
    }
    if (details.length) throw ApiError.validation(details);
  }

  const cols = (b) => {
    const row = { name: b.name.trim(), name_en: b.nameEn ?? null, name_key: nameKey(b.name), sort_order: b.sortOrder ?? 0 };
    for (const f of master.extra) row[f.column] = b[f.name] ?? (f.type === 'boolean' ? false : null);
    return row;
  };

  async function create(b, actorId) {
    await validateRefs(b);
    const id = await insertId(db(t).insert({ ...cols(b), created_by: actorId, updated_by: actorId }));
    return get(id);
  }

  async function update(id, b, actorId) {
    await get(id);
    await validateRefs(b, id);
    await db(t).where('id', id).update({ ...cols(b), updated_by: actorId });
    return get(id);
  }

  async function setStatus(id, isActive, actorId) {
    await get(id);
    await db(t).where('id', id).update({ is_active: isActive, updated_by: actorId });
    return get(id);
  }

  async function remove(id, actorId) {
    await get(id);
    await db(t).where('id', id).update({ deleted_at: new Date(), name_key: null, is_active: false, updated_by: actorId });
  }

  return { list, options, get, nameExists, create, update, setStatus, remove, body: bodySchema(master), filterSchema };
};

const cache = new Map();
/** Services are built once per master. */
const serviceFor = (key) => {
  if (!cache.has(key)) {
    const m = getMaster(key);
    cache.set(key, m ? forMaster(m) : null);
  }
  return cache.get(key);
};

module.exports = { serviceFor };
