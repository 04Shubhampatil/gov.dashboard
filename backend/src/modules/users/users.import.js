const { parse } = require('csv-parse/sync');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { toDetails } = require('../../middleware/validate');
const { ELECTED_ROLES, isAssignableRole } = require('../../config/modules');
const { updateUser: updateSchema } = require('./users.schemas');
const svc = require('./users.service');

/** Legacy 42-column layout (docs/PARITY.md §5). Derived columns (LEN/MID/LAST…) are accepted but recomputed. */
const COLUMNS = [
  'Sr.No.', 'LGDId', 'Percentage', 'UniqueNo.', 'Division', 'CSCID', 'LEN', 'MID', 'CSCIDCreationDate', 'CSCIDActiveStatus',
  'CSC2.0ID', 'GramPanchayatName', 'Taluka', 'District', 'GPStatus', 'VLEName', "Mother's Name", 'Gender (M/F)', 'Maritial Status',
  'Date Of Birth', 'Blood Group', 'Permanent Address', 'Current Address', 'Contact No.', 'LEN 1', 'LEN 2', 'WhatsApp No.', 'EmailID',
  'PANNo.', 'LEN PAN', 'MID PAN', 'LAST PAN', 'AadharCardNo.', 'LEN Aadhar', 'BankName', 'Branch', 'BankAccountNo', 'IFSCCode',
  'LEN IFSC', 'MID IFSC', 'LEFT IFSC', 'CSCID',
];

const DEFAULT_PASSWORD = process.env.IMPORT_DEFAULT_PASSWORD || '123456';
const MAX_ROWS = 5000;

const csvCell = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const TEMPLATE =
  '﻿' +
  `${COLUMNS.map(csvCell).join(',')}\n` +
  [
    '1', '194907', '100', 'U-001', 'PUNE DIVISION', '123456789012', '', '', '2024-01-15', 'Active', 'CSC2-001', 'Koregaon Mul', 'Haveli', 'Pune',
    'Single', 'Ramesh Shankar Patil', 'Sunita', 'M', 'Married', '1990-05-20', 'B+', 'At Post Koregaon', 'At Post Koregaon', '9876543210', '', '',
    '9876543210', 'ramesh.patil@example.com', 'ABCDE1234F', '', '', '', '123412341234', '', 'State Bank of India', 'Haveli', '12345678901',
    'SBIN0001234', '', '', '', '123456789012',
  ].map(csvCell).join(',') +
  '\n';

const norm = (h) => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Maps a raw row (array) to a { header -> value } object, first occurrence of a header wins. */
function rowMapper(header) {
  const idx = {};
  header.forEach((h, i) => {
    const k = norm(h);
    if (k && !(k in idx)) idx[k] = i;
  });
  return (row) => (name) => {
    const i = idx[norm(name)];
    const v = i === undefined ? '' : String(row[i] ?? '').trim();
    return v === '' ? undefined : v;
  };
}

function parseDate(v) {
  if (!v) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v; // invalid formats fail validation
}

const gender = (v) => (!v ? undefined : /^(m|male|पुरुष)$/i.test(v) ? 'male' : /^(f|female|स्त्री)$/i.test(v) ? 'female' : v);
const marital = (v) => (!v ? undefined : /^(married|विवाहित)$/i.test(v) ? 'married' : /^(unmarried|single|अविवाहित)$/i.test(v) ? 'unmarried' : v);
const active = (v) => (!v ? undefined : /^(1|active|yes|सक्रिय)$/i.test(v) ? true : /^(0|2|inactive|no|निष्क्रिय)$/i.test(v) ? false : undefined);
const gpStatus = (v) => (!v ? undefined : /cluster|क्लस्टर/i.test(v) ? 'cluster' : 'single');

function bodyFrom(get) {
  return {
    lgdId: get('LGDId'),
    percentage: get('Percentage'),
    uniqueNo: get('UniqueNo.'),
    cscId: get('CSCID'),
    cscCreatedOn: parseDate(get('CSCIDCreationDate')),
    cscActive: active(get('CSCIDActiveStatus')),
    csc2Id: get('CSC2.0ID'),
    gpStatus: gpStatus(get('GPStatus')),
    fullName: get('VLEName'),
    mothersName: get("Mother's Name"),
    gender: gender(get('Gender (M/F)')),
    maritalStatus: marital(get('Maritial Status')),
    dob: parseDate(get('Date Of Birth')),
    bloodGroup: get('Blood Group'),
    permanentAddress: get('Permanent Address'),
    currentAddress: get('Current Address'),
    mobile: get('Contact No.'),
    len1: get('LEN 1'),
    len2: get('LEN 2'),
    whatsapp: get('WhatsApp No.'),
    email: get('EmailID'),
    pan: get('PANNo.'),
    aadhaar: get('AadharCardNo.'),
    bankName: get('BankName'),
    bankBranch: get('Branch'),
    bankAccountNo: get('BankAccountNo'),
    ifsc: get('IFSCCode'),
  };
}

/**
 * Imports users from the legacy CSV. All rows get the role chosen in the import dialog.
 * Rows are grouped by email (the unique identifier): repeated rows add more GPs (cluster).
 * Existing users (same email) are updated and the new GPs are added to their mapping.
 * Each user is its own transaction, so one bad user never blocks the rest.
 */
async function importUsers(buffer, roleId, actorId) {
  const role = await db('roles').where('id', roleId).first('id', 'slug', 'is_active');
  if (!isAssignableRole(role)) {
    throw ApiError.validation([{ field: 'roleId', message: 'युजरची भूमिका (Role) निवडा' }]);
  }
  const elected = ELECTED_ROLES.includes(role.slug);

  let rows;
  try {
    rows = parse(buffer, { bom: true, skip_empty_lines: true, relax_column_count: true, trim: true });
  } catch (e) {
    throw ApiError.badRequest(`Could not read CSV: ${e.message}`);
  }
  if (rows.length < 2) throw ApiError.badRequest('CSV has no data rows');
  if (rows.length - 1 > MAX_ROWS) throw ApiError.badRequest(`CSV may contain at most ${MAX_ROWS} rows`);

  const getter = rowMapper(rows[0]);
  const headerKeys = rows[0].map(norm);
  const missing = ['VLEName', 'EmailID', 'LGDId'].filter((c) => !headerKeys.includes(norm(c)));
  if (missing.length) throw ApiError.badRequest(`Missing column(s): ${missing.join(', ')}`);

  // Group rows by email, remembering every row number for error reporting.
  const groups = new Map();
  const result = { created: 0, updated: 0, skipped: 0, errors: [] };
  rows.slice(1).forEach((raw, i) => {
    const get = getter(raw);
    const rowNo = i + 2;
    const email = get('EmailID')?.toLowerCase();
    if (!email) {
      result.skipped += 1;
      result.errors.push({ row: rowNo, message: 'EmailID is required (ईमेल आयडी रिक्त ठेवू नका)' });
      return;
    }
    if (!groups.has(email)) groups.set(email, { first: bodyFrom(get), rows: [] });
    groups.get(email).rows.push({ rowNo, lgd: get('LGDId') });
  });

  const lgdCodes = [...new Set([...groups.values()].flatMap((g) => g.rows.map((r) => r.lgd)).filter(Boolean))];
  const gpByLgd = Object.fromEntries(
    (lgdCodes.length ? await db('grampanchayats').whereIn('lgd_code', lgdCodes).whereNull('deleted_at').select('id', 'lgd_code') : []).map((g) => [g.lgd_code, g.id]),
  );

  for (const [email, g] of groups) {
    const firstRow = g.rows[0].rowNo;
    try {
      const gpIds = [];
      for (const r of g.rows) {
        if (!r.lgd) result.errors.push({ row: r.rowNo, message: 'LGDId is empty; no Gram Panchayat mapped for this row' });
        else if (!gpByLgd[r.lgd]) result.errors.push({ row: r.rowNo, message: `No Gram Panchayat with LGD code ${r.lgd}` });
        else gpIds.push(gpByLgd[r.lgd]);
      }
      if (!gpIds.length) throw new Error('No valid Gram Panchayat (check LGDId)');

      const existing = await db('users').where('email_key', email).first('id');
      const prevGps = existing ? await db('user_grampanchayats').where('user_id', existing.id).pluck('grampanchayat_id') : [];
      const allGps = [...new Set([...prevGps, ...gpIds])];
      const status = elected ? 'single' : allGps.length > 1 ? 'cluster' : g.first.gpStatus || 'single';

      const parsed = updateSchema.safeParse({ ...g.first, email, roleId: role.id, gpStatus: status, grampanchayatIds: elected ? allGps.slice(0, 1) : allGps });
      if (!parsed.success) throw new Error(toDetails(parsed.error.issues).map((d) => `${d.field}: ${d.message}`).join('; '));
      if (elected && allGps.length > 1) result.errors.push({ row: firstRow, message: 'Elected member: only the first Gram Panchayat was mapped' });

      if (existing) {
        await db.transaction((trx) => svc.updateUser(existing.id, parsed.data, actorId, { trx }));
        result.updated += 1;
      } else {
        // Default password intentionally bypasses the strength policy (legacy behaviour); the user is flagged to change it.
        await db.transaction((trx) => svc.createUser({ ...parsed.data, password: DEFAULT_PASSWORD, mustChangePassword: true }, actorId, trx));
        result.created += 1;
      }
    } catch (e) {
      result.skipped += 1;
      const msg = e.details ? e.details.map((d) => `${d.field}: ${d.message}`).join('; ') : e.message;
      result.errors.push({ row: firstRow, message: `${email}: ${msg}` });
    }
  }
  result.errors.sort((a, b) => a.row - b.row);
  return result;
}

module.exports = { importUsers, TEMPLATE, COLUMNS };
