const { isPg, updatedAtDefault } = require('../dialect');

/**
 * Features of the old e-Gram panel that were still missing here:
 *   नमुना ८   फेरफार अर्ज / मंजुरी, बोजा, मालमत्ता क्रमांक बदल, पुन्हा आकारणी (कमी-जादा), माहिती प्रमाणीकरण, गोषवारा प्रमाणीकरण
 *   नमुना ९   कलम १२९ (२) नोटीस व १२९ (३) जप्ती अधिपत्र
 *   नमुना २०  extra columns so "कामाचे व्यवस्थापन" uses the same works, tenders and contractors
 *   registers for सभा, ग्राम आवश्यक रजिस्टर, पाणी मीटर, नमुना २९ साधने, नाविन्यपूर्ण उपक्रम
 */
const VILLAGE_ROLES = ['sarpanch', 'deputy-sarpanch', 'gram-sevak', 'operator'];
const MODULES = [
  ['egram-works', 'Works management', 'कामाचे व्यवस्थापन', 'egram/works', 1],
  ['egram-water-meter', 'Water meters', 'पाणी मीटर व्यवस्थापन', 'egram/water-meter', 2],
];

const TABLES = {
  property_transfers: (t, h) => {
    h.ref(t, 'property_id', 'properties');
    t.string('type', 20).notNullable(); // owner | owner_remove | occupant | milkat_type
    t.string('applicant_name', 150).notNullable();
    t.string('applicant_mobile', 10).nullable();
    t.date('application_date').notNullable();
    t.string('reason', 500).nullable();
    t.string('doc_file', 80).nullable();
    for (const p of ['old', 'new']) {
      h.optRef(t, `${p}_owner_id`, 'gp_persons');
      h.optRef(t, `${p}_spouse_id`, 'gp_persons');
      h.optRef(t, `${p}_occupant_id`, 'gp_persons');
      h.optRef(t, `${p}_milkat_type_id`, 'm_milkat_types');
      t.decimal(`${p}_tax`, 12, 2).nullable();
    }
    t.string('status', 12).notNullable().defaultTo('pending'); // pending | hold | approved | rejected
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
    t.string('comment', 500).nullable();
    t.integer('decided_by').unsigned().nullable();
    t.timestamp('decided_at').nullable();
  },
  /** one row per change of a property: kind = boja | number | tax */
  property_changes: (t, h) => {
    h.ref(t, 'property_id', 'properties');
    t.string('kind', 12).notNullable();
    t.string('old_value', 500).nullable();
    t.string('new_value', 500).nullable();
    t.decimal('old_tax', 12, 2).nullable();
    t.decimal('new_tax', 12, 2).nullable();
    t.string('note', 255).nullable();
  },
  n8_summaries: (t, h) => {
    h.ref(t, 'period_id', 'gp_periods');
    t.string('resolution_no', 60).notNullable();
    t.date('certified_date').notNullable();
    t.string('remarks', 255).nullable();
    t.integer('properties').unsigned().notNullable();
    t.decimal('total_tax', 14, 2).notNullable();
    t.text('totals').notNullable(); // JSON of the figures certified
  },
  n9_notices: (t, h) => {
    h.ref(t, 'financial_year_id', 'financial_years');
    t.string('kind', 10).notNullable(); // notice (129/2) | japti (129/3)
    t.date('notice_date').notNullable();
    t.string('resolution_no', 60).notNullable();
    t.string('fund', 60).nullable();
    t.decimal('fee', 10, 2).notNullable().defaultTo(0); // per property, added to the demand's नोटीस फी
    h.optRef(t, 'ward_id', 'gp_wards');
  },
  n9_notice_items: (t, h) => {
    h.ref(t, 'notice_id', 'n9_notices');
    h.ref(t, 'demand_id', 'n9_demands');
    t.decimal('amount', 12, 2).notNullable(); // due on the notice date, with the fee
    t.text('heads').notNullable(); // JSON snapshot for printing
  },
  work_approvals: (t, h) => {
    t.string('kind', 6).notNullable(); // tech | admin
    h.ref(t, 'work_id', 'n20_works');
    t.string('authority', 20).notNullable();
    t.string('approval_no', 60).nullable();
    t.date('approval_date').notNullable();
    t.decimal('amount', 12, 2).notNullable();
    t.string('letter_file', 80).nullable();
    t.string('remarks', 255).nullable();
  },
  work_status: (t, h) => {
    h.ref(t, 'work_id', 'n20_works');
    t.string('status', 12).notNullable();
    t.date('status_date').notNullable();
    t.date('start_date').nullable();
    t.date('completed_date').nullable();
    t.integer('progress').unsigned().notNullable().defaultTo(0);
    t.string('current_work', 255).nullable();
    t.string('photo_file', 80).nullable();
    t.string('remarks', 255).nullable();
  },
  work_payments: (t, h) => {
    h.ref(t, 'work_id', 'n20_works');
    h.ref(t, 'contractor_id', 'n20_contractors');
    h.ref(t, 'financial_year_id', 'financial_years');
    t.string('voucher_no', 40).notNullable();
    t.date('payment_date').notNullable();
    h.ref(t, 'account_id', 'm_up_lekhashirsh');
    h.optRef(t, 'bank_id', 'gp_banks');
    t.decimal('amount', 12, 2).notNullable();
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
    t.string('remarks', 255).nullable();
  },
  caste_records: (t, h) => {
    h.ref(t, 'property_id', 'properties');
    t.string('category', 10).notNullable();
    t.integer('male_count').unsigned().notNullable().defaultTo(0);
    t.integer('female_count').unsigned().notNullable().defaultTo(0);
    t.string('remarks', 255).nullable();
  },
  n29_sources: (t) => {
    t.integer('sr_no').unsigned().notNullable();
    t.string('name', 255).notNullable();
  },
  innovations: (t) => {
    t.string('title', 200).notNullable();
    t.text('details').notNullable();
    t.date('activity_date').nullable();
    t.string('photo_file', 80).nullable();
  },
  gp_members: (t, h) => {
    t.string('name', 150).notNullable();
    t.string('designation', 20).notNullable();
    h.optRef(t, 'ward_id', 'gp_wards');
    t.date('from_date').notNullable();
    t.date('to_date').nullable();
    t.string('gender', 10).notNullable();
    t.string('reservation', 20).nullable();
    t.string('mobile', 10).nullable();
    t.string('email', 150).nullable();
    t.string('address', 255).nullable();
  },
  gp_vacancies: (t, h) => {
    t.string('member_name', 150).notNullable();
    t.string('category', 20).nullable();
    h.optRef(t, 'ward_id', 'gp_wards');
    t.string('reason', 255).notNullable();
    t.date('vacant_date').notNullable();
    t.date('reported_date').nullable(); // जिल्हाधिकारी यांना कळवले
    t.string('remarks', 255).nullable();
  },
  gp_committees: (t) => {
    t.string('name', 200).notNullable();
    t.date('formed_date').nullable();
    t.integer('tenure_years').unsigned().nullable();
  },
  gp_committee_members: (t, h) => {
    h.ref(t, 'committee_id', 'gp_committees');
    t.string('name', 150).notNullable();
    t.string('designation', 20).notNullable();
    t.string('mobile', 10).nullable();
    t.string('gender', 10).nullable();
    t.date('from_date').notNullable();
    t.date('to_date').nullable();
  },
  reg_bpl: (t, h) => {
    t.string('registration_no', 30).notNullable();
    t.string('family_no', 30).notNullable();
    h.ref(t, 'period_id', 'gp_periods');
    h.optRef(t, 'property_id', 'properties');
    t.string('name', 150).notNullable();
    t.integer('age').unsigned().nullable();
    t.string('gender', 10).notNullable();
    t.integer('male_count').unsigned().notNullable().defaultTo(0);
    t.integer('female_count').unsigned().notNullable().defaultTo(0);
    t.string('social_category', 10).nullable();
    t.string('disability', 100).nullable();
    t.string('land_class', 60).nullable();
    t.decimal('monthly_income', 12, 2).nullable();
    t.decimal('marks', 6, 2).nullable(); // गुण
  },
  reg_officials: (t) => {
    t.string('kind', 12).notNullable(); // gramsevak | sarpanch
    t.string('name', 150).notNullable();
    t.string('post', 20).notNullable();
    t.string('mobile', 10).notNullable();
    t.string('email', 150).nullable();
    t.date('from_date').notNullable();
    t.date('to_date').nullable();
    t.string('photo_file', 80).nullable();
  },
  reg_documents: (t) => {
    t.integer('sr_no').unsigned().notNullable();
    t.string('name', 200).notNullable();
    t.string('doc_file', 80).nullable();
  },
  reg_books: (t) => {
    t.string('register_type', 20).notNullable();
    t.string('book_no', 30).notNullable();
    t.integer('start_no').unsigned().notNullable();
    t.integer('end_no').unsigned().notNullable();
  },
  reg_marriage_acts: (t) => {
    t.string('name', 200).notNullable();
  },
  reg_connections: (t, h) => {
    t.string('connection_no', 30).notNullable();
    t.date('connection_date').notNullable();
    h.ref(t, 'property_id', 'properties');
    h.ref(t, 'holder_id', 'gp_persons');
    t.string('water_type', 20).notNullable();
    t.string('nal_size', 20).notNullable();
    t.string('remarks', 255).nullable();
  },
  reg_trade_licences: (t, h) => {
    t.integer('licence_no').unsigned().notNullable();
    t.string('business_name', 200).notNullable();
    t.string('owner_name', 150).notNullable();
    t.string('owner_mobile', 10).nullable();
    t.string('business_type', 20).notNullable();
    h.optRef(t, 'property_id', 'properties');
    t.decimal('fee', 10, 2).notNullable().defaultTo(0);
    t.string('receipt_no', 60).nullable();
    t.date('from_date').notNullable();
    t.date('valid_until').notNullable();
  },
  reg_building_permissions: (t) => {
    t.integer('permission_no').unsigned().notNullable();
    t.string('applicant_name', 150).notNullable();
    t.string('mobile', 10).nullable();
    t.string('gat_no', 100).notNullable();
    t.decimal('plot_area', 12, 2).notNullable();
    t.decimal('construction_area', 12, 2).notNullable();
    t.string('engineer_name', 150).nullable();
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
    t.string('status', 12).notNullable();
    t.string('plan_file', 80).nullable();
    t.string('remarks', 255).nullable();
  },
  reg_scheme_beneficiaries: (t) => {
    t.string('scheme_name', 200).notNullable();
    t.string('beneficiary_name', 150).notNullable();
    t.string('aadhaar', 12).nullable();
    t.string('mobile', 10).nullable();
    t.string('account_no', 30).nullable();
    t.string('ifsc', 11).nullable();
    t.decimal('sanctioned_amount', 12, 2).notNullable().defaultTo(0);
    t.decimal('disbursed_amount', 12, 2).notNullable().defaultTo(0);
    t.string('status', 12).notNullable();
    t.string('photo_file', 80).nullable();
  },
  reg_scheme_grants: (t) => {
    t.string('authority', 20).notNullable();
    t.string('scheme_name', 200).notNullable();
    t.string('work_name', 255).notNullable();
    t.string('approval_no', 100).notNullable();
    t.date('approval_date').notNullable();
    t.decimal('sanctioned_amount', 14, 2).notNullable();
    t.decimal('received_amount', 14, 2).notNullable().defaultTo(0);
    t.decimal('spent_amount', 14, 2).notNullable().defaultTo(0);
    t.string('status', 12).notNullable();
  },
  reg_inward: (t, h) => {
    h.ref(t, 'financial_year_id', 'financial_years');
    t.integer('serial_no').unsigned().notNullable();
    t.date('entry_date').notNullable();
    t.string('party', 200).notNullable();
    t.string('subject', 255).notNullable();
    t.string('doc_type', 20).notNullable();
    t.string('reference_no', 100).nullable();
    t.string('doc_file', 80).nullable();
  },
  reg_outward: (t, h) => TABLES.reg_inward(t, h),
  meter_rates: (t, h) => {
    h.ref(t, 'period_id', 'gp_periods');
    t.string('water_type', 20).notNullable();
    t.string('nal_size', 20).notNullable();
    t.decimal('min_rate', 10, 2).notNullable().defaultTo(0);
    t.decimal('max_rate', 10, 2).notNullable().defaultTo(0);
    t.decimal('rate', 10, 2).notNullable();
    t.string('resolution_no', 60).nullable();
    t.date('resolution_date').nullable();
  },
  meters: (t, h) => {
    t.string('connection_no', 30).notNullable();
    t.string('meter_no', 40).notNullable();
    t.date('connection_date').notNullable();
    h.ref(t, 'property_id', 'properties');
    h.ref(t, 'holder_id', 'gp_persons');
    h.ref(t, 'rate_id', 'meter_rates');
    t.decimal('opening_reading', 12, 2).notNullable().defaultTo(0);
    t.decimal('opening_due', 12, 2).notNullable().defaultTo(0);
  },
  meter_bills: (t, h) => {
    h.ref(t, 'meter_id', 'meters');
    h.ref(t, 'financial_year_id', 'financial_years');
    t.date('previous_date').notNullable();
    t.decimal('previous_reading', 12, 2).notNullable();
    t.date('reading_date').notNullable();
    t.decimal('current_reading', 12, 2).notNullable();
    t.decimal('units', 12, 2).notNullable();
    t.decimal('rate', 10, 2).notNullable();
    t.decimal('water_charge', 12, 2).notNullable();
    t.decimal('penalty', 12, 2).notNullable().defaultTo(0);
    t.decimal('discount', 12, 2).notNullable().defaultTo(0);
    t.decimal('total', 12, 2).notNullable();
    t.string('photo_file', 80).nullable();
  },
  meter_receipts: (t, h) => {
    h.ref(t, 'meter_id', 'meters');
    h.ref(t, 'financial_year_id', 'financial_years');
    t.string('book_no', 30).notNullable();
    t.string('receipt_no', 30).notNullable();
    t.date('receipt_date').notNullable();
    t.decimal('amount', 12, 2).notNullable();
    t.string('payment_mode', 10).notNullable();
    t.string('remarks', 255).nullable();
  },
};

const COLUMNS = {
  properties: (t) => {
    t.string('boja', 500).nullable(); // बोजा (current charge); history in property_changes
    t.timestamp('certified_at').nullable(); // मालमत्ता माहिती प्रमाणीकरण
    t.integer('certified_by').unsigned().nullable();
  },
  n20_works: (t) => {
    t.string('scheme_type', 10).nullable(); // central | state | own
    t.string('scheme_name', 200).nullable();
    t.string('component', 150).nullable();
    t.string('fund_type', 10).nullable(); // untied | tied
    t.text('details').nullable();
    t.string('beneficiary', 20).nullable();
    t.date('start_date').nullable();
    t.string('duration_text', 60).nullable();
    t.decimal('estimated_cost', 12, 2).nullable();
    t.string('output', 20).nullable();
  },
  n20_tenders: (t) => {
    t.date('entry_date').nullable(); // निविदा प्रविष्ट दिनांक
    t.string('opening_authority', 150).nullable();
    t.decimal('emd_amount', 12, 2).nullable(); // इसारा रक्कम
    t.string('order_file', 80).nullable();
  },
  n20_contractors: (t) => {
    t.string('aadhaar', 12).nullable();
    t.string('bank_name', 150).nullable();
    t.string('account_no', 30).nullable();
    t.string('ifsc', 11).nullable();
  },
};
const ADDED = {
  properties: ['boja', 'certified_at', 'certified_by'],
  n20_works: ['scheme_type', 'scheme_name', 'component', 'fund_type', 'details', 'beneficiary', 'start_date', 'duration_text', 'estimated_cost', 'output'],
  n20_tenders: ['entry_date', 'opening_authority', 'emd_amount', 'order_file'],
  n20_contractors: ['aadhaar', 'bank_name', 'account_no', 'ifsc'],
};

const helpers = {
  ref: (t, col, table) => t.integer(col).unsigned().notNullable().references(`${table}.id`).onDelete('RESTRICT'),
  optRef: (t, col, table) => t.integer(col).unsigned().nullable().references(`${table}.id`).onDelete('RESTRICT'),
};

exports.up = async (knex) => {
  const pg = isPg(knex);
  for (const [name, build] of Object.entries(TABLES)) {
    await knex.schema.createTable(name, (t) => {
      t.increments('id').unsigned();
      helpers.ref(t, 'grampanchayat_id', 'grampanchayats');
      build(t, helpers);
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
  for (const [table, build] of Object.entries(COLUMNS)) await knex.schema.alterTable(table, build);

  const max = await knex('modules').max({ m: 'sort_order' }).first();
  for (const [key, title, titleMr, url, n] of MODULES) {
    if (!(await knex('modules').where({ key }).first('id'))) {
      await knex('modules').insert({ key, title, title_mr: titleMr, url, group_key: 'egram_other', privilege_for: key, sort_order: Number(max?.m || 20000) + n, sr_no: n, is_legacy: 1 });
    }
    const mod = await knex('modules').where({ key }).first('id');
    for (const r of await knex('roles').whereIn('slug', VILLAGE_ROLES).select('id')) {
      if (!(await knex('role_permissions').where({ role_id: r.id, module_id: mod.id }).first('role_id'))) {
        await knex('role_permissions').insert({ role_id: r.id, module_id: mod.id, can_list: 1, can_create: 1, can_edit: 1, can_view: 1, can_delete: 1, can_toggle: 1 });
      }
    }
  }
};

exports.down = async (knex) => {
  const ids = await knex('modules').whereIn('key', MODULES.map((m) => m[0])).pluck('id');
  await knex('role_permissions').whereIn('module_id', ids).del();
  await knex('modules').whereIn('id', ids).del();
  for (const [table, cols] of Object.entries(ADDED)) await knex.schema.alterTable(table, (t) => t.dropColumns(...cols));
  for (const t of Object.keys(TABLES).reverse()) await knex.schema.dropTableIfExists(t);
};
