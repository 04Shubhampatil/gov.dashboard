const { isPg, updatedAtDefault } = require('../dialect');

/**
 * मासिक प्रगती अहवाल: the entries no other register holds. Every other figure of these reports is read from the
 * नमुने (see modules/egram/progress.js).
 */
const TABLES = {
  /** प्रपत्र ३ — जिल्हा ग्राम विकास निधी अंशदानाची वार्षिक मागणी; what was paid comes from नमुना १२ */
  pr_dvdf_demands: (t) => {
    t.integer('financial_year_id').unsigned().notNullable().references('financial_years.id').onDelete('RESTRICT');
    t.string('order_no', 60).nullable();
    t.date('order_date').nullable();
    t.decimal('arrears', 12, 2).notNullable().defaultTo(0);
    t.decimal('current_amount', 12, 2).notNullable();
    t.string('remarks', 255).nullable();
  },
  /** प्रपत्र ९ — दफ्तर तपासणी */
  pr_inspections: (t) => {
    t.date('inspection_date').notNullable();
    t.string('officer_post', 20).notNullable();
    t.string('officer_name', 150).notNullable();
    t.integer('points').unsigned().notNullable().defaultTo(0);
    t.integer('complied').unsigned().notNullable().defaultTo(0);
    t.date('complied_date').nullable();
    t.string('report_file', 80).nullable();
    t.string('remarks', 255).nullable();
  },
  /** प्रपत्र १० — टी.सी.एल. (ब्लिचिंग पावडर) नमुने */
  pr_tcl_samples: (t) => {
    t.date('sample_date').notNullable();
    t.string('sample_no', 40).nullable();
    t.string('place', 200).notNullable();
    t.string('lab_name', 150).nullable();
    t.date('sent_date').nullable();
    t.date('report_date').nullable();
    t.decimal('chlorine_pct', 5, 2).nullable();
    t.string('result', 12).notNullable(); // pending | good | poor
    t.string('action_taken', 255).nullable();
    t.string('report_file', 80).nullable();
    t.string('remarks', 255).nullable();
  },
  /** प्रपत्र ११ — पाणी नमुने */
  pr_water_samples: (t) => {
    t.date('sample_date').notNullable();
    t.string('sample_no', 40).nullable();
    t.string('source_type', 12).notNullable();
    t.string('source_name', 200).notNullable();
    t.string('lab_name', 150).nullable();
    t.date('sent_date').nullable();
    t.date('report_date').nullable();
    t.string('result', 12).notNullable(); // pending | potable | contaminated
    t.string('action_taken', 255).nullable();
    t.date('action_date').nullable();
    t.string('report_file', 80).nullable();
    t.string('remarks', 255).nullable();
  },
  /** प्रपत्र १२ — टी.सी.एल. पावडर: तरतूद, खरेदी व वापर */
  pr_tcl_stock: (t) => {
    t.date('entry_date').notNullable();
    t.string('kind', 12).notNullable(); // provision | opening | purchase | used
    t.decimal('quantity', 10, 2).notNullable().defaultTo(0); // किलो
    t.decimal('amount', 12, 2).notNullable().defaultTo(0);
    t.string('supplier', 150).nullable();
    t.string('bill_no', 60).nullable();
    t.string('remarks', 255).nullable();
  },
  /** १५ वा वित्त आयोग निधी */
  pr_fc15_entries: (t) => {
    t.date('entry_date').notNullable();
    t.string('kind', 12).notNullable(); // opening | received | interest | spent
    t.string('part', 10).notNullable(); // tied | untied
    t.integer('work_id').unsigned().nullable().references('n20_works.id').onDelete('RESTRICT');
    t.string('purpose', 255).nullable();
    t.string('ref_no', 60).nullable();
    t.decimal('amount', 14, 2).notNullable();
    t.string('remarks', 255).nullable();
  },
};

exports.up = async (knex) => {
  const pg = isPg(knex);
  for (const [name, build] of Object.entries(TABLES)) {
    await knex.schema.createTable(name, (t) => {
      t.increments('id').unsigned();
      t.integer('grampanchayat_id').unsigned().notNullable().references('grampanchayats.id').onDelete('RESTRICT');
      build(t);
      // yes/no columns are SMALLINT on PostgreSQL (see migration 41)
      if (pg) t.smallint('is_active').notNullable().defaultTo(1);
      else t.boolean('is_active').notNullable().defaultTo(true);
      t.integer('created_by').unsigned().nullable();
      t.integer('updated_by').unsigned().nullable();
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
      t.timestamp('deleted_at').nullable();
      t.index(['grampanchayat_id'], `ix_${name}_gp`);
    });
    if (pg) await knex.raw('CREATE TRIGGER ?? BEFORE UPDATE ON ?? FOR EACH ROW EXECUTE FUNCTION set_updated_at()', [`${name}_updated_at`, name]);
  }
};

exports.down = async (knex) => {
  for (const t of Object.keys(TABLES).reverse()) await knex.schema.dropTableIfExists(t);
};
