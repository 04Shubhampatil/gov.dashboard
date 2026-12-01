const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { allow } = require('./gpAccess');
const { P, R } = require('./n9');
const C = require('./constants');

/**
 * नमुना ४ — पंचायतीची मत्ता व दायित्वे, one statement per financial year.
 *
 * Lines follow the statutory form (and the legacy screen) exactly. Everything is entered except
 *   मत्ता १. कर    — unpaid नमुना ९ demands of the year (demand total − uncancelled नमुना १० receipts)
 *   मत्ता २. करेतर — unpaid नमुना ११ किरकोळ demands of the year
 * which are filled from the registers unless the gram sevak saves an override.
 */
const router = Router({ mergeParams: true });
const PERM = C.PERM.n4;

/** Form layout: [key, number, label, children?]. `auto` lines come from the registers. */
const LIABILITIES = [
  { no: '१.', label: 'ग्रामपंचायती कडून देय असलेल्या थकीत रकमा — थकीत देयके', children: [
    { key: 'dues_salary', no: '(क)', label: 'वेतन' },
    { key: 'dues_establishment', no: '(ख)', label: 'वेतनाव्यतिरिक्त इतर आस्थापना' },
    { key: 'dues_material', no: '(ग)', label: 'साधनसामग्री' },
    { key: 'dues_construction', no: '(घ)', label: 'बांधकाम' },
    { key: 'dues_other', no: '(ड)', label: 'इतर' },
  ], totalLabel: 'एकूण (१) (क) ते (ड)' },
  { key: 'loan_installment', no: '२.', label: 'कर्ज, हप्ता व कर्जावरील व्याज हप्ता' },
  { key: 'other_payable', no: '३.', label: 'इतर देय रकमा' },
  { key: 'deposit_refund', no: '४.', label: 'ठेवी परतावा बाकी' },
  { key: 'backlog_social', no: '५.', label: 'समाजकल्याण अनुशेष' },
  { key: 'backlog_women', no: '६.', label: 'महिला व बालकल्याण अनुशेष' },
  { key: 'backlog_other', no: '७.', label: 'इतर अनुशेष' },
];
const ASSETS = [
  { key: 'tax', no: '१.', label: 'कर', auto: 'नमुना ९ थकबाकी' },
  { key: 'nontax', no: '२.', label: 'करेतर', auto: 'नमुना ११ किरकोळ थकबाकी' },
  { no: '३.', label: 'शासनाकडून', children: [
    { key: 'grant_compensation', no: '(क)', label: 'नुकसानभरपाई अनुदान' },
    { key: 'grant_assistance', no: '(ख)', label: 'सहायक अनुदान' },
  ], totalLabel: 'एकूण ३ (क) + (ख)' },
  { key: 'other_receivable', no: '४.', label: 'इतर जमा रकमा' },
  { key: 'advance_recovery', no: '५.', label: 'अग्रिम वसुली बाकी' },
  { key: 'asset_immovable', no: '६.', label: 'पंचायतीची स्थावर मालमत्ता' },
  { key: 'asset_road', no: '७.', label: 'रस्ता मालमत्ता' },
  { key: 'asset_land', no: '८.', label: 'जमिनीची मालमत्ता' },
  { key: 'asset_water', no: '९.', label: 'पाणीपुरवठा योजना मालमत्ता', hint: 'यादी तपशीलासी जोडावी' },
];
const leaves = (list) => list.flatMap((l) => (l.children ? l.children : [l]));
const ENTERED = [...leaves(LIABILITIES), ...leaves(ASSETS)].filter((l) => !l.auto).map((l) => l.key);

const fyId = z.coerce.number({ message: 'आर्थिक वर्ष निवडा' }).int().positive('आर्थिक वर्ष निवडा');
const amt = z.coerce.number({ message: 'रक्कम लिहा' }).min(0, 'रक्कम ऋण असू शकत नाही').max(999999999999, 'रक्कम खूप मोठी आहे').multipleOf(0.01, 'जास्तीत जास्त २ दशांश');
const optAmt = z.preprocess((v) => (v === '' || v === undefined ? null : v), amt.nullable());
const bodySchema = z.object({
  financialYearId: fyId,
  values: z.object(Object.fromEntries(ENTERED.map((k) => [k, amt.default(0)]))).strict(),
  taxOverride: optAmt.default(null),
  nontaxOverride: optAmt.default(null),
  remarks: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(500).nullable().default(null)),
});

/** Unpaid demands of a year (paise): नमुना ९ property tax and नमुना ११ किरकोळ. */
async function outstanding(gpId, financialYearId) {
  const [t9, r10, t11, r11, n9, n11] = await Promise.all([
    db('n9_demands').where({ grampanchayat_id: gpId, financial_year_id: financialYearId }).first(db.raw('coalesce(sum(total),0) as a')),
    db('n10_receipts as r').join('n9_demands as d', 'd.id', 'r.demand_id').where({ 'd.grampanchayat_id': gpId, 'd.financial_year_id': financialYearId }).whereNull('r.cancelled_at').first(db.raw('coalesce(sum(r.amount),0) as a')),
    db('n11_demands').where({ grampanchayat_id: gpId, financial_year_id: financialYearId }).first(db.raw('coalesce(sum(total),0) as a')),
    db('n11_receipts as r').join('n11_demands as d', 'd.id', 'r.demand_id').where({ 'd.grampanchayat_id': gpId, 'd.financial_year_id': financialYearId }).whereNull('r.cancelled_at').first(db.raw('coalesce(sum(r.amount),0) as a')),
    db('n9_demands').where({ grampanchayat_id: gpId, financial_year_id: financialYearId }).count('* as c').first(),
    db('n11_demands').where({ grampanchayat_id: gpId, financial_year_id: financialYearId }).count('* as c').first(),
  ]);
  return {
    tax: Math.max(0, P(t9.a) - P(r10.a)), taxDemands: Number(n9.c), taxDemand: P(t9.a), taxCollected: P(r10.a),
    nontax: Math.max(0, P(t11.a) - P(r11.a)), nontaxDemands: Number(n11.c), nontaxDemand: P(t11.a), nontaxCollected: P(r11.a),
  };
}

async function build(gpId, financialYearId) {
  const fy = await db('financial_years').where('id', financialYearId).first('id', 'label', 'end_date');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const [row, out] = await Promise.all([
    db('n4_statements as s').leftJoin('users as u', 'u.id', 's.updated_by').where({ 's.grampanchayat_id': gpId, 's.financial_year_id': financialYearId }).first('s.*', 'u.full_name as updated_by_name'),
    outstanding(gpId, financialYearId),
  ]);
  const values = Object.fromEntries(ENTERED.map((k) => [k, P(row?.[k] ?? 0)]));
  const ov = { tax: row?.tax_override ?? null, nontax: row?.nontax_override ?? null };
  values.tax = ov.tax === null ? out.tax : P(ov.tax);
  values.nontax = ov.nontax === null ? out.nontax : P(ov.nontax);

  const side = (list) => {
    let total = 0;
    const lines = list.map((l) => {
      if (l.children) {
        const sub = l.children.reduce((s, c) => s + values[c.key], 0);
        total += sub;
        return { no: l.no, label: l.label, totalLabel: l.totalLabel, total: R(sub), children: l.children.map((c) => ({ key: c.key, no: c.no, label: c.label, amount: R(values[c.key]) })) };
      }
      total += values[l.key];
      return { key: l.key, no: l.no, label: l.label, hint: l.hint || null, amount: R(values[l.key]), auto: l.auto || null, overridden: l.auto ? ov[l.key] !== null : undefined };
    });
    return { lines, total: R(total) };
  };
  return {
    gp: undefined,
    financialYear: fy.label,
    asOn: String(fy.end_date).slice(0, 10),
    saved: Boolean(row),
    liabilities: side(LIABILITIES),
    assets: side(ASSETS),
    registers: {
      tax: { amount: R(out.tax), demands: out.taxDemands, demand: R(out.taxDemand), collected: R(out.taxCollected) },
      nontax: { amount: R(out.nontax), demands: out.nontaxDemands, demand: R(out.nontaxDemand), collected: R(out.nontaxCollected) },
    },
    remarks: row?.remarks ?? null,
    updatedAt: row?.updated_at ?? null,
    updatedBy: row?.updated_by_name ?? null,
  };
}

router.get('/statement', allow(PERM, 'list'), validate({ query: z.object({ financialYearId: fyId }) }), async (req, res) => {
  ok(res, { ...(await build(req.gp.id, req.valid.query.financialYearId)), gp: req.gp });
});

router.put('/statement', allow(PERM, 'edit'), validate({ body: bodySchema }), async (req, res) => {
  const b = req.valid.body;
  const gpId = req.gp.id;
  if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  const cols = { ...b.values, tax_override: b.taxOverride, nontax_override: b.nontaxOverride, remarks: b.remarks, updated_by: req.user.id };
  await db.transaction(async (trx) => {
    const cur = await trx('n4_statements').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId }).forUpdate().first('id');
    if (cur) await trx('n4_statements').where('id', cur.id).update(cols);
    else await trx('n4_statements').insert({ grampanchayat_id: gpId, financial_year_id: b.financialYearId, ...cols, created_by: req.user.id });
  });
  ok(res, { ...(await build(gpId, b.financialYearId)), gp: req.gp });
});

module.exports = { router, ENTERED };
