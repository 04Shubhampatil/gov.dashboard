const { ACTIONS } = require('../../config/modules');

/**
 * Default grants on the legacy e-Gram modules (legacy-*), which 01_core leaves empty:
 *   ग्रामसेवक           → every action on every e-Gram screen (it is the gram sevak's own work)
 *   सरपंच / उपसरपंच     → read only (list + view)
 * Only rows that do not exist yet are added, so privileges edited on the Privileges page are kept.
 */
const GRANTS = {
  'gram-sevak': Object.fromEntries(ACTIONS.map((a) => [a, true])),
  sarpanch: { list: true, view: true },
  'deputy-sarpanch': { list: true, view: true },
};

exports.seed = async (knex) => {
  const modules = await knex('modules').where('is_legacy', 1).select('id');
  for (const [slug, grant] of Object.entries(GRANTS)) {
    const role = await knex('roles').where('slug', slug).first('id');
    if (!role) continue;
    const have = new Set(await knex('role_permissions').where('role_id', role.id).pluck('module_id'));
    const rows = modules
      .filter((m) => !have.has(m.id))
      .map((m) => ({ role_id: role.id, module_id: m.id, ...Object.fromEntries(ACTIONS.map((a) => [`can_${a}`, !!grant[a]])) }));
    if (rows.length) await knex('role_permissions').insert(rows);
  }
};
