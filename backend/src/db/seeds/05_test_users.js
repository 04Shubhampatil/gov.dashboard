const bcrypt = require('bcryptjs');
const env = require('../../config/env');
const { insertId } = require('../dialect');

/**
 * Dev-only: one test login per non-super role, so each role's view can be checked.
 * Usernames are `test-<role slug>`; the password is SEED_TEST_PASSWORD (.env).
 * Skipped in production or when SEED_TEST_PASSWORD is empty. Idempotent.
 */
const ROLE_SLUGS = ['admin', 'sarpanch', 'deputy-sarpanch', 'gram-sevak', 'member', 'operator'];

exports.seed = async (knex) => {
  if (env.isProd || !env.seedTestPassword) return;

  const roles = await knex('roles').whereIn('slug', ROLE_SLUGS).select('id', 'slug');
  const gp = await knex('grampanchayats').whereNull('deleted_at').orderBy('id').first('id');
  const hash = await bcrypt.hash(env.seedTestPassword, 10);

  for (const [i, role] of roles.entries()) {
    const username = `test-${role.slug}`;
    const email = `${username}@example.com`;
    let user = await knex('users').where('username_key', username).first('id');
    if (!user) {
      const id = await insertId(knex('users').insert({
        role_id: role.id,
        username,
        username_key: username,
        email,
        email_key: email,
        password_hash: hash,
        full_name: `Test ${role.slug.replace(/-/g, ' ')}`,
        mobile: `90000000${String(i + 10)}`,
        gender: 'male',
      }));
      user = { id };
    }
    if (gp) {
      const linked = await knex('user_grampanchayats').where({ user_id: user.id, grampanchayat_id: gp.id }).first();
      if (!linked) await knex('user_grampanchayats').insert({ user_id: user.id, grampanchayat_id: gp.id });
    }
  }
};
