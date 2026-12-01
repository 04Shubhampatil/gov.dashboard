/**
 * Verifies the legacy import field by field: for every archived old record linked to a new row, compares the
 * key values of the old record with the new row and reports every difference.
 *
 *   node src/scripts/legacy/verify.js --gp 3
 */
const db = require('../../config/db');
const { raw, listRow, ascii, num, displayRows } = require('./importer');

const s = (v) => String(v ?? '').trim();
const n2 = (v) => Math.round(num(v) * 100) / 100;
const d10 = (v) => (v ? (v instanceof Date ? new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10) : String(v).slice(0, 10)) : '');

// entity -> (old, new, extra) => [[field, oldValue, newValue], ...]
const CHECKS = {
  period: (o, x) => [['from', o.duration_from, d10(x.from_date)], ['to', o.duration_to, d10(x.to_date)]],
  water_rate: (o, x) => [['rate', n2(o.final_rate), n2(x.rate)], ['min', n2(o.min_rate), n2(x.min_rate)]],
  ward: (o, x) => [['no', s(o.ward_id), s(x.ward_no)], ['name', s(o.ward_name), s(x.name)]],
  road: (o, x) => [['name', s(o.road_name), s(x.name)]],
  item: (o, x) => [['name', s(o.vastu_name), s(x.name)]],
  supplier: (o, x) => [['name', s(o.purvathadarache_nav), s(x.name)], ['mobile', s(o.mobile_no), s(x.mobile)], ['email', s(o.email_id), s(x.email)]],
  bank: (o, x) => [['bank', s(o.bank_name), s(x.bank_name)], ['account', s(o.account_no), s(x.account_no)], ['ifsc', s(o.ifsc), s(x.ifsc)]],
  cheque_book: (o, x) => [['book', s(o.cheque_book_no), s(x.book_no)], ['first', num(o.first_cheque_no), x.first_no], ['last', num(o.last_cheque_no), x.last_no], ['count', num(o.check_no), x.count]],
  person: (o, x) => [['name', s(o['व्यक्तीचे नाव']), s(x.name)], ['alias', s(o['टोपण नाव']), s(x.alias)]],
  rr_rate: (o, x) => [['rate', n2(o.annual_value_rate), n2(x.annual_rate)]],
  opening_balance: (o, x) => [['amount', n2(o.balance_amount), n2(x.amount)]],
  budget_line: (o, x, d) => [
    ['prev2', n2(d['गतपुर्व वर्षात मिळालेली प्रत्यक्ष रक्कम']), n2(x.prev2_actual)], ['prev', n2(d['मागील वर्षी मिळालेली प्रत्यक्ष रक्कम']), n2(x.prev_actual)],
    ['panchayat', n2(d['चालु वर्षासाठी पंचायतीची अंदाजित रक्कम']), n2(x.panchayat_estimate)], ['approved', n2(d['चालु वर्षासाठी मंजूरकेलेली अंदाजित रक्कम']), n2(x.approved_estimate)],
  ],
  receipt_book_issue: (o, x) => [['book', s(o.book_binding_id), s(x.book_no)], ['from', num(o.pavti_pasun), x.from_no], ['to', num(o.pavti_paryant), x.to_no], ['to whom', s(o.name_of_given_person_name), s(x.issued_to)]],
  n7_receipt: (o, x) => [['no', num(o.pavti_no), x.receipt_no], ['date', s(o.jama_date), d10(x.receipt_date)], ['payer', s(o.jma_karnaryache_name), s(x.payer_name)], ['amount', n2(o.jma_rakkam), n2(x.amount)]],
  bank_deposit: (o, x) => [['date', ascii(o['दिनांक']), d10(x.entry_date)], ['amount', n2(o['जमा रक्कम']), n2(x.amount)], ['payer', s(o['भरणा-याचे नाव']), s(x.payer_name)]],
  cheque_received: (o, x) => [['no', ascii(o['चेक क्रमांक']).trim(), s(x.cheque_no)], ['amount', n2(o['चेकची रक्कम']), n2(x.amount)], ['date', ascii(o['चेक मिळालेली दिनांक']), d10(x.received_date)]],
  property: (o, x) => [['no', s(o.malmatta_kramank), s(x.property_no)], ['survey', s(o.city_servey_no), s(x.city_survey_no)], ['gat', s(o.gat_no), s(x.gat_no)]],
  tax_demand: (o, x) => [['total', n2(o['एकूण कर']), n2(x.total)], ['building', n2(o['इमारत कर']), n2(x.building_current)], ['water', n2(o['पाणीपट्टी कर']), n2(x.water_current)]],
  n11_type: (o, x) => [['name', s(o['कराचे नाव']), s(x.name)]],
  n11_person: (o, x) => [['name', s(o.person_name), s(x.name)]],
  n13_post: (o, x) => [['no', num(o.hudda_number), x.post_no], ['name', s(o.hudyache_nav), s(x.name)]],
  n13_employee: (o, x) => [['name', s(o.karmcharanche_nav), s(x.name)], ['joined', s(o.ruju_date), d10(x.joining_date)]],
  n13_pay: (o, x) => [['pay', n2(o.vetan), n2(x.pay)], ['date', s(o.date), d10(x.effective_date)]],
  n17_deposit: (o, x) => [['name', s(o.name), s(x.name)], ['amount', n2(o.amount), n2(x.amount)]],
  n17_advance: (o, x) => [['person', s(o.person_name), s(x.person_name)], ['amount', n2(o.amount), n2(x.amount)], ['date', s(o.date), d10(x.advance_date)]],
  n23_road: (o, x) => [['from', s(o.pasun), s(x.from_point)], ['to', s(o.prynt), s(x.to_point)], ['length', n2(o.length), n2(x.length_m)], ['cost', n2(o.kharch), n2(x.total_cost)]],
  n25_type: (o, x) => [['name', s(o.guntavnukicha_tapshil), s(x.name)]],
  n33_type: (o, x) => [['name', s(o.tree_name), s(x.name)]],
  n12_voucher: (o, x) => [['no', num(o.vauchar_id), x.voucher_no], ['date', s(o.date), d10(x.expense_date)], ['paid', n2(o.amount_to_be_paid), n2(x.paid_amount)], ['bill', n2(o.total_bill_amt), n2(x.bill_amount)]],
};

async function main() {
  const gpId = Number(process.argv[process.argv.indexOf('--gp') + 1]);
  const budgetShow = displayRows('namuna1/getmahitiData');
  const rows = await db('legacy_records').where('grampanchayat_id', gpId).whereNotNull('target_id').whereNot('entity', 'receipt_cancellation');
  const out = {};
  const diffs = [];
  for (const r of rows) {
    const check = CHECKS[r.entity];
    const e = (out[r.entity] = out[r.entity] || { records: 0, fields: 0, mismatches: 0 });
    e.records += 1;
    if (!check) continue;
    const o = raw(r) || listRow(r);
    const x = await db(r.target_table).where('id', r.target_id).first();
    for (const [f, a, b] of check(o, x, budgetShow.get(String(o.id)) || {})) {
      e.fields += 1;
      if (String(a) !== String(b)) { e.mismatches += 1; diffs.push(`${r.entity} #${r.legacy_id} ${f}: old "${a}" new "${b}"`); }
    }
  }
  // floors and receipt cancellations
  const floorsOld = (await db('legacy_records').where({ grampanchayat_id: gpId, entity: 'property' })).reduce((a, r) => a + ((raw(r)._view?.floors || []).length), 0);
  const floorsNew = (await db('property_floors as f').join('properties as p', 'p.id', 'f.property_id').where('p.grampanchayat_id', gpId).count('* as c').first()).c;
  const cancelled = (await db('n7_receipts').where('grampanchayat_id', gpId).whereNotNull('cancelled_at').count('* as c').first()).c;
  console.log(JSON.stringify(out, null, 0).replace(/},/g, '},\n'));
  console.log(`property floors: old ${floorsOld}, new ${floorsNew}; cancelled receipts: ${cancelled}`);
  console.log(diffs.length ? `MISMATCHES (${diffs.length}):\n${diffs.join('\n')}` : 'no mismatches');
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
