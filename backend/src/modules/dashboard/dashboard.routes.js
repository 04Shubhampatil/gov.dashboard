const { Router } = require('express');
const db = require('../../config/db');
const { ok } = require('../../utils/response');
const { SUPER_ADMIN_SLUG } = require('../../config/modules');
const { MASTERS } = require('../../config/masters');
const { dateFormatSql, daysAgoSql, isPg, countIf } = require('../../db/dialect');

const router = Router();

const count = async (qb) => Number((await qb.count({ c: '*' }).first()).c);
const MONTHS = 6;

/** GP users only (the super admin account is not counted). */
const gpUsers = () =>
  db('users as u').join('roles as r', 'r.id', 'u.role_id').whereNull('u.deleted_at').whereNot('r.slug', SUPER_ADMIN_SLUG);

/** Rows created per calendar month for the last MONTHS months (months with no rows are filled with 0). */
async function monthly(base, alias) {
  const since = new Date();
  since.setUTCDate(1);
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCMonth(since.getUTCMonth() - (MONTHS - 1));
  const rows = await base()
    .where(`${alias}.created_at`, '>=', since)
    .groupByRaw(dateFormatSql(db, `${alias}.created_at`, '%Y-%m'))
    .select(db.raw(`${dateFormatSql(db, `${alias}.created_at`, '%Y-%m')} as month`))
    .count({ c: '*' });
  const map = Object.fromEntries(rows.map((r) => [r.month, Number(r.c)]));
  return Array.from({ length: MONTHS }, (_, i) => {
    const d = new Date(since);
    d.setUTCMonth(since.getUTCMonth() + i);
    const key = d.toISOString().slice(0, 7);
    return { month: key, count: map[key] || 0 };
  });
}

const createdBetween = (qb, col, fromDaysAgo, toDaysAgo) =>
  count(qb.where(col, '>=', db.raw(daysAgoSql(db), [fromDaysAgo])).where(col, '<', db.raw(daysAgoSql(db), [toDaysAgo])));

/** Headline counts and trends for the home screen. Any authenticated user may read them. */
router.get('/summary', async (_req, res) => {
  const [
    grampanchayats, users, activeUsers, verificationPending, roles, divisions, districts, blocks, byRole,
    usersMonthly, gpMonthly, usersThisWeek, usersLastWeek, gpsThisWeek, gpsLastWeek,
    loginsThisWeek, loginsLastWeek, mastersThisWeek, mastersLastWeek, loginsByDay, topDistricts, recentActivity,
  ] = await Promise.all([
    count(db('grampanchayats').whereNull('deleted_at')),
    count(gpUsers()),
    count(gpUsers().where('u.is_active', 1)),
    count(gpUsers().where('u.is_verified', 0)),
    count(db('roles')),
    count(db('divisions')),
    count(db('districts')),
    count(db('blocks')),
    db('roles as r')
      .leftJoin('users as u', (j) => j.on('u.role_id', 'r.id').andOnNull('u.deleted_at'))
      .whereNot('r.slug', SUPER_ADMIN_SLUG)
      .groupBy('r.id', 'r.name', 'r.name_mr')
      .orderBy('r.id')
      .select('r.id', 'r.name', 'r.name_mr')
      .count({ c: 'u.id' }),
    monthly(gpUsers, 'u'),
    monthly(() => db('grampanchayats as g').whereNull('g.deleted_at'), 'g'),
    createdBetween(gpUsers(), 'u.created_at', 7, 0),
    createdBetween(gpUsers(), 'u.created_at', 14, 7),
    createdBetween(db('grampanchayats').whereNull('deleted_at'), 'created_at', 7, 0),
    createdBetween(db('grampanchayats').whereNull('deleted_at'), 'created_at', 14, 7),
    createdBetween(logins(), 't.created_at', 7, 0),
    createdBetween(logins(), 't.created_at', 14, 7),
    masterEntriesBetween(7, 0),
    masterEntriesBetween(14, 7),
    loginsPerDay(),
    districtsTop(),
    latestActivity(),
  ]);

  ok(res, {
    grampanchayats,
    users,
    activeUsers,
    inactiveUsers: users - activeUsers,
    verificationPending,
    roles,
    divisions,
    districts,
    blocks,
    usersByRole: byRole.map((r) => ({ roleId: r.id, roleName: r.name, roleNameMr: r.name_mr, count: Number(r.c) })),
    // New records per month (last 6 months, oldest first) and per week — for charts and trend badges.
    monthly: { users: usersMonthly, grampanchayats: gpMonthly },
    weekly: {
      users: { thisWeek: usersThisWeek, lastWeek: usersLastWeek },
      grampanchayats: { thisWeek: gpsThisWeek, lastWeek: gpsLastWeek },
      logins: { thisWeek: loginsThisWeek, lastWeek: loginsLastWeek },
      masterEntries: { thisWeek: mastersThisWeek, lastWeek: mastersLastWeek },
    },
    loginsByDay,
    topDistricts,
    recentActivity,
  });
});

/* ------------------------------------------------------------------ */
/* Activity sources                                                    */
/* ------------------------------------------------------------------ */

/**
 * A login creates a refresh-token row; a token refresh creates a row that replaces an older one.
 * So rows that no other row points to via `replaced_by` are exactly the logins.
 */
const logins = () =>
  db('refresh_tokens as t').whereNotExists(db('refresh_tokens as p').whereRaw('p.replaced_by = t.id'));

/** Logins per calendar day for the last 7 days (oldest first, empty days = 0). */
async function loginsPerDay() {
  const rows = await logins()
    .where('t.created_at', '>=', db.raw(isPg(db) ? "CURRENT_DATE - INTERVAL '6 day'" : 'CURDATE() - INTERVAL 6 DAY'))
    .groupByRaw(dateFormatSql(db, 't.created_at', '%Y-%m-%d'))
    .select(db.raw(`${dateFormatSql(db, 't.created_at', '%Y-%m-%d')} as day`))
    .count({ c: '*' })
    .countDistinct({ u: 't.user_id' });
  const map = Object.fromEntries(rows.map((r) => [r.day, { logins: Number(r.c), users: Number(r.u) }]));
  const out = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    out.push({ day: key, logins: map[key]?.logins || 0, users: map[key]?.users || 0 });
  }
  return out;
}

/** Districts with the most Gram Panchayats, with user coverage. */
async function districtsTop(limit = 6) {
  const gp = await db('grampanchayats as g')
    .join('blocks as b', 'b.id', 'g.block_id')
    .join('districts as d', 'd.id', 'b.district_id')
    .whereNull('g.deleted_at')
    .groupBy('d.id', 'd.name_en', 'd.name_mr')
    .select('d.id', 'd.name_en', 'd.name_mr', db.raw('COUNT(*) as gps'), db.raw(`${countIf('g.is_active = 1')} as active_gps`))
    .orderBy('gps', 'desc')
    .orderBy('d.name_en')
    .limit(limit);
  if (!gp.length) return [];
  const usage = await db('user_grampanchayats as ug')
    .join('users as u', 'u.id', 'ug.user_id')
    .join('grampanchayats as g', 'g.id', 'ug.grampanchayat_id')
    .join('blocks as b', 'b.id', 'g.block_id')
    .whereNull('u.deleted_at')
    .whereNull('g.deleted_at')
    .whereIn('b.district_id', gp.map((d) => d.id))
    .groupBy('b.district_id')
    .select('b.district_id', db.raw('COUNT(DISTINCT ug.user_id) as users'), db.raw('COUNT(DISTINCT ug.grampanchayat_id) as gps_with_users'));
  const byId = Object.fromEntries(usage.map((u) => [u.district_id, u]));
  return gp.map((d) => ({
    districtId: d.id,
    nameEn: d.name_en,
    nameMr: d.name_mr,
    grampanchayats: Number(d.gps),
    activeGrampanchayats: Number(d.active_gps),
    users: Number(byId[d.id]?.users || 0),
    gpsWithUsers: Number(byId[d.id]?.gps_with_users || 0),
  }));
}

/** New master entries (all dropdown masters) created in a window of days. */
async function masterEntriesBetween(fromDaysAgo, toDaysAgo) {
  const counts = await Promise.all(
    MASTERS.map((m) =>
      count(
        db(m.table)
          .whereNull('deleted_at')
          .where('created_at', '>=', db.raw(daysAgoSql(db), [fromDaysAgo]))
          .where('created_at', '<', db.raw(daysAgoSql(db), [toDaysAgo])),
      ),
    ),
  );
  return counts.reduce((a, b) => a + b, 0);
}

/** Latest events across users, Gram Panchayats and logins (newest first). */
async function latestActivity(limit = 8) {
  const [newUsers, newGps, recentLogins] = await Promise.all([
    gpUsers()
      .orderBy('u.created_at', 'desc')
      .limit(limit)
      .select('u.id', 'u.full_name', 'u.created_at', 'r.name_mr as role_mr', 'r.name as role'),
    db('grampanchayats as g')
      .join('blocks as b', 'b.id', 'g.block_id')
      .join('districts as d', 'd.id', 'b.district_id')
      .whereNull('g.deleted_at')
      .orderBy('g.created_at', 'desc')
      .orderBy('g.id', 'desc')
      .limit(limit)
      .select('g.id', 'g.name_mr', 'g.name_en', 'g.lgd_code', 'g.created_at', 'b.name_mr as block_mr', 'd.name_mr as district_mr'),
    logins()
      .join('users as u', 'u.id', 't.user_id')
      .join('roles as r', 'r.id', 'u.role_id')
      .orderBy('t.created_at', 'desc')
      .limit(limit)
      .select('t.id', 't.created_at', 't.device_name', 'u.id as user_id', 'u.full_name', 'r.name_mr as role_mr'),
  ]);
  const iso = (v) => new Date(v).toISOString();
  return [
    ...newUsers.map((u) => ({ type: 'user', id: u.id, title: u.full_name, subtitle: u.role_mr || u.role, at: iso(u.created_at) })),
    ...newGps.map((g) => ({ type: 'grampanchayat', id: g.id, title: g.name_mr || g.name_en, subtitle: [g.block_mr, g.district_mr].filter(Boolean).join(', '), lgdCode: g.lgd_code, at: iso(g.created_at) })),
    ...recentLogins.map((l) => ({ type: 'login', id: l.id, userId: l.user_id, title: l.full_name, subtitle: l.role_mr, device: l.device_name, at: iso(l.created_at) })),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, limit);
}

module.exports = router;
