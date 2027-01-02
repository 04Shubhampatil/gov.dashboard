/**
 * End-to-end smoke tests, covering the legacy-parity features in docs/PARITY.md. They write test data, so they are
 * started by tests/run.js (`npm test`), which gives them an API on a database of its own.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');

const API = process.env.API_URL;
if (!API) throw new Error('Run `npm test`: these tests need their own database');
const PASSWORD = process.env.SEED_ADMIN_PASSWORD || 'Admin@123';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'superadmin@example.com';
const RUN = Date.now().toString().slice(-7);
let token;

async function call(method, path, body, { auth = true, form } = {}) {
  const headers = auth && token ? { Authorization: `Bearer ${token}` } : {};
  let payload;
  if (form) payload = form;
  else if (body) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(API + path, { method, headers, body: payload });
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, ...json };
}

const fieldsOf = (r) => (r.error?.details || []).map((d) => d.field);
let roles;
let gps;

test('auth: login by email (case-insensitive) and by username', async () => {
  assert.equal((await call('POST', '/auth/login', { login: ADMIN_EMAIL, password: 'wrong' }, { auth: false })).status, 401);
  const r = await call('POST', '/auth/login', { login: ADMIN_EMAIL.toUpperCase(), password: PASSWORD }, { auth: false });
  assert.equal(r.status, 200, JSON.stringify(r));
  token = r.data.tokens.accessToken;
  assert.equal(r.data.user.email, ADMIN_EMAIL);
  assert.ok(r.data.permissions['*'].toggle);
  assert.equal((await call('POST', '/auth/login', { login: 'superadmin', password: PASSWORD }, { auth: false })).status, 200);

  roles = Object.fromEntries((await call('GET', '/roles/options')).data.map((x) => [x.slug, x.id]));
  gps = (await call('GET', '/grampanchayats?limit=50&order=asc')).data;
});

test('roles: assignable options are every active role but the super admin; create by name auto-slugs; matrix has every module', async () => {
  const assignable = (await call('GET', '/roles/options?assignable=true')).data.map((x) => x.slug);
  for (const slug of ['admin', 'sarpanch', 'deputy-sarpanch', 'gram-sevak', 'member', 'operator']) assert.ok(assignable.includes(slug), slug);
  assert.ok(!assignable.includes('master-super-admin'));

  const r = await call('POST', '/roles', { name: `Clerk ${RUN}` });
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.equal(r.data.slug, `clerk-${RUN}`);
  const mr = await call('POST', '/roles', { name: 'लिपिक' });
  assert.equal(mr.status, 201);
  assert.match(mr.data.slug, /^role(-\d+)?$/);

  const perms = (await call('GET', `/roles/${r.data.id}/permissions`)).data;
  assert.equal(perms.length, (await call('GET', '/modules')).data.length);
  // the 89 modules of the old panel; modules added later (mobile app, works, water meters) have groups of their own
  const GROUPS = ['masters', 'namuna_1', 'namuna_7', 'namuna_8', 'namuna_9', 'namuna_10', 'namuna_12'];
  const legacy = perms.filter((p) => p.isLegacy && GROUPS.includes(p.groupKey));
  assert.equal(legacy.length, 89);
  assert.deepEqual([...new Set(legacy.map((p) => p.groupKey))], GROUPS);

  const target = legacy.find((p) => p.privilegeFor === 'assesment_register');
  const saved = await call('PUT', `/roles/${r.data.id}/permissions`, { permissions: [{ moduleId: target.moduleId, list: true, create: false, edit: false, view: true, delete: false, toggle: true }] });
  assert.equal(saved.status, 200);
  assert.ok(saved.data.find((p) => p.moduleId === target.moduleId).toggle);
});

test('users: role rules (elected vs operator), derived fields, email uniqueness', async () => {
  const base = { gender: 'male', mobile: '9876500001', password: 'Test@1234' };

  let r;
  // Elected member with two GPs -> 422
  r = await call('POST', '/users', { ...base, roleId: roles.sarpanch, email: `sp${RUN}@x.com`, fullName: 'Sar Panch', grampanchayatIds: [gps[0].id, gps[1].id] });
  assert.equal(r.status, 422);
  assert.ok(fieldsOf(r).includes('grampanchayatIds'));

  // Elected member: forced single, operator fields cleared
  r = await call('POST', '/users', { ...base, roleId: roles.sarpanch, email: `SP${RUN}@X.com`, fullName: 'Sar Panch', gpStatus: 'cluster', cscId: '123456789012', grampanchayatIds: [gps[0].id] });
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.equal(r.data.email, `sp${RUN}@x.com`);
  assert.equal(r.data.gpStatus, 'single');
  assert.equal(r.data.cscId, null);
  assert.equal(r.data.isElected, true);

  // Same email, different case -> 409 on email
  r = await call('POST', '/users', { ...base, roleId: roles.member, email: `Sp${RUN}@x.COM`, fullName: 'Dup', grampanchayatIds: [gps[0].id] });
  assert.equal(r.status, 409);
  assert.ok(fieldsOf(r).includes('email'));

  // Operator in cluster with derived fields
  r = await call('POST', '/users', {
    ...base, roleId: roles.operator, email: `op${RUN}@x.com`, fullName: 'Op One', gpStatus: 'cluster', grampanchayatIds: [gps[0].id, gps[1].id],
    pan: 'abcde1234f', aadhaar: '123412341234', cscId: '987654321098', ifsc: 'sbin0001234', cscActive: true, percentage: 55.5,
  });
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.deepEqual(r.data.derived, { panLength: 10, panMid: '1234', panLast: 'F', aadhaarLength: 12, cscLength: 12, cscMid: '5432', ifscLength: 11, ifscLeft: 'SBIN', ifscMid: '0001234' });
  assert.equal(r.data.grampanchayats.length, 2);
  const opId = r.data.id;

  // Availability check
  const av = await call('GET', `/users/check-availability?email=OP${RUN}@x.com&mobile=9876500001&excludeId=${opId}`);
  assert.equal(av.data.emailTaken, false);
  assert.equal(av.data.mobileTaken, true);

  // Verification + stats per GP
  await call('PATCH', `/users/${opId}/verification`, { isVerified: false });
  const st = await call('GET', `/users/stats?grampanchayatId=${gps[1].id}`);
  assert.ok(st.data.total >= 1 && st.data.verificationPending >= 1);
  const pending = await call('GET', `/users?verification=pending&grampanchayatId=${gps[1].id}`);
  assert.ok(pending.data.some((u) => u.id === opId));
  // list rows never expose PAN/Aadhaar/bank details
  assert.equal(pending.data[0].pan, undefined);
});

test('users: GP-users form (first/middle name + email, no surname) and profile picture upload', async () => {
  const r = await call('POST', '/users', {
    roleId: roles['gram-sevak'], firstName: 'Sita', middleName: 'Ram', email: `sita${RUN}@x.com`, mobile: '9876500002', gender: 'female',
    password: 'Test@1234', pincode: '411001', state: 'Maharashtra', districtName: 'Pune', taluka: 'Pune City',
    officeName: 'Pune GPO', address: 'Shivajinagar', dob: '1992-01-01', grampanchayatIds: [gps[2].id],
  });
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.equal(r.data.fullName, 'Sita Ram');
  assert.equal('lastName' in r.data, false);

  // 1x1 PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'me.png');
  const up = await call('POST', `/users/${r.data.id}/profile-pic`, null, { form });
  assert.equal(up.status, 200, JSON.stringify(up));
  const img = await fetch(API.replace('/api/v1', '') + up.data.profilePicUrl);
  assert.equal(img.status, 200);

  const bad = new FormData();
  bad.append('file', new Blob(['hello'], { type: 'text/plain' }), 'x.txt');
  assert.equal((await call('POST', `/users/${r.data.id}/profile-pic`, null, { form: bad })).status, 400);
});

test('users: 42-column CSV import — cluster rows, upsert by email, default password', async () => {
  const tpl = await fetch(`${API}/users/import/template`, { headers: { Authorization: `Bearer ${token}` } }).then((x) => x.text());
  const header = tpl.replace(/^﻿/, '').split('\n')[0];
  assert.equal(header.split(',').length, 42);

  const cols = header.split(',').map((h) => h.replace(/^"|"$/g, ''));
  const line = (vals) => cols.map((c, i) => (i in vals ? vals[i] : '')).join(',');
  const idx = (name) => cols.indexOf(name);
  const mk = (email, lgd, name) => {
    const v = {};
    v[idx('LGDId')] = lgd; v[idx('VLEName')] = name; v[idx('EmailID')] = email; v[idx('Gender (M/F)')] = 'M';
    v[idx('Contact No.')] = '9876500003'; v[idx('CSCID')] = '444455556666'; v[idx('GPStatus')] = 'Cluster';
    return line(v);
  };
  const csv = [header, mk(`imp${RUN}@x.com`, gps[0].lgdCode, 'Import One'), mk(`IMP${RUN}@x.com`, gps[1].lgdCode, 'Import One'), mk(`bad${RUN}@x.com`, '000000', 'Bad Row')].join('\n');

  const send = async (text) => {
    const form = new FormData();
    form.append('roleId', String(roles.operator));
    form.append('file', new Blob([text], { type: 'text/csv' }), 'users.csv');
    return call('POST', '/users/import', null, { form });
  };
  let r = await send(csv);
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.data.created, 1);
  assert.equal(r.data.skipped, 1);
  assert.ok(r.data.errors.some((e) => /000000/.test(e.message)));

  const login = await call('POST', '/auth/login', { login: `imp${RUN}@x.com`, password: '123456' }, { auth: false });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.mustChangePassword, true);
  assert.equal(login.data.user.gpStatus, 'cluster');
  assert.equal(login.data.user.grampanchayats.length, 2);

  // Re-import with a third GP for the same email: updated, GPs merged
  r = await send([header, mk(`imp${RUN}@x.com`, gps[2].lgdCode, 'Import One Updated')].join('\n'));
  assert.equal(r.data.updated, 1);
  const u = (await call('GET', `/users/${login.data.user.id}`)).data;
  assert.equal(u.fullName, 'Import One Updated');
  assert.equal(u.grampanchayats.length, 3);

  // Missing role -> 422
  const form = new FormData();
  form.append('file', new Blob([csv], { type: 'text/csv' }), 'users.csv');
  assert.equal((await call('POST', '/users/import', null, { form })).status, 422);
});

test('RBAC: member role cannot list users; deactivation kills the session', async () => {
  const r = await call('POST', '/users', { roleId: roles.member, email: `mem${RUN}@x.com`, fullName: 'Mem', mobile: '9876500004', gender: 'male', password: 'Test@1234', grampanchayatIds: [gps[0].id] });
  assert.equal(r.status, 201, JSON.stringify(r));
  const adminToken = token;
  // a member belongs to the gram panchayat portal: asking for the admin one is refused, the single login page picks its own
  assert.equal((await call('POST', '/auth/login', { login: `mem${RUN}@x.com`, password: 'Test@1234', portal: 'admin' }, { auth: false })).status, 403);
  assert.equal((await call('POST', '/auth/login', { login: `mem${RUN}@x.com`, password: 'Test@1234' }, { auth: false })).data.portal, 'gp');
  const login = await call('POST', '/auth/login', { login: `mem${RUN}@x.com`, password: 'Test@1234', portal: 'gp' }, { auth: false });
  assert.equal(login.status, 200, JSON.stringify(login));
  token = login.data.tokens.accessToken;
  assert.equal((await call('GET', '/users')).status, 403); // admin API is closed to a GP token
  assert.equal((await call('GET', `/egram/${gps[0].id}/summary`)).status, 200); // its own village is open
  token = adminToken;
  await call('PATCH', `/users/${r.data.id}/status`, { isActive: false });
  const me = await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${login.data.tokens.accessToken}` } });
  assert.equal(me.status, 401);
});

test('masters: metadata, milkat-type rates, account-head consistency, duplicate names', async () => {
  const cat = (await call('GET', '/masters')).data;
  assert.equal(cat.length, 9);
  assert.equal(cat.find((m) => m.key === 'light-water-tax'), undefined);
  const up = cat.find((m) => m.key === 'up-lekhashirsh');
  assert.deepEqual(up.fields.map((f) => f.name), ['name', 'transactionType', 'fundId', 'mukhyaId', 'accountHeadNo', 'isOther']);

  let r = await call('POST', '/masters/milkat-type', { name: `चाचणी ${RUN}` });
  assert.equal(r.status, 422);
  assert.deepEqual(fieldsOf(r).sort(), ['constructionRate', 'maxRate', 'minRate']);
  r = await call('POST', '/masters/milkat-type', { name: `चाचणी ${RUN}`, minRate: 2, maxRate: 1, constructionRate: 100 });
  assert.equal(r.status, 422);
  r = await call('POST', '/masters/milkat-type', { name: `चाचणी ${RUN}`, minRate: 1, maxRate: 2, constructionRate: 100 });
  assert.equal(r.status, 201);
  assert.equal(r.data.constructionRate, 100);
  assert.equal((await call('POST', '/masters/milkat-type', { name: ` चाचणी  ${RUN} `, minRate: 1, maxRate: 2, constructionRate: 1 })).status, 409);

  const funds = (await call('GET', '/masters/fund-name/options')).data;
  const gramnidhi = funds.find((f) => f.name === 'ग्रामनिधी');
  const pani = funds.find((f) => f.name === 'ग्राम पाणीपुरवठा निधी');
  const jamaHeads = (await call('GET', `/masters/mukhya-lekhashirsh/options?transactionType=jama&fundId=${gramnidhi.id}`)).data;
  assert.ok(jamaHeads.length > 0 && jamaHeads.every((h) => h.transactionType === 'jama' && h.fund.id === gramnidhi.id));

  // Sub head whose main head does not match the chosen fund -> 422 on mukhyaId
  r = await call('POST', '/masters/up-lekhashirsh', { name: `उप ${RUN}`, transactionType: 'jama', fundId: pani.id, mukhyaId: jamaHeads[0].id, accountHeadNo: '0999' });
  assert.equal(r.status, 422);
  assert.ok(fieldsOf(r).includes('mukhyaId'));
  r = await call('POST', '/masters/up-lekhashirsh', { name: `उप ${RUN}`, transactionType: 'jama', fundId: gramnidhi.id, mukhyaId: jamaHeads[0].id, accountHeadNo: '0999', isOther: true });
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.equal(r.data.mukhya.id, jamaHeads[0].id);
  assert.equal(r.data.isOther, true);

  const list = await call('GET', `/masters/up-lekhashirsh?fundId=${gramnidhi.id}&limit=100`);
  assert.ok(list.data.every((x) => x.fund.id === gramnidhi.id));
});

test('grampanchayat: legacy free-text location creates district and block', async () => {
  const division = (await call('GET', '/divisions')).data[0];
  const body = {
    nameEn: 'Test Gaon', nameMr: 'चाचणी गाव', lgdCode: `9${RUN}`, divisionId: division.id,
    districtNameEn: `Newdist ${RUN.replace(/\d/g, (d) => 'abcdefghij'[d])}`, districtLgdCode: `8${RUN}`,
    blockNameEn: 'Newblock', blockNameMr: 'नवीन तालुका', blockLgdCode: `7${RUN}`,
  };
  const r = await call('POST', '/grampanchayats', body);
  assert.equal(r.status, 201, JSON.stringify(r));
  assert.equal(r.data.block.lgdCode, `7${RUN}`);
  assert.equal(r.data.district.lgdCode, `8${RUN}`);
  assert.equal(r.data.division.id, division.id);

  // Second GP in the same block reuses it
  const r2 = await call('POST', '/grampanchayats', { ...body, nameEn: 'Test Gaon Two', nameMr: 'चाचणी गाव दोन', lgdCode: `6${RUN}` });
  assert.equal(r2.data.block.id, r.data.block.id);
  assert.equal((await call('POST', '/grampanchayats', body)).status, 409);
  assert.equal((await call('POST', '/grampanchayats', { nameEn: 'X', nameMr: 'क', lgdCode: '1' })).status, 422);
});

test('rates: light & health tax grid, depreciation per building type, construction min/max required', async () => {
  const fy = (await call('GET', '/financial-years/options')).data[0];
  const district = (await call('GET', '/districts')).data[0];
  const slabs = (await call('GET', '/light-water-taxes/slabs')).data;
  assert.equal(slabs.length, 3);
  const rates = ['arogya', 'light'].flatMap((taxType) => slabs.map((s, i) => ({ taxType, ...s, minRate: i + 1, maxRate: (i + 1) * 2 })));
  const body = { districtId: district.id, financialYearId: fy.id, resolutionDate: '2026-05-01', resolutionNo: 'ठराव-१', rates };
  assert.equal((await call('POST', '/light-water-taxes/bulk', body)).data.saved, 6);
  assert.equal((await call('POST', '/light-water-taxes/bulk', body)).status, 200); // upsert
  const list = await call('GET', `/light-water-taxes?districtId=${district.id}&financialYearId=${fy.id}&limit=50`);
  assert.equal(list.meta.filtered, 6);
  const badMinMax = { ...body, rates: [{ ...rates[0], minRate: 5, maxRate: 1 }] };
  assert.equal((await call('POST', '/light-water-taxes/bulk', badMinMax)).status, 422);

  const types = (await call('GET', '/masters/milkat-type/options')).data;
  const t = types[types.length - 1];
  const d = await call('POST', '/depreciation-rates', { fromAge: 0, toAge: 10, milkatTypeId: t.id, percentage: 95 });
  assert.equal(d.status, 201, JSON.stringify(d));
  assert.equal(d.data.calculationValue, 0.95);
  assert.equal((await call('POST', '/depreciation-rates', { fromAge: 5, toAge: 20, milkatTypeId: t.id, percentage: 80 })).status, 409);

  const cr = await call('POST', '/construction-rates/bulk', { financialYearId: fy.id, districtId: district.id, rates: [{ milkatTypeId: t.id, rate: 100 }] });
  assert.equal(cr.status, 422);
});

test('pincode lookup returns state/district/taluka/offices (or 503 when offline)', async () => {
  const r = await call('GET', '/pincode/411001');
  assert.ok([200, 503].includes(r.status), JSON.stringify(r));
  if (r.status === 200) {
    assert.equal(r.data.state, 'Maharashtra');
    assert.ok(r.data.offices.length > 0);
  }
  assert.equal((await call('GET', '/pincode/12')).status, 422);
});
