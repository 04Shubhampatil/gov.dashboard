const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { bool, num } = require('../../utils/helpers');
const C = require('./constants');

/**
 * Registers of the old e-Gram panel that only need a list and a form: कामाचे व्यवस्थापन, सभा (सदस्य, समित्या),
 * ग्राम आवश्यक रजिस्टर, पाणी मीटर, नमुना २९ साधने and नाविन्यपूर्ण उपक्रम.
 *
 * Each one is a list of fields [name, type, label, options]; `register()` turns it into a definition for the shared
 * engine in gpMasters.js (same routes, permissions and soft delete as every other village master, under /n8/<path>).
 * The matching form is in frontend/src/config/gpRegisters.js.
 */
const L = {
  AUTHORITIES: [
    { value: 'ee_zp', label: 'कार्यकारी अभियंता (ZP)' },
    { value: 'ee_ps', label: 'कार्यकारी अभियंता (पंचायत समिती)' },
    { value: 'bdo', label: 'गटविकास अधिकारी' },
    { value: 'ext_officer', label: 'विस्तार अधिकारी' },
    { value: 'gramsabha', label: 'ग्रामसभा ठराव' },
  ],
  WORK_STATUS: [
    { value: 'not_started', label: 'सुरू झाले नाही' },
    { value: 'running', label: 'काम सुरू आहे' },
    { value: 'stopped', label: 'काम स्थगित' },
    { value: 'completed', label: 'काम पूर्ण' },
  ],
  CASTES: ['SC', 'ST', 'OBC', 'SBC', 'VJ', 'NT', 'OPEN', 'OTHER'].map((v) => ({ value: v, label: v === 'OTHER' ? 'इतर' : v })),
  GENDERS: [
    { value: 'female', label: 'स्त्री' },
    { value: 'male', label: 'पुरुष' },
    { value: 'other', label: 'इतर' },
  ],
  POSTS: [
    { value: 'sarpanch', label: 'सरपंच' },
    { value: 'upsarpanch', label: 'उपसरपंच' },
    { value: 'member', label: 'सदस्य' },
  ],
  COMMITTEE_POSTS: [
    { value: 'president', label: 'अध्यक्ष' },
    { value: 'vice_president', label: 'उपाध्यक्ष' },
    { value: 'secretary', label: 'सचिव' },
    { value: 'member', label: 'सदस्य' },
  ],
  RESERVATIONS: ['SC', 'ST', 'OBC', 'SBC', 'VJ-A', 'NT-B', 'NT-C', 'NT-D', 'OPEN'].flatMap((c) => [
    { value: c, label: c },
    { value: `${c}-W`, label: `${c} महिला` },
  ]),
  SEVAK_POSTS: [
    { value: 'permanent', label: 'मूळ नेमणूक' },
    { value: 'temporary', label: 'तात्पुरती नेमणूक' },
  ],
  HEAD_POSTS: [
    { value: 'sarpanch', label: 'सरपंच' },
    { value: 'upsarpanch', label: 'उपसरपंच' },
  ],
  BOOK_TYPES: [
    { value: 'birth', label: 'जन्म नोंदणी रजिस्टर' },
    { value: 'death', label: 'मृत्यू नोंदणी रजिस्टर' },
    { value: 'marriage', label: 'विवाह नोंदणी रजिस्टर' },
    { value: 'bpl', label: 'दारिद्र्यरेषा नोंदणी रजिस्टर' },
    { value: 'water', label: 'पाणीपट्टी रजिस्टर' },
  ],
  BUSINESS: [
    { value: 'kirana', label: 'किराणा / दुकान' },
    { value: 'hotel', label: 'हॉटेल / खाद्यपदार्थ' },
    { value: 'service', label: 'सेवा' },
    { value: 'factory', label: 'कारखाना / उद्योग' },
    { value: 'other', label: 'इतर' },
  ],
  PERMISSION_STATUS: [
    { value: 'pending', label: 'प्रलंबित' },
    { value: 'approved', label: 'मंजूर' },
    { value: 'rejected', label: 'नामंजूर' },
  ],
  BENEFIT_STATUS: [
    { value: 'applied', label: 'अर्ज केला' },
    { value: 'sanctioned', label: 'मंजूर' },
    { value: 'paid', label: 'लाभ दिला' },
    { value: 'rejected', label: 'नामंजूर' },
  ],
  GRANT_FROM: [
    { value: 'zp', label: 'जिल्हा परिषद' },
    { value: 'ps', label: 'पंचायत समिती' },
    { value: 'state', label: 'राज्य शासन' },
    { value: 'central', label: 'केंद्र शासन' },
  ],
  GRANT_STATUS: [
    { value: 'pending', label: 'सुरू झाले नाही' },
    { value: 'running', label: 'सुरू आहे' },
    { value: 'completed', label: 'पूर्ण' },
  ],
  DOC_TYPES: [
    { value: 'letter', label: 'पत्र' },
    { value: 'application', label: 'अर्ज' },
    { value: 'order', label: 'आदेश / परिपत्रक' },
    { value: 'notice', label: 'नोटीस' },
    { value: 'other', label: 'इतर' },
  ],
  METER_USE: [
    { value: 'special_domestic', label: 'घरगुती' },
    { value: 'special_commercial', label: 'बिगर घरगुती' },
  ],
  INSPECTORS: [
    { value: 'bdo', label: 'गटविकास अधिकारी' },
    { value: 'ext_officer', label: 'विस्तार अधिकारी' },
    { value: 'zp', label: 'जिल्हा परिषद अधिकारी' },
    { value: 'other', label: 'इतर' },
  ],
  TCL_RESULT: [
    { value: 'pending', label: 'अहवाल बाकी' },
    { value: 'good', label: 'योग्य' },
    { value: 'poor', label: 'अयोग्य' },
  ],
  WATER_RESULT: [
    { value: 'pending', label: 'अहवाल बाकी' },
    { value: 'potable', label: 'पिण्यास योग्य' },
    { value: 'contaminated', label: 'दूषित' },
  ],
  WATER_SOURCES: [
    { value: 'well', label: 'विहीर' },
    { value: 'borewell', label: 'विंधन विहीर / हातपंप' },
    { value: 'tank', label: 'पाण्याची टाकी' },
    { value: 'tap', label: 'नळ' },
    { value: 'other', label: 'इतर' },
  ],
  TCL_KINDS: [
    { value: 'provision', label: 'तरतूद' },
    { value: 'opening', label: 'आरंभीचा साठा' },
    { value: 'purchase', label: 'खरेदी' },
    { value: 'used', label: 'वापर' },
  ],
  FC15_KINDS: [
    { value: 'opening', label: 'आरंभीची शिल्लक' },
    { value: 'received', label: 'प्राप्त निधी' },
    { value: 'interest', label: 'व्याज जमा' },
    { value: 'spent', label: 'खर्च' },
  ],
  FC15_PARTS: [
    { value: 'untied', label: 'अबंधित निधी' },
    { value: 'tied', label: 'बंधित निधी' },
  ],
  NAL_SIZES: C.NAL_SIZES,
  WATER_TYPES: C.WATER_TYPES,
  PAYMENT_MODES: C.PAYMENT_MODES,
};

const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const invalid = (field, message) => ApiError.validation([{ field, message }]);
/** Empty, or only spaces = not filled. */
const blank = (v) => (v === null || (typeof v === 'string' && !v.trim()) ? undefined : v);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const day = (v) => (v ? String(v).slice(0, 10) : null);
const paise = (v) => Math.round(Number(v || 0) * 100);
/** Names given by POST /egram/:gpId/files. */
const FILE_NAME = /^d-[0-9a-f-]{36}\.(pdf|jpg|jpeg|png|webp)$/;

/** Records a field can point at. `label(alias)` = columns to read, `text(row, alias)` = what the list shows. */
/** The list's own `status` (active / inactive) must keep working, so a register's स्थिती is asked for as rowStatus. */
const filterParam = (name) => (name === 'status' ? 'rowStatus' : name);

const REFS = {
  work: { table: 'n20_works', cols: ['sr_no', 'name'], text: (g) => `${g('sr_no')}. ${g('name')}` },
  contractor: { table: 'n20_contractors', cols: ['name'], text: (g) => g('name') },
  ward: { table: 'gp_wards', cols: ['ward_no', 'name'], text: (g) => `${g('ward_no')} · ${g('name')}` },
  person: { table: 'gp_persons', cols: ['name'], text: (g) => g('name') },
  property: { table: 'properties', cols: ['property_no'], owner: true, text: (g) => `${g('property_no')} · ${g('owner')}` },
  period: { table: 'gp_periods', cols: ['from_date', 'to_date'], text: (g) => `${String(g('from_date')).slice(0, 4)}-${String(g('to_date')).slice(0, 4)}` },
  year: { table: 'financial_years', shared: true, noDelete: true, cols: ['label'], text: (g) => g('label') },
  account: { table: 'm_up_lekhashirsh', shared: true, cols: ['name'], text: (g) => g('name') },
  bank: { table: 'gp_banks', cols: ['bank_name'], text: (g) => g('bank_name') },
  committee: { table: 'gp_committees', cols: ['name'], text: (g) => g('name') },
  meterRate: { table: 'meter_rates', cols: ['water_type', 'nal_size', 'rate'], text: (g) => `${C.labelOf(L.METER_USE, g('water_type'))} · ${C.labelOf(L.NAL_SIZES, g('nal_size'))} · ₹${num(g('rate'))}/युनिट` },
  meter: { table: 'meters', cols: ['connection_no', 'meter_no'], holder: true, text: (g) => `${g('connection_no')} · मीटर ${g('meter_no')} · ${g('owner')}` },
};

const text = (max, rule, msg) => {
  let s = z.string({ message: msg }).trim().max(max, `${max} अक्षरांपेक्षा जास्त नको`);
  if (rule) s = s.regex(rule, msg);
  return s;
};

/** zod rule for one field: a required field must be filled, an optional one becomes null when empty. */
function rule([, type, label, o = {}]) {
  const need = `${label} आवश्यक`;
  let s;
  if (type === 'text') s = text(o.max || 150);
  else if (type === 'area') s = text(o.max || 2000);
  else if (type === 'mobile') s = text(10, /^[6-9]\d{9}$/, 'मोबाईल क्रमांक १० अंकी (6-9 ने सुरू)');
  else if (type === 'aadhaar') s = text(12, /^\d{12}$/, 'आधार क्रमांक १२ अंकी');
  else if (type === 'email') s = z.string().trim().toLowerCase().email('ई-मेल योग्य नाही').max(150);
  else if (type === 'ifsc') s = z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC कोड योग्य नाही (उदा. SBIN0001234)');
  else if (type === 'date') s = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${label} निवडा`).refine((v) => !Number.isNaN(Date.parse(v)), `${label} योग्य नाही`);
  else if (type === 'int') s = z.coerce.number({ message: need }).int('पूर्णांक भरा').min(o.min ?? 0, `${label} योग्य नाही`).max(o.maxValue ?? 999_999_999, `${label} खूप मोठा आहे`);
  else if (type === 'money') s = z.coerce.number({ message: need }).min(o.min ?? 0, `${label} योग्य नाही`).max(9_999_999_999).multipleOf(0.01, 'दोन दशांशांपर्यंत लिहा');
  else if (type === 'file') s = z.string().regex(FILE_NAME, 'फाईल पुन्हा निवडा');
  else if (type === 'ref') s = z.coerce.number({ message: `${label} निवडा` }).int().positive(`${label} निवडा`);
  else s = z.enum(C.values(L[type]), { message: `${label} निवडा` });

  if (!o.required) return z.preprocess(blank, s.optional()).transform((v) => v ?? o.default ?? null);
  const choose = type === 'ref' || type === 'date' || L[type];
  return z.preprocess(blank, z.any().refine((v) => v !== undefined, choose ? `${label} निवडा` : need).pipe(s));
}

const NUMERIC = new Set(['int', 'money']);

/**
 * spec: { path, perm, table, noun, fields, search?, sort?, defaultSort?, unique?, fixed?, autoNo?, refs?, check?, extra?, option?, beforeDelete?, summary? }
 *   unique  [[columns], field, message]     fixed  column values every row of this register has (and is filtered on)
 *   check   async (gpId, body, excludeId)   may also set computed values on body; `computed` lists those extra names
 */
function register(spec) {
  const refs = spec.fields.filter((f) => f[1] === 'ref');
  const alias = (name) => `r_${snake(name)}`;
  const toCols = (b) => ({
    ...Object.fromEntries([...spec.fields.map((f) => f[0]), ...(spec.computed || [])].map((n) => [snake(n), b[n]])),
    ...(spec.fixed || {}),
  });
  const toApi = (r) => {
    const out = { id: r.id };
    if (spec.autoNo) out[spec.autoNo.replace(/_(\w)/g, (_, c) => c.toUpperCase())] = r[spec.autoNo];
    for (const n of spec.computed || []) out[n] = r[snake(n)];
    for (const [n, type, , o = {}] of spec.fields) {
      const v = r[snake(n)];
      out[n] = v === undefined ? null : NUMERIC.has(type) ? num(v) : type === 'date' ? day(v) : v;
      if (L[type]) out[`${n}Label`] = C.labelOf(L[type], v);
      if (type === 'ref') out[`${n.replace(/Id$/, '')}Label`] = v ? REFS[o.to].text((c) => r[`${alias(n)}_${c}`]) : null;
    }
    return { ...out, ...(spec.extra ? spec.extra(r, out) : {}), isActive: bool(r.is_active), createdAt: r.created_at, updatedAt: r.updated_at };
  };

  return {
    path: spec.path,
    perm: spec.perm,
    table: spec.table,
    noun: spec.noun,
    autoNo: spec.autoNo,
    fixed: spec.fixed,
    body: (spec.refine || ((s) => s))(z.object(Object.fromEntries(spec.fields.map((f) => [f[0], rule(f)])))),
    cols: toCols,
    toApi,
    join: (qb) => {
      for (const [n, , , o] of refs) {
        const a = alias(n);
        qb.leftJoin(`${REFS[o.to].table} as ${a}`, `${a}.id`, `x.${snake(n)}`);
        if (REFS[o.to].owner) qb.leftJoin(`gp_persons as ${a}_o`, `${a}_o.id`, `${a}.owner_id`);
        if (REFS[o.to].holder) qb.leftJoin(`gp_persons as ${a}_o`, `${a}_o.id`, `${a}.holder_id`);
      }
      for (const [k, v] of Object.entries(spec.fixed || {})) qb.where(`x.${k}`, v);
    },
    extraSelect: [
      ...refs.flatMap(([n, , , o]) => {
        const a = alias(n);
        const own = REFS[o.to].owner || REFS[o.to].holder ? [`${a}_o.name as ${a}_owner`] : [];
        return [...REFS[o.to].cols.map((c) => `${a}.${c} as ${a}_${c}`), ...own];
      }),
      ...(spec.extraSelect || []),
    ],
    search: (spec.search || []).map((c) => (c.includes('.') ? c : `x.${c}`)),
    sort: { id: 'x.id', ...Object.fromEntries((spec.sort || []).map((n) => [n, `x.${snake(n)}`])) },
    defaultSort: `x.${spec.defaultSort || 'id'}`,
    defaultOrder: spec.defaultOrder,
    ...(spec.filterBy
      ? {
          filters: { [filterParam(spec.filterBy)]: z.preprocess(blank, z.string().max(30).optional()) },
          applyFilters: (qb, q) => { const v = q[filterParam(spec.filterBy)]; if (v) qb.where(`x.${snake(spec.filterBy)}`, v); },
        }
      : {}),
    check: async (gpId, b, exclude) => {
      for (const [n, , label, o] of refs) {
        if (!b[n]) continue;
        const ref = REFS[o.to];
        const q = db(ref.table).where('id', b[n]);
        if (!ref.noDelete) q.whereNull('deleted_at');
        if (!ref.shared) q.where('grampanchayat_id', gpId);
        if (!(await q.first('id'))) throw invalid(n, `${label} सापडले नाही`);
      }
      const from = b.fromDate && (b.toDate || b.validUntil);
      if (from && from < b.fromDate) throw invalid(b.toDate ? 'toDate' : 'validUntil', '"पर्यंत" दिनांक "पासून" नंतरचा हवा');
      if (spec.unique) {
        const [cols, field, message] = spec.unique;
        const q = db(spec.table).where({ grampanchayat_id: gpId, ...(spec.fixed || {}) }).whereNull('deleted_at');
        for (const n of cols) q.where(snake(n), b[n]);
        if (exclude) q.whereNot('id', exclude);
        if (await q.first('id')) throw ApiError.conflict('Exists', [{ field, message }]);
      }
      if (spec.check) await spec.check(gpId, b, exclude);
    },
    option: spec.option || ((r) => ({ id: r.id, label: r.name })),
    refs: spec.refs || [],
    beforeDelete: spec.beforeDelete,
    beforeStatus: spec.beforeStatus,
    summary: spec.summary,
  };
}

/* ------------------------------------------------------------------ */
/* shared rules                                                        */
/* ------------------------------------------------------------------ */
const live = (table, gpId) => db(table).where('grampanchayat_id', gpId).whereNull('deleted_at');
const countOf = async (q) => Number((await q.count({ c: '*' }).first()).c);
const sumOf = async (q, col) => Number((await q.sum({ s: col }).first()).s || 0);
const notFuture = (b, field, label) => {
  if (b[field] && b[field] > today()) throw invalid(field, `${label} पुढचा नको`);
};

/** Sanctioned cost of a work: accepted tender → प्रशासकीय मंजुरी → तांत्रिक मंजुरी → अंदाज; null = nothing recorded yet. */
async function sanctionedFor(gpId, workId) {
  const t = await live('n20_tenders', gpId).where({ work_id: workId, status: 'awarded' }).first('accepted_amount');
  if (t?.accepted_amount) return num(t.accepted_amount);
  for (const kind of ['admin', 'tech']) {
    const a = await live('work_approvals', gpId).where({ work_id: workId, kind }).first('amount');
    if (a) return num(a.amount);
  }
  const e = await live('n20_estimates', gpId).where({ work_id: workId }).first('amount');
  return e ? num(e.amount) : null;
}

/** Amount still payable on a meter: opening due + bills − receipts (in paise). `skip` leaves one receipt out. */
async function meterDueP(gpId, meterId, { skipReceipt } = {}) {
  const m = await live('meters', gpId).where('id', meterId).first('opening_due');
  if (!m) return 0;
  const receipts = live('meter_receipts', gpId).where('meter_id', meterId);
  if (skipReceipt) receipts.whereNot('id', skipReceipt);
  return paise(m.opening_due) + paise(await sumOf(live('meter_bills', gpId).where('meter_id', meterId), 'total')) - paise(await sumOf(receipts, 'amount'));
}
const lastBill = (gpId, meterId, exclude) => {
  const q = live('meter_bills', gpId).where('meter_id', meterId).orderBy('reading_date', 'desc').orderBy('id', 'desc');
  if (exclude) q.whereNot('id', exclude);
  return q.first();
};

const P = C.PERM;
const REQ = { required: true };

/** पाठवला → अहवाल dates of a sample, and a result only once the report has come. */
const sampleDates = (b) => {
  notFuture(b, 'sampleDate', 'नमुना दिनांक');
  if (b.sentDate && b.sentDate < b.sampleDate) throw invalid('sentDate', 'नमुना घेतल्यानंतरची तारीख हवी');
  if (b.result === 'pending') b.reportDate = null;
  else if (!b.reportDate) throw invalid('reportDate', 'अहवाल दिनांक निवडा');
  if (b.reportDate) {
    if (b.reportDate < (b.sentDate || b.sampleDate)) throw invalid('reportDate', 'नमुना पाठवल्यानंतरची तारीख हवी');
    notFuture(b, 'reportDate', 'अहवाल दिनांक');
  }
};
/**
 * The balance of a stock or fund may not go below zero on any day. `signOf(row)` = the signed amount (in hundredths)
 * of a saved row; `entry` = { date, sign } of the row being saved, left out when one is deleted.
 */
const staysPositive = (rows, signOf, entry) => {
  const list = rows.map((r) => ({ date: day(r.entry_date), sign: signOf(r) }));
  if (entry) list.push(entry);
  // same day: what comes in counts before what goes out
  list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : b.sign - a.sign));
  let bal = 0;
  return list.every((x) => { bal += x.sign; return bal >= 0; });
};
const tclSign = (kind, qty) => (kind === 'provision' ? 0 : kind === 'used' ? -paise(qty) : paise(qty));
const fcSign = (kind, amount) => (kind === 'spent' ? -paise(amount) : paise(amount));
const others = (table, gpId, exclude) => live(table, gpId).where('is_active', 1).modify((q) => { if (exclude) q.whereNot('id', exclude); });
/** What was already used or spent must still be covered once this entry is gone (deleted or made inactive). */
const tclWithout = async (gpId, row) => {
  if (!staysPositive(await others('pr_tcl_stock', gpId, row.id), (r) => tclSign(r.kind, r.quantity))) throw ApiError.conflict('ही पावडर वापरलेली आहे — आधी वापराची नोंद हटवा');
};
const fcWithout = async (gpId, row) => {
  const rows = (await others('pr_fc15_entries', gpId, row.id)).filter((r) => r.part === row.part);
  if (!staysPositive(rows, (r) => fcSign(r.kind, r.amount))) throw ApiError.conflict('हा निधी खर्च झालेला आहे — आधी खर्चाची नोंद हटवा');
};
const PERIOD_OF = [['fromDate', 'date', 'निवड / रुजू दिनांक', REQ], ['toDate', 'date', 'पर्यंत दिनांक']];

const approvals = (kind, path, noun) => ({
  path, perm: P.works, table: 'work_approvals', noun, fixed: { kind },
  fields: [
    ['workId', 'ref', 'काम', { ...REQ, to: 'work' }],
    ['authority', 'AUTHORITIES', 'मान्यता देणाऱ्या अधिकाऱ्यांचे पदनाम', REQ],
    ['approvalNo', 'text', 'मान्यता क्रमांक', { max: 60 }],
    ['approvalDate', 'date', 'मान्यता दिनांक', REQ],
    ['amount', 'money', 'मान्यता मंजूर रक्कम', { ...REQ, min: 1 }],
    ['letterFile', 'file', 'मान्यता पत्र'],
    ['remarks', 'text', 'शेरा', { max: 255 }],
  ],
  search: ['r_work_id.name', 'approval_no'], sort: ['approvalDate', 'amount'],
  unique: [['workId'], 'workId', `या कामाची ${noun} आधीच नोंदवलेली आहे`],
  check: async (_gpId, b) => notFuture(b, 'approvalDate', 'मान्यता दिनांक'),
});

const officials = (kind, path, noun, posts, nameLabel) => ({
  path, perm: P.registers, table: 'reg_officials', noun, fixed: { kind },
  fields: [
    ['name', 'text', nameLabel, REQ],
    ['post', posts, kind === 'gramsevak' ? 'रुजू स्थिती' : 'पद', REQ],
    ['mobile', 'mobile', 'मोबाईल क्रमांक', REQ],
    ['email', 'email', 'ई-मेल'],
    ['fromDate', 'date', 'रुजू दिनांक', REQ],
    ['toDate', 'date', 'पर्यंत'],
    ['photoFile', 'file', 'फोटो / कागदपत्र'],
  ],
  search: ['name', 'mobile'], sort: ['name', 'fromDate'],
});

const letters = (path, table, noun, partyLabel) => ({
  path, perm: P.registers, table, noun, computed: ['financialYearId'],
  fields: [
    ['entryDate', 'date', 'दिनांक', REQ],
    ['party', 'text', partyLabel, { ...REQ, max: 200 }],
    ['subject', 'text', 'विषय', { ...REQ, max: 255 }],
    ['docType', 'DOC_TYPES', 'कागदपत्राचा प्रकार', REQ],
    ['referenceNo', 'text', 'पत्र / संदर्भ क्रमांक', { max: 100 }],
    ['docFile', 'file', 'कागदपत्र'],
  ],
  // running number starts again every financial year
  autoNo: 'serial_no', autoNoBy: ['financialYearId'],
  extraSelect: ['fy.label as fy_label'],
  extra: (r) => ({ financialYear: r.fy_label }),
  search: ['party', 'subject', 'reference_no'], sort: ['entryDate'], filterBy: 'docType',
  check: async (gpId, b, exclude) => {
    notFuture(b, 'entryDate', 'दिनांक');
    const fy = await db('financial_years').where('start_date', '<=', b.entryDate).where('end_date', '>=', b.entryDate).first('id', 'label');
    if (!fy) throw invalid('entryDate', 'या दिनांकाचे आर्थिक वर्ष नोंदवलेले नाही');
    if (exclude) {
      const old = await db(table).where({ id: exclude, grampanchayat_id: gpId }).first('financial_year_id');
      if (old && old.financial_year_id !== fy.id) throw invalid('entryDate', 'दिनांक त्याच आर्थिक वर्षातील हवा — क्रमांक त्या वर्षाचा आहे');
    }
    b.financialYearId = fy.id;
  },
});

/* ------------------------------------------------------------------ */
/* the registers                                                       */
/* ------------------------------------------------------------------ */
const SPECS = [
  /* ---- कामाचे व्यवस्थापन (works, contractors and tenders are the नमुना २० registers) ---- */
  approvals('tech', 'work-tech-approvals', 'तांत्रिक मंजुरी'),
  approvals('admin', 'work-admin-approvals', 'प्रशासकीय मंजुरी'),
  {
    path: 'work-status', perm: P.works, table: 'work_status', noun: 'कामाची स्थिती',
    fields: [
      ['workId', 'ref', 'काम', { ...REQ, to: 'work' }],
      ['status', 'WORK_STATUS', 'कामाची स्थिती', REQ],
      ['statusDate', 'date', 'नोंद दिनांक', REQ],
      ['startDate', 'date', 'काम सुरू झाल्याचा दिनांक'],
      ['progress', 'int', 'काम पूर्ण झाले (%)', { maxValue: 100, default: 0 }],
      ['completedDate', 'date', 'काम पूर्ण झाल्याचा दिनांक'],
      ['currentWork', 'text', 'चालू काम', { max: 255 }],
      ['photoFile', 'file', 'कामाचा फोटो'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['r_work_id.name', 'current_work'], sort: ['statusDate', 'progress'], filterBy: 'status',
    check: async (_gpId, b) => {
      notFuture(b, 'statusDate', 'नोंद दिनांक');
      if (b.status === 'not_started') Object.assign(b, { startDate: null, completedDate: null, progress: 0 });
      else if (!b.startDate) throw invalid('startDate', 'काम सुरू झाल्याचा दिनांक निवडा');
      if (b.status === 'completed') {
        if (!b.completedDate) throw invalid('completedDate', 'काम पूर्ण झाल्याचा दिनांक निवडा');
        if (b.completedDate < b.startDate) throw invalid('completedDate', 'पूर्ण दिनांक सुरुवातीनंतरचा हवा');
        notFuture(b, 'completedDate', 'पूर्ण दिनांक');
        b.progress = 100;
      } else b.completedDate = null;
    },
  },
  {
    path: 'work-payments', perm: P.works, table: 'work_payments', noun: 'विक्रेता वेतन',
    fields: [
      ['workId', 'ref', 'काम', { ...REQ, to: 'work' }],
      ['contractorId', 'ref', 'कंत्राटदार', { ...REQ, to: 'contractor' }],
      ['financialYearId', 'ref', 'आर्थिक वर्ष', { ...REQ, to: 'year' }],
      ['voucherNo', 'text', 'व्हाउचर क्रमांक', { ...REQ, max: 40 }],
      ['paymentDate', 'date', 'खर्च दिनांक', REQ],
      ['accountId', 'ref', 'खर्च खाते', { ...REQ, to: 'account' }],
      ['bankId', 'ref', 'बँक', { to: 'bank' }],
      ['amount', 'money', 'अदा करावयाची रक्कम', { ...REQ, min: 1 }],
      ['resolutionNo', 'text', 'ठराव क्रमांक', { max: 60 }],
      ['resolutionDate', 'date', 'ठराव दिनांक'],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['r_work_id.name', 'r_contractor_id.name', 'voucher_no'], sort: ['paymentDate', 'amount'], filterBy: 'financialYearId',
    unique: [['financialYearId', 'voucherNo'], 'voucherNo', 'हा व्हाउचर क्रमांक या वर्षात आधीच वापरला आहे'],
    check: async (gpId, b, exclude) => {
      notFuture(b, 'paymentDate', 'खर्च दिनांक');
      const acc = await db('m_up_lekhashirsh').where('id', b.accountId).first('transaction_type');
      if (acc.transaction_type && acc.transaction_type !== 'kharch') throw invalid('accountId', 'खर्च प्रकारचे खाते निवडा');
      const fy = await db('financial_years').where('id', b.financialYearId).first('start_date', 'end_date', 'label');
      if (b.paymentDate < day(fy.start_date) || b.paymentDate > day(fy.end_date)) throw invalid('paymentDate', `दिनांक आर्थिक वर्ष ${fy.label} मधील हवा`);
      const limit = await sanctionedFor(gpId, b.workId);
      if (limit === null) throw invalid('workId', 'या कामाची मंजुरी, निविदा किंवा अंदाज नोंदवलेला नाही — आधी तो भरा');
      const q = live('work_payments', gpId).where('work_id', b.workId);
      if (exclude) q.whereNot('id', exclude);
      const left = paise(limit) - paise(await sumOf(q, 'amount'));
      if (paise(b.amount) > left) throw invalid('amount', `मंजूर रक्कम ₹${limit}; शिल्लक ₹${Math.max(0, left) / 100} — यापेक्षा जास्त देता येणार नाही`);
    },
  },
  {
    path: 'caste-records', perm: P.works, table: 'caste_records', noun: 'जात प्रवर्ग नोंद',
    fields: [
      ['propertyId', 'ref', 'मालमत्ता धारक', { ...REQ, to: 'property' }],
      ['category', 'CASTES', 'जात प्रवर्ग', REQ],
      ['maleCount', 'int', 'कुटुंबातील पुरुष', { maxValue: 99, default: 0 }],
      ['femaleCount', 'int', 'कुटुंबातील स्त्रिया', { maxValue: 99, default: 0 }],
      ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['r_property_id.property_no', 'r_property_id_o.name'], filterBy: 'category',
    unique: [['propertyId'], 'propertyId', 'या मालमत्ता धारकाची जात प्रवर्ग नोंद आधीच आहे'],
    extra: (r) => ({ familyCount: Number(r.male_count) + Number(r.female_count) }),
    check: async (_gpId, b) => { if (!(b.maleCount + b.femaleCount)) throw invalid('maleCount', 'कुटुंब सदस्य संख्या लिहा'); },
    summary: async (gpId) => {
      const all = await countOf(live('properties', gpId).where('is_active', 1));
      const done = await countOf(db('caste_records as c').join('properties as p', 'p.id', 'c.property_id').where('c.grampanchayat_id', gpId).whereNull('c.deleted_at').whereNull('p.deleted_at').where('p.is_active', 1));
      return [['एकूण मालमत्ता', all], ['प्रवर्ग नोंद केलेले', done], ['नोंद न केलेले', Math.max(0, all - done)]];
    },
  },
  /* ---- नमुना २९ / इतर कामकाज ---- */
  { path: 'n29-sources', perm: P.n29, table: 'n29_sources', noun: 'कर्ज उभारणीचे साधन', autoNo: 'sr_no', fields: [['name', 'text', 'कर्ज उभारणीची साधने', { ...REQ, max: 255 }]], search: ['name'], sort: ['name'], defaultSort: 'sr_no', unique: [['name'], 'name', 'हे साधन आधीच नोंदवलेले आहे'] },
  {
    path: 'innovations', perm: P.innovations, table: 'innovations', noun: 'नाविन्यपूर्ण उपक्रम',
    fields: [['title', 'text', 'उपक्रमाचे नाव', { ...REQ, max: 200 }], ['activityDate', 'date', 'दिनांक'], ['details', 'area', 'उपक्रमाची माहिती', { ...REQ, max: 4000 }], ['photoFile', 'file', 'फोटो']],
    search: ['title', 'details'], sort: ['title', 'activityDate'], option: (r) => ({ id: r.id, label: r.title }),
  },
  /* ---- सभा व्यवस्थापन ---- */
  {
    path: 'gp-members', perm: P.sabha, table: 'gp_members', noun: 'सदस्य',
    fields: [
      ['name', 'text', 'सदस्याचे नाव', REQ], ['designation', 'POSTS', 'हुद्दा', REQ], ['wardId', 'ref', 'वॉर्ड', { to: 'ward' }],
      ...PERIOD_OF, ['gender', 'GENDERS', 'लिंग', REQ], ['reservation', 'RESERVATIONS', 'आरक्षण वर्गीकरण'],
      ['mobile', 'mobile', 'मोबाईल क्रमांक'], ['email', 'email', 'ई-मेल'], ['address', 'text', 'पत्ता', { max: 255 }],
    ],
    search: ['name', 'mobile'], sort: ['name', 'fromDate'], filterBy: 'designation',
    check: async (gpId, b, exclude) => {
      if (b.designation === 'member' || (b.toDate && b.toDate < today())) return;
      const q = live('gp_members', gpId).where({ designation: b.designation, is_active: 1 }).where((w) => w.whereNull('to_date').orWhere('to_date', '>=', b.fromDate));
      if (exclude) q.whereNot('id', exclude);
      const other = await q.first('name');
      if (other) throw invalid('designation', `${C.labelOf(L.POSTS, b.designation)} म्हणून ${other.name} कार्यरत आहेत — आधी त्यांचा "पर्यंत दिनांक" भरा`);
    },
  },
  {
    path: 'gp-vacancies', perm: P.sabha, table: 'gp_vacancies', noun: 'रिक्त पद',
    fields: [
      ['memberName', 'text', 'सभासदाचे नाव', REQ], ['category', 'RESERVATIONS', 'संवर्ग'], ['wardId', 'ref', 'वॉर्ड', { to: 'ward' }],
      ['vacantDate', 'date', 'पद रिक्त झाल्याचा दिनांक', REQ], ['reason', 'text', 'पद रिक्त होण्याचे कारण', { ...REQ, max: 255 }],
      ['reportedDate', 'date', 'जिल्हाधिकारी यांना कळवल्याची तारीख'], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['member_name', 'reason'], sort: ['vacantDate'], option: (r) => ({ id: r.id, label: r.member_name }),
    check: async (_gpId, b) => {
      notFuture(b, 'vacantDate', 'दिनांक');
      if (b.reportedDate && b.reportedDate < b.vacantDate) throw invalid('reportedDate', 'पद रिक्त झाल्यानंतरची तारीख हवी');
    },
  },
  {
    path: 'gp-committees', perm: P.sabha, table: 'gp_committees', noun: 'समिती',
    fields: [['name', 'text', 'समितीचे नाव', { ...REQ, max: 200 }], ['formedDate', 'date', 'स्थापना दिनांक'], ['tenureYears', 'int', 'कालावधी (वर्षे)', { min: 1, maxValue: 20 }]],
    search: ['name'], sort: ['name', 'formedDate'], unique: [['name'], 'name', 'ही समिती आधीच नोंदवलेली आहे'], refs: [['gp_committee_members', 'committee_id']],
  },
  {
    path: 'gp-committee-members', perm: P.sabha, table: 'gp_committee_members', noun: 'समिती सदस्य',
    fields: [['committeeId', 'ref', 'समिती', { ...REQ, to: 'committee' }], ['name', 'text', 'सदस्याचे नाव', REQ], ['designation', 'COMMITTEE_POSTS', 'हुद्दा', REQ], ['gender', 'GENDERS', 'लिंग'], ['mobile', 'mobile', 'मोबाईल क्रमांक'], ...PERIOD_OF],
    search: ['name', 'mobile', 'r_committee_id.name'], sort: ['name'], filterBy: 'committeeId',
  },
  /* ---- ग्राम आवश्यक रजिस्टर ---- */
  {
    path: 'reg-bpl', perm: P.registers, table: 'reg_bpl', noun: 'दारिद्र्यरेषा नोंद',
    fields: [
      ['registrationNo', 'text', 'नोंदणी क्रमांक', { ...REQ, max: 30 }], ['familyNo', 'text', 'कुटुंब क्रमांक', { ...REQ, max: 30 }],
      ['periodId', 'ref', 'कालावधी', { ...REQ, to: 'period' }], ['propertyId', 'ref', 'मालमत्ता', { to: 'property' }],
      ['name', 'text', 'कुटुंबप्रमुखाचे नाव', REQ], ['age', 'int', 'वय', { min: 1, maxValue: 120 }], ['gender', 'GENDERS', 'लिंग', REQ],
      ['maleCount', 'int', 'पुरुष संख्या', { maxValue: 99, default: 0 }], ['femaleCount', 'int', 'स्त्री संख्या', { maxValue: 99, default: 0 }],
      ['socialCategory', 'CASTES', 'सामाजिक प्रवर्ग'], ['disability', 'text', 'अपंगत्व', { max: 100 }], ['landClass', 'text', 'जमीन क्षेत्रानुसार वर्ग', { max: 60 }],
      ['monthlyIncome', 'money', 'मासिक उत्पन्न'], ['marks', 'money', 'एकूण गुण'],
    ],
    search: ['registration_no', 'family_no', 'name'], sort: ['name', 'registrationNo', 'marks'], unique: [['periodId', 'registrationNo'], 'registrationNo', 'हा नोंदणी क्रमांक या कालावधीत आधीच आहे'],
    check: async (_gpId, b) => { if (b.marks > 100) throw invalid('marks', 'गुण १०० पर्यंतच'); },
  },
  officials('gramsevak', 'reg-gramsevaks', 'ग्रामसेवक माहिती', 'SEVAK_POSTS', 'ग्रामसेवकाचे नाव'),
  officials('sarpanch', 'reg-sarpanches', 'सरपंच / उपसरपंच माहिती', 'HEAD_POSTS', 'सरपंच / उपसरपंचाचे नाव'),
  { path: 'reg-documents', perm: P.registers, table: 'reg_documents', noun: 'कागदपत्र', autoNo: 'sr_no', fields: [['name', 'text', 'कागदपत्रे', { ...REQ, max: 200 }], ['docFile', 'file', 'फाईल']], search: ['name'], sort: ['name'], defaultSort: 'sr_no', unique: [['name'], 'name', 'हे कागदपत्र आधीच नोंदवलेले आहे'] },
  {
    path: 'reg-books', perm: P.registers, table: 'reg_books', noun: 'रजिस्टर नोंद',
    fields: [['registerType', 'BOOK_TYPES', 'रजिस्टर प्रकार', REQ], ['bookNo', 'text', 'रजिस्टर नंबर', { ...REQ, max: 30 }], ['startNo', 'int', 'नंबर पासून', { ...REQ, min: 1 }], ['endNo', 'int', 'नंबर पर्यंत', { ...REQ, min: 1 }]],
    extra: (r) => ({ pages: r.end_no - r.start_no + 1 }), search: ['book_no'], sort: ['bookNo'], filterBy: 'registerType',
    unique: [['registerType', 'bookNo'], 'bookNo', 'हा रजिस्टर नंबर आधीच नोंदवलेला आहे'], option: (r) => ({ id: r.id, label: r.book_no }),
    check: async (_gpId, b) => { if (b.endNo < b.startNo) throw invalid('endNo', '"पर्यंत" नंबर "पासून" पेक्षा मोठा हवा'); },
  },
  { path: 'reg-marriage-acts', perm: P.registers, table: 'reg_marriage_acts', noun: 'विवाह कायदा', fields: [['name', 'text', 'विवाह कायदा', { ...REQ, max: 200 }]], search: ['name'], sort: ['name'], unique: [['name'], 'name', 'हा कायदा आधीच नोंदवलेला आहे'] },
  {
    path: 'reg-connections', perm: P.registers, table: 'reg_connections', noun: 'नळ जोडणी',
    fields: [
      ['connectionNo', 'text', 'नळ क्रमांक', { ...REQ, max: 30 }], ['connectionDate', 'date', 'दिनांक', REQ], ['propertyId', 'ref', 'मालमत्ता', { ...REQ, to: 'property' }],
      ['holderId', 'ref', 'नळ धारकाचे नाव', { ...REQ, to: 'person' }], ['waterType', 'WATER_TYPES', 'पाणीपट्टी प्रकार', REQ], ['nalSize', 'NAL_SIZES', 'नळ जोडणी साइज', REQ], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['connection_no', 'r_holder_id.name', 'r_property_id.property_no'], sort: ['connectionDate'], unique: [['connectionNo'], 'connectionNo', 'हा नळ क्रमांक आधीच नोंदवलेला आहे'], option: (r) => ({ id: r.id, label: r.connection_no }),
  },
  {
    path: 'reg-licences', perm: P.registers, table: 'reg_trade_licences', noun: 'व्यवसाय परवाना', autoNo: 'licence_no',
    fields: [
      ['businessName', 'text', 'व्यवसायाचे नाव', { ...REQ, max: 200 }], ['ownerName', 'text', 'मालकाचे नाव', REQ], ['ownerMobile', 'mobile', 'मोबाईल क्रमांक'], ['businessType', 'BUSINESS', 'व्यवसाय प्रकार', REQ],
      ['propertyId', 'ref', 'मालमत्ता', { to: 'property' }], ['fee', 'money', 'परवाना शुल्क', { default: 0 }], ['receiptNo', 'text', 'पावती क्रमांक (नमुना ७)', { max: 60 }],
      ['fromDate', 'date', 'परवाना दिनांक', REQ], ['validUntil', 'date', 'वैध मुदत', REQ],
    ],
    extra: (r) => ({ expired: day(r.valid_until) < today() }),
    search: ['business_name', 'owner_name'], sort: ['businessName', 'validUntil'], filterBy: 'businessType', option: (r) => ({ id: r.id, label: r.business_name }),
  },
  {
    path: 'reg-building-permissions', perm: P.registers, table: 'reg_building_permissions', noun: 'बांधकाम परवानगी', autoNo: 'permission_no',
    fields: [
      ['applicantName', 'text', 'अर्जदाराचे नाव', REQ], ['mobile', 'mobile', 'मोबाईल क्रमांक'], ['gatNo', 'text', 'गट / सर्वे क्रमांक', { ...REQ, max: 100 }], ['plotArea', 'money', 'भूखंड क्षेत्र (चौ.फूट)', { ...REQ, min: 1 }],
      ['constructionArea', 'money', 'बांधकाम क्षेत्र (चौ.फूट)', { ...REQ, min: 1 }], ['engineerName', 'text', 'अभियंत्याचे नाव'], ['status', 'PERMISSION_STATUS', 'परवानगीची स्थिती', REQ],
      ['resolutionNo', 'text', 'ठराव क्रमांक', { max: 60 }], ['resolutionDate', 'date', 'ठराव दिनांक'], ['planFile', 'file', 'नकाशा'], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['applicant_name', 'gat_no'], sort: ['applicantName'], filterBy: 'status', option: (r) => ({ id: r.id, label: r.applicant_name }),
    check: async (_gpId, b) => {
      if (b.status !== 'approved') return;
      if (!b.resolutionNo) throw invalid('resolutionNo', 'मंजुरीसाठी ठराव क्रमांक लिहा');
      if (!b.resolutionDate) throw invalid('resolutionDate', 'मंजुरीसाठी ठराव दिनांक निवडा');
    },
  },
  {
    path: 'reg-beneficiaries', perm: P.registers, table: 'reg_scheme_beneficiaries', noun: 'योजना लाभार्थी',
    fields: [
      ['schemeName', 'text', 'योजनेचे नाव', { ...REQ, max: 200 }], ['beneficiaryName', 'text', 'लाभार्थ्याचे नाव', REQ], ['aadhaar', 'aadhaar', 'आधार क्रमांक'], ['mobile', 'mobile', 'मोबाईल क्रमांक'],
      ['accountNo', 'text', 'बँक खाते क्रमांक', { max: 30 }], ['ifsc', 'ifsc', 'IFSC कोड'], ['sanctionedAmount', 'money', 'मंजूर रक्कम', { default: 0 }], ['disbursedAmount', 'money', 'वितरित रक्कम', { default: 0 }],
      ['status', 'BENEFIT_STATUS', 'लाभाची स्थिती', REQ], ['photoFile', 'file', 'फोटो'],
    ],
    search: ['scheme_name', 'beneficiary_name'], sort: ['schemeName', 'beneficiaryName'], filterBy: 'status', option: (r) => ({ id: r.id, label: r.beneficiary_name }),
    check: async (_gpId, b) => { if (b.disbursedAmount > b.sanctionedAmount) throw invalid('disbursedAmount', 'वितरित रक्कम मंजूर रकमेपेक्षा जास्त नको'); },
  },
  {
    path: 'reg-grants', perm: P.registers, table: 'reg_scheme_grants', noun: 'योजना निधी',
    fields: [
      ['authority', 'GRANT_FROM', 'निधी देणारे कार्यालय', REQ], ['schemeName', 'text', 'योजनेचे नाव', { ...REQ, max: 200 }], ['workName', 'text', 'कामाचे नाव', { ...REQ, max: 255 }],
      ['approvalNo', 'text', 'मंजुरी क्रमांक', { ...REQ, max: 100 }], ['approvalDate', 'date', 'मंजुरी दिनांक', REQ], ['sanctionedAmount', 'money', 'मंजूर रक्कम', { ...REQ, min: 1 }],
      ['receivedAmount', 'money', 'प्राप्त रक्कम', { default: 0 }], ['spentAmount', 'money', 'खर्च रक्कम', { default: 0 }], ['status', 'GRANT_STATUS', 'निधीची स्थिती', REQ],
    ],
    extra: (r) => ({ balance: (paise(r.received_amount) - paise(r.spent_amount)) / 100 }),
    search: ['scheme_name', 'work_name', 'approval_no'], sort: ['schemeName', 'approvalDate'], filterBy: 'authority', option: (r) => ({ id: r.id, label: r.scheme_name }),
    check: async (_gpId, b) => {
      if (b.receivedAmount > b.sanctionedAmount) throw invalid('receivedAmount', 'प्राप्त रक्कम मंजूर रकमेपेक्षा जास्त नको');
      if (b.spentAmount > b.receivedAmount) throw invalid('spentAmount', 'खर्च प्राप्त रकमेपेक्षा जास्त नको');
    },
    summary: async (gpId) => {
      const r = await live('reg_scheme_grants', gpId).where('is_active', 1).sum({ s: 'sanctioned_amount', g: 'received_amount', x: 'spent_amount' }).first();
      return [['मंजूर रक्कम', num(r.s) || 0, 'rs'], ['प्राप्त रक्कम', num(r.g) || 0, 'rs'], ['खर्च रक्कम', num(r.x) || 0, 'rs'], ['शिल्लक', (paise(r.g) - paise(r.x)) / 100, 'rs']];
    },
  },
  letters('reg-inward', 'reg_inward', 'आवक नोंद', 'कोणाकडून आले'),
  letters('reg-outward', 'reg_outward', 'जावक नोंद', 'कोणास पाठवले'),
  /* ---- मासिक प्रगती अहवाल (reports in progress.js) ---- */
  {
    path: 'pr-dvdf-demands', perm: P.progress, table: 'pr_dvdf_demands', noun: 'अंशदान मागणी',
    fields: [
      ['financialYearId', 'ref', 'आर्थिक वर्ष', { ...REQ, to: 'year' }], ['orderNo', 'text', 'मागणी पत्र / आदेश क्रमांक', { max: 60 }], ['orderDate', 'date', 'मागणी पत्र दिनांक'],
      ['arrears', 'money', 'मागील थकबाकी', { default: 0 }], ['currentAmount', 'money', 'चालू वर्षाची मागणी', REQ], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['order_no'], sort: ['currentAmount'], filterBy: 'financialYearId', unique: [['financialYearId'], 'financialYearId', 'या वर्षाची मागणी आधीच नोंदवलेली आहे'],
    option: (r) => ({ id: r.id, label: r.r_financial_year_id_label }),
  },
  {
    path: 'pr-inspections', perm: P.progress, table: 'pr_inspections', noun: 'दफ्तर तपासणी',
    fields: [
      ['inspectionDate', 'date', 'तपासणी दिनांक', REQ], ['officerPost', 'INSPECTORS', 'तपासणी अधिकाऱ्यांचे पद', REQ], ['officerName', 'text', 'तपासणी अधिकाऱ्यांचे नाव', REQ],
      ['points', 'int', 'काढलेले मुद्दे', { default: 0 }], ['complied', 'int', 'पूर्तता केलेले मुद्दे', { default: 0 }], ['compliedDate', 'date', 'पूर्तता दिनांक'],
      ['reportFile', 'file', 'तपासणी अहवाल'], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['officer_name'], sort: ['inspectionDate'], filterBy: 'officerPost', option: (r) => ({ id: r.id, label: r.officer_name }),
    check: async (_gpId, b) => {
      notFuture(b, 'inspectionDate', 'तपासणी दिनांक');
      if (b.complied > b.points) throw invalid('complied', 'काढलेल्या मुद्द्यांपेक्षा जास्त नको');
      if (!b.complied) b.compliedDate = null;
      else if (!b.compliedDate) throw invalid('compliedDate', 'पूर्तता दिनांक निवडा');
      if (b.compliedDate && b.compliedDate < b.inspectionDate) throw invalid('compliedDate', 'तपासणीनंतरची तारीख हवी');
      notFuture(b, 'compliedDate', 'पूर्तता दिनांक');
    },
  },
  {
    path: 'pr-tcl-samples', perm: P.progress, table: 'pr_tcl_samples', noun: 'टी.सी.एल. नमुना',
    fields: [
      ['sampleDate', 'date', 'नमुना दिनांक', REQ], ['sampleNo', 'text', 'नमुना क्रमांक', { max: 40 }], ['place', 'text', 'नमुना कोठून घेतला', { ...REQ, max: 200 }],
      ['labName', 'text', 'प्रयोगशाळा', { max: 150 }], ['sentDate', 'date', 'प्रयोगशाळेस पाठवल्याचा दिनांक'], ['result', 'TCL_RESULT', 'तपासणी निष्कर्ष', REQ], ['reportDate', 'date', 'अहवाल दिनांक'],
      ['chlorinePct', 'money', 'क्लोरीनचे प्रमाण (%)'], ['actionTaken', 'text', 'केलेली कार्यवाही', { max: 255 }], ['reportFile', 'file', 'प्रयोगशाळा अहवाल'], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['place', 'sample_no', 'lab_name'], sort: ['sampleDate'], filterBy: 'result', option: (r) => ({ id: r.id, label: r.place }),
    check: async (_gpId, b) => {
      sampleDates(b);
      if (b.chlorinePct !== null && b.chlorinePct > 100) throw invalid('chlorinePct', '१०० पेक्षा जास्त नको');
    },
  },
  {
    path: 'pr-water-samples', perm: P.progress, table: 'pr_water_samples', noun: 'पाणी नमुना',
    fields: [
      ['sampleDate', 'date', 'नमुना दिनांक', REQ], ['sampleNo', 'text', 'नमुना क्रमांक', { max: 40 }], ['sourceType', 'WATER_SOURCES', 'स्रोताचा प्रकार', REQ], ['sourceName', 'text', 'पाण्याचा स्रोत / ठिकाण', { ...REQ, max: 200 }],
      ['labName', 'text', 'प्रयोगशाळा', { max: 150 }], ['sentDate', 'date', 'प्रयोगशाळेस पाठवल्याचा दिनांक'], ['result', 'WATER_RESULT', 'तपासणी निष्कर्ष', REQ], ['reportDate', 'date', 'अहवाल दिनांक'],
      ['actionTaken', 'text', 'दूषित असल्यास केलेली कार्यवाही', { max: 255 }], ['actionDate', 'date', 'कार्यवाही दिनांक'], ['reportFile', 'file', 'प्रयोगशाळा अहवाल'], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['source_name', 'sample_no', 'lab_name'], sort: ['sampleDate'], filterBy: 'result', option: (r) => ({ id: r.id, label: r.source_name }),
    check: async (_gpId, b) => {
      sampleDates(b);
      if (b.actionDate && !b.actionTaken) throw invalid('actionTaken', 'केलेली कार्यवाही लिहा');
      if (b.actionTaken && !b.actionDate) throw invalid('actionDate', 'कार्यवाही दिनांक निवडा');
      if (b.actionDate && b.actionDate < b.sampleDate) throw invalid('actionDate', 'नमुना घेतल्यानंतरची तारीख हवी');
      notFuture(b, 'actionDate', 'कार्यवाही दिनांक');
    },
  },
  {
    path: 'pr-tcl-stock', perm: P.progress, table: 'pr_tcl_stock', noun: 'टी.सी.एल. पावडर नोंद',
    fields: [
      ['entryDate', 'date', 'दिनांक', REQ], ['kind', 'TCL_KINDS', 'नोंदीचा प्रकार', REQ], ['quantity', 'money', 'परिमाण (किलो)', { default: 0 }], ['amount', 'money', 'रक्कम', { default: 0 }],
      ['supplier', 'text', 'पुरवठादार'], ['billNo', 'text', 'बिल / प्रमाणक क्रमांक', { max: 60 }], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['supplier', 'bill_no'], sort: ['entryDate', 'quantity', 'amount'], filterBy: 'kind', option: (r) => ({ id: r.id, label: day(r.entry_date) }),
    check: async (gpId, b, exclude) => {
      notFuture(b, 'entryDate', 'दिनांक');
      if (b.kind === 'provision') b.quantity = 0;
      else if (!b.quantity) throw invalid('quantity', 'परिमाण (किलो) आवश्यक');
      if (['provision', 'purchase'].includes(b.kind) && !b.amount) throw invalid('amount', 'रक्कम आवश्यक');
      if (['opening', 'used'].includes(b.kind)) b.amount = 0;
      const rows = await others('pr_tcl_stock', gpId, exclude);
      if (!staysPositive(rows, (r) => tclSign(r.kind, r.quantity), { date: b.entryDate, sign: tclSign(b.kind, b.quantity) })) throw invalid('quantity', 'या दिनांकास इतका साठा शिल्लक नाही');
    },
    beforeDelete: tclWithout,
    beforeStatus: async (gpId, row, on) => {
      if (!on) return tclWithout(gpId, row);
      const entry = { date: day(row.entry_date), sign: tclSign(row.kind, row.quantity) };
      if (!staysPositive(await others('pr_tcl_stock', gpId, row.id), (r) => tclSign(r.kind, r.quantity), entry)) throw ApiError.conflict('या दिनांकास इतका साठा शिल्लक नाही');
    },
  },
  {
    path: 'pr-fc15-entries', perm: P.progress, table: 'pr_fc15_entries', noun: 'वित्त आयोग नोंद',
    fields: [
      ['entryDate', 'date', 'दिनांक', REQ], ['kind', 'FC15_KINDS', 'नोंदीचा प्रकार', REQ], ['part', 'FC15_PARTS', 'निधीचा प्रकार', REQ], ['amount', 'money', 'रक्कम', { ...REQ, min: 0.01 }],
      ['workId', 'ref', 'काम', { to: 'work' }], ['purpose', 'text', 'तपशील', { max: 255 }], ['refNo', 'text', 'पावती / प्रमाणक क्रमांक', { max: 60 }], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    search: ['purpose', 'ref_no'], sort: ['entryDate', 'amount'], filterBy: 'kind', option: (r) => ({ id: r.id, label: day(r.entry_date) }),
    check: async (gpId, b, exclude) => {
      notFuture(b, 'entryDate', 'दिनांक');
      if (b.kind !== 'spent') b.workId = null;
      else if (!b.workId && !b.purpose) throw invalid('purpose', 'काम निवडा किंवा खर्चाचा तपशील लिहा');
      const rows = await others('pr_fc15_entries', gpId, exclude);
      const fine = (part, entry) => staysPositive(rows.filter((r) => r.part === part), (r) => fcSign(r.kind, r.amount), entry);
      if (!fine(b.part, { date: b.entryDate, sign: fcSign(b.kind, b.amount) })) throw invalid('amount', `या दिनांकास ${C.labelOf(L.FC15_PARTS, b.part)} इतका शिल्लक नाही`);
      // an edit can also move money out of the other part
      const other = L.FC15_PARTS.find((x) => x.value !== b.part);
      if (exclude && !fine(other.value)) throw invalid('part', `${other.label} मधून खर्च झालेला आहे`);
    },
    beforeDelete: fcWithout,
    beforeStatus: async (gpId, row, on) => {
      if (!on) return fcWithout(gpId, row);
      const rows = (await others('pr_fc15_entries', gpId, row.id)).filter((r) => r.part === row.part);
      if (!staysPositive(rows, (r) => fcSign(r.kind, r.amount), { date: day(row.entry_date), sign: fcSign(row.kind, row.amount) })) throw ApiError.conflict('या दिनांकास इतका निधी शिल्लक नाही');
    },
  },
  /* ---- पाणी मीटर ---- */
  {
    path: 'meter-rates', perm: P.waterMeter, table: 'meter_rates', noun: 'मीटर पाणी दर',
    fields: [
      ['periodId', 'ref', 'कालावधी', { ...REQ, to: 'period' }], ['waterType', 'METER_USE', 'पाणीपट्टी प्रकार', REQ], ['nalSize', 'NAL_SIZES', 'नळ जोडणी व्यास', REQ],
      ['minRate', 'money', 'किमान दर / युनिट', { default: 0 }], ['maxRate', 'money', 'कमाल दर / युनिट', { default: 0 }], ['rate', 'money', 'ठरवलेला दर / युनिट', { ...REQ, min: 0.01 }],
      ['resolutionNo', 'text', 'ठराव क्रमांक', { max: 60 }], ['resolutionDate', 'date', 'ठराव दिनांक'],
    ],
    search: ['resolution_no'], sort: ['rate'], filterBy: 'waterType', unique: [['periodId', 'waterType', 'nalSize'], 'waterType', 'या कालावधीसाठी हा दर आधीच नोंदवलेला आहे'],
    option: (r) => ({ id: r.id, label: REFS.meterRate.text((c) => r[c]) }), refs: [['meters', 'rate_id']],
    check: async (_gpId, b) => {
      if (b.maxRate && b.minRate > b.maxRate) throw invalid('maxRate', 'कमाल दर किमान दरापेक्षा जास्त हवा');
      if (b.rate < b.minRate || (b.maxRate && b.rate > b.maxRate)) throw invalid('rate', 'ठरवलेला दर किमान व कमाल दराच्या दरम्यान हवा');
    },
  },
  {
    path: 'meters', perm: P.waterMeter, table: 'meters', noun: 'मीटर धारक',
    fields: [
      ['connectionNo', 'text', 'नळ क्रमांक', { ...REQ, max: 30 }], ['meterNo', 'text', 'मीटर क्रमांक', { ...REQ, max: 40 }], ['connectionDate', 'date', 'नळ नोंदणी दिनांक', REQ], ['propertyId', 'ref', 'मालमत्ता', { ...REQ, to: 'property' }],
      ['holderId', 'ref', 'नळ धारकाचे नाव', { ...REQ, to: 'person' }], ['rateId', 'ref', 'पाणीपट्टी दर', { ...REQ, to: 'meterRate' }], ['openingReading', 'money', 'सुरुवातीची रिडींग', { default: 0 }], ['openingDue', 'money', 'मागील थकबाकी', { default: 0 }],
    ],
    search: ['connection_no', 'meter_no', 'r_holder_id.name', 'r_property_id.property_no'], sort: ['connectionDate'], unique: [['meterNo'], 'meterNo', 'हा मीटर क्रमांक आधीच नोंदवलेला आहे'],
    option: (r) => ({ id: r.id, label: `${r.connection_no} · मीटर ${r.meter_no} · ${r.r_holder_id_name}`, openingReading: num(r.opening_reading) }),
    refs: [['meter_bills', 'meter_id'], ['meter_receipts', 'meter_id']],
    check: async (gpId, b, exclude) => {
      notFuture(b, 'connectionDate', 'नळ नोंदणी दिनांक');
      const dup = live('meters', gpId).where('connection_no', b.connectionNo);
      if (exclude) dup.whereNot('id', exclude);
      if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'connectionNo', message: 'हा नळ क्रमांक आधीच नोंदवलेला आहे' }]);
      if (!exclude || !(await live('meter_bills', gpId).where('meter_id', exclude).first('id'))) return;
      const old = await db('meters').where('id', exclude).first('opening_reading');
      if (num(old.opening_reading) !== b.openingReading) throw invalid('openingReading', 'बिल काढल्यानंतर सुरुवातीची रिडींग बदलता येणार नाही');
    },
  },
  {
    path: 'meter-bills', perm: P.waterMeter, table: 'meter_bills', noun: 'मीटर बिल',
    computed: ['financialYearId', 'previousDate', 'previousReading', 'units', 'rate', 'waterCharge', 'total'],
    fields: [
      ['meterId', 'ref', 'मीटर धारक', { ...REQ, to: 'meter' }], ['readingDate', 'date', 'चालू रिडींग तारीख', REQ], ['currentReading', 'money', 'चालू रिडींग', REQ],
      ['penalty', 'money', 'दंड / नोटीस फी', { default: 0 }], ['discount', 'money', 'सूट', { default: 0 }], ['photoFile', 'file', 'मीटरचा फोटो'],
    ],
    extraSelect: ['fy.label as fy_label'],
    extra: (r) => ({ financialYear: r.fy_label, previousDate: day(r.previous_date), ...Object.fromEntries(['previous_reading', 'units', 'rate', 'water_charge', 'total'].map((c) => [c.replace(/_(\w)/g, (_, x) => x.toUpperCase()), num(r[c])])) }),
    search: ['r_meter_id.connection_no', 'r_meter_id.meter_no', 'r_meter_id_o.name'], sort: ['readingDate', 'total'], filterBy: 'meterId', option: (r) => ({ id: r.id, label: `${r.r_meter_id_connection_no} · ${day(r.reading_date)}` }),
    check: async (gpId, b, exclude) => {
      notFuture(b, 'readingDate', 'चालू रिडींग तारीख');
      const m = await live('meters', gpId).where('id', b.meterId).first();
      const prev = await lastBill(gpId, b.meterId, exclude);
      if (exclude) {
        const own = await db('meter_bills').where('id', exclude).first('meter_id');
        if (own.meter_id !== b.meterId) throw invalid('meterId', 'बिलाचा मीटर बदलता येणार नाही');
        const latest = await lastBill(gpId, b.meterId);
        if (latest.id !== exclude) throw invalid('readingDate', 'यानंतरचे बिल काढलेले आहे — फक्त शेवटचे बिल बदलता येते');
      }
      b.previousDate = day(prev ? prev.reading_date : m.connection_date);
      b.previousReading = num(prev ? prev.current_reading : m.opening_reading);
      if (b.readingDate <= b.previousDate) throw invalid('readingDate', `मागील रिडींग तारीख ${b.previousDate.split('-').reverse().join('/')} नंतरची हवी`);
      if (b.currentReading < b.previousReading) throw invalid('currentReading', `मागील रिडींग ${b.previousReading} पेक्षा कमी नको`);
      const fy = await db('financial_years').where('start_date', '<=', b.readingDate).where('end_date', '>=', b.readingDate).first('id');
      if (!fy) throw invalid('readingDate', 'या दिनांकाचे आर्थिक वर्ष नोंदवलेले नाही');
      const rate = num((await db('meter_rates').where('id', m.rate_id).first('rate')).rate);
      b.financialYearId = fy.id;
      b.units = Math.round((b.currentReading - b.previousReading) * 100) / 100;
      b.rate = rate;
      b.waterCharge = Math.round(b.units * rate * 100) / 100;
      const total = paise(b.waterCharge) + paise(b.penalty) - paise(b.discount);
      if (total < 0) throw invalid('discount', 'सूट बिलापेक्षा जास्त नको');
      b.total = total / 100;
      if (exclude) {
        const old = await db('meter_bills').where('id', exclude).first('total');
        if ((await meterDueP(gpId, b.meterId)) - paise(old.total) + total < 0) throw invalid('currentReading', 'या बिलावर वसूल झालेल्या रकमेपेक्षा बिल कमी करता येणार नाही');
      }
    },
    beforeDelete: async (gpId, row) => {
      if ((await lastBill(gpId, row.meter_id)).id !== row.id) throw ApiError.conflict('यानंतरचे बिल काढलेले आहे — फक्त शेवटचे बिल हटवता येते');
      if ((await meterDueP(gpId, row.meter_id)) < paise(row.total)) throw ApiError.conflict('या बिलाची वसुली झालेली आहे — आधी पावती हटवा');
    },
  },
  {
    path: 'meter-receipts', perm: P.waterMeter, table: 'meter_receipts', noun: 'मीटर वसुली', computed: ['financialYearId'],
    fields: [
      ['meterId', 'ref', 'मीटर धारक', { ...REQ, to: 'meter' }], ['bookNo', 'text', 'पावती पुस्तक क्रमांक', { ...REQ, max: 30 }], ['receiptNo', 'text', 'पावती क्रमांक', { ...REQ, max: 30 }], ['receiptDate', 'date', 'वसूल दिनांक', REQ],
      ['amount', 'money', 'वसूल रक्कम', { ...REQ, min: 1 }], ['paymentMode', 'PAYMENT_MODES', 'पैसे भरण्याचा प्रकार', REQ], ['remarks', 'text', 'शेरा', { max: 255 }],
    ],
    extraSelect: ['fy.label as fy_label'], extra: (r) => ({ financialYear: r.fy_label }),
    search: ['r_meter_id.connection_no', 'r_meter_id_o.name', 'receipt_no'], sort: ['receiptDate', 'amount'], filterBy: 'meterId', option: (r) => ({ id: r.id, label: r.receipt_no }),
    unique: [['bookNo', 'receiptNo'], 'receiptNo', 'हा पावती क्रमांक आधीच वापरला आहे'],
    check: async (gpId, b, exclude) => {
      notFuture(b, 'receiptDate', 'वसूल दिनांक');
      const due = await meterDueP(gpId, b.meterId, { skipReceipt: exclude });
      if (paise(b.amount) > due) throw invalid('amount', due > 0 ? `बाकी फक्त ₹${due / 100} आहे` : 'या मीटरची बाकी नाही');
      const fy = await db('financial_years').where('start_date', '<=', b.receiptDate).where('end_date', '>=', b.receiptDate).first('id');
      if (!fy) throw invalid('receiptDate', 'या दिनांकाचे आर्थिक वर्ष नोंदवलेले नाही');
      b.financialYearId = fy.id;
    },
  },
];

const DEFS = SPECS.map((s) => {
  const def = register(s);
  if ((s.computed || []).includes('financialYearId')) {
    const join = def.join;
    def.join = (qb) => { join(qb); qb.leftJoin('financial_years as fy', 'fy.id', 'x.financial_year_id'); };
  }
  if (s.autoNoBy) def.autoNoBy = s.autoNoBy.map((n) => [snake(n), n]);
  return def;
});

module.exports = { DEFS, SPECS, LISTS: L, FILE_NAME, live, sumOf, paise, meterDueP };
