const { isPg } = require('../dialect');

/**
 * PostgreSQL only (no-op on MySQL). Neon databases sort text byte by byte (C.UTF-8: capitals before lowercase),
 * while MySQL sorts names naturally ("Axis < BANK < game"). Every text column gets the ICU root collation,
 * which sorts like MySQL did; Marathi text still sorts after Latin text, as before.
 */
exports.up = async (knex) => {
  if (!isPg(knex)) return;
  const cols = (
    await knex.raw(`select table_name, column_name, data_type, character_maximum_length as len
      from information_schema.columns c
      where table_schema = current_schema() and data_type in ('character varying', 'text')
        and table_name not like 'knex_%'
        and exists (select 1 from information_schema.tables t where t.table_name = c.table_name and t.table_schema = c.table_schema and t.table_type = 'BASE TABLE')`)
  ).rows;
  for (const c of cols) {
    const type = c.data_type === 'text' ? 'text' : `varchar(${c.len})`;
    await knex.raw(`ALTER TABLE ?? ALTER COLUMN ?? TYPE ${type} COLLATE "und-x-icu"`, [c.table_name, c.column_name]);
  }
};

exports.down = async (knex) => {
  if (!isPg(knex)) return;
  const cols = (
    await knex.raw(`select table_name, column_name, data_type, character_maximum_length as len from information_schema.columns
      where table_schema = current_schema() and collation_name = 'und-x-icu'`)
  ).rows;
  for (const c of cols) {
    const type = c.data_type === 'text' ? 'text' : `varchar(${c.len})`;
    await knex.raw(`ALTER TABLE ?? ALTER COLUMN ?? TYPE ${type} COLLATE "default"`, [c.table_name, c.column_name]);
  }
};
