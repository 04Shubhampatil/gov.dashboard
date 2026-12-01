const { updatedAtDefault } = require('../dialect');
/**
 * नमुना ३० — ग्रामपंचायत लेखापरीक्षण आक्षेप पूर्तता नोंदवही.
 *   n30_objections  one row per objection (para) of a नमुना २७ audit report: the objection, amount under
 *                   objection, who is responsible, the action taken, compliance date, amount recovered,
 *                   date sent to the panchayat samiti / auditor, and the date the objection was dropped
 */
exports.up = async (knex) => {
  await knex.schema.createTable('n30_objections', (t) => {
    t.increments('id').unsigned();
    t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
    t.integer('audit_id').unsigned().notNullable().references('n27_audits.id').onDelete('RESTRICT');
    t.string('para_no', 30).notNullable(); // अहवालातील परिच्छेद क्रमांक
    t.string('details', 500).notNullable(); // आक्षेपाचा थोडक्यात तपशील
    t.decimal('amount', 14, 2).notNullable().defaultTo(0); // आक्षेपाधीन / वसूलपात्र रक्कम
    t.string('responsible', 150).nullable(); // जबाबदार व्यक्ती
    t.string('action_taken', 500).nullable(); // पूर्ततेसाठी केलेली कार्यवाही
    t.date('compliance_date').nullable();
    t.decimal('recovered_amount', 14, 2).notNullable().defaultTo(0);
    t.date('sent_date').nullable(); // पूर्तता अहवाल पाठविल्याचा दिनांक
    t.date('dropped_date').nullable(); // आक्षेप वगळल्याचा दिनांक
    t.string('dropped_order', 80).nullable(); // वगळल्याचा आदेश / पत्र क्रमांक
    t.string('remarks', 255).nullable();
    t.boolean('is_active').notNullable().defaultTo(true);
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
    t.timestamp('deleted_at').nullable();
    t.index(['grampanchayat_id', 'audit_id'], 'ix_n30_obj_gp_audit');
  });
};

exports.down = async (knex) => {
  await knex.schema.dropTableIfExists('n30_objections');
};
