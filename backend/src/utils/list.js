const { z } = require('zod');
const { likeOp } = require('../db/dialect');

/** Shared query-string schema for every paginated list endpoint. */
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(1000).default(10),
  search: z.string().trim().max(100).optional().default(''),
  sort: z.string().trim().max(50).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  status: z.enum(['active', 'inactive', 'all']).optional().default('all'),
});

/** Escapes LIKE wildcards so user search text is matched literally. */
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

const idParam = z.object({ id: z.coerce.number().int().positive() });
const optionalId = z.coerce.number().int().positive().optional();

/**
 * Generic paginated list runner.
 *
 * @param {object} cfg
 * @param {() => import('knex').Knex.QueryBuilder} cfg.base  builder with FROM/JOINs and soft-delete filter, no SELECT
 * @param {string[]|object} cfg.select     columns to select
 * @param {string[]} cfg.searchColumns    columns searched with LIKE
 * @param {Record<string,string>} cfg.sortMap  camelCase sort key -> SQL column
 * @param {string} cfg.defaultSort        SQL column (fallback when there is no id column to keep entry order)
 * @param {string} [cfg.naturalSort]      SQL primary-key column; defaults to sortMap.id
 * @param {string} cfg.statusColumn       SQL column holding is_active
 * @param {(qb) => void} [cfg.applyFilters]
 * @param {(row) => object} [cfg.map]
 * @param {(rows) => Promise<object[]>} [cfg.mapRows]
 */
async function runList(cfg, q) {
  const { page, limit, search, sort, order, status } = q;

  const filtered = () => {
    const qb = cfg.base();
    if (cfg.applyFilters) cfg.applyFilters(qb);
    if (search && cfg.searchColumns?.length) {
      const term = `%${escapeLike(search)}%`;
      qb.where((w) => cfg.searchColumns.forEach((col) => w.orWhere(col, likeOp(qb), term)));
    }
    if (status !== 'all') qb.where(cfg.statusColumn, status === 'active' ? 1 : 0);
    return qb;
  };

  const countOf = async (qb) => Number((await qb.clearSelect().clearOrder().count({ c: '*' }).first()).c);

  const [total, filteredCount, active] = await Promise.all([
    countOf(cfg.base()),
    countOf(filtered()),
    countOf(cfg.base().where(cfg.statusColumn, 1)),
  ]);

  // No sort chosen → rows in the order they were entered (primary key ascending).
  // A user-chosen sort keeps the primary key as a tiebreak, so equal values never
  // shift between pages (offset pagination would otherwise repeat or skip rows).
  const natural = cfg.naturalSort || cfg.sortMap?.id || cfg.defaultSort;
  const sortCol = sort && cfg.sortMap?.[sort];
  const qb = filtered().select(cfg.select);
  if (sortCol) qb.orderBy(sortCol, order || 'asc');
  if (natural && natural !== sortCol) qb.orderBy(natural, 'asc');
  const rows = await qb
    .limit(limit)
    .offset((page - 1) * limit);

  // map: sync per-row mapper. mapRows: async batch mapper (e.g. to attach relations without N+1).
  const data = cfg.mapRows ? await cfg.mapRows(rows) : cfg.map ? rows.map(cfg.map) : rows;
  return {
    data,
    meta: { page, limit, total, filtered: filteredCount, active, inactive: total - active },
  };
}

module.exports = { listQuerySchema, idParam, optionalId, runList, escapeLike };
