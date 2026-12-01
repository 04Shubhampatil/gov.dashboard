const { updatedAtDefault } = require('../dialect');
/** Roles, users, refresh tokens, module catalogue and role permissions. */
const timestamps = (t, knex) => {
  t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
  t.timestamp('updated_at').notNullable().defaultTo(updatedAtDefault(knex));
};

exports.up = async (knex) => {
  await knex.schema.createTable('roles', (t) => {
    t.increments('id').unsigned();
    t.string('slug', 60).notNullable().unique();
    t.string('name', 100).notNullable();
    t.string('name_mr', 100);
    t.boolean('is_system').notNullable().defaultTo(false);
    t.boolean('is_active').notNullable().defaultTo(true);
    timestamps(t, knex);
  });

  await knex.schema.createTable('users', (t) => {
    t.increments('id').unsigned();
    t.integer('role_id').unsigned().notNullable().references('roles.id').onDelete('RESTRICT');
    // username_key mirrors username for live rows and is NULL once soft-deleted, so names can be reused.
    t.string('username', 60).notNullable().index();
    t.string('username_key', 60).nullable().unique();
    t.string('password_hash', 100).notNullable();
    t.string('full_name', 150).notNullable();
    t.string('mothers_name', 100);
    t.enu('gender', ['male', 'female', 'other']);
    t.enu('marital_status', ['single', 'married', 'widowed', 'divorced']);
    t.date('dob');
    t.string('blood_group', 5);
    t.string('permanent_address', 500);
    t.string('current_address', 500);
    t.string('mobile', 10).notNullable().index();
    t.string('whatsapp', 10);
    t.string('email', 150).index();
    t.string('pan', 10);
    t.string('aadhaar', 12);
    t.boolean('is_active').notNullable().defaultTo(true);
    // Bumped on password change / deactivation to invalidate every outstanding access token.
    t.integer('token_version').unsigned().notNullable().defaultTo(1);
    t.timestamp('last_login_at').nullable();
    t.integer('created_by').unsigned().nullable();
    t.integer('updated_by').unsigned().nullable();
    timestamps(t, knex);
    t.timestamp('deleted_at').nullable().index();
  });

  await knex.schema.createTable('refresh_tokens', (t) => {
    t.bigIncrements('id').unsigned();
    t.integer('user_id').unsigned().notNullable().references('users.id').onDelete('CASCADE');
    t.string('token_hash', 64).notNullable().unique();
    t.string('device_name', 100);
    t.string('user_agent', 255);
    t.string('ip', 45);
    t.timestamp('expires_at').notNullable();
    t.timestamp('revoked_at').nullable();
    t.bigInteger('replaced_by').unsigned().nullable();
    t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
    t.index(['user_id', 'revoked_at']);
  });

  await knex.schema.createTable('modules', (t) => {
    t.increments('id').unsigned();
    t.string('key', 60).notNullable().unique();
    t.string('title', 120).notNullable();
    t.string('title_mr', 120);
    t.string('url', 200);
    t.string('group_key', 60);
    t.string('privilege_for', 60);
    t.integer('sort_order').notNullable().defaultTo(0);
    timestamps(t, knex);
  });

  await knex.schema.createTable('role_permissions', (t) => {
    t.integer('role_id').unsigned().notNullable().references('roles.id').onDelete('CASCADE');
    t.integer('module_id').unsigned().notNullable().references('modules.id').onDelete('CASCADE');
    for (const a of ['can_list', 'can_create', 'can_edit', 'can_view', 'can_delete', 'can_toggle']) {
      t.boolean(a).notNullable().defaultTo(false);
    }
    timestamps(t, knex);
    t.primary(['role_id', 'module_id']);
  });
};

exports.down = async (knex) => {
  for (const tbl of ['role_permissions', 'modules', 'refresh_tokens', 'users', 'roles']) {
    await knex.schema.dropTableIfExists(tbl);
  }
};
