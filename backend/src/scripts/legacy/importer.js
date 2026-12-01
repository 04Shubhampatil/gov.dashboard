/**
 * Stage 2 — import the archived old records (legacy_records) into the new module tables.
 *
 *   node src/scripts/legacy/importer.js --gp 3 [--only ward,road] [--dry]
 *
 * Reads only legacy_records (stage 1). Every row it creates is linked back: legacy_records.target_table /
 * target_id. Records already linked are skipped, so it can be re-run. Old master ids are translated through
 * the values the old rows carry (financial year labels, fund names, head names); nothing is guessed — a
 * record that can't be placed is left archive-only with a note saying why.
 */
const db = require('../../config/db');
const { insertId, likeOp } = require('../../db/dialect');

const arg = (k) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : null; };
const DRY = process.argv.includes('--dry');
const ONLY = arg('--only') ? arg('--only').split(',') : null;
const NOW = () => new Date();

const raw = (r) => (r.raw ? (typeof r.raw === 'string' ? JSON.parse(r.raw) : r.raw) : null);
const listRow = (r) => (r.list_row ? (typeof r.list_row === 'string' ? JSON.parse(r.list_row) : r.list_row) : null);
const ascii = (s) => String(s ?? '').replace(/[०-९]/g, (d) => String('०१२३४५६७८९'.indexOf(d)));
const num = (s) => { const v = Number(ascii(s).replace(/,/g, '').trim()); return Number.isFinite(v) ? v : 0; };
const str = (s, max) => { const v = String(s ?? '').trim(); return v ? (max ? v.slice(0, max) : v) : null; };
const date = (s) => { const v = ascii(s).trim().slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(v) && v !== '0000-00-00' ? v : null; };
const ts = (s) => { const v = String(s ?? ''); return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v) && !v.startsWith('0000') ? v : null; };
const active = (o) => (o && o.status !== undefined ? String(o.status) === '1' : true);
// old financial-year ids, as the old rows themselves pair them with labels
const OLD_FY = { 5: '2023-24', 6: '2024-25', 7: '2025-26', 8: '2026-27' };

class Ctx {
  constructor(gpId, trx) { this.gpId = gpId; this.trx = trx; this.log = {}; this.cache = {}; }
  count(entity, k) { this.log[entity] = this.log[entity] || { imported: 0, archiveOnly: 0, skipped: 0 }; this.log[entity][k] += 1; }
  async rows(entity) { return this.trx('legacy_records').where({ grampanchayat_id: this.gpId, entity }).orderBy('id'); }
  async link(rec, table, id, note) { await this.trx('legacy_records').where('id', rec.id).update({ target_table: table, target_id: id, note: note ?? rec.note }); this.count(rec.entity, 'imported'); }
  async keep(rec, note) { await this.trx('legacy_records').where('id', rec.id).update({ note }); this.count(rec.entity, 'archiveOnly'); }
  /** id of the new row an old record of `entity` became */
  async target(entity, legacyId) {
    const k = `${entity}#${legacyId}`;
    if (!(k in this.cache)) this.cache[k] = (await this.trx('legacy_records').where({ grampanchayat_id: this.gpId, entity, legacy_id: String(legacyId) }).first('target_id'))?.target_id ?? null;
    return this.cache[k];
  }
  async fyId(label) {
    const l = ascii(label).trim();
    const f = await this.trx('financial_years').where('label', l).first('id');
    return f?.id ?? null;
  }
  async fyFromOld(oldId, label) { return this.fyId(label || OLD_FY[oldId]); }
  async fyForDate(d) { if (!d) return null; return (await this.trx('financial_years').where('start_date', '<=', d).where('end_date', '>=', d).first('id'))?.id ?? null; }
  async fundId(nameOrOldId) {
    const byName = typeof nameOrOldId === 'string' && /\D/.test(nameOrOldId);
    if (byName) return (await this.trx('m_fund_names').where('name', String(nameOrOldId).trim()).first('id'))?.id ?? null;
    // old fund ids 1 / 2 are ग्रामनिधी / ग्राम पाणीपुरवठा निधी (paired in the old rows)
    const name = { 1: 'ग्रामनिधी', 2: 'ग्राम पाणीपुरवठा निधी' }[Number(nameOrOldId)];
    return name ? (await this.trx('m_fund_names').where('name', name).first('id'))?.id ?? null : null;
  }
  base(extra = {}) { return { grampanchayat_id: this.gpId, created_at: NOW(), updated_at: NOW(), ...extra }; }
}

/** a shared master row by its unique name; created (never changed) when the old data names one that is missing */
async function master(ctx, table, name, extra = {}) {
  const n = String(name).trim().replace(/\s+/g, ' ');
  const hit = await ctx.trx(table).where('name_key', n).orWhere('name', n).first('id');
  if (hit) return hit.id;
  const id = await insertId(ctx.trx(table).insert({ name: n, name_key: n, is_active: 1, created_at: NOW(), updated_at: NOW(), ...extra }));
  ctx.log[`master:${table}`] = (ctx.log[`master:${table}`] || 0) + 1;
  return id;
}

const H = {};

H.period = async (ctx) => {
  const CAUSE = { 1: 'namuna8', 2: 'karyakarini', 3: 'gramvikas', 4: 'kirkol', 5: 'panipatti', 6: 'daridrya' };
  for (const r of await ctx.rows('period')) {
    if (r.target_id) continue;
    const o = raw(r);
    let cause = CAUSE[Number(o.duration_row_id)];
    let note = null;
    if (!cause) {
      // older rows predate the cause dropdown and only carry free text
      if (/karyakarini|कार्यकारिणी/i.test(o.duration_cause)) cause = 'karyakarini';
      else if (/^FY\b/i.test(o.duration_cause)) { cause = 'namuna8'; note = `old cause text "${o.duration_cause}" (no cause code) imported as नमुना ८ कालावधी`; }
    }
    if (!cause || !date(o.duration_from) || !date(o.duration_to)) { await ctx.keep(r, 'no usable cause / dates'); continue; }
    const id = await insertId(ctx.trx('gp_periods').insert(ctx.base({
      cause, cause_text: str(o.duration_cause, 150), from_date: date(o.duration_from), to_date: date(o.duration_to), duration_text: str(o.total_duration, 60),
      is_active: active(o) ? 1 : 0, created_at: ts(o.created_at) || NOW(),
    })));
    await ctx.link(r, 'gp_periods', id, note);
  }
};

H.water_rate = async (ctx) => {
  const TYPE = { 1: 'general', 2: 'none', 3: 'special_domestic', 4: 'special_commercial' };
  const NAL = { 1: 'half', 2: 'one', 3: 'three_quarter' }; // as the old list displays the codes (१/२, १, ३/४)
  for (const r of await ctx.rows('water_rate')) {
    if (r.target_id) continue;
    const o = raw(r);
    const periodId = await ctx.target('period', o.duration_row_id);
    if (!NAL[Number(o.nal_size)]) { await ctx.keep(r, `old नळ size code ${o.nal_size} has no label on the old site either; not imported`); continue; }
    if (!periodId) { await ctx.keep(r, `period ${o.duration_row_id} not imported`); continue; }
    const id = await insertId(ctx.trx('gp_water_rates').insert(ctx.base({
      period_id: periodId, water_type: TYPE[Number(o.water_taxtype)], nal_size: NAL[Number(o.nal_size)], min_rate: num(o.min_rate), rate: num(o.final_rate),
      resolution_no: str(o.tharav_no, 60), resolution_date: date(o.tharav_date), is_active: active(o) ? 1 : 0,
    })));
    await ctx.link(r, 'gp_water_rates', id, Number(o.max_rate) ? `old max rate ${o.max_rate} kept in the archive` : null);
  }
};

H.ward = async (ctx) => {
  for (const r of await ctx.rows('ward')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('gp_wards').insert(ctx.base({ ward_no: String(o.ward_id), name: str(o.ward_name, 120), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'gp_wards', id);
  }
};

H.road = async (ctx) => {
  for (const r of await ctx.rows('road')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('gp_roads').insert(ctx.base({ name: str(o.road_name, 150), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'gp_roads', id, o.road_id && o.road_id !== '0' ? `old road no. ${o.road_id}` : null);
  }
};

H.item = async (ctx) => {
  for (const r of await ctx.rows('item')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('gp_items').insert(ctx.base({ name: str(o.vastu_name, 150), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'gp_items', id);
  }
};

H.supplier = async (ctx) => {
  for (const r of await ctx.rows('supplier')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('gp_suppliers').insert(ctx.base({ name: str(o.purvathadarache_nav, 150), address: str(o.address, 255), phone: str(o.telephone, 15), mobile: str(o.mobile_no, 10), email: str(o.email_id, 150), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'gp_suppliers', id);
  }
};

H.bank = async (ctx) => {
  for (const r of await ctx.rows('bank')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('gp_banks').insert(ctx.base({
      bank_name: str(o.bank_name, 150), branch: str(o.branch, 150), account_no: str(o.account_no, 30) || '-', ifsc: str(o.ifsc, 11),
      account_type: 'saving', fund_id: await ctx.fundId(o.yojana_id), is_active: active(o) ? 1 : 0,
    })));
    await ctx.link(r, 'gp_banks', id, 'old system has no account type: set to "saving"; address, date and balance kept in the archive');
  }
};

H.cheque_book = async (ctx) => {
  for (const r of await ctx.rows('cheque_book')) {
    if (r.target_id) continue;
    const o = raw(r);
    const bankId = await ctx.target('bank', o.bank_account_id);
    if (!bankId) { await ctx.keep(r, `bank account ${o.bank_account_id} not imported`); continue; }
    const id = await insertId(ctx.trx('gp_cheque_books').insert(ctx.base({
      fund_id: await ctx.fundId(o.fund_id), bank_id: bankId, book_no: str(o.cheque_book_no, 30), first_no: num(o.first_cheque_no), count: num(o.check_no), last_no: num(o.last_cheque_no),
      issued_date: date(o.date), is_active: active(o) ? 1 : 0,
    })));
    await ctx.link(r, 'gp_cheque_books', id);
  }
};

H.person = async (ctx) => {
  const G = { पुरुष: 'male', स्त्री: 'female', इतर: 'other' };
  for (const r of await ctx.rows('person')) {
    if (r.target_id) continue;
    const o = listRow(r);
    const mobile = ascii(o['मोबाईल क्रमांक']).replace(/\D/g, '');
    const aadhaar = ascii(o['आधार क्रमांक']).replace(/\D/g, '');
    const id = await insertId(ctx.trx('gp_persons').insert(ctx.base({
      name: str(o['व्यक्तीचे नाव'], 150), alias: str(o['टोपण नाव'], 150), mobile: mobile.length === 10 ? mobile : null, aadhaar: aadhaar.length === 12 ? aadhaar : null,
      email: str(o['ईमेल'], 150), gender: G[o['लिंग']] || null, spouse_name: str(o['वारसाचे नाव'], 150), relation: str(o['संबंध'], 60), is_active: 1,
    })));
    await ctx.link(r, 'gp_persons', id, 'from the old list row (the old site has no record view for persons)');
  }
};

H.rr_rate = async (ctx) => {
  const LAND = { 'जमिनीचे वार्षिक मूल्य दर': 'land', 'इमारतीचे वार्षिक मूल्य दर': 'building', 'ऑफिस वार्षिक मूल्य दर': 'office', 'दुकान वार्षिक मूल्य दर': 'shop', 'औद्योगिक वार्षिक मूल्य दर': 'industrial' };
  for (const r of await ctx.rows('rr_rate')) {
    if (r.target_id) continue;
    const o = raw(r);
    const land = LAND[String(o.nondani_type).trim()];
    const fy = await ctx.fyFromOld(o.financial_year_id, o.financial_year);
    if (!land || !fy) { await ctx.keep(r, `unknown land type "${o.nondani_type}" or year`); continue; }
    const part = await master(ctx, 'm_readyreckoner_part_types', o.readyrecknerPartName, { sort_order: 100 + Number(o.redi_dept_subdept || 0) });
    const id = await insertId(ctx.trx('gp_rr_rates').insert(ctx.base({ financial_year_id: fy, part_type_id: part, land_type: land, annual_rate: num(o.annual_value_rate), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'gp_rr_rates', id);
  }
};

H.opening_balance = async (ctx) => {
  const KIND = { 1: 'cash', 2: 'bank', 3: 'post', 4: 'deposit' };
  for (const r of await ctx.rows('opening_balance')) {
    if (r.target_id) continue;
    const o = raw(r);
    const kind = KIND[Number(o.account_handling_type)];
    const fy = await ctx.fyFromOld(o.financial_year_id, o.financial_year);
    const bankId = o.bank_name && o.bank_name !== '0' ? await ctx.target('bank', o.bank_name) : null;
    if (!kind || !fy) { await ctx.keep(r, 'unknown kind or year'); continue; }
    const id = await insertId(ctx.trx('n7_opening_balances').insert(ctx.base({
      financial_year_id: fy, fund_id: await ctx.fundId(o.fund_name), kind, amount: num(o.balance_amount), bank_id: kind === 'bank' ? bankId : null,
      scheme_name: str(o.skim_name, 150), post_name: str(o.post_name, 150), post_branch: str(o.post_branch, 150), account_no: o.account_no && o.account_no !== '0' ? str(o.account_no, 30) : null, ifsc: str(o.IFSC_code, 11), is_active: active(o) ? 1 : 0,
    })));
    await ctx.link(r, 'n7_opening_balances', id);
  }
};

/** old उप लेखाशीर्ष ids → names, from every old row that pairs them */
async function oldHeads(ctx) {
  if (ctx.cache.heads) return ctx.cache.heads;
  const m = new Map();
  const put = (id, v) => { if (!id || id === '0') return; m.set(String(id), { ...(m.get(String(id)) || {}), ...Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && x !== '')) }); };
  for (const r of await ctx.rows('budget_line')) {
    const o = raw(r);
    put(o.up_lekhashirsh_id, { name: o.up_lekhashirsh_name, headNo: o.account_head_no, mukhyaName: o.mukhya_lekhashirsh_name, fund: o.fund_name, type: String(o.jma_kharch) === '2' ? 'kharch' : 'jama' });
  }
  for (const r of await ctx.rows('collection_account')) { const o = raw(r); put(o.khate_id, { name: o.khateName, type: 'jama' }); }
  ctx.cache.heads = m;
  return m;
}
async function headId(ctx, oldId, fallbackName, type) {
  const h = (await oldHeads(ctx)).get(String(oldId)) || {};
  const name = h.name || fallbackName;
  if (!name) return null;
  const mukhya = h.mukhyaName ? (await ctx.trx('m_mukhya_lekhashirsh').where('name', String(h.mukhyaName).trim()).first('id'))?.id : null;
  return master(ctx, 'm_up_lekhashirsh', name, { transaction_type: h.type || type || 'jama', fund_id: h.fund ? await ctx.fundId(h.fund) : null, mukhya_id: mukhya, account_head_no: h.headNo || null, sort_order: 1000 + Number(oldId || 0) });
}

H.collection_account = async (ctx) => {
  for (const r of await ctx.rows('collection_account')) {
    if (r.target_id) continue;
    const o = raw(r);
    const tax = (await ctx.trx('m_tax_types').where('name', String(o.karName).trim()).first('id'))?.id;
    const acc = await headId(ctx, o.khate_id, o.khateName, 'jama');
    if (!tax || !acc) { await ctx.keep(r, `tax type "${o.karName}" not found`); continue; }
    const id = await insertId(ctx.trx('n7_collection_accounts').insert(ctx.base({ tax_type_id: tax, account_id: acc, is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n7_collection_accounts', id);
  }
};

/** labelled display rows of an old list, aligned to its records by ascending old id (the old list's order) */
function displayRows(listUrl) {
  const { combine } = require('./combine');
  const L = combine().find((l) => l.listUrl === listUrl);
  if (!L) return new Map();
  const ids = [...L.records.keys()].sort((a, b) => Number(a) - Number(b));
  return new Map(ids.map((id, i) => [id, L.labelled[i]]));
}

H.budget_line = async (ctx) => {
  const show = displayRows('namuna1/getmahitiData');
  const STATUS = { 0: 'draft', 1: 'approved', 2: 'rejected' };
  for (const r of await ctx.rows('budget_line')) {
    if (r.target_id) continue;
    const o = raw(r);
    const d = show.get(String(o.id)) || {};
    const kind = String(o.jma_kharch) === '2' ? 'kharch' : 'jama';
    const mukhyaName = str(d['मुख्यलेखा शीर्षक नाव']) || str(o.mukhya_lekhashirsh_name);
    // three old lines have no मुख्य लेखाशीर्ष (blank on the old report too): imported without one
    const mukhyaId = mukhyaName ? await master(ctx, 'm_mukhya_lekhashirsh', mukhyaName, { transaction_type: kind, sort_order: 500 }) : null;
    const upName = str(d['उप मुख्यलेखा शीर्षक नाव']) || str(o.up_lekhashirsh_name);
    const upId = upName ? await headId(ctx, o.up_lekhashirsh_id, upName, kind) : null;
    const fy = await ctx.fyFromOld(o.financial_year_id, ascii(d['आर्थिक वर्ष']));
    const fund = await ctx.fundId(d['फंडाचे नाव'] || o.fund_row_id);
    // the four amounts exactly as the old screens showed them
    const a = (k) => num(d[k]);
    const notes = [];
    if (!mukhyaId) notes.push('no मुख्य लेखाशीर्ष on the old site');
    if (kind === 'kharch' && mukhyaId) {
      const mk = await ctx.trx('m_mukhya_lekhashirsh').where('id', mukhyaId).first('transaction_type');
      if (mk?.transaction_type === 'jama') notes.push('old line is खर्च under a जमा मुख्य लेखाशीर्ष, kept as it was');
    }
    const id = await insertId(ctx.trx('n1_budget_lines').insert(ctx.base({
      financial_year_id: fy, fund_id: fund, kind, mukhya_id: mukhyaId, up_id: upId,
      sub_account: str(o.potkhate_nav, 150) || str(d['नवीन खाते'], 150), account_head_no: str(o.account_head_no, 50),
      prev2_actual: a('गतपुर्व वर्षात मिळालेली प्रत्यक्ष रक्कम'), prev_actual: a('मागील वर्षी मिळालेली प्रत्यक्ष रक्कम'),
      panchayat_estimate: a('चालु वर्षासाठी पंचायतीची अंदाजित रक्कम'), approved_estimate: a('चालु वर्षासाठी मंजूरकेलेली अंदाजित रक्कम'),
      opening_balance: num(o.sum_of_opening_year_amt), bdo_remark: str(o.gat_vikas_shera, 255), status: STATUS[Number(o.application_status)] || 'draft',
      meeting_date: date(o.grampanchayt_monthly_meeting_tharav_date), meeting_resolution_no: str(o.grampanchayt_monthly_meeting_tharav_no, 60), meeting_remark: str(o.comment, 255),
      sabha_date: date(o.grampanchayt_meeting_tharav_date), sabha_resolution_no: str(o.grampanchayt_meeting_tharav_no, 60), sabha_remark: str(o.comment_2, 255),
      is_active: active(o) ? 1 : 0, created_at: ts(o.created_at) || NOW(),
    })));
    await ctx.link(r, 'n1_budget_lines', id, notes.join('; ') || null);
  }
};

/** an imported bank account from a masked old label like "Kotak Mahindra Bank(****३३३३)" or "(****५०४४)" */
async function bankFromLabel(ctx, label, fundId) {
  const s = ascii(label);
  const tail = (s.match(/\*{4}(\d+)\)/) || [])[1];
  const name = s.replace(/\(\*{4}\d*\)/, '').trim();
  if (!tail) return null;
  const q = ctx.trx('gp_banks').where('grampanchayat_id', ctx.gpId).where('account_no', likeOp(db), `%${tail}`);
  let rows = await q.select('id', 'bank_name', 'fund_id');
  if (name) { const byName = rows.filter((b) => b.bank_name.trim().toLowerCase() === name.toLowerCase()); if (byName.length) rows = byName; }
  if (rows.length > 1 && fundId) { const byFund = rows.filter((b) => b.fund_id === fundId); if (byFund.length) rows = byFund; }
  return rows.length === 1 ? rows[0].id : rows[0]?.id ?? null;
}

H.receipt_book_issue = async (ctx) => {
  for (const r of await ctx.rows('receipt_book_issue')) {
    if (r.target_id) continue;
    const o = raw(r);
    const issued = date(o.created_at);
    const fy = await ctx.fyForDate(issued);
    if (!fy) { await ctx.keep(r, 'no issue date to place it in a year'); continue; }
    const id = await insertId(ctx.trx('gp_receipt_books').insert(ctx.base({
      namuna: String(o.namuna_flag) === '2' ? '10' : '7', financial_year_id: fy, book_no: String(o.book_binding_id), from_no: num(o.pavti_pasun), to_no: num(o.pavti_paryant),
      issued_date: issued, issued_to: str(o.name_of_given_person_name, 150), is_active: active(o) ? 1 : 0,
    })));
    await ctx.link(r, 'gp_receipt_books', id, `old नोंदणी क्र. ${o.pavtipustak_saman_nondani_no_view}; fund ${o.fundName || o.fund_id}`);
  }
};

H.receipt_book_purchase = async (ctx) => {
  for (const r of await ctx.rows('receipt_book_purchase')) {
    if (r.target_id || r.note) continue;
    await ctx.keep(r, 'receipt-book / stationery purchase register: no counterpart in the new system; kept in the archive');
  }
};

H.n7_receipt = async (ctx) => {
  const show = displayRows('namuna7n10/getjamaPavtiData');
  const MODE = { रोख: 'cash', चेक: 'cheque', धनादेश: 'cheque', NEFT: 'neft', RTGS: 'rtgs' };
  const books = new Map();
  for (const b of await ctx.rows('receipt_book_issue')) { const o = raw(b); if (b.target_id) books.set(`${o.rel_book_row_id}#${o.book_binding_id}`, b.target_id); }
  const taken = new Map(); // book_id#receipt_no -> old id
  for (const x of await ctx.trx('n7_receipts').where('grampanchayat_id', ctx.gpId).select('book_id', 'receipt_no', 'id')) taken.set(`${x.book_id}#${x.receipt_no}`, `new ${x.id}`);
  for (const r of await ctx.rows('n7_receipt')) {
    if (r.target_id) continue;
    const o = raw(r);
    const d = show.get(String(o.id)) || {};
    const bookId = books.get(`${o.book_no}#${o.book_binding_id}`);
    const no = num(o.pavti_no);
    const amount = num(d['जमा रक्कम'] || o.jma_rakkam);
    const when = date(o.jama_date);
    if (!bookId) { await ctx.keep(r, `no receipt book on the old site (book ${o.book_no || '-'}, binding ${o.book_binding_id || '-'})`); continue; }
    if (!when || !amount || !str(o.jma_karnaryache_name)) { await ctx.keep(r, 'blank receipt on the old site (no date, payer or amount)'); continue; }
    if (!no) { await ctx.keep(r, 'receipt has no number on the old site'); continue; }
    const k = `${bookId}#${no}`;
    if (taken.has(k)) { await ctx.keep(r, `same book ${o.book_binding_id} & receipt no. ${no} as old receipt ${taken.get(k)} (imported); the new system allows a receipt number once per book`); continue; }
    const fund = await ctx.fundId(d['फ़ंडाचे नाव'] || o.fund_id);
    const acc = await headId(ctx, o.khate_id, d['खाते नाव'] || o.khateName, 'jama');
    const mode = MODE[str(d['वसूल प्रकार']) || ''] || (String(o.vasul_prakar) === '2' ? 'cheque' : 'cash');
    const id = await insertId(ctx.trx('n7_receipts').insert(ctx.base({
      financial_year_id: (await ctx.fyFromOld(o.financial_year_id)) || (await ctx.fyForDate(when)), fund_id: fund, account_id: acc, book_id: bookId, receipt_no: no, receipt_date: when,
      jama_type: 'other', payer_name: str(o.jma_karnaryache_name, 150), amount, payment_mode: mode,
      bank_id: mode !== 'cash' && o.bank_id ? await ctx.target('bank', o.bank_id) : null, drawee_bank: mode !== 'cash' ? str(o.cheque_jma_bank_name || o.chequeBankName, 150) : null,
      cheque_no: mode !== 'cash' && o.cheque_no && o.cheque_no !== '0' ? str(o.cheque_no, 20) : null, cheque_date: mode !== 'cash' ? date(o.cheque_date) : null,
      ref1: str(o.neft_rtgs_ref1, 60), ref2: str(o.neft_rtgs_ref2, 60), created_at: ts(o.created_at) || NOW(),
    })));
    taken.set(k, String(o.id));
    await ctx.link(r, 'n7_receipts', id, String(o.jma_prakar) !== '0' && String(o.jma_prakar) !== '2' ? `old जमा प्रकार "${o.jma_prakar}"` : null);
  }
};

H.receipt_cancellation = async (ctx) => {
  for (const r of await ctx.rows('receipt_cancellation')) {
    if (r.target_id) continue;
    const o = listRow(r);
    const book = ascii(o['बुक नंबर']).trim();
    const no = num(o['पावती नंबर']);
    const rec = no ? await ctx.trx('n7_receipts as x').join('gp_receipt_books as b', 'b.id', 'x.book_id').where('x.grampanchayat_id', ctx.gpId).where('b.book_no', book).where('x.receipt_no', no).first('x.id') : null;
    if (!rec) { await ctx.keep(r, `cancels book ${book} receipt ${no || '(blank)'}, which is not among the old receipts`); continue; }
    await ctx.trx('n7_receipts').where('id', rec.id).update({ cancelled_at: NOW(), cancel_reason: str(o['कारण'], 255) });
    await ctx.link(r, 'n7_receipts', rec.id, 'applied as the cancellation of this receipt');
  }
};

H.bank_deposit = async (ctx) => {
  for (const r of await ctx.rows('bank_deposit')) {
    if (r.target_id) continue;
    const o = listRow(r);
    const fund = await ctx.fundId(o['फंडाचे नाव']);
    const bank = await bankFromLabel(ctx, o['बॅंकेचे नाव'], fund);
    const when = date(o['दिनांक']);
    if (!bank || !when) { await ctx.keep(r, `bank "${o['बॅंकेचे नाव']}" not found`); continue; }
    const id = await insertId(ctx.trx('n7_bank_entries').insert(ctx.base({
      fund_id: fund, bank_id: bank, entry_date: when, payer_name: str(o['भरणा-याचे नाव'], 150) || '-', ref_type: 'txn', ref_no: '-', direction: 'deposit', amount: num(o['जमा रक्कम']),
      remarks: str(o['शेरा'], 255), is_active: 1,
    })));
    await ctx.link(r, 'n7_bank_entries', id, 'old deposit has no reference number: ref no. "-"');
  }
};

H.cheque_received = async (ctx) => {
  const STATUS = { वटलेला: 'cleared', 'न वटलेला': 'bounced' };
  for (const r of await ctx.rows('cheque_received')) {
    if (r.target_id) continue;
    const o = listRow(r);
    const when = date(o['चेक मिळालेली दिनांक']);
    const fund = await ctx.fundId(o['फंडाचे नाव']);
    const status = STATUS[str(o['चेक स्थिती']) || ''] || 'pending';
    const id = await insertId(ctx.trx('n7_cheques').insert(ctx.base({
      kind: 'receipt', financial_year_id: await ctx.fyForDate(when), fund_id: fund, cheque_no: ascii(o['चेक क्रमांक']).trim(), cheque_date: when, received_date: when,
      drawee_bank: str(o['बँक नाव'], 150) || '-', amount: num(o['चेकची रक्कम']), deposit_bank_id: await bankFromLabel(ctx, o['चेक जमा केलेल्या बँकेचे नाव'], fund), status, is_active: 1,
    })));
    await ctx.link(r, 'n7_cheques', id, 'old record has no cheque date: received date used');
  }
};

H.bank_transfer = async (ctx) => {
  for (const r of await ctx.rows('bank_transfer')) {
    if (r.target_id || r.note?.startsWith('transfer')) continue;
    await ctx.keep(r, 'transfer names only one bank on the old site; a transfer needs both, kept in the archive');
  }
};

H.n7_deposit_receipt = async (ctx) => {
  for (const r of await ctx.rows('n7_deposit_receipt')) {
    if (r.target_id || r.note?.startsWith('deposit')) continue;
    await ctx.keep(r, 'deposit receipt list has no date on the old site; kept in the archive');
  }
};

H.property = async (ctx) => {
  const FLOOR = { 'तळ घर': 'basement', 'तळ मजला': 'ground', 'पहिला मजला': 'f1', 'दुसरा मजला': 'f2', 'तिसरा मजला': 'f3', 'चौथा मजला': 'f4', 'पाचवा मजला': 'f5', 'गच्ची': 'terrace', 'खुली जागा': 'open' };
  const USAGE_SYNONYM = { रहिवाशी: 'निवासी' };
  const period8 = await ctx.trx('gp_periods').where({ grampanchayat_id: ctx.gpId, cause: 'namuna8' }).orderBy('from_date').first('id');
  const person = async (name) => (name ? (await ctx.trx('gp_persons').where({ grampanchayat_id: ctx.gpId, name: String(name).trim() }).first('id'))?.id : null);
  const amount = (s) => num(String(s ?? '').replace(/\(.*$/, ''));
  for (const r of await ctx.rows('property')) {
    if (r.target_id) continue;
    const o = raw(r);
    const v = o._view || { fields: {}, floors: [] };
    const ward = await ctx.target('ward', o.ward_id);
    const road = await ctx.target('road', o.road_id);
    const owner = await person(o.malmatta_dharak_name);
    const occupant = (await person(o.bhogwat_dharak_name)) || owner;
    const period = (o.duration && (await ctx.target('period', o.duration))) || period8?.id;
    if (!ward || !road || !owner || !period) { await ctx.keep(r, `missing ward/road/owner/period (ward ${o.ward_id}, road ${o.road_id}, owner "${o.malmatta_dharak_name}")`); continue; }
    const milkat = (await ctx.trx('m_milkat_types').where('name', String(o.milkatPrakar || '').trim()).first('id'))?.id || null;
    const usageName = USAGE_SYNONYM[String(o.malmattavapr || '').trim()] || String(o.malmattavapr || '').trim();
    const usage = usageName ? (await ctx.trx('m_malmatta_wapar').where('name', usageName).first('id'))?.id || null : null;
    const fl = v.floors.map((f) => {
      const [typeName, ...rest] = String(f['मिळकत प्रकार'] || '').split(',');
      const label = rest.join(',').replace(/^,+/, '');
      const floorKey = Object.keys(FLOOR).find((k) => label.startsWith(k));
      const dims = ascii(label).match(/लांबी\s*([\d.]+)\s*x\s*रुंदी\s*([\d.]+)/);
      const year = ascii(f['इमारतीचे वर्ष']).match(/(\d{4})\s*\(वय\s*(\d+)\)/);
      const sqft = ascii(f['क्षेत्रफळ चौ.मी.']).match(/\(([\d,.]+)\s*चौ/);
      return {
        typeName: typeName.trim(), floor: floorKey ? FLOOR[floorKey] : label.split('(')[0].trim().slice(0, 20), length: dims ? Number(dims[1]) : 0, width: dims ? Number(dims[2]) : 0,
        area_sqft: sqft ? num(sqft[1]) : 0, construction_year: year ? Number(year[1]) : null, age: year ? Number(year[2]) : null,
        // the old sheet shows "-" where a rate doesn't apply (open land): 0
        land_rate: amount(f['रेडिरेकनर प्रमाणे जमिनीचा दर']), construction_rate: amount(f['रेडिरेकनर प्रमाणे बांधकामाचा दर']), tax_rate: amount(f['रेडिरेकनर जमीन कर दर']),
        depreciation_pct: amount(f['घसारा दर']), valuation: amount(f['मूल्यांकन दर']), tax: amount(f['जमीन इमारत कर']),
        light: amount(f['वीज कर']), health: amount(f['आरोग्य कर']), water: amount(f['पाण्यावरील कर']), total: amount(f['जमीन व इमारतीवरील एकूण कर']), formula: str(f['कर आकारणी सूत्र']),
      };
    });
    const sum = (k) => Math.round(fl.reduce((a, f) => a + (f[k] || 0), 0) * 100) / 100;
    const building = sum('tax');
    const light = sum('light'); const health = sum('health'); const water = sum('water');
    const notes = [];
    if (usageName !== String(o.malmattavapr || '').trim()) notes.push(`old use "${o.malmattavapr}" = "${usageName}"`);
    const formulas = [...new Set(fl.map((f) => f.formula).filter(Boolean))];
    if (formulas.length) notes.push(`old tax formula "${formulas.join(', ')}"`);
    const id = await insertId(ctx.trx('properties').insert(ctx.base({
      period_id: period, ward_id: ward, road_id: road, property_no: String(o.malmatta_kramank), property_key: `${ctx.gpId}:${o.malmatta_kramank}`,
      city_survey_no: str(o.city_servey_no, 50), gat_no: str(o.gat_no, 50), has_toilet: String(o.shauchalay) === '1' ? 1 : 0, owner_id: owner, occupant_id: occupant,
      milkat_type_id: milkat, other_info: str(o.milkat_info_other, 255),
      boundary_east: str(o.east_side_boundary, 150), boundary_west: str(o.west_side_boundary, 150), boundary_south: str(o.south_side_boundary, 150), boundary_north: str(o.north_side_boundary, 150),
      usage_id: usage, part_type_id: null, formula: 1,
      apply_water: String(o.panipattitax) === '1' ? 1 : 0, apply_light: String(o.divabattitax) === '1' ? 1 : 0, apply_health: String(o.aarogyatax) === '1' ? 1 : 0,
      remarks: [str(o.remark), o.boja_nond ? `बोजा: ${o.boja_nond}` : null].filter(Boolean).join('; ') || null,
      total_area_sqft: sum('area_sqft') || num(o.total_area), valuation: sum('valuation'), building_tax: building, open_land_tax: 0,
      light_tax: light, health_tax: health, water_tax: water, exemption_amount: 0, total_tax: Math.round((building + light + health + water) * 100) / 100,
      is_active: active(o) ? 1 : 0, created_at: ts(o.created_at) || NOW(),
    })));
    let i = 0;
    for (const f of fl) {
      const ft = (await ctx.trx('m_milkat_types').where('name', f.typeName).first('id'))?.id || milkat;
      await ctx.trx('property_floors').insert({
        property_id: id, sort_order: (i += 1), floor: f.floor, milkat_type_id: ft, usage_id: usage, unit: 'm', length: f.length, width: f.width, area_sqft: f.area_sqft,
        construction_year: f.construction_year, age: f.age, land_rate: f.land_rate, construction_rate: f.construction_rate, tax_rate: f.tax_rate, depreciation_pct: f.depreciation_pct,
        valuation: f.valuation, tax: f.tax,
      });
    }
    await ctx.link(r, 'properties', id, notes.join('; ') || null);
  }
};

H.tax_demand = async (ctx) => {
  // the old नमुना ९ list shows the current year's demand; it carries no year — the old site's current year was 2026-27
  const fy = await ctx.fyId('2026-27');
  for (const r of await ctx.rows('tax_demand')) {
    if (r.target_id) continue;
    const o = listRow(r);
    const prop = await ctx.trx('properties').where({ grampanchayat_id: ctx.gpId, property_no: ascii(o['मि नं.']).trim() }).first('id');
    if (!prop) { await ctx.keep(r, `property ${o['मि नं.']} not imported`); continue; }
    if (await ctx.trx('n9_demands').where({ property_id: prop.id, financial_year_id: fy }).first('id')) { await ctx.keep(r, 'a demand for this property and year already exists'); continue; }
    const id = await insertId(ctx.trx('n9_demands').insert(ctx.base({
      property_id: prop.id, financial_year_id: fy, building_current: num(o['इमारत कर']), health_current: num(o['आरोग्य कर']), light_current: num(o['दिवाबत्ती कर']), water_current: num(o['पाणीपट्टी कर']),
      open_land_current: num(o['पडसर/खुली जागा कर']), penalty_current: num(o['दंड रक्कम']), notice_fee: num(o['नोटीस फी']), discount: num(o['सूट रक्कम']), total: num(o['एकूण कर']),
    })));
    await ctx.link(r, 'n9_demands', id, 'old list carries no year: placed in 2026-27, the old site\'s current year');
  }
};

H.n11_type = async (ctx) => {
  for (const r of await ctx.rows('n11_type')) {
    if (r.target_id) continue;
    const o = listRow(r);
    const id = await insertId(ctx.trx('n11_types').insert(ctx.base({ type_no: ascii(o['कर नंबर']).trim(), name: str(o['कराचे नाव'], 150), is_active: 1 })));
    await ctx.link(r, 'n11_types', id);
  }
};

H.n11_person = async (ctx) => {
  for (const r of await ctx.rows('n11_person')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('gp_persons').insert(ctx.base({ name: str(o.person_name, 150), alias: str(o.nick_name, 150), mobile: /^\d{10}$/.test(o.mobile_no) ? o.mobile_no : null, aadhaar: /^\d{12}$/.test(o.adhar_no) ? o.adhar_no : null, email: str(o.email, 150), gender: { 1: 'male', 2: 'female', 3: 'other' }[Number(o.gender)] || null, is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'gp_persons', id, 'नमुना ११ नवीन नाव नोंदणी');
  }
};

H.n13_post = async (ctx) => {
  for (const r of await ctx.rows('n13_post')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('n13_posts').insert(ctx.base({ post_no: num(o.hudda_number), name: str(o.hudyache_nav, 120), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n13_posts', id);
  }
};

H.n13_employee = async (ctx) => {
  const show = displayRows('namuna13/KarmchariMahitiData');
  for (const r of await ctx.rows('n13_employee')) {
    if (r.target_id) continue;
    const o = raw(r);
    const d = show.get(String(o.id)) || {};
    const post = await ctx.target('n13_post', o.hudaa_id);
    const taxName = str(d['खाते']);
    const tax = taxName ? await master(ctx, 'm_tax_types', taxName, { sort_order: 900 }) : null;
    if (!post || !date(o.ruju_date)) { await ctx.keep(r, `post ${o.hudaa_id} not imported or no joining date`); continue; }
    const id = await insertId(ctx.trx('n13_employees').insert(ctx.base({ employee_no: num(o.sr_no), name: str(o.karmcharanche_nav, 150), address: str(o.address, 255) || '-', post_id: post, tax_type_id: tax, on_establishment: String(o.aakruti_band) === '1' ? 1 : 0, joining_date: date(o.ruju_date), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n13_employees', id);
  }
};

H.n13_pay = async (ctx) => {
  for (const r of await ctx.rows('n13_pay')) {
    if (r.target_id) continue;
    const o = raw(r);
    const emp = await ctx.target('n13_employee', o.karmchyanche_id);
    if (!emp || !date(o.date)) { await ctx.keep(r, `employee ${o.karmchyanche_id} not imported`); continue; }
    const id = await insertId(ctx.trx('n13_pay_scales').insert(ctx.base({ pay_no: num(o.sr_no), employee_id: emp, pay: num(o.vetan), remarks: str(o.comment, 255), effective_date: date(o.date), increment_period: str(o.vadhiv_vel_kal, 60), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n13_pay_scales', id);
  }
};

const archiveAll = (entity, note) => async (ctx) => {
  for (const r of await ctx.rows(entity)) { if (!r.target_id) await ctx.keep(r, note); }
};
H.n13_sanctioned_post = archiveAll('n13_sanctioned_post', 'old नेमणुकीचा प्रकार holds a year/date, not पूर्ण/अर्धवेळ (and order dates are missing): cannot be placed without inventing values; kept in the archive');
H.n13_appointment = archiveAll('n13_appointment', 'old नेमणुकीचा प्रकार holds a date, not पूर्ण/अर्धवेळ: cannot be placed without inventing values; kept in the archive');
H.n16_stock = archiveAll('n16_stock', 'old stock rows point to items that do not exist (जिन्नसाचे नाव blank on the old site); kept in the archive');
H.n16_disposal = archiveAll('n16_disposal', 'old disposal row refers to stock that cannot be placed; kept in the archive');
H.n19_wage = archiveAll('n19_wage', 'old daily wage is not a number ("dfssd"); kept in the archive');

H.n17_deposit = async (ctx) => {
  for (const r of await ctx.rows('n17_deposit')) {
    if (r.target_id) continue;
    const o = raw(r);
    const when = date(o.anam_date);
    const fy = await ctx.fyForDate(when);
    if (!when || !fy) { await ctx.keep(r, 'no deposit date'); continue; }
    const id = await insertId(ctx.trx('n17_deposits').insert(ctx.base({ sr_no: num(o.sr_no), financial_year_id: fy, deposit_date: when, name: str(o.name, 150), receipt_no: str(o.pavti_number, 40), kind: 'other', amount: num(o.amount), refund_date: date(o.date), refund_order: str(o.rakmecha_prtvyasathicha_aadesh, 120), refund_authority: str(o.prt_krnarya_pradhikaryache_nav, 150), refunded_amount: 0, remarks: str(o.comment, 255), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n17_deposits', id, 'old deposit kind not set: "इतर"; year from the deposit date (old year field was "' + o.finincial_yr_id + '")');
  }
};

H.n17_advance = async (ctx) => {
  for (const r of await ctx.rows('n17_advance')) {
    if (r.target_id) continue;
    const o = raw(r);
    const when = date(o.date);
    const fy = await ctx.fyForDate(when);
    if (!when || !fy) { await ctx.keep(r, 'no date'); continue; }
    const id = await insertId(ctx.trx('n17_advances').insert(ctx.base({ sr_no: num(o.sr_no), financial_year_id: fy, advance_date: when, person_name: str(o.person_name, 150), amount: num(o.amount), details: str(o.karjau_dilelya_rakmancha_tapshil, 255) || '-', recovery_mode: 'lump', recovered_amount: 0, is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n17_advances', id, `old recovery mode not set (${o.vasul_prakar}): "एकरकमी"; year from the date (old year field was "${o.finincial_yr_id}")`);
  }
};

H.n23_road = async (ctx) => {
  const SURFACE = { 1: 'metal', 2: 'earthen', 3: 'tar', 4: 'cement' };
  const roads = await ctx.rows('road');
  for (const r of await ctx.rows('n23_road')) {
    if (r.target_id) continue;
    const o = raw(r);
    // the old row stores the road number (road_id) of the road-name master
    const road = roads.find((x) => String(raw(x).road_id) === String(o.rastyache_nav_id));
    if (!road?.target_id || !date(o.completed_date) || !SURFACE[Number(o.rasta_type)]) { await ctx.keep(r, 'no completion date / road on the old site; kept in the archive'); continue; }
    const len = num(o.length); const total = num(o.kharch);
    const id = await insertId(ctx.trx('n23_roads').insert(ctx.base({ sr_no: num(o.sr_no), road_id: road.target_id, from_point: str(o.pasun, 150) || '-', to_point: str(o.prynt, 150) || '-', length_m: len, width_m: num(o.width), surface: SURFACE[Number(o.rasta_type)], completed_date: date(o.completed_date), cost_per_km: len ? Math.round((total * 1000 / len) * 100) / 100 : 0, total_cost: total, remarks: str(o.comment, 255), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n23_roads', id, `old खर्च ${o.kharch} is the total; road no. ${o.rastyache_nav_id} = "${raw(road).road_name}"`);
  }
};

H.n25_type = async (ctx) => {
  for (const r of await ctx.rows('n25_type')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('n25_types').insert(ctx.base({ type_no: num(o.id), name: str(o.guntavnukicha_tapshil, 120), is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n25_types', id);
  }
};

H.n33_type = async (ctx) => {
  for (const r of await ctx.rows('n33_type')) {
    if (r.target_id) continue;
    const o = raw(r);
    const id = await insertId(ctx.trx('n33_types').insert(ctx.base({ name: str(o.tree_name, 120), kind: 'other', is_active: active(o) ? 1 : 0 })));
    await ctx.link(r, 'n33_types', id, 'old tree type has no category: "इतर"');
  }
};

H.n12_voucher = async (ctx) => {
  const show = displayRows('namuna12/aaksmitkharchachepramank/list');
  for (const r of await ctx.rows('n12_voucher')) {
    if (r.target_id) continue;
    const o = raw(r);
    const d = show.get(String(o.id)) || {};
    const fy = await ctx.fyFromOld(o.current_financial_year_id, o.current_financial_year_name);
    const supplier = await ctx.target('supplier', o.paid_to_whom);
    const acc = await headId(ctx, o.khate_id, d['खाते नाव'], 'kharch');
    const item = await ctx.target('item', o.material_id);
    const cash = String(o.transaction_type) === '1';
    const p = (x) => num(x);
    const id = await insertId(ctx.trx('n12_vouchers').insert(ctx.base({
      financial_year_id: fy, fund_id: await ctx.fundId(o.fund_id), voucher_no: num(o.vauchar_id), expense_date: date(o.date), supplier_id: supplier, payee_name: str(d['कोणास अदा केले'], 150) || '-',
      account_id: acc, expense_type: 'other', purpose: str(o.reason_1 || o.reason, 255) || '-', resolution_no: o.tharav_number && o.tharav_number !== '0.00' ? str(o.tharav_number, 60) : null, resolution_date: date(o.tharav_date),
      budget_provision: p(o.andajptrak_tartud), previous_expense: p(o.previous_expenses), item_id: item, item_name: item ? (await ctx.trx('gp_items').where('id', item).first('name')).name : null,
      rate: p(o.rate), quantity: p(o.quantity), base_amount: p(o.amount), cgst_pct: p(o.gst_per), cgst_amount: p(o.total_amt_cgst), sgst_pct: p(o.cgst_per), sgst_amount: p(o.total_amt_sgst),
      security_deposit: p(o.total_amt_security_deposit), labour_cess: p(o.total_amt_labor_cess), insurance: p(o.total_amt_insurance), royalty: p(o.total_amt_royality), other_charges: p(o.total_amt_others), fees: p(o.total_amt_fee), bill_amount: p(o.total_bill_amt),
      ded_gst_pct: p(o.rem_gst_per), ded_gst: p(o.remove_amt_cgst), ded_income_tax_pct: p(o.rem_aakarni_per), ded_income_tax: p(o.remove_amt_income_tax), ded_security_pct: p(o.rem_security_per), ded_security: p(o.remove_amt_security_eposit),
      ded_labour_pct: p(o.rem_labour_sees_per), ded_labour: p(o.remove_amt_labor_cess), ded_insurance_pct: p(o.rem_vima_per), ded_insurance: p(o.remove_amt_insurance), ded_royalty: p(o.remove_amt_royality), ded_other: p(o.remove_amt_other),
      total_deductions: p(o.total), payable_amount: p(o.balance_due), paid_amount: p(o.amount_to_be_paid), payment_mode: cash ? 'cash' : 'cheque', bank_id: o.bank_id ? await ctx.target('bank', o.bank_id) : null,
      cheque_no: o.chk_no ? num(o.chk_no) : null, payment_date: date(o.transaction_date), ref1: str(o.neft_rtgs_ref_1, 60), ref2: str(o.neft_rtgs_ref_2, 60), issued_date: date(o.transaction_date),
    })));
    await ctx.link(r, 'n12_vouchers', id, `old expenditure type ${o.expenditure_type_1}; unit code ${o.unit}`);
  }
};

const ARCHIVE_ONLY = {
  birth_register: 'जन्म नोंदणी', death_register: 'मृत्यू नोंदणी', marriage_register: 'विवाह नोंदणी', bpl_register: 'दारिद्र रेषा नोंदणी', sarpanch_register: 'सरपंच/उपसरपंच नोंदणी', gramsevak_register: 'ग्रामसेवक माहिती',
  register_series: 'रजिस्टर नोंदणी', certificate_birth: 'जन्म प्रमाणपत्र अर्ज', certificate_death: 'मृत्यू प्रमाणपत्र अर्ज', certificate_marriage: 'विवाह प्रमाणपत्र अर्ज', certificate_property: 'मालमत्ता आकारणी अर्ज',
  certificate_no_dues: 'थकबाकी नसलेचे प्रमाणपत्र अर्ज', certificate_bpl: 'दारिद्र रेषेखालील प्रमाणपत्र अर्ज', certificate_age: 'निराधार वयाचा दाखला अर्ज', gp_member: 'ग्रामपंचायत सदस्य', member_vacancy: 'सदस्य रिक्त पदे',
  meeting_type: 'सभा प्रकार', committee: 'समिती', committee_member: 'समिती सदस्य', innovation: 'नाविन्यपूर्ण उपक्रम', work: 'कामाचा प्रकार आणि माहिती', work_technical_sanction: 'तांत्रिक मंजूरी', work_admin_sanction: 'प्रशासक मंजूरी',
  work_tender: 'ई-निविदा', work_status: 'कामाची स्थिती', contractor: 'कंत्राटदार माहिती', contractor_payment: 'विक्रेता वेतन',
};
for (const [entity, what] of Object.entries(ARCHIVE_ONLY)) H[entity] = archiveAll(entity, `${what}: the new system has no ${what} module yet; kept in full in the archive`);
H.budget_report_row = archiveAll('budget_report_row', 'report view of the budget lines (imported from the budget list); nothing separate to import');
H.property_register_row = archiveAll('property_register_row', 'report view of the properties (imported from the property records); nothing separate to import');

module.exports = { H, Ctx, master, headId, oldHeads, raw, listRow, ascii, num, str, date, ts, active, OLD_FY, displayRows };

async function main() {
  const gpId = Number(arg('--gp'));
  if (!(await db('grampanchayats').where('id', gpId).first('id'))) throw new Error('--gp <grampanchayat id> required');
  const order = Object.keys(H).filter((k) => !ONLY || ONLY.includes(k));
  const trx = await db.transaction();
  const ctx = new Ctx(gpId, trx);
  try {
    for (const k of order) await H[k](ctx);
    console.log(JSON.stringify(ctx.log, null, 1));
    if (DRY) { await trx.rollback(); console.log('dry run — rolled back'); } else { await trx.commit(); console.log('committed'); }
  } catch (e) {
    await trx.rollback();
    throw e;
  }
}
if (require.main === module) main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
