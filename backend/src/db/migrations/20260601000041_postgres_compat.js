const { isPg } = require('../dialect');

/**
 * PostgreSQL only (no-op on MySQL). Makes the schema behave like the MySQL one the code was written for:
 *  1. yes/no columns: knex creates BOOLEAN on PostgreSQL but TINYINT(1) on MySQL, and the code reads and writes 0/1
 *     (and SQL such as `is_active = 1`, `SUM(is_active)`), so every boolean column becomes SMALLINT 0/1.
 *  2. updated_at: MySQL refreshes it with ON UPDATE CURRENT_TIMESTAMP; here a trigger does it.
 *  3. India time as the database's default time zone (also set per connection in knexfile.js).
 * Future migrations that add a boolean on PostgreSQL should use t.smallint(...) or re-run step 1.
 */
exports.up = async (knex) => {
  if (!isPg(knex)) return;

  const bools = (
    await knex.raw(`select table_name, column_name, column_default from information_schema.columns
      where table_schema = current_schema() and data_type = 'boolean'`)
  ).rows;
  for (const c of bools) {
    const def = c.column_default == null ? null : /true/i.test(c.column_default) ? 1 : 0;
    await knex.raw(`ALTER TABLE ?? ALTER COLUMN ?? DROP DEFAULT`, [c.table_name, c.column_name]);
    await knex.raw(`ALTER TABLE ?? ALTER COLUMN ?? TYPE smallint USING (CASE WHEN ?? THEN 1 ELSE 0 END)`, [c.table_name, c.column_name, c.column_name]);
    if (def !== null) await knex.raw(`ALTER TABLE ?? ALTER COLUMN ?? SET DEFAULT ${def}`, [c.table_name, c.column_name]);
  }

  await knex.raw(`CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
    BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql`);
  const withUpdated = (
    await knex.raw(`select table_name from information_schema.columns
      where table_schema = current_schema() and column_name = 'updated_at'`)
  ).rows;
  for (const { table_name: t } of withUpdated) {
    await knex.raw(`DROP TRIGGER IF EXISTS ?? ON ??`, [`${t}_updated_at`, t]);
    await knex.raw(`CREATE TRIGGER ?? BEFORE UPDATE ON ?? FOR EACH ROW EXECUTE FUNCTION set_updated_at()`, [`${t}_updated_at`, t]);
  }

  const { rows } = await knex.raw('select current_database() as d');
  await knex.raw(`ALTER DATABASE ?? SET timezone TO 'Asia/Kolkata'`, [rows[0].d]);
};

exports.down = async (knex) => {
  if (!isPg(knex)) return;
  const withUpdated = (
    await knex.raw(`select table_name from information_schema.columns where table_schema = current_schema() and column_name = 'updated_at'`)
  ).rows;
  for (const { table_name: t } of withUpdated) await knex.raw(`DROP TRIGGER IF EXISTS ?? ON ??`, [`${t}_updated_at`, t]);
  await knex.raw('DROP FUNCTION IF EXISTS set_updated_at()');
};
