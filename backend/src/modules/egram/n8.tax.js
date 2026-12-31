const db = require('../../config/db');
const { num } = require('../../utils/helpers');

/**
 * नमुना ८ tax assessment — same formula as the legacy e-Gram property form
 * (gram-sevak/namuna8/propertyRegistration: addTOTableDataSilent / calculateOnFormulaSelectForm):
 *
 *   area (sq.ft)   = length × width            (metres are converted with 1 m = 3.28084 ft first)
 *   area (sq.m)    = sq.ft ÷ 10.7639, to two decimals (the figure printed in the register)
 *   land value     = sq.m × ready-reckoner annual rate
 *   building value = sq.m × construction rate × depreciation% × usage factor (भारांक)
 *   capital value  = सूत्र १: land + building · सूत्र २: building only · open plot: land only
 *   floor tax      = capital value × tax rate ÷ 1000        (rate = ₹ per ₹1000, "दर हजारी"), in whole rupees
 *
 *   total = building tax + open-plot tax + दिवाबत्ती + आरोग्य + पाणीपट्टी − exemption
 *
 * Rates come from the village masters for the property's period; each one falls back to the
 * statewide master when the village has not set it, and the source is reported so the form can warn.
 */

const FT_PER_M = 3.28084;
const SQFT_PER_SQM = 10.7639;
const r0 = (n) => Math.round(Number(n) || 0);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Everything the formula needs for one GP + period, loaded once per calculation. */
async function loadContext(gp, periodId) {
  const [milkatTypes, usages, exemptions, deps, gpRates, rrRates, slabs, water, fy] = await Promise.all([
    db('m_milkat_types').whereNull('deleted_at').select('id', 'name', 'min_rate', 'max_rate', 'construction_rate', 'is_open_land'),
    db('m_malmatta_wapar').whereNull('deleted_at').select('id', 'name', 'weightage'),
    db('m_kar_exempted_buildings').whereNull('deleted_at').select('id', 'name', 'exempt_percentage'),
    db('depreciation_rates').where('is_active', 1).select('milkat_type_id', 'from_age', 'to_age', 'percentage'),
    periodId
      ? db('gp_tax_rates').where({ grampanchayat_id: gp.id, period_id: periodId, is_active: 1 }).whereNull('deleted_at').select('milkat_type_id', 'rate', 'construction_rate')
      : [],
    db('gp_rr_rates').where({ grampanchayat_id: gp.id }).whereNull('deleted_at').select('id', 'annual_rate'),
    periodId ? db('gp_light_health_rates').where({ grampanchayat_id: gp.id, period_id: periodId, is_active: 1 }).whereNull('deleted_at').select('tax_type', 'from_sqft', 'to_sqft', 'rate') : [],
    periodId ? db('gp_water_rates').where({ grampanchayat_id: gp.id, period_id: periodId, is_active: 1 }).whereNull('deleted_at').select('water_type', 'nal_size', 'rate') : [],
    db('financial_years').where('is_current', 1).first('id'),
  ]);
  const districtRates = fy
    ? await db('construction_rates').where({ district_id: gp.districtId, financial_year_id: fy.id, is_active: 1 }).select('milkat_type_id', 'rate')
    : [];
  const byId = (rows) => Object.fromEntries(rows.map((r) => [r.id, r]));
  return {
    milkatTypes: byId(milkatTypes),
    usages: byId(usages),
    exemptions: byId(exemptions),
    deps,
    gpRates: Object.fromEntries(gpRates.map((r) => [r.milkat_type_id, r])),
    districtRates: Object.fromEntries(districtRates.map((r) => [r.milkat_type_id, num(r.rate)])),
    rrRates: Object.fromEntries(rrRates.map((r) => [r.id, num(r.annual_rate)])),
    slabs,
    water,
  };
}

const currentYear = () => new Date().getFullYear();

/** Computes one floor. `f` uses API field names; `property` supplies defaults (rr rate, usage, formula). */
function computeFloor(ctx, f, property) {
  const warnings = [];
  const type = ctx.milkatTypes[f.milkatTypeId];
  const isOpen = Boolean(type && type.is_open_land) || f.floor === 'open';

  const length = Number(f.length) || 0;
  const width = Number(f.width) || 0;
  const sqft = f.unit === 'm' ? length * FT_PER_M * (width * FT_PER_M) : length * width;
  const sqm = r2(sqft / SQFT_PER_SQM);

  let age = 0;
  let constructionYear = null;
  if (f.constructionYear) {
    constructionYear = Number(f.constructionYear);
    age = Math.max(0, currentYear() - constructionYear);
  } else if (f.age !== undefined && f.age !== null && f.age !== '') {
    age = Math.max(0, Number(f.age));
  }

  const rrRateId = f.rrRateId || property.rrRateId || null;
  const landRate = rrRateId ? ctx.rrRates[rrRateId] ?? 0 : 0;
  if (!rrRateId) warnings.push('रेडीरेकनर दर निवडलेला नाही — जमिनीचे मूल्य ० धरले');

  const gpRate = ctx.gpRates[f.milkatTypeId];
  let taxRate = gpRate ? num(gpRate.rate) : null;
  if (taxRate === null) {
    taxRate = type ? num(type.min_rate) ?? 0 : 0;
    warnings.push(`ग्रा.पं. मिळकत कर दर नोंदवलेला नाही${type ? ` (${type.name})` : ''} — शासनाचा किमान दर वापरला`);
  }

  let constructionRate = 0;
  if (!isOpen) {
    constructionRate = (gpRate && num(gpRate.construction_rate)) || ctx.districtRates[f.milkatTypeId] || (type ? num(type.construction_rate) : 0) || 0;
  }

  let depreciation = 100;
  if (!isOpen) {
    const band = ctx.deps.find((d) => d.milkat_type_id === Number(f.milkatTypeId) && age >= d.from_age && age <= d.to_age);
    if (band) depreciation = num(band.percentage);
  }

  const usageId = f.usageId || property.usageId || null;
  const w = usageId ? num(ctx.usages[usageId]?.weightage) : null;
  const usageFactor = isOpen ? 1 : w && w > 0 ? w : 1;

  const formula = Number(property.formula) === 2 ? 2 : 1;
  const landValue = sqm * landRate;
  const buildingValue = isOpen ? 0 : sqm * constructionRate * (depreciation / 100) * usageFactor;
  const valuation = isOpen ? landValue : formula === 1 ? landValue + buildingValue : buildingValue;
  const tax = r0((valuation * taxRate) / 1000);

  return {
    floor: f.floor,
    milkatTypeId: Number(f.milkatTypeId),
    usageId,
    rrRateId,
    unit: f.unit === 'm' ? 'm' : 'ft',
    length: r2(length),
    width: r2(width),
    areaSqft: r2(sqft),
    areaSqm: sqm,
    constructionYear,
    age,
    landRate: r2(formula === 2 && !isOpen ? 0 : landRate),
    constructionRate: r2(constructionRate),
    taxRate: r2(taxRate),
    depreciationPct: r2(depreciation),
    usageFactor: r2(usageFactor),
    valuation: r2(valuation),
    tax,
    isOpenLand: isOpen,
    warnings,
  };
}

const slabRate = (ctx, type, area) => {
  const s = ctx.slabs.find((x) => x.tax_type === type && area >= x.from_sqft && area <= x.to_sqft);
  return s ? num(s.rate) : null;
};

/**
 * Computes the whole property. `p` = request body (floors + flags + optional manual light/health/water).
 * Returns floors and totals; never writes. `ctx` = loadContext() result, passed in when many properties are computed.
 */
async function computeProperty(gp, p, loaded) {
  const ctx = loaded || (await loadContext(gp, p.periodId));
  const floors = (p.floors || []).map((f) => computeFloor(ctx, f, p));
  const totalArea = floors.reduce((s, f) => s + f.areaSqft, 0);
  const valuation = floors.reduce((s, f) => s + f.valuation, 0);
  const buildingTax = floors.filter((f) => !f.isOpenLand).reduce((s, f) => s + f.tax, 0);
  const openLandTax = floors.filter((f) => f.isOpenLand).reduce((s, f) => s + f.tax, 0);
  const warnings = [...new Set(floors.flatMap((f) => f.warnings))];

  // दिवाबत्ती / आरोग्य: by total area slab of the period; may be typed in by the user instead.
  const auto = (type, apply, label) => {
    if (!apply) return 0;
    const rate = slabRate(ctx, type, Math.round(totalArea));
    if (rate === null) {
      warnings.push(`${label} दर (क्षेत्रफळ ${Math.round(totalArea)} चौ.फू.) नोंदवलेला नाही`);
      return 0;
    }
    return rate;
  };
  const light = p.manualLight ? Number(p.lightTax) || 0 : auto('light', p.applyLight, 'दिवाबत्ती कर');
  const health = p.manualHealth ? Number(p.healthTax) || 0 : auto('arogya', p.applyHealth, 'आरोग्य कर');

  let waterTax = 0;
  if (p.manualWater) {
    waterTax = Number(p.waterTax) || 0;
  } else if (p.applyWater && p.waterType && p.waterType !== 'none' && p.nalSize) {
    const row = ctx.water.find((x) => x.water_type === p.waterType && x.nal_size === p.nalSize);
    if (row) waterTax = num(row.rate) * Math.max(1, Number(p.nalCount) || 1);
    else warnings.push('या पाणीपट्टी प्रकार व नळ व्यासासाठी दर नोंदवलेला नाही');
  }

  const gross = buildingTax + openLandTax + light + health + waterTax;
  const exemptPct = p.exemptionId ? num(ctx.exemptions[p.exemptionId]?.exempt_percentage) || 0 : 0;
  const exemption = r0((gross * exemptPct) / 100);

  return {
    floors: floors.map(({ warnings: _w, ...f }) => f),
    totals: {
      totalAreaSqft: r2(totalArea),
      valuation: r2(valuation),
      buildingTax: r2(buildingTax),
      openLandTax: r2(openLandTax),
      lightTax: r2(light),
      healthTax: r2(health),
      waterTax: r2(waterTax),
      gross: r2(gross),
      exemptPercentage: exemptPct,
      exemptionAmount: r2(exemption),
      totalTax: r2(gross - exemption),
    },
    warnings,
  };
}

module.exports = { computeProperty, computeFloor, loadContext };
