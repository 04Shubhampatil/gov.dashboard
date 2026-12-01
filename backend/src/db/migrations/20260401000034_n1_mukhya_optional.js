/**
 * नमुना १ — a budget line may have no मुख्य लेखाशीर्ष. Lines migrated from the old e-Gram system include
 * three that had none there (shown with a blank head on the old अंदाजपत्रकातील विवरणपत्रक). The form still
 * requires a head for every line it creates or edits.
 */
exports.up = async (knex) => {
  await knex.schema.alterTable('n1_budget_lines', (t) => {
    t.integer('mukhya_id').unsigned().nullable().alter();
  });
};

exports.down = async (knex) => {
  const n = await knex('n1_budget_lines').whereNull('mukhya_id').count('* as c').first();
  if (Number(n.c)) throw new Error(`${n.c} budget lines have no मुख्य लेखाशीर्ष; give them one before rolling back`);
  await knex.schema.alterTable('n1_budget_lines', (t) => {
    t.integer('mukhya_id').unsigned().notNullable().alter();
  });
};
