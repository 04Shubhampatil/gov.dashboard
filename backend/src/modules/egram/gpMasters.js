const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId, runList } = require('../../utils/list');
const { bool, num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const C = require('./constants');
const AE = require('./appEntries');
const { FILE_NAME } = require('./gpRegisters');
const { insertId, textSql, serialLock, forUpdateMysql } = require('../../db/dialect');

/* ------------------------------------------------------------------ */
/* field helpers                                                       */
/* ------------------------------------------------------------------ */
const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const reqStr = (max, msg) => z.string({ message: msg }).trim().min(1, msg).max(max);
const id = (msg) => z.coerce.number({ message: msg }).int().positive(msg);
const optId = z.preprocess(blank, z.coerce.number().int().positive().optional()).transform((v) => v ?? null);
const money = (msg) => z.coerce.number({ message: msg }).min(0, msg).max(9_999_999_999);
const optMoney = z.preprocess(blank, z.coerce.number().min(0).max(9_999_999_999).optional()).transform((v) => v ?? null);
/** Left out = keep what is saved (the app does not know these fields); null or '' = empty. */
const keepOr = (schema) => z.preprocess((v) => (v === '' ? null : v), schema.nullable().optional());
const keepRate = keepOr(z.coerce.number().min(0).max(999_999));
const limitsInOrder = [(b) => (b.minRate ?? null) === null || (b.maxRate ?? null) === null || b.maxRate >= b.minRate, { path: ['maxRate'], message: 'कमाल दर किमान दरापेक्षा कमी नसावा' }];
const date = (msg) => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);
const optDate = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD').optional()).transform((v) => v ?? null);
const oneOf = (list, msg) => z.enum(C.values(list), { message: msg });

const audit = (r) => ({ isActive: bool(r.is_active), ...(r.created_via ? { createdVia: r.created_via, pending: AE.isPending(r) } : {}), createdAt: r.created_at, updatedAt: r.updated_at });

/** Live row of `table` in this GP, or a 422 on `field`. Used to validate foreign keys. */
async function mustExist(table, gpId, rowId, field, msg) {
  if (!rowId) return;
  const q = db(table).where('id', rowId).whereNull('deleted_at');
  if (gpId) q.where('grampanchayat_id', gpId);
  if (!(await q.first('id'))) throw ApiError.validation([{ field, message: msg }]);
}

/* ------------------------------------------------------------------ */
/* master definitions                                                  */
/* ------------------------------------------------------------------ */
const periodYears = (r) => {
  if (!r.from_date || !r.to_date) return null;
  const a = new Date(r.from_date);
  const b = new Date(r.to_date);
  return Math.round(((b - a) / (365.25 * 864e5)) * 10) / 10;
};

const periodLabel = (r) => `${String(r.from_date).slice(0, 4)}-${String(r.to_date).slice(0, 4)}`;
/** Dropdown text: only the years. The कारण is added when the list has two periods of the same years, else they cannot be told apart. */
const periodOptionLabel = (r, _i, all) => {
  const years = periodLabel(r);
  return all.filter((x) => periodLabel(x) === years).length > 1 ? `${years} · ${C.labelOf(C.PERIOD_CAUSES, r.cause)}` : years;
};

const DEFS = [
  {
    path: 'periods',
    perm: C.PERM.periods,
    table: 'gp_periods',
    noun: 'कालावधी',
    body: z
      .object({ cause: oneOf(C.PERIOD_CAUSES, 'कालावधी कारण निवडा'), causeText: optStr(150), fromDate: date('कालावधी पासून आवश्यक'), toDate: date('कालावधी पर्यंत आवश्यक'), durationText: optStr(60) })
      .refine((b) => b.toDate > b.fromDate, { path: ['toDate'], message: '"पर्यंत" दिनांक "पासून" नंतरचा असावा' }),
    cols: (b) => ({ cause: b.cause, cause_text: b.causeText, from_date: b.fromDate, to_date: b.toDate, duration_text: b.durationText }),
    toApi: (r) => ({
      id: r.id, cause: r.cause, causeLabel: C.labelOf(C.PERIOD_CAUSES, r.cause), causeText: r.cause_text, fromDate: r.from_date, toDate: r.to_date,
      totalYears: periodYears(r), durationText: r.duration_text, label: periodLabel(r), ...audit(r),
    }),
    search: ['x.cause', 'x.cause_text'],
    sort: { id: 'x.id', fromDate: 'x.from_date', toDate: 'x.to_date', cause: 'x.cause' },
    defaultSort: 'x.from_date',
    filters: { cause: z.preprocess(blank, z.enum(C.values(C.PERIOD_CAUSES)).optional()) },
    applyFilters: (qb, q) => q.cause && qb.where('x.cause', q.cause),
    option: (r, i, all) => ({ id: r.id, label: periodOptionLabel(r, i, all), cause: r.cause, fromDate: r.from_date, toDate: r.to_date }),
    refs: [['properties', 'period_id'], ['gp_tax_rates', 'period_id'], ['gp_water_rates', 'period_id'], ['gp_light_health_rates', 'period_id'], ['n8_summaries', 'period_id'], ['reg_bpl', 'period_id'], ['meter_rates', 'period_id']],
  },
  {
    path: 'wards',
    perm: C.PERM.wards,
    table: 'gp_wards',
    noun: 'वॉर्ड',
    body: z.object({ wardNo: reqStr(20, 'वॉर्ड क्रमांक आवश्यक'), name: reqStr(120, 'वॉर्डचे नाव आवश्यक') }),
    cols: (b) => ({ ward_no: b.wardNo, name: b.name }),
    toApi: (r) => ({ id: r.id, wardNo: r.ward_no, name: r.name, ...audit(r) }),
    search: ['x.ward_no', 'x.name'],
    sort: { id: 'x.id', wardNo: 'x.ward_no', name: 'x.name' },
    defaultSort: 'x.ward_no',
    unique: async (gpId, b, exclude) => {
      const q = db('gp_wards').where({ grampanchayat_id: gpId, ward_no: b.wardNo }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Ward exists', [{ field: 'wardNo', message: 'हा वॉर्ड क्रमांक आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.ward_no} · ${r.name}` }),
    refs: [['properties', 'ward_id'], ['gp_members', 'ward_id'], ['gp_vacancies', 'ward_id']],
  },
  {
    path: 'roads',
    perm: C.PERM.roads,
    table: 'gp_roads',
    noun: 'रस्ता',
    body: z.object({ name: reqStr(150, 'रस्त्याचे नाव आवश्यक') }),
    cols: (b) => ({ name: b.name }),
    toApi: (r) => ({ id: r.id, name: r.name, ...audit(r) }),
    search: ['x.name'],
    sort: { id: 'x.id', name: 'x.name' },
    defaultSort: 'x.name',
    unique: async (gpId, b, exclude) => {
      const q = db('gp_roads').where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Road exists', [{ field: 'name', message: 'हा रस्ता आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: r.name }),
    refs: [['properties', 'road_id']],
  },
  {
    path: 'persons',
    perm: C.PERM.persons,
    table: 'gp_persons',
    noun: 'व्यक्ती',
    body: z.object({
      name: reqStr(150, 'व्यक्तीचे नाव आवश्यक'),
      alias: optStr(150),
      mobile: z.preprocess(blank, z.string().trim().regex(/^[6-9]\d{9}$/, 'मोबाईल क्रमांक १० अंकी (6-9 ने सुरू)').optional()).transform((v) => v ?? null),
      aadhaar: z.preprocess(blank, z.string().trim().regex(/^\d{12}$/, 'आधार क्रमांक १२ अंकी').optional()).transform((v) => v ?? null),
      email: z.preprocess(blank, z.string().trim().toLowerCase().email('ईमेल योग्य नाही').max(150).optional()).transform((v) => v ?? null),
      gender: z.preprocess(blank, z.enum(['male', 'female', 'other']).optional()).transform((v) => v ?? null),
      spouseName: optStr(150),
      spouseAadhaar: z.preprocess(blank, z.string().trim().regex(/^\d{12}$/, 'आधार क्रमांक १२ अंकी').optional()).transform((v) => v ?? null),
      relation: optStr(60),
    }),
    cols: (b) => ({ name: b.name, alias: b.alias, mobile: b.mobile, aadhaar: b.aadhaar, email: b.email, gender: b.gender, spouse_name: b.spouseName, spouse_aadhaar: b.spouseAadhaar, relation: b.relation }),
    toApi: (r) => ({
      id: r.id, name: r.name, alias: r.alias, mobile: r.mobile,
      // Aadhaar is shown masked in lists; full number only on the edit form (GET /:id).
      aadhaarMasked: r.aadhaar ? `XXXX XXXX ${r.aadhaar.slice(-4)}` : null,
      email: r.email, gender: r.gender, spouseName: r.spouse_name, relation: r.relation, ...audit(r),
    }),
    toDetail: (r) => ({ aadhaar: r.aadhaar, spouseAadhaar: r.spouse_aadhaar }),
    search: ['x.name', 'x.alias', 'x.mobile'],
    sort: { id: 'x.id', name: 'x.name', mobile: 'x.mobile' },
    defaultSort: 'x.name',
    option: (r) => ({ id: r.id, label: r.mobile ? `${r.name} (${r.mobile})` : r.name }),
    refs: [
      ['properties', 'owner_id'], ['properties', 'occupant_id'], ['properties', 'spouse_id'], ['properties', 'nal_holder_id'],
      ['property_transfers', 'new_owner_id'], ['property_transfers', 'new_occupant_id'], ['property_transfers', 'new_spouse_id'], ['reg_connections', 'holder_id'], ['meters', 'holder_id'],
    ],
  },
  {
    path: 'tax-rates',
    perm: C.PERM.taxRates,
    table: 'gp_tax_rates',
    noun: 'मिळकत कर दर',
    join: (qb) => qb.leftJoin('m_milkat_types as m', 'm.id', 'x.milkat_type_id').join('gp_periods as p', 'p.id', 'x.period_id'),
    extraSelect: ['m.name as m_name', 'm.min_rate as m_min', 'm.max_rate as m_max', 'm.construction_rate as m_const', 'p.from_date as p_from', 'p.to_date as p_to'],
    // label, minRate, maxRate = the village's own table; empty = as in the मिळकत प्रकार master
    body: z
      .object({
        periodId: id('कालावधी निवडा'), milkatTypeId: optId, label: keepOr(z.string().trim().max(150)), rate: money('ग्रा.पं.ने ठरवलेला दर आवश्यक').max(999_999), constructionRate: optMoney,
        minRate: keepRate, maxRate: keepRate,
      })
      .refine((b) => b.milkatTypeId || b.label, { path: ['milkatTypeId'], message: 'मिळकत प्रकार निवडा' })
      .refine(...limitsInOrder),
    cols: (b) => ({ period_id: b.periodId, milkat_type_id: b.milkatTypeId, label: b.label, rate: b.rate, construction_rate: b.constructionRate, min_rate: b.minRate, max_rate: b.maxRate }),
    toApi: (r) => ({
      id: r.id, periodId: r.period_id, period: r.p_from ? periodLabel({ from_date: r.p_from, to_date: r.p_to }) : null,
      milkatTypeId: r.milkat_type_id, label: r.label, milkatType: r.label || r.m_name, minRate: num(r.min_rate ?? r.m_min), maxRate: num(r.max_rate ?? r.m_max),
      rate: num(r.rate), constructionRate: num(r.construction_rate), defaultConstructionRate: num(r.m_const), ...audit(r),
    }),
    toDetail: (r) => ({ minRate: num(r.min_rate), maxRate: num(r.max_rate) }),
    search: ['m.name', 'x.label'],
    sort: { id: 'x.id', milkatType: db.raw('coalesce(x.label, m.name)'), rate: 'x.rate' },
    defaultSort: 'm.name',
    filters: { periodId: optionalId },
    applyFilters: (qb, q) => q.periodId && qb.where('x.period_id', q.periodId),
    check: async (gpId, b, exclude) => {
      await mustExist('gp_periods', gpId, b.periodId, 'periodId', 'कालावधी अस्तित्वात नाही');
      const others = db('gp_tax_rates').where({ grampanchayat_id: gpId, period_id: b.periodId }).whereNull('deleted_at');
      if (exclude) others.whereNot('id', exclude);
      if (!b.milkatTypeId) {
        if (await others.whereNull('milkat_type_id').where('label', b.label).first('id')) throw ApiError.conflict('Exists', [{ field: 'label', message: 'या कालावधीसाठी या नावाचा दर आधीच आहे' }]);
        return;
      }
      const m = await db('m_milkat_types').whereNull('deleted_at').where('id', b.milkatTypeId).first('min_rate', 'max_rate');
      if (!m) throw ApiError.validation([{ field: 'milkatTypeId', message: 'मिळकत प्रकार अस्तित्वात नाही' }]);
      // the master's limits hold only where the village's table gives none of its own
      const saved = exclude ? await db('gp_tax_rates').where('id', exclude).first('min_rate', 'max_rate') : {};
      const own = [b.minRate === undefined ? saved?.min_rate : b.minRate, b.maxRate === undefined ? saved?.max_rate : b.maxRate];
      const [min, max] = own.some((v) => (v ?? null) !== null) ? [null, null] : [num(m.min_rate), num(m.max_rate)];
      if ((min !== null && b.rate < min) || (max !== null && b.rate > max)) {
        throw ApiError.validation([{ field: 'rate', message: `दर ${min} ते ${max} दरम्यान असावा (शासन मर्यादा)` }]);
      }
      if (await others.where('milkat_type_id', b.milkatTypeId).first('id')) throw ApiError.conflict('Exists', [{ field: 'milkatTypeId', message: 'या कालावधीसाठी या मिळकत प्रकाराचा दर आधीच आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.label || r.m_name} — ${num(r.rate)}` }),
    refs: [],
  },
  {
    path: 'rr-rates',
    perm: C.PERM.rrRates,
    table: 'gp_rr_rates',
    noun: 'रेडीरेकनर दर',
    join: (qb) => qb.join('financial_years as f', 'f.id', 'x.financial_year_id').leftJoin('m_readyreckoner_part_types as pt', 'pt.id', 'x.part_type_id'),
    extraSelect: ['f.label as f_label', 'pt.name as pt_name'],
    // label, minRate, maxRate, gpRate = the village's own "जमिन" table; the assessment uses annualRate
    body: z
      .object({
        financialYearId: id('आर्थिक वर्ष निवडा'),
        label: keepOr(z.string().trim().max(150)),
        partTypeId: optId,
        landType: oneOf(C.LAND_TYPES, 'जमिनीचा प्रकार निवडा'),
        annualRate: money('वार्षिक मूल्य दर आवश्यक'),
        minRate: keepRate, maxRate: keepRate, gpRate: keepRate,
      })
      .refine((b) => b.partTypeId || b.label, { path: ['partTypeId'], message: 'रेडीरेकनर प्रमाणे भाग/उपविभाग निवडा' })
      .refine(...limitsInOrder),
    cols: (b) => ({ financial_year_id: b.financialYearId, part_type_id: b.partTypeId, label: b.label, land_type: b.landType, annual_rate: b.annualRate, min_rate: b.minRate, max_rate: b.maxRate, gp_rate: b.gpRate }),
    toApi: (r) => ({
      id: r.id, financialYearId: r.financial_year_id, financialYear: r.f_label, partTypeId: r.part_type_id, label: r.label, partType: r.label || r.pt_name,
      landType: r.land_type, landTypeLabel: C.labelOf(C.LAND_TYPES, r.land_type), annualRate: num(r.annual_rate),
      minRate: num(r.min_rate), maxRate: num(r.max_rate), gpRate: num(r.gp_rate), ...audit(r),
    }),
    search: ['pt.name', 'f.label', 'x.label'],
    sort: { id: 'x.id', financialYear: 'f.label', partType: db.raw('coalesce(x.label, pt.name)'), annualRate: 'x.annual_rate' },
    defaultSort: 'f.label',
    filters: { financialYearId: optionalId },
    applyFilters: (qb, q) => q.financialYearId && qb.where('x.financial_year_id', q.financialYearId),
    check: async (gpId, b, exclude) => {
      if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      if (b.partTypeId && !(await db('m_readyreckoner_part_types').whereNull('deleted_at').where('id', b.partTypeId).first('id'))) throw ApiError.validation([{ field: 'partTypeId', message: 'भाग/उपविभाग अस्तित्वात नाही' }]);
      const q = db('gp_rr_rates').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId, land_type: b.landType, ...(b.partTypeId ? { part_type_id: b.partTypeId } : { label: b.label }) }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'partTypeId', message: 'या वर्षासाठी हा दर आधीच नोंदवलेला आहे' }]);
    },
    // e.g. "2026-27 जमिनीचे वार्षिक मूल्य दर — गावठाण" (the old "मालमत्ता कर प्रकार" dropdown)
    option: (r) => ({ id: r.id, label: `${r.f_label} ${C.labelOf(C.LAND_TYPES, r.land_type)} — ${r.label || r.pt_name}`, annualRate: num(r.annual_rate), partTypeId: r.part_type_id }),
    refs: [['properties', 'rr_rate_id']],
  },
  {
    path: 'water-rates',
    perm: C.PERM.waterRates,
    table: 'gp_water_rates',
    noun: 'पाणीपट्टी दर',
    join: (qb) => qb.join('gp_periods as p', 'p.id', 'x.period_id'),
    extraSelect: ['p.from_date as p_from', 'p.to_date as p_to'],
    body: z
      .object({
        periodId: id('कालावधी निवडा'),
        waterType: oneOf(C.WATER_TYPES, 'पाणीपट्टी प्रकार निवडा'),
        nalSize: oneOf(C.NAL_SIZES, 'नळ जोडणी व्यास निवडा'),
        minRate: optMoney,
        rate: money('ठरवलेला दर आवश्यक'),
        resolutionNo: optStr(60),
        resolutionDate: optDate,
      })
      .refine((b) => b.minRate === null || b.rate >= b.minRate, { path: ['rate'], message: 'ठरवलेला दर किमान दरापेक्षा कमी नसावा' }),
    cols: (b) => ({ period_id: b.periodId, water_type: b.waterType, nal_size: b.nalSize, min_rate: b.minRate, rate: b.rate, resolution_no: b.resolutionNo, resolution_date: b.resolutionDate }),
    toApi: (r) => ({
      id: r.id, periodId: r.period_id, period: r.p_from ? periodLabel({ from_date: r.p_from, to_date: r.p_to }) : null,
      waterType: r.water_type, waterTypeLabel: C.labelOf(C.WATER_TYPES, r.water_type), nalSize: r.nal_size, nalSizeLabel: C.labelOf(C.NAL_SIZES, r.nal_size),
      minRate: num(r.min_rate), rate: num(r.rate), resolutionNo: r.resolution_no, resolutionDate: r.resolution_date, ...audit(r),
    }),
    search: ['x.resolution_no'],
    sort: { id: 'x.id', waterType: 'x.water_type', rate: 'x.rate' },
    defaultSort: 'x.water_type',
    filters: { periodId: optionalId },
    applyFilters: (qb, q) => q.periodId && qb.where('x.period_id', q.periodId),
    check: async (gpId, b, exclude) => {
      await mustExist('gp_periods', gpId, b.periodId, 'periodId', 'कालावधी अस्तित्वात नाही');
      const q = db('gp_water_rates').where({ grampanchayat_id: gpId, period_id: b.periodId, water_type: b.waterType, nal_size: b.nalSize }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'nalSize', message: 'या कालावधीसाठी हा प्रकार व नळ व्यास आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${C.labelOf(C.WATER_TYPES, r.water_type)} · ${C.labelOf(C.NAL_SIZES, r.nal_size)} — ₹${num(r.rate)}` }),
    refs: [],
  },
  {
    path: 'light-health-rates',
    perm: C.PERM.lightHealth,
    table: 'gp_light_health_rates',
    noun: 'आरोग्य व दिवाबत्ती कर दर',
    join: (qb) => qb.join('gp_periods as p', 'p.id', 'x.period_id'),
    extraSelect: ['p.from_date as p_from', 'p.to_date as p_to'],
    body: z
      .object({
        periodId: id('कालावधी निवडा'),
        taxType: oneOf(C.TAX_TYPES, 'कर प्रकार निवडा'),
        fromSqft: z.coerce.number({ message: 'क्षेत्रफळ पासून आवश्यक' }).int().min(0).max(10_000_000),
        toSqft: z.coerce.number({ message: 'क्षेत्रफळ पर्यंत आवश्यक' }).int().min(0).max(10_000_000),
        minRate: optMoney,
        maxRate: optMoney,
        rate: money('ग्रा.पं. ठरवलेला दर आवश्यक'),
        resolutionNo: optStr(60),
        resolutionDate: optDate,
      })
      .refine((b) => b.toSqft >= b.fromSqft, { path: ['toSqft'], message: '"पर्यंत" क्षेत्रफळ "पासून" पेक्षा कमी नसावे' })
      .refine((b) => b.minRate === null || b.rate >= b.minRate, { path: ['rate'], message: 'दर किमान दरापेक्षा कमी नसावा' })
      .refine((b) => b.maxRate === null || b.rate <= b.maxRate, { path: ['rate'], message: 'दर कमाल दरापेक्षा जास्त नसावा' }),
    cols: (b) => ({ period_id: b.periodId, tax_type: b.taxType, from_sqft: b.fromSqft, to_sqft: b.toSqft, min_rate: b.minRate, max_rate: b.maxRate, rate: b.rate, resolution_no: b.resolutionNo, resolution_date: b.resolutionDate }),
    toApi: (r) => ({
      id: r.id, periodId: r.period_id, period: r.p_from ? periodLabel({ from_date: r.p_from, to_date: r.p_to }) : null,
      taxType: r.tax_type, taxTypeLabel: C.labelOf(C.TAX_TYPES, r.tax_type), fromSqft: r.from_sqft, toSqft: r.to_sqft,
      minRate: num(r.min_rate), maxRate: num(r.max_rate), rate: num(r.rate), resolutionNo: r.resolution_no, resolutionDate: r.resolution_date, ...audit(r),
    }),
    search: ['x.resolution_no'],
    sort: { id: 'x.id', taxType: 'x.tax_type', fromSqft: 'x.from_sqft', rate: 'x.rate' },
    defaultSort: 'x.from_sqft',
    defaultOrder: 'asc',
    filters: { periodId: optionalId },
    applyFilters: (qb, q) => q.periodId && qb.where('x.period_id', q.periodId),
    check: async (gpId, b, exclude) => {
      await mustExist('gp_periods', gpId, b.periodId, 'periodId', 'कालावधी अस्तित्वात नाही');
      const q = db('gp_light_health_rates')
        .where({ grampanchayat_id: gpId, period_id: b.periodId, tax_type: b.taxType })
        .whereNull('deleted_at')
        .where('from_sqft', '<=', b.toSqft)
        .where('to_sqft', '>=', b.fromSqft);
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Overlaps', [{ field: 'fromSqft', message: 'हा क्षेत्रफळ टप्पा आधीच्या नोंदीशी जुळतो (overlaps)' }]);
    },
    option: (r) => ({ id: r.id, label: `${C.labelOf(C.TAX_TYPES, r.tax_type)} ${r.from_sqft}-${r.to_sqft} — ₹${num(r.rate)}` }),
    refs: [],
  },
];

/* ---- shared masters of नमुना ७ / १० / १२ ---- */
DEFS.push(
  {
    path: 'banks',
    perm: C.PERM.banks,
    table: 'gp_banks',
    noun: 'बँक खाते',
    join: (qb) => qb.leftJoin('m_fund_names as fd', 'fd.id', 'x.fund_id'),
    extraSelect: ['fd.name as fund_name'],
    body: z.object({
      bankName: reqStr(150, 'बँकेचे नाव आवश्यक'),
      branch: optStr(150),
      accountNo: z.string({ message: 'खाते क्रमांक आवश्यक' }).trim().regex(/^\d{6,20}$/, 'खाते क्रमांक ६ ते २० अंकी'),
      ifsc: z
        .preprocess(blank, z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC योग्य नाही (उदा. SBIN0001234)').optional())
        .transform((v) => v ?? null),
      accountType: z.enum(['saving', 'current'], { message: 'खाते प्रकार निवडा' }),
      fundId: optId,
    }),
    cols: (b) => ({ bank_name: b.bankName, branch: b.branch, account_no: b.accountNo, ifsc: b.ifsc, account_type: b.accountType, fund_id: b.fundId }),
    toApi: (r) => ({
      id: r.id,
      bankName: r.bank_name,
      branch: r.branch,
      accountNo: r.account_no,
      accountMasked: `****${String(r.account_no).slice(-4)}`,
      ifsc: r.ifsc,
      accountType: r.account_type,
      fundId: r.fund_id,
      fund: r.fund_name,
      ...audit(r),
    }),
    search: ['x.bank_name', 'x.branch', 'x.account_no'],
    sort: { id: 'x.id', bankName: 'x.bank_name' },
    defaultSort: 'x.bank_name',
    check: async (gpId, b, exclude) => {
      if (b.fundId) await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      const q = db('gp_banks').where({ grampanchayat_id: gpId, account_no: b.accountNo }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'accountNo', message: 'हे खाते आधीच नोंदवलेले आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.bank_name} (****${String(r.account_no).slice(-4)})` }),
    refs: [['n10_receipts', 'bank_id', false]],
  },
  {
    path: 'receipt-books',
    perm: C.PERM.receiptBooks,
    table: 'gp_receipt_books',
    noun: 'पावती बुक',
    join: (qb) => qb.join('financial_years as f', 'f.id', 'x.financial_year_id'),
    // नमुना ७ books are shared by नमुना ७ and ११ receipts; cancelled receipts still use up their number
    extraSelect: [
      'f.label as f_label',
      db.raw(`(${['n7_receipts', 'n10_receipts', 'n11_receipts'].map((t) => `(select count(*) from ${t} r where r.book_id = x.id)`).join(' + ')}) as used_count`),
    ],
    body: z
      .object({
        namuna: z.enum(['7', '10'], { message: 'नमुना निवडा' }),
        financialYearId: id('आर्थिक वर्ष निवडा'),
        bookNo: z.string({ message: 'बुक नंबर आवश्यक' }).trim().regex(/^[0-9A-Za-z-]{1,20}$/, 'बुक नंबर (अंक/अक्षरे)'),
        fromNo: z.coerce.number({ message: 'पावती क्र. पासून आवश्यक' }).int().min(1).max(99_999_999),
        toNo: z.coerce.number({ message: 'पावती क्र. पर्यंत आवश्यक' }).int().min(1).max(99_999_999),
        issuedDate: optDate,
        issuedTo: optStr(150),
      })
      .refine((b) => b.toNo >= b.fromNo, { path: ['toNo'], message: '"पर्यंत" क्रमांक "पासून" पेक्षा कमी नसावा' })
      .refine((b) => b.toNo - b.fromNo < 1000, { path: ['toNo'], message: 'एका बुकमध्ये जास्तीत जास्त १००० पावत्या' }),
    cols: (b) => ({ namuna: b.namuna, financial_year_id: b.financialYearId, book_no: b.bookNo, from_no: b.fromNo, to_no: b.toNo, issued_date: b.issuedDate, issued_to: b.issuedTo }),
    toApi: (r) => ({
      id: r.id,
      namuna: r.namuna,
      financialYearId: r.financial_year_id,
      financialYear: r.f_label,
      bookNo: r.book_no,
      fromNo: r.from_no,
      toNo: r.to_no,
      issuedDate: r.issued_date,
      issuedTo: r.issued_to,
      used: Number(r.used_count) || 0,
      total: r.to_no - r.from_no + 1,
      ...audit(r),
    }),
    search: ['x.book_no', 'x.issued_to'],
    sort: { id: 'x.id', bookNo: 'x.book_no', financialYear: 'f.label' },
    defaultSort: 'x.book_no',
    filters: { namuna: z.preprocess(blank, z.enum(['7', '10']).optional()) },
    applyFilters: (qb, q) => q.namuna && qb.where('x.namuna', q.namuna),
    check: async (gpId, b, exclude) => {
      if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      const dup = db('gp_receipt_books').where({ grampanchayat_id: gpId, namuna: b.namuna, book_no: b.bookNo }).whereNull('deleted_at');
      if (exclude) dup.whereNot('id', exclude);
      if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'bookNo', message: 'हा बुक नंबर आधीच नोंदवलेला आहे' }]);
      // receipt numbers of the same नमुना must not overlap between books
      const ov = db('gp_receipt_books').where({ grampanchayat_id: gpId, namuna: b.namuna }).whereNull('deleted_at').where('from_no', '<=', b.toNo).where('to_no', '>=', b.fromNo);
      if (exclude) ov.whereNot('id', exclude);
      if (await ov.first('id')) throw ApiError.conflict('Overlaps', [{ field: 'fromNo', message: 'हे पावती क्रमांक दुसऱ्या बुकमध्ये आधीच आहेत' }]);
      if (exclude) {
        const outside = await db('n10_receipts').where('book_id', exclude).where((w) => w.where('receipt_no', '<', b.fromNo).orWhere('receipt_no', '>', b.toNo)).first('id');
        if (outside) throw ApiError.validation([{ field: 'fromNo', message: 'या बुकमधील वापरलेल्या पावत्या नवीन मर्यादेबाहेर जातात' }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.book_no} (${r.from_no}–${r.to_no})`, namuna: r.namuna, financialYearId: r.financial_year_id }),
    refs: [['n10_receipts', 'book_id', false], ['n7_receipts', 'book_id', false], ['n11_receipts', 'book_id', false]],
  },
);

/* ---- नमुना ११ masters ---- */
DEFS.push(
  {
    path: 'n11-types',
    perm: C.PERM.n11,
    table: 'n11_types',
    noun: 'किरकोळ मागणी स्वरुप',
    body: z.object({ typeNo: reqStr(20, 'कर नंबर आवश्यक'), name: reqStr(150, 'कराचे नाव आवश्यक') }),
    cols: (b) => ({ type_no: b.typeNo, name: b.name }),
    toApi: (r) => ({ id: r.id, typeNo: r.type_no, name: r.name, ...audit(r) }),
    search: ['x.type_no', 'x.name'],
    sort: { id: 'x.id', typeNo: 'x.type_no', name: 'x.name' },
    defaultSort: 'x.type_no',
    unique: async (gpId, b, exclude) => {
      const q = db('n11_types').where({ grampanchayat_id: gpId }).whereNull('deleted_at').where((w) => w.where('type_no', b.typeNo).orWhere('name', b.name));
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: 'हा कर नंबर किंवा नाव आधीच नोंदवलेले आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.type_no} · ${r.name}` }),
    refs: [['n11_rates', 'type_id'], ['n11_demandants', 'type_id']],
  },
  {
    path: 'n11-rates',
    perm: C.PERM.n11,
    table: 'n11_rates',
    noun: 'किरकोळ कर दर',
    join: (qb) => qb.join('n11_types as t', 't.id', 'x.type_id').join('financial_years as f', 'f.id', 'x.financial_year_id'),
    extraSelect: ['t.name as type_name', 't.type_no', 'f.label as f_label'],
    body: z.object({
      rateNo: reqStr(20, 'क्रमांक आवश्यक'),
      financialYearId: id('कालावधी (आर्थिक वर्ष) निवडा'),
      typeId: id('कराचे नाव निवडा'),
      rate: money('कराचा दर आवश्यक'),
      resolutionNo: optStr(60),
      resolutionDate: optDate,
    }),
    cols: (b) => ({ rate_no: b.rateNo, financial_year_id: b.financialYearId, type_id: b.typeId, rate: b.rate, resolution_no: b.resolutionNo, resolution_date: b.resolutionDate }),
    toApi: (r) => ({ id: r.id, rateNo: r.rate_no, financialYearId: r.financial_year_id, financialYear: r.f_label, typeId: r.type_id, type: r.type_name, typeNo: r.type_no, rate: num(r.rate), resolutionNo: r.resolution_no, resolutionDate: r.resolution_date, ...audit(r) }),
    search: ['x.rate_no', 't.name', 'x.resolution_no'],
    sort: { id: 'x.id', rateNo: 'x.rate_no', financialYear: 'f.label', type: 't.name', rate: 'x.rate' },
    defaultSort: 'f.label',
    filters: { financialYearId: optionalId },
    applyFilters: (qb, q) => q.financialYearId && qb.where('x.financial_year_id', q.financialYearId),
    check: async (gpId, b, exclude) => {
      await mustExist('n11_types', gpId, b.typeId, 'typeId', 'कराचे नाव अस्तित्वात नाही');
      if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      const q = db('n11_rates').where({ grampanchayat_id: gpId, financial_year_id: b.financialYearId, type_id: b.typeId }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'typeId', message: 'या वर्षासाठी या कराचा दर आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.f_label} · ${r.type_name} — ₹${num(r.rate)}` }),
    refs: [],
  },
  {
    path: 'n11-demandants',
    perm: C.PERM.n11,
    table: 'n11_demandants',
    noun: 'किरकोळ मागणीदार',
    join: (qb) => qb.join('gp_persons as p', 'p.id', 'x.person_id').join('n11_types as t', 't.id', 'x.type_id'),
    extraSelect: ['p.name as person_name', 'p.mobile as person_mobile', 't.name as type_name', 't.type_no'],
    body: z.object({
      demandantNo: reqStr(20, 'क्रमांक आवश्यक'),
      personId: id('मागणीदाराचे नाव निवडा'),
      typeId: id('मागणीचे स्वरूप निवडा'),
      demandNo: reqStr(30, 'मागणीचा क्रमांक आवश्यक'),
      village: optStr(120),
    }),
    cols: (b) => ({ demandant_no: b.demandantNo, person_id: b.personId, type_id: b.typeId, demand_no: b.demandNo, village: b.village }),
    toApi: (r) => ({ id: r.id, demandantNo: r.demandant_no, personId: r.person_id, name: r.person_name, mobile: r.person_mobile, typeId: r.type_id, type: r.type_name, typeNo: r.type_no, demandNo: r.demand_no, village: r.village, ...audit(r) }),
    search: ['x.demandant_no', 'p.name', 'x.demand_no', 't.name'],
    sort: { id: 'x.id', demandantNo: 'x.demandant_no', name: 'p.name', type: 't.name' },
    defaultSort: 'x.demandant_no',
    filters: { typeId: optionalId },
    applyFilters: (qb, q) => q.typeId && qb.where('x.type_id', q.typeId),
    check: async (gpId, b, exclude) => {
      await mustExist('gp_persons', gpId, b.personId, 'personId', 'व्यक्ती अस्तित्वात नाही');
      await mustExist('n11_types', gpId, b.typeId, 'typeId', 'मागणीचे स्वरूप अस्तित्वात नाही');
      const q = db('n11_demandants').where({ grampanchayat_id: gpId, demandant_no: b.demandantNo }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'demandantNo', message: 'हा क्रमांक आधीच वापरला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.demandant_no} · ${r.person_name} — ${r.type_name}`, typeId: r.type_id }),
    refs: [['n11_demands', 'demandant_id', false]],
  },
);

/* ---- नमुना ७ registers and masters ---- */
const bankJoin = (alias, col) => (qb) => qb.leftJoin(`gp_banks as ${alias}`, `${alias}.id`, `x.${col}`);
const bankLabel = (name, acc) => (name ? `${name} (****${String(acc).slice(-4)})` : null);
const chequeNoInBook = async (gpId, bookId, chequeNo, field) => {
  if (!bookId) return;
  const cb = await db('gp_cheque_books').where({ id: bookId, grampanchayat_id: gpId }).whereNull('deleted_at').first('first_no', 'last_no');
  if (!cb) throw ApiError.validation([{ field: 'chequeBookId', message: 'चेकबुक अस्तित्वात नाही' }]);
  if (chequeNo && (chequeNo < cb.first_no || chequeNo > cb.last_no)) throw ApiError.validation([{ field, message: `या चेकबुकमध्ये चेक क्र. ${cb.first_no} ते ${cb.last_no}` }]);
};

DEFS.push(
  {
    path: 'cheque-books',
    perm: C.PERM.chequeBooks,
    table: 'gp_cheque_books',
    noun: 'चेकबुक',
    join: (qb) => qb.join('gp_banks as bk', 'bk.id', 'x.bank_id').join('m_fund_names as fd', 'fd.id', 'x.fund_id'),
    extraSelect: ['bk.bank_name', 'bk.account_no as bank_account', 'fd.name as fund_name', db.raw('(select count(*) from n7_transfers tr where tr.cheque_book_id = x.id) as used_count')],
    body: z
      .object({
        fundId: id('फंडाचे नाव निवडा'),
        bankId: id('बँकेचे नाव निवडा'),
        bookNo: reqStr(30, 'चेकबुक क्रमांक आवश्यक'),
        firstNo: z.coerce.number({ message: 'पहिला चेक क्रमांक आवश्यक' }).int().min(1).max(999_999_999),
        count: z.coerce.number({ message: 'चेक संख्या आवश्यक' }).int().min(1).max(1000),
        issuedDate: optDate,
      })
      .transform((b) => ({ ...b, lastNo: b.firstNo + b.count - 1 })),
    cols: (b) => ({ fund_id: b.fundId, bank_id: b.bankId, book_no: b.bookNo, first_no: b.firstNo, count: b.count, last_no: b.lastNo, issued_date: b.issuedDate }),
    toApi: (r) => ({ id: r.id, fundId: r.fund_id, fund: r.fund_name, bankId: r.bank_id, bank: bankLabel(r.bank_name, r.bank_account), bookNo: r.book_no, firstNo: r.first_no, count: r.count, lastNo: r.last_no, issuedDate: r.issued_date, used: Number(r.used_count) || 0, ...audit(r) }),
    search: ['x.book_no', 'bk.bank_name'],
    sort: { id: 'x.id', bookNo: 'x.book_no', bank: 'bk.bank_name', issuedDate: 'x.issued_date' },
    defaultSort: 'x.id',
    filters: { bankId: optionalId },
    applyFilters: (qb, q) => q.bankId && qb.where('x.bank_id', q.bankId),
    check: async (gpId, b, exclude) => {
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      await mustExist('gp_banks', gpId, b.bankId, 'bankId', 'बँक अस्तित्वात नाही');
      const ov = db('gp_cheque_books').where({ grampanchayat_id: gpId, bank_id: b.bankId }).whereNull('deleted_at').where('first_no', '<=', b.lastNo).where('last_no', '>=', b.firstNo);
      if (exclude) ov.whereNot('id', exclude);
      if (await ov.first('id')) throw ApiError.conflict('Overlaps', [{ field: 'firstNo', message: 'हे चेक क्रमांक या बँकेच्या दुसऱ्या चेकबुकमध्ये आधीच आहेत' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.book_no} (${r.first_no}–${r.last_no}) · ${r.bank_name}`, bankId: r.bank_id, firstNo: r.first_no, lastNo: r.last_no }),
    refs: [['n7_transfers', 'cheque_book_id'], ['n12_vouchers', 'cheque_book_id', false]],
  },
  {
    path: 'items',
    perm: C.PERM.items,
    table: 'gp_items',
    noun: 'वस्तू',
    body: z.object({ name: reqStr(150, 'वस्तूचे नाव आवश्यक') }),
    cols: (b) => ({ name: b.name }),
    toApi: (r) => ({ id: r.id, name: r.name, ...audit(r) }),
    search: ['x.name'],
    sort: { id: 'x.id', name: 'x.name' },
    defaultSort: 'x.name',
    unique: async (gpId, b, exclude) => {
      const q = db('gp_items').where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: 'ही वस्तू आधीच नोंदवलेली आहे' }]);
    },
    option: (r) => ({ id: r.id, label: r.name }),
    refs: [['n15_stock', 'item_id'], ['n16_stock', 'item_id']],
  },
  {
    path: 'collection-accounts',
    perm: C.PERM.n7CollectionAccount,
    table: 'n7_collection_accounts',
    noun: 'वसूल खाते',
    join: (qb) => qb.join('m_tax_types as tt', 'tt.id', 'x.tax_type_id').join('m_up_lekhashirsh as ac', 'ac.id', 'x.account_id'),
    extraSelect: ['tt.name as tax_name', 'ac.name as account_name', 'ac.account_head_no'],
    body: z.object({ taxTypeId: id('कर प्रकार निवडा'), accountId: id('खाते नाव निवडा') }),
    cols: (b) => ({ tax_type_id: b.taxTypeId, account_id: b.accountId }),
    toApi: (r) => ({ id: r.id, taxTypeId: r.tax_type_id, taxType: r.tax_name, accountId: r.account_id, account: r.account_name, accountHeadNo: r.account_head_no, ...audit(r) }),
    search: ['tt.name', 'ac.name'],
    sort: { id: 'x.id', taxType: 'tt.name', account: 'ac.name' },
    defaultSort: 'tt.name',
    check: async (gpId, b, exclude) => {
      await mustExist('m_tax_types', null, b.taxTypeId, 'taxTypeId', 'कर प्रकार अस्तित्वात नाही');
      await mustExist('m_up_lekhashirsh', null, b.accountId, 'accountId', 'खाते अस्तित्वात नाही');
      const q = db('n7_collection_accounts').where({ grampanchayat_id: gpId, tax_type_id: b.taxTypeId }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'taxTypeId', message: 'या कर प्रकाराचे खाते आधीच ठरवलेले आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.tax_name} → ${r.account_name}` }),
    refs: [],
  },
  {
    path: 'opening-balances',
    perm: C.PERM.n7Opening,
    table: 'n7_opening_balances',
    noun: 'सुरुवातीची शिल्लक',
    join: (qb) => qb.join('financial_years as f', 'f.id', 'x.financial_year_id').join('m_fund_names as fd', 'fd.id', 'x.fund_id').leftJoin('gp_banks as bk', 'bk.id', 'x.bank_id'),
    extraSelect: ['f.label as f_label', 'fd.name as fund_name', 'bk.bank_name', 'bk.account_no as bank_account'],
    body: z
      .object({
        kind: oneOf(C.BALANCE_KINDS, 'शिल्लक प्रकार निवडा'),
        financialYearId: id('आर्थिक वर्ष निवडा'),
        fundId: id('फंडाचे नाव निवडा'),
        amount: money('शिल्लक रक्कम आवश्यक'),
        bankId: optId,
        schemeName: optStr(150),
        postName: optStr(150),
        postBranch: optStr(150),
        accountNo: optStr(30),
        ifsc: z.preprocess(blank, z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC योग्य नाही').optional()).transform((v) => v ?? null),
      })
      .superRefine((b, ctx) => {
        if (b.kind === 'bank' && !b.bankId) ctx.addIssue({ code: 'custom', path: ['bankId'], message: 'बँकेचे नाव निवडा' });
        if (b.kind === 'post' && !b.postName) ctx.addIssue({ code: 'custom', path: ['postName'], message: 'पोस्टाचे नाव आवश्यक' });
        if (b.kind === 'deposit' && !b.schemeName) ctx.addIssue({ code: 'custom', path: ['schemeName'], message: 'ठेव योजनेचे नाव आवश्यक' });
      }),
    cols: (b) => ({
      kind: b.kind, financial_year_id: b.financialYearId, fund_id: b.fundId, amount: b.amount,
      bank_id: b.kind === 'bank' ? b.bankId : null, scheme_name: b.kind === 'deposit' ? b.schemeName : null,
      post_name: b.kind === 'post' ? b.postName : null, post_branch: b.kind === 'post' ? b.postBranch : null,
      account_no: b.kind === 'cash' ? null : b.accountNo, ifsc: b.kind === 'cash' ? null : b.ifsc,
    }),
    toApi: (r) => ({
      id: r.id, kind: r.kind, kindLabel: C.labelOf(C.BALANCE_KINDS, r.kind), financialYearId: r.financial_year_id, financialYear: r.f_label, fundId: r.fund_id, fund: r.fund_name,
      amount: num(r.amount), bankId: r.bank_id, bank: bankLabel(r.bank_name, r.bank_account), schemeName: r.scheme_name, postName: r.post_name, postBranch: r.post_branch, accountNo: r.account_no, ifsc: r.ifsc, ...audit(r),
    }),
    search: ['fd.name', 'bk.bank_name', 'x.scheme_name', 'x.post_name'],
    sort: { id: 'x.id', financialYear: 'f.label', fund: 'fd.name', amount: 'x.amount', kind: 'x.kind' },
    defaultSort: 'f.label',
    filters: { financialYearId: optionalId },
    applyFilters: (qb, q) => q.financialYearId && qb.where('x.financial_year_id', q.financialYearId),
    check: async (gpId, b) => {
      if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      await mustExist('gp_banks', gpId, b.bankId, 'bankId', 'बँक अस्तित्वात नाही');
    },
    option: (r) => ({ id: r.id, label: `${r.f_label} · ${r.fund_name} · ${C.labelOf(C.BALANCE_KINDS, r.kind)} — ₹${num(r.amount)}` }),
    refs: [],
  },
  {
    path: 'bank-entries',
    perm: C.PERM.n7BankEntry,
    table: 'n7_bank_entries',
    noun: 'बँक भरणा',
    join: (qb) => qb.join('m_fund_names as fd', 'fd.id', 'x.fund_id').join('gp_banks as bk', 'bk.id', 'x.bank_id'),
    extraSelect: ['fd.name as fund_name', 'bk.bank_name', 'bk.account_no as bank_account'],
    body: z.object({
      fundId: id('योजनेचे (फंडाचे) नाव निवडा'),
      bankId: id('बँकेचे नाव निवडा'),
      entryDate: date('दिनांक आवश्यक'),
      payerName: reqStr(150, 'पैसे भरणाऱ्याचे नाव आवश्यक'),
      refType: oneOf(C.REF_TYPES, 'व्यवहार प्रकार निवडा'),
      refNo: reqStr(60, 'व्यवहार आयडी आवश्यक'),
      direction: oneOf(C.DIRECTIONS, 'ठेव / काढणे निवडा'),
      amount: money('रक्कम आवश्यक').refine((v) => v > 0, 'रक्कम ० पेक्षा जास्त असावी'),
      branch: optStr(150),
      remarks: optStr(255),
    }),
    cols: (b) => ({ fund_id: b.fundId, bank_id: b.bankId, entry_date: b.entryDate, payer_name: b.payerName, ref_type: b.refType, ref_no: b.refNo, direction: b.direction, amount: b.amount, branch: b.branch, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, fundId: r.fund_id, fund: r.fund_name, bankId: r.bank_id, bank: bankLabel(r.bank_name, r.bank_account), entryDate: r.entry_date, payerName: r.payer_name,
      refType: r.ref_type, refTypeLabel: C.labelOf(C.REF_TYPES, r.ref_type), refNo: r.ref_no, direction: r.direction, directionLabel: C.labelOf(C.DIRECTIONS, r.direction),
      amount: num(r.amount), branch: r.branch, remarks: r.remarks, ...audit(r),
    }),
    search: ['x.payer_name', 'x.ref_no', 'bk.bank_name', 'fd.name'],
    sort: { id: 'x.id', entryDate: 'x.entry_date', amount: 'x.amount', bank: 'bk.bank_name' },
    defaultSort: 'x.entry_date',
    defaultOrder: 'desc',
    filters: { bankId: optionalId },
    applyFilters: (qb, q) => q.bankId && qb.where('x.bank_id', q.bankId),
    check: async (gpId, b) => {
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      await mustExist('gp_banks', gpId, b.bankId, 'bankId', 'बँक अस्तित्वात नाही');
    },
    option: (r) => ({ id: r.id, label: `${r.entry_date} · ${r.bank_name} — ₹${num(r.amount)}` }),
    refs: [],
  },
  {
    path: 'transfers',
    perm: C.PERM.n7Transfer,
    table: 'n7_transfers',
    noun: 'खाते ट्रान्सफर',
    join: (qb) => qb.join('m_fund_names as fd', 'fd.id', 'x.fund_id').join('gp_banks as fb', 'fb.id', 'x.from_bank_id').join('gp_banks as tb', 'tb.id', 'x.to_bank_id').leftJoin('gp_cheque_books as cb', 'cb.id', 'x.cheque_book_id'),
    extraSelect: ['fd.name as fund_name', 'fb.bank_name as from_name', 'fb.account_no as from_acc', 'tb.bank_name as to_name', 'tb.account_no as to_acc', 'cb.book_no as cheque_book_no'],
    body: z
      .object({
        fundId: id('फंडाचे नाव निवडा'),
        transferDate: date('दिनांक आवश्यक'),
        fromBankId: id('पैसे काढायच्या बँकेचे नाव निवडा'),
        chequeBookId: optId,
        chequeNo: z.preprocess(blank, z.coerce.number().int().min(1).max(999_999_999).optional()).transform((v) => v ?? null),
        chequeDate: optDate,
        toBankId: id('पैसे भरायच्या बँकेचे नाव निवडा'),
        amount: money('भरावयाची रक्कम आवश्यक').refine((v) => v > 0, 'रक्कम ० पेक्षा जास्त असावी'),
        payerName: optStr(150),
      })
      .refine((b) => b.fromBankId !== b.toBankId, { path: ['toBankId'], message: 'दोन्ही बँका एकच असू शकत नाहीत' }),
    cols: (b) => ({ fund_id: b.fundId, transfer_date: b.transferDate, from_bank_id: b.fromBankId, cheque_book_id: b.chequeBookId, cheque_no: b.chequeNo, cheque_date: b.chequeDate, to_bank_id: b.toBankId, amount: b.amount, payer_name: b.payerName }),
    toApi: (r) => ({
      id: r.id, fundId: r.fund_id, fund: r.fund_name, transferDate: r.transfer_date, fromBankId: r.from_bank_id, fromBank: bankLabel(r.from_name, r.from_acc), toBankId: r.to_bank_id, toBank: bankLabel(r.to_name, r.to_acc),
      chequeBookId: r.cheque_book_id, chequeBook: r.cheque_book_no, chequeNo: r.cheque_no, chequeDate: r.cheque_date, amount: num(r.amount), payerName: r.payer_name, ...audit(r),
    }),
    search: ['x.payer_name', 'fb.bank_name', 'tb.bank_name'],
    sort: { id: 'x.id', transferDate: 'x.transfer_date', amount: 'x.amount' },
    defaultSort: 'x.transfer_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      await mustExist('gp_banks', gpId, b.fromBankId, 'fromBankId', 'बँक अस्तित्वात नाही');
      await mustExist('gp_banks', gpId, b.toBankId, 'toBankId', 'बँक अस्तित्वात नाही');
      await chequeNoInBook(gpId, b.chequeBookId, b.chequeNo, 'chequeNo');
      if (b.chequeBookId && b.chequeNo) {
        const q = db('n7_transfers').where({ cheque_book_id: b.chequeBookId, cheque_no: b.chequeNo }).whereNull('deleted_at');
        if (exclude) q.whereNot('id', exclude);
        if (await q.first('id')) throw ApiError.conflict('Used', [{ field: 'chequeNo', message: 'हा चेक क्रमांक आधीच वापरला आहे' }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.transfer_date} · ${r.from_name} → ${r.to_name} — ₹${num(r.amount)}` }),
    refs: [],
  },
  {
    path: 'cheques',
    perm: C.PERM.n7Cheque,
    table: 'n7_cheques',
    noun: 'चेक',
    join: (qb) => qb.join('financial_years as f', 'f.id', 'x.financial_year_id').join('m_fund_names as fd', 'fd.id', 'x.fund_id').leftJoin('gp_banks as bk', 'bk.id', 'x.deposit_bank_id'),
    extraSelect: ['f.label as f_label', 'fd.name as fund_name', 'bk.bank_name', 'bk.account_no as bank_account'],
    body: z.object({
      kind: oneOf(C.CHEQUE_KINDS, 'जमा / खर्च निवडा'),
      financialYearId: id('आर्थिक वर्ष निवडा'),
      fundId: id('फंडाचे नाव निवडा'),
      chequeNo: z.string({ message: 'चेक क्रमांक आवश्यक' }).trim().regex(/^\d{1,20}$/, 'चेक क्रमांक अंकात'),
      chequeDate: date('चेक दिनांक आवश्यक'),
      receivedDate: date('चेक मिळालेली दिनांक आवश्यक'),
      draweeBank: reqStr(150, 'बँक नाव आवश्यक'),
      amount: money('चेकची रक्कम आवश्यक').refine((v) => v > 0, 'रक्कम ० पेक्षा जास्त असावी'),
      depositBankId: optId,
      partyName: optStr(150),
      status: oneOf(C.CHEQUE_STATUS, 'चेक स्थिती निवडा'),
      statusDate: optDate,
      remarks: optStr(255),
    }),
    cols: (b) => ({ kind: b.kind, financial_year_id: b.financialYearId, fund_id: b.fundId, cheque_no: b.chequeNo, cheque_date: b.chequeDate, received_date: b.receivedDate, drawee_bank: b.draweeBank, amount: b.amount, deposit_bank_id: b.depositBankId, party_name: b.partyName, status: b.status, status_date: b.status === 'pending' ? null : b.statusDate, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, kind: r.kind, kindLabel: C.labelOf(C.CHEQUE_KINDS, r.kind), financialYearId: r.financial_year_id, financialYear: r.f_label, fundId: r.fund_id, fund: r.fund_name,
      chequeNo: r.cheque_no, chequeDate: r.cheque_date, receivedDate: r.received_date, draweeBank: r.drawee_bank, amount: num(r.amount), depositBankId: r.deposit_bank_id, depositBank: bankLabel(r.bank_name, r.bank_account),
      partyName: r.party_name, status: r.status, statusLabel: C.labelOf(C.CHEQUE_STATUS, r.status), statusDate: r.status_date, remarks: r.remarks, ...audit(r),
    }),
    search: ['x.cheque_no', 'x.drawee_bank', 'x.party_name'],
    sort: { id: 'x.id', receivedDate: 'x.received_date', amount: 'x.amount', status: 'x.status', chequeNo: 'x.cheque_no' },
    defaultSort: 'x.received_date',
    defaultOrder: 'desc',
    // `chequeStatus`, not `status`: the list's own `status` (active/inactive/all) must keep working.
    filters: { financialYearId: optionalId, chequeStatus: z.preprocess(blank, z.enum(C.values(C.CHEQUE_STATUS)).optional()) },
    applyFilters: (qb, q) => {
      if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId);
      if (q.chequeStatus) qb.where('x.status', q.chequeStatus);
    },
    check: async (gpId, b) => {
      if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      await mustExist('gp_banks', gpId, b.depositBankId, 'depositBankId', 'बँक अस्तित्वात नाही');
    },
    option: (r) => ({ id: r.id, label: `${r.cheque_no} · ${r.drawee_bank} — ₹${num(r.amount)}` }),
    refs: [],
  },
);

/* ---- नमुना १२ — पुरवठादार माहिती ---- */
DEFS.push({
  path: 'suppliers',
  perm: C.PERM.suppliers,
  table: 'gp_suppliers',
  noun: 'पुरवठादार',
  body: z.object({
    name: reqStr(150, 'पुरवठादाराचे नाव आवश्यक'),
    address: optStr(255),
    phone: z.preprocess(blank, z.string().trim().regex(/^[0-9-]{6,15}$/, 'फोन क्रमांक योग्य नाही').optional()).transform((v) => v ?? null),
    mobile: z.preprocess(blank, z.string().trim().regex(/^[6-9]\d{9}$/, 'मोबाईल क्रमांक १० अंकी (6-9 ने सुरू)').optional()).transform((v) => v ?? null),
    email: z.preprocess(blank, z.string().trim().toLowerCase().email('ई-मेल योग्य नाही').max(150).optional()).transform((v) => v ?? null),
  }),
  cols: (b) => ({ name: b.name, address: b.address, phone: b.phone, mobile: b.mobile, email: b.email }),
  toApi: (r) => ({ id: r.id, name: r.name, address: r.address, phone: r.phone, mobile: r.mobile, email: r.email, ...audit(r) }),
  search: ['x.name', 'x.mobile', 'x.email'],
  sort: { id: 'x.id', name: 'x.name', mobile: 'x.mobile' },
  defaultSort: 'x.name',
  unique: async (gpId, b, exclude) => {
    const q = db('gp_suppliers').where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
    if (exclude) q.whereNot('id', exclude);
    if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: 'हा पुरवठादार आधीच नोंदवलेला आहे' }]);
  },
  option: (r) => ({ id: r.id, label: r.mobile ? `${r.name} (${r.mobile})` : r.name }),
  refs: [['n12_vouchers', 'supplier_id', false]],
});

/* ---- नमुना १३ — कर्मचारी वर्गाची सूची व वेतन श्रेणी ---- */
const APPOINTMENT = [
  { value: 'full', label: 'पूर्णकालीक' },
  { value: 'part', label: 'अंशकालीक' },
];
const count = (msg) => z.coerce.number({ message: msg }).int(msg).min(0, msg).max(99999, msg);
const taxJoin = (qb) => qb.leftJoin('m_tax_types as tt', 'tt.id', 'x.tax_type_id');
DEFS.push(
  {
    path: 'n13-posts',
    perm: C.PERM.n13,
    table: 'n13_posts',
    noun: 'हुद्दा',
    autoNo: 'post_no',
    body: z.object({ name: reqStr(120, 'हुद्दाचे नाव आवश्यक') }),
    cols: (b) => ({ name: b.name }),
    toApi: (r) => ({ id: r.id, postNo: r.post_no, name: r.name, ...audit(r) }),
    search: ['x.name', db.raw(textSql(db, 'x.post_no'))],
    sort: { id: 'x.id', postNo: 'x.post_no', name: 'x.name' },
    defaultSort: 'x.post_no',
    unique: async (gpId, b, exclude) => {
      const q = db('n13_posts').where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: 'हा हुद्दा आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: r.name }),
    refs: [['n13_employees', 'post_id']],
  },
  {
    path: 'n13-funds',
    perm: C.PERM.n13,
    table: 'n13_staff_funds',
    noun: 'कर्मचारी फंड',
    autoNo: 'sr_no',
    join: (qb) => qb.join('m_fund_names as fn', 'fn.id', 'x.fund_id'),
    extraSelect: ['fn.name as fund_name'],
    body: z.object({
      fundId: id('फंडाचे नाव निवडा'),
      percentage: z.coerce.number({ message: 'टक्के लिहा' }).gt(0, 'टक्के ० पेक्षा जास्त हवेत').max(100, 'टक्के १०० पेक्षा जास्त असू शकत नाहीत').multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
      remarks: optStr(255),
    }),
    cols: (b) => ({ fund_id: b.fundId, percentage: b.percentage, remarks: b.remarks }),
    toApi: (r) => ({ id: r.id, srNo: r.sr_no, fundId: r.fund_id, fund: r.fund_name, percentage: num(r.percentage), remarks: r.remarks, ...audit(r) }),
    search: ['fn.name', 'x.remarks'],
    sort: { id: 'x.id', srNo: 'x.sr_no', fund: 'fn.name', percentage: 'x.percentage' },
    defaultSort: 'x.sr_no',
    check: async (gpId, b, exclude) => {
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      // the shares of all funds together can't exceed 100 %
      const q = db('n13_staff_funds').where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      const used = num((await q.sum('percentage as p').first()).p);
      if (used + b.percentage > 100) throw ApiError.validation([{ field: 'percentage', message: `इतर फंडांचे ${used}% आधीच आहेत — फक्त ${Math.max(0, +(100 - used).toFixed(2))}% शिल्लक` }]);
    },
    option: (r) => ({ id: r.id, label: `${r.fund_name} (${num(r.percentage)}%)` }),
    refs: [],
  },
  {
    path: 'n13-employees',
    perm: C.PERM.n13,
    table: 'n13_employees',
    noun: 'कर्मचारी',
    autoNo: 'employee_no',
    join: (qb) => taxJoin(qb.join('n13_posts as p', 'p.id', 'x.post_id')),
    extraSelect: ['p.name as post_name', 'tt.name as tax_name'],
    body: z.object({
      name: reqStr(150, 'कर्मचाऱ्याचे नाव आवश्यक'),
      address: reqStr(255, 'पत्ता आवश्यक'),
      postId: id('हुद्दा निवडा'),
      taxTypeId: id('खाते निवडा'),
      onEstablishment: z.enum(['yes', 'no'], { message: 'आकृती बंद निवडा' }),
      joiningDate: date('रुजू दिनांक निवडा'),
    }),
    cols: (b) => ({ name: b.name, address: b.address, post_id: b.postId, tax_type_id: b.taxTypeId, on_establishment: b.onEstablishment === 'yes', joining_date: b.joiningDate }),
    toApi: (r) => ({ id: r.id, employeeNo: r.employee_no, name: r.name, address: r.address, postId: r.post_id, post: r.post_name, taxTypeId: r.tax_type_id, taxType: r.tax_name, onEstablishment: bool(r.on_establishment) ? 'yes' : 'no', joiningDate: r.joining_date, ...audit(r) }),
    search: ['x.name', 'x.address', 'p.name', db.raw(textSql(db, 'x.employee_no'))],
    sort: { id: 'x.id', employeeNo: 'x.employee_no', name: 'x.name', post: 'p.name', joiningDate: 'x.joining_date' },
    defaultSort: 'x.employee_no',
    check: async (gpId, b) => {
      await mustExist('n13_posts', gpId, b.postId, 'postId', 'हुद्दा अस्तित्वात नाही');
      await mustExist('m_tax_types', null, b.taxTypeId, 'taxTypeId', 'खाते अस्तित्वात नाही');
    },
    option: (r) => ({ id: r.id, label: `${r.employee_no}. ${r.name} — ${r.post_name}` }),
    refs: [['n13_pay_scales', 'employee_id'], ['n21_salaries', 'employee_id', false]],
  },
  {
    path: 'n13-pay',
    perm: C.PERM.n13,
    table: 'n13_pay_scales',
    noun: 'वेतनमान',
    autoNo: 'pay_no',
    join: (qb) => qb.join('n13_employees as e', 'e.id', 'x.employee_id'),
    extraSelect: ['e.name as employee_name', 'e.employee_no'],
    body: z.object({
      employeeId: id('कर्मचारी निवडा'),
      pay: money('वेतन लिहा').refine((v) => v > 0, 'वेतन ० पेक्षा जास्त हवे'),
      remarks: optStr(255),
      effectiveDate: date('दिनांक निवडा'),
      incrementPeriod: optStr(60),
    }),
    cols: (b) => ({ employee_id: b.employeeId, pay: b.pay, remarks: b.remarks, effective_date: b.effectiveDate, increment_period: b.incrementPeriod }),
    toApi: (r) => ({ id: r.id, payNo: r.pay_no, employeeId: r.employee_id, employee: r.employee_name, pay: num(r.pay), remarks: r.remarks, effectiveDate: r.effective_date, incrementPeriod: r.increment_period, ...audit(r) }),
    search: ['e.name', 'x.remarks', db.raw(textSql(db, 'x.pay_no'))],
    sort: { id: 'x.id', payNo: 'x.pay_no', employee: 'e.name', pay: 'x.pay', effectiveDate: 'x.effective_date' },
    defaultSort: 'x.pay_no',
    check: async (gpId, b) => mustExist('n13_employees', gpId, b.employeeId, 'employeeId', 'कर्मचारी अस्तित्वात नाही'),
    option: (r) => ({ id: r.id, label: `${r.employee_name} — ₹${num(r.pay)}` }),
    refs: [],
  },
  {
    path: 'n13-sanctioned',
    perm: C.PERM.n13,
    table: 'n13_sanctioned_posts',
    noun: 'मंजूर पद',
    autoNo: 'sr_no',
    body: z.object({
      orderNo: reqStr(60, 'आदेश क्रमांक आवश्यक'),
      orderDate: date('आदेश दिनांक निवडा'),
      postName: reqStr(120, 'पदनाव आवश्यक'),
      postCount: count('पदांची संख्या लिहा'),
      payScale: reqStr(120, 'मंजूर वेतनश्रेणी आवश्यक'),
      sanctionedPosts: count('मंजूर पदे लिहा'),
      appointmentType: oneOf(APPOINTMENT, 'नेमणुकीचा प्रकार निवडा'),
    }),
    cols: (b) => ({ order_no: b.orderNo, order_date: b.orderDate, post_name: b.postName, post_count: b.postCount, pay_scale: b.payScale, sanctioned_posts: b.sanctionedPosts, appointment_type: b.appointmentType }),
    toApi: (r) => ({ id: r.id, srNo: r.sr_no, orderNo: r.order_no, orderDate: r.order_date, postName: r.post_name, postCount: r.post_count, payScale: r.pay_scale, sanctionedPosts: r.sanctioned_posts, appointmentType: r.appointment_type, appointmentTypeLabel: C.labelOf(APPOINTMENT, r.appointment_type), ...audit(r) }),
    search: ['x.post_name', 'x.order_no', 'x.pay_scale'],
    sort: { id: 'x.id', srNo: 'x.sr_no', postName: 'x.post_name', orderDate: 'x.order_date' },
    defaultSort: 'x.sr_no',
    option: (r) => ({ id: r.id, label: `${r.post_name} (${r.sanctioned_posts})` }),
    refs: [],
  },
  {
    path: 'n13-appointments',
    perm: C.PERM.n13,
    table: 'n13_appointments',
    noun: 'कर्मचारी श्रेणी नोंद',
    autoNo: 'sr_no',
    join: taxJoin,
    extraSelect: ['tt.name as tax_name'],
    body: z
      .object({
        orderNo: reqStr(60, 'आदेश क्रमांक आवश्यक'),
        orderDate: date('आदेश दिनांक निवडा'),
        postName: reqStr(120, 'पदनाव आवश्यक'),
        postCount: count('पदांची संख्या लिहा'),
        payScale: reqStr(120, 'मंजूर वेतनश्रेणी आवश्यक'),
        sanctionedPosts: count('मंजूर पदे लिहा'),
        appointmentType: oneOf(APPOINTMENT, 'नेमणुकीचा प्रकार निवडा'),
        pay: money('वेतन लिहा'),
        appointmentDate: date('नियुक्तीचा दिनांक निवडा'),
        vacantPosts: count('रिक्त पदे लिहा'),
        employeeName: reqStr(150, 'नियुक्त केलेल्या कर्मचाऱ्याचे नाव आवश्यक'),
        address: reqStr(255, 'पत्ता आवश्यक'),
        taxTypeId: id('खाते निवडा'),
      })
      .superRefine((b, ctx) => {
        if (b.vacantPosts > b.sanctionedPosts) ctx.addIssue({ code: 'custom', path: ['vacantPosts'], message: 'रिक्त पदे मंजूर पदांपेक्षा जास्त असू शकत नाहीत' });
        if (b.appointmentDate < b.orderDate) ctx.addIssue({ code: 'custom', path: ['appointmentDate'], message: 'नियुक्तीचा दिनांक आदेश दिनांकानंतरचा हवा' });
      }),
    cols: (b) => ({
      order_no: b.orderNo, order_date: b.orderDate, post_name: b.postName, post_count: b.postCount, pay_scale: b.payScale, sanctioned_posts: b.sanctionedPosts, appointment_type: b.appointmentType,
      pay: b.pay, appointment_date: b.appointmentDate, vacant_posts: b.vacantPosts, employee_name: b.employeeName, address: b.address, tax_type_id: b.taxTypeId,
    }),
    toApi: (r) => ({
      id: r.id, srNo: r.sr_no, orderNo: r.order_no, orderDate: r.order_date, postName: r.post_name, postCount: r.post_count, payScale: r.pay_scale, sanctionedPosts: r.sanctioned_posts,
      appointmentType: r.appointment_type, appointmentTypeLabel: C.labelOf(APPOINTMENT, r.appointment_type), pay: num(r.pay), appointmentDate: r.appointment_date, vacantPosts: r.vacant_posts,
      employeeName: r.employee_name, address: r.address, taxTypeId: r.tax_type_id, taxType: r.tax_name, ...audit(r),
    }),
    search: ['x.post_name', 'x.order_no', 'x.employee_name'],
    sort: { id: 'x.id', srNo: 'x.sr_no', postName: 'x.post_name', employeeName: 'x.employee_name', appointmentDate: 'x.appointment_date' },
    defaultSort: 'x.sr_no',
    check: async (gpId, b) => mustExist('m_tax_types', null, b.taxTypeId, 'taxTypeId', 'खाते अस्तित्वात नाही'),
    option: (r) => ({ id: r.id, label: `${r.post_name} — ${r.employee_name}` }),
    refs: [],
  },
);

/* ---- नमुना १४ — तिकिटांची नोंदणी ---- */
DEFS.push({
  path: 'n14-stamp-types',
  perm: C.PERM.n14,
  table: 'n14_stamp_types',
  noun: 'तिकीट प्रकार',
  body: z.object({
    name: reqStr(120, 'तिकिटाचे नाव आवश्यक'),
    denomination: z.coerce.number({ message: 'दर्शनी किंमत लिहा' }).gt(0, 'दर्शनी किंमत ० पेक्षा जास्त हवी').max(100000, 'किंमत खूप मोठी आहे').multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
  }),
  cols: (b) => ({ name: b.name, denomination: b.denomination }),
  toApi: (r) => ({ id: r.id, name: r.name, denomination: num(r.denomination), ...audit(r) }),
  search: ['x.name'],
  sort: { id: 'x.id', name: 'x.name', denomination: 'x.denomination' },
  defaultSort: 'x.denomination',
  unique: async (gpId, b, exclude) => {
    const q = db('n14_stamp_types').where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
    if (exclude) q.whereNot('id', exclude);
    if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: 'हा तिकीट प्रकार आधीच नोंदवलेला आहे' }]);
  },
  // the face value is printed on the stamp: once a kind has entries it is fixed (a new value is a new kind)
  check: async (gpId, b, exclude) => {
    if (!exclude) return;
    const cur = await db('n14_stamp_types').where('id', exclude).first('denomination');
    if (cur && num(cur.denomination) !== b.denomination && (await db('n14_entries').where('stamp_type_id', exclude).whereNull('deleted_at').first('id'))) {
      throw ApiError.validation([{ field: 'denomination', message: 'या तिकिटाच्या नोंदी आहेत — किंमत बदलता येत नाही; नवीन तिकीट प्रकार जोडा' }]);
    }
  },
  option: (r) => ({ id: r.id, label: `${r.name} (₹${num(r.denomination)})`, denomination: num(r.denomination) }),
  refs: [['n14_entries', 'stamp_type_id']],
});

/* ---- नमुना १५ — पावती पुस्तके / सामान साठा व वितरण ---- */
const ISSUED_SQL = '(select coalesce(sum(i.quantity),0) from n15_issues i where i.stock_id = x.id and i.deleted_at is null)';
const qty = (msg) => z.coerce.number({ message: msg }).int(msg).min(1, msg).max(1000000, msg);
const stockLabel = (r) => `${r.sr_no}. ${r.item_name} — बांधणी ${r.binding_no}`;
DEFS.push(
  {
    path: 'n15-stock',
    perm: C.PERM.n15,
    table: 'n15_stock',
    noun: 'साठा नोंद',
    autoNo: 'sr_no',
    join: (qb) => qb.join('gp_items as it', 'it.id', 'x.item_id').join('financial_years as f', 'f.id', 'x.financial_year_id'),
    extraSelect: ['it.name as item_name', 'f.label as f_label', db.raw(`${ISSUED_SQL} as issued`)],
    filters: { financialYearId: optionalId },
    applyFilters: (qb, q) => { if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId); },
    body: z.object({
      purchaseDate: date('खरेदी दिनांक निवडा'),
      financialYearId: id('आर्थिक वर्ष निवडा'),
      itemId: id('पा.पु./सामान प्रकार निवडा'),
      bindingNo: reqStr(60, 'पं.स. बांधणी क्रमांक आवश्यक'),
      quantity: qty('संख्या किमान १'),
      remarks: optStr(255),
    }),
    cols: (b) => ({ purchase_date: b.purchaseDate, financial_year_id: b.financialYearId, item_id: b.itemId, binding_no: b.bindingNo, quantity: b.quantity, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, srNo: r.sr_no, purchaseDate: r.purchase_date, financialYearId: r.financial_year_id, financialYear: r.f_label, itemId: r.item_id, item: r.item_name,
      bindingNo: r.binding_no, quantity: r.quantity, issued: Number(r.issued) || 0, balance: r.quantity - (Number(r.issued) || 0), remarks: r.remarks, ...audit(r),
    }),
    search: ['it.name', 'x.binding_no', 'x.remarks', db.raw(textSql(db, 'x.sr_no'))],
    sort: { id: 'x.id', srNo: 'x.sr_no', purchaseDate: 'x.purchase_date', item: 'it.name' },
    defaultSort: 'x.sr_no',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await mustExist('gp_items', gpId, b.itemId, 'itemId', 'वस्तू अस्तित्वात नाही');
      const fy = await db('financial_years').where('id', b.financialYearId).first('start_date', 'end_date', 'label');
      if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      if (b.purchaseDate < String(fy.start_date).slice(0, 10) || b.purchaseDate > String(fy.end_date).slice(0, 10)) throw ApiError.validation([{ field: 'purchaseDate', message: `खरेदी दिनांक आर्थिक वर्ष ${fy.label} मधील हवा` }]);
      if (exclude) {
        const issued = num((await db('n15_issues').where('stock_id', exclude).whereNull('deleted_at').sum('quantity as q').first()).q);
        if (b.quantity < issued) throw ApiError.validation([{ field: 'quantity', message: `यातून ${issued} आधीच वितरित — संख्या त्यापेक्षा कमी करता येत नाही` }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${stockLabel(r)} (शिल्लक ${r.quantity - (Number(r.issued) || 0)})`, balance: r.quantity - (Number(r.issued) || 0) }),
    refs: [['n15_issues', 'stock_id']],
  },
  {
    path: 'n15-issues',
    perm: C.PERM.n15,
    table: 'n15_issues',
    noun: 'वितरण नोंद',
    join: (qb) => qb.join('n15_stock as s', 's.id', 'x.stock_id').join('gp_items as it', 'it.id', 's.item_id').join('m_fund_names as fn', 'fn.id', 'x.fund_id'),
    extraSelect: ['s.sr_no as stock_no', 's.binding_no', 'it.name as item_name', 'fn.name as fund_name'],
    filters: { fundId: optionalId },
    applyFilters: (qb, q) => { if (q.fundId) qb.where('x.fund_id', q.fundId); },
    body: z
      .object({
        fundId: id('फंडाचे नाव निवडा'),
        stockId: id('पा.पु/सामान नोंदणी निवडा'),
        issueDate: date('वितरण दिनांक निवडा'),
        quantity: qty('संख्या किमान १'),
        bookNo: z.preprocess(blank, z.string().trim().regex(/^[0-9A-Za-z-]{1,20}$/, 'बुक नंबर (अंक/अक्षरे)').optional()).transform((v) => v ?? null),
        fromNo: z.preprocess(blank, z.coerce.number().int().min(1).max(99_999_999).optional()).transform((v) => v ?? null),
        toNo: z.preprocess(blank, z.coerce.number().int().min(1).max(99_999_999).optional()).transform((v) => v ?? null),
        issuedTo: reqStr(150, 'दिलेल्या व्यक्तीचे नाव आवश्यक'),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if ((b.fromNo === null) !== (b.toNo === null)) ctx.addIssue({ code: 'custom', path: [b.fromNo === null ? 'fromNo' : 'toNo'], message: 'पावती पासून व पर्यंत दोन्ही भरा' });
        if (b.fromNo !== null && b.toNo !== null && b.toNo < b.fromNo) ctx.addIssue({ code: 'custom', path: ['toNo'], message: '"पर्यंत" क्रमांक "पासून" पेक्षा कमी नसावा' });
      }),
    cols: (b) => ({ fund_id: b.fundId, stock_id: b.stockId, issue_date: b.issueDate, quantity: b.quantity, book_no: b.bookNo, from_no: b.fromNo, to_no: b.toNo, issued_to: b.issuedTo, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, fundId: r.fund_id, fund: r.fund_name, stockId: r.stock_id, stock: `${r.stock_no}. ${r.item_name} — बांधणी ${r.binding_no}`, stockNo: r.stock_no, item: r.item_name,
      issueDate: r.issue_date, quantity: r.quantity, bookNo: r.book_no, fromNo: r.from_no, toNo: r.to_no, receipts: r.from_no ? r.to_no - r.from_no + 1 : null, issuedTo: r.issued_to, remarks: r.remarks, ...audit(r),
    }),
    search: ['x.issued_to', 'it.name', 'x.book_no', 'x.remarks'],
    sort: { id: 'x.id', issueDate: 'x.issue_date', issuedTo: 'x.issued_to', item: 'it.name' },
    defaultSort: 'x.issue_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      const s = await db('n15_stock').where({ id: b.stockId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id', 'quantity', 'purchase_date');
      if (!s) throw ApiError.validation([{ field: 'stockId', message: 'साठा नोंद सापडली नाही' }]);
      if (b.issueDate < String(s.purchase_date).slice(0, 10)) throw ApiError.validation([{ field: 'issueDate', message: 'वितरण दिनांक खरेदी दिनांकानंतरचा हवा' }]);
      const q = db('n15_issues').where('stock_id', b.stockId).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      const issued = num((await q.sum('quantity as q').first()).q);
      if (issued + b.quantity > s.quantity) throw ApiError.validation([{ field: 'quantity', message: `या साठ्यात फक्त ${s.quantity - issued} शिल्लक आहेत` }]);
      // the same receipt numbers can't go to two people
      if (b.fromNo !== null) {
        const clash = db('n15_issues').where({ grampanchayat_id: gpId, book_no: b.bookNo }).whereNull('deleted_at').whereNotNull('from_no').where('from_no', '<=', b.toNo).where('to_no', '>=', b.fromNo);
        if (exclude) clash.whereNot('id', exclude);
        if (await clash.first('id')) throw ApiError.validation([{ field: 'fromNo', message: 'या पावती क्रमांकांपैकी काही आधीच दुसऱ्याला दिलेले आहेत' }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.item_name} → ${r.issued_to}` }),
    refs: [],
  },
);

/* ---- नमुना १६ — जडवस्तू साठा व विल्हेवाट ---- */
const DISPOSED_SQL = '(select coalesce(sum(d.quantity),0) from n16_disposals d where d.stock_id = x.id and d.deleted_at is null)';
const DISPOSAL_MODES = [
  { value: 'auction', label: 'लिलाव / विक्री' },
  { value: 'write_off', label: 'निर्लेखन' },
  { value: 'transfer', label: 'हस्तांतरण' },
  { value: 'destroyed', label: 'नष्ट केले' },
  { value: 'other', label: 'इतर' },
];
const inYear = async (fyId, d, field, what) => {
  const fy = await db('financial_years').where('id', fyId).first('start_date', 'end_date', 'label');
  if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  if (d < String(fy.start_date).slice(0, 10) || d > String(fy.end_date).slice(0, 10)) throw ApiError.validation([{ field, message: `${what} आर्थिक वर्ष ${fy.label} मधील हवा` }]);
};
DEFS.push(
  {
    path: 'n16-stock',
    perm: C.PERM.n16,
    table: 'n16_stock',
    noun: 'जडवस्तू नोंद',
    autoNo: 'sr_no',
    join: (qb) => qb.join('gp_items as it', 'it.id', 'x.item_id').join('financial_years as f', 'f.id', 'x.financial_year_id').leftJoin('n12_vouchers as v', 'v.id', 'x.voucher_id'),
    extraSelect: ['it.name as item_name', 'f.label as f_label', 'v.voucher_no', db.raw(`${DISPOSED_SQL} as disposed`)],
    filters: { financialYearId: optionalId },
    applyFilters: (qb, q) => { if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId); },
    body: z.object({
      purchaseDate: date('खरेदी दिनांक निवडा'),
      financialYearId: id('आर्थिक वर्ष निवडा'),
      deadStockNo: reqStr(60, 'डेडस्टोक क्रमांक आवश्यक'),
      itemId: id('जिन्नसाचे नाव निवडा'),
      rate: z.coerce.number({ message: 'दर लिहा' }).gt(0, 'दर ० पेक्षा जास्त हवा').max(9_999_999_999).multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
      quantity: z.coerce.number({ message: 'संख्या लिहा' }).int('संख्या पूर्णांक हवी').min(1, 'संख्या किमान १').max(1000000),
      voucherId: optId,
      remarks: optStr(255),
    }),
    cols: (b) => ({ purchase_date: b.purchaseDate, financial_year_id: b.financialYearId, dead_stock_no: b.deadStockNo, item_id: b.itemId, rate: b.rate, quantity: b.quantity, value: Math.round(b.rate * 100 * b.quantity) / 100, voucher_id: b.voucherId, remarks: b.remarks }),
    toApi: (r) => {
      const disposed = Number(r.disposed) || 0;
      return {
        id: r.id, srNo: r.sr_no, purchaseDate: r.purchase_date, financialYearId: r.financial_year_id, financialYear: r.f_label, deadStockNo: r.dead_stock_no, itemId: r.item_id, item: r.item_name,
        rate: num(r.rate), quantity: r.quantity, value: num(r.value), voucherId: r.voucher_id, voucherNo: r.voucher_no, disposed, balance: r.quantity - disposed,
        balanceValue: Math.round(num(r.rate) * 100 * (r.quantity - disposed)) / 100, remarks: r.remarks, ...audit(r),
      };
    },
    search: ['it.name', 'x.dead_stock_no', 'x.remarks', db.raw(textSql(db, 'x.sr_no'))],
    sort: { id: 'x.id', srNo: 'x.sr_no', purchaseDate: 'x.purchase_date', item: 'it.name', value: 'x.value' },
    defaultSort: 'x.sr_no',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await mustExist('gp_items', gpId, b.itemId, 'itemId', 'वस्तू अस्तित्वात नाही');
      await inYear(b.financialYearId, b.purchaseDate, 'purchaseDate', 'खरेदी दिनांक');
      if (b.voucherId) {
        const v = await db('n12_vouchers').where({ id: b.voucherId, grampanchayat_id: gpId, expense_type: 'jadvastu' }).whereNull('cancelled_at').whereNotNull('issued_date').first('id');
        if (!v) throw ApiError.validation([{ field: 'voucherId', message: 'जडवस्तू प्रकारचे दिलेले प्रमाणक निवडा' }]);
      }
      if (exclude) {
        const gone = num((await db('n16_disposals').where('stock_id', exclude).whereNull('deleted_at').sum('quantity as q').first()).q);
        if (b.quantity < gone) throw ApiError.validation([{ field: 'quantity', message: `यातील ${gone} ची विल्हेवाट झाली आहे — संख्या त्यापेक्षा कमी करता येत नाही` }]);
      }
    },
    option: (r) => {
      const left = r.quantity - (Number(r.disposed) || 0);
      return { id: r.id, label: `${r.sr_no}. ${r.item_name} — डेडस्टोक ${r.dead_stock_no} (शिल्लक ${left})`, balance: left };
    },
    refs: [['n16_disposals', 'stock_id']],
  },
  {
    path: 'n16-disposals',
    perm: C.PERM.n16,
    table: 'n16_disposals',
    noun: 'विल्हेवाट नोंद',
    join: (qb) => qb.join('n16_stock as s', 's.id', 'x.stock_id').join('gp_items as it', 'it.id', 's.item_id').join('financial_years as f', 'f.id', 'x.financial_year_id'),
    extraSelect: ['s.sr_no as stock_no', 's.purchase_date', 's.quantity as stock_qty', 'it.name as item_name', 'f.label as f_label',
      db.raw('(s.quantity - (select coalesce(sum(d2.quantity),0) from n16_disposals d2 where d2.stock_id = s.id and d2.deleted_at is null)) as stock_left')],
    filters: { financialYearId: optionalId },
    applyFilters: (qb, q) => { if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId); },
    body: z.object({
      financialYearId: id('आर्थिक वर्ष निवडा'),
      disposalDate: date('विल्हेवाट दिनांक निवडा'),
      stockId: id('खरेदी क्रमांक निवडा'),
      quantity: z.coerce.number({ message: 'विल्हेवाट संख्या लिहा' }).int('संख्या पूर्णांक हवी').min(1, 'संख्या किमान १').max(1000000),
      recoveredAmount: money('वसूल रक्कम लिहा (नसल्यास ०)'),
      orderNo: reqStr(60, 'हुकूम नंबर आवश्यक'),
      mode: oneOf(DISPOSAL_MODES, 'विल्हेवाट प्रकार निवडा'),
      remarks: optStr(255),
    }),
    cols: (b) => ({ financial_year_id: b.financialYearId, disposal_date: b.disposalDate, stock_id: b.stockId, quantity: b.quantity, recovered_amount: b.recoveredAmount, order_no: b.orderNo, mode: b.mode, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, financialYearId: r.financial_year_id, financialYear: r.f_label, disposalDate: r.disposal_date, stockId: r.stock_id, stockNo: r.stock_no, purchaseDate: r.purchase_date, item: r.item_name,
      quantity: r.quantity, recoveredAmount: num(r.recovered_amount), stockLeft: Number(r.stock_left), orderNo: r.order_no, mode: r.mode, modeLabel: C.labelOf(DISPOSAL_MODES, r.mode), remarks: r.remarks, ...audit(r),
    }),
    search: ['it.name', 'x.order_no', 'x.remarks'],
    sort: { id: 'x.id', disposalDate: 'x.disposal_date', item: 'it.name' },
    defaultSort: 'x.disposal_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await inYear(b.financialYearId, b.disposalDate, 'disposalDate', 'विल्हेवाट दिनांक');
      const s = await db('n16_stock').where({ id: b.stockId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id', 'quantity', 'purchase_date');
      if (!s) throw ApiError.validation([{ field: 'stockId', message: 'खरेदी नोंद सापडली नाही' }]);
      if (b.disposalDate < String(s.purchase_date).slice(0, 10)) throw ApiError.validation([{ field: 'disposalDate', message: 'विल्हेवाट दिनांक खरेदी दिनांकानंतरचा हवा' }]);
      const q = db('n16_disposals').where('stock_id', b.stockId).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      const gone = num((await q.sum('quantity as q').first()).q);
      if (gone + b.quantity > s.quantity) throw ApiError.validation([{ field: 'quantity', message: `या खरेदीपैकी फक्त ${s.quantity - gone} शिल्लक आहेत` }]);
    },
    option: (r) => ({ id: r.id, label: `${r.item_name} — ${r.quantity}` }),
    refs: [],
  },
);

/* ---- नमुना १७ — अनामत, कर्जाऊ रकमा व कर्ज ---- */
const DEPOSIT_KINDS = [
  { value: 'security', label: 'अनामत / प्रतिभूती' },
  { value: 'earnest', label: 'बयाणा रक्कम' },
  { value: 'other', label: 'इतर' },
];
const RECOVERY_MODES = [
  { value: 'lump', label: 'एकरकमी' },
  { value: 'installments', label: 'हप्त्याने' },
  { value: 'salary', label: 'वेतनातून कपात' },
];
const LOAN_SOURCES = [
  { value: 'government', label: 'राज्य शासन' },
  { value: 'zilla_parishad', label: 'जिल्हा परिषद' },
  { value: 'bank', label: 'बँक' },
  { value: 'institution', label: 'वित्तीय संस्था' },
  { value: 'other', label: 'इतर' },
];
const amt = (msg) => z.coerce.number({ message: msg }).min(0, msg).max(9_999_999_999).multipleOf(0.01, 'जास्तीत जास्त २ दशांश');
const posAmt = (msg) => amt(msg).refine((v) => v > 0, msg);
const r2 = (v) => Math.round(v * 100) / 100;
/** A date must lie in the chosen financial year. */
const dateInYear = async (fyId, d, field, what) => {
  const f = await db('financial_years').where('id', fyId).first('start_date', 'end_date', 'label');
  if (!f) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
  if (d < String(f.start_date).slice(0, 10) || d > String(f.end_date).slice(0, 10)) throw ApiError.validation([{ field, message: `${what} आर्थिक वर्ष ${f.label} मधील हवा` }]);
};
const fyJoin = (qb) => qb.join('financial_years as f', 'f.id', 'x.financial_year_id');
const yearFilter = { filters: { financialYearId: optionalId }, applyFilters: (qb, q) => { if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId); } };
const REPAID_SQL = (col) => `(select coalesce(sum(p.${col}),0) from n17_repayments p where p.loan_id = x.id and p.deleted_at is null)`;

DEFS.push(
  {
    path: 'n17-deposits',
    perm: C.PERM.n17,
    table: 'n17_deposits',
    noun: 'अनामत नोंद',
    autoNo: 'sr_no',
    join: fyJoin,
    extraSelect: ['f.label as f_label'],
    ...yearFilter,
    body: z
      .object({
        financialYearId: id('आर्थिक वर्ष निवडा'),
        depositDate: date('अनामत दिनांक निवडा'),
        name: reqStr(150, 'नाव आवश्यक'),
        receiptNo: optStr(40),
        kind: oneOf(DEPOSIT_KINDS, 'वसूल प्रकार निवडा'),
        amount: posAmt('रक्कम ० पेक्षा जास्त हवी'),
        refundDate: optDate,
        refundOrder: optStr(120),
        refundAuthority: optStr(150),
        refundedAmount: z.preprocess(blank, amt('परत केलेली रक्कम योग्य नाही').optional()).transform((v) => v ?? 0),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (b.refundedAmount > b.amount) ctx.addIssue({ code: 'custom', path: ['refundedAmount'], message: 'परत केलेली रक्कम अनामत रकमेपेक्षा जास्त असू शकत नाही' });
        if (b.refundedAmount > 0 && !b.refundDate) ctx.addIssue({ code: 'custom', path: ['refundDate'], message: 'परतावा दिनांक निवडा' });
        if (b.refundedAmount > 0 && !b.refundOrder) ctx.addIssue({ code: 'custom', path: ['refundOrder'], message: 'परताव्याचा आदेश लिहा' });
        if (b.refundDate && b.refundDate < b.depositDate) ctx.addIssue({ code: 'custom', path: ['refundDate'], message: 'परतावा दिनांक अनामत दिनांकानंतरचा हवा' });
      }),
    cols: (b) => ({ financial_year_id: b.financialYearId, deposit_date: b.depositDate, name: b.name, receipt_no: b.receiptNo, kind: b.kind, amount: b.amount, refund_date: b.refundDate, refund_order: b.refundOrder, refund_authority: b.refundAuthority, refunded_amount: b.refundedAmount, remarks: b.remarks }),
    toApi: (r) => {
      const amount = num(r.amount);
      const refunded = num(r.refunded_amount);
      return {
        id: r.id, srNo: r.sr_no, financialYearId: r.financial_year_id, financialYear: r.f_label, depositDate: r.deposit_date, name: r.name, receiptNo: r.receipt_no, kind: r.kind, kindLabel: C.labelOf(DEPOSIT_KINDS, r.kind),
        amount, refundDate: r.refund_date, refundOrder: r.refund_order, refundAuthority: r.refund_authority, refundedAmount: refunded, balance: r2(amount - refunded),
        status: refunded <= 0 ? 'ठेवलेली' : refunded < amount ? 'अंशतः परत' : 'परत केली', remarks: r.remarks, ...audit(r),
      };
    },
    search: ['x.name', 'x.receipt_no', 'x.refund_order'],
    sort: { id: 'x.id', srNo: 'x.sr_no', depositDate: 'x.deposit_date', name: 'x.name', amount: 'x.amount' },
    defaultSort: 'x.sr_no',
    defaultOrder: 'desc',
    check: async (gpId, b) => dateInYear(b.financialYearId, b.depositDate, 'depositDate', 'अनामत दिनांक'),
    option: (r) => ({ id: r.id, label: `${r.sr_no}. ${r.name} — ₹${num(r.amount)}` }),
    refs: [],
  },
  {
    path: 'n17-advances',
    perm: C.PERM.n17,
    table: 'n17_advances',
    noun: 'कर्जाऊ रक्कम नोंद',
    autoNo: 'sr_no',
    join: fyJoin,
    extraSelect: ['f.label as f_label'],
    ...yearFilter,
    body: z
      .object({
        financialYearId: id('आर्थिक वर्ष निवडा'),
        advanceDate: date('दिनांक निवडा'),
        personName: reqStr(150, 'इसमाचे नाव आवश्यक'),
        amount: posAmt('रक्कम ० पेक्षा जास्त हवी'),
        details: reqStr(255, 'कर्जाऊ दिलेल्या रकमेचा तपशील आवश्यक'),
        recoveryMode: oneOf(RECOVERY_MODES, 'वसूल प्रकार निवडा'),
        recoveredAmount: z.preprocess(blank, amt('वसूल रक्कम योग्य नाही').optional()).transform((v) => v ?? 0),
        remarks: optStr(255),
      })
      .refine((b) => b.recoveredAmount <= b.amount, { path: ['recoveredAmount'], message: 'वसूल रक्कम दिलेल्या रकमेपेक्षा जास्त असू शकत नाही' }),
    cols: (b) => ({ financial_year_id: b.financialYearId, advance_date: b.advanceDate, person_name: b.personName, amount: b.amount, details: b.details, recovery_mode: b.recoveryMode, recovered_amount: b.recoveredAmount, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, srNo: r.sr_no, financialYearId: r.financial_year_id, financialYear: r.f_label, advanceDate: r.advance_date, personName: r.person_name, amount: num(r.amount), details: r.details,
      recoveryMode: r.recovery_mode, recoveryModeLabel: C.labelOf(RECOVERY_MODES, r.recovery_mode), recoveredAmount: num(r.recovered_amount), balance: r2(num(r.amount) - num(r.recovered_amount)), remarks: r.remarks, ...audit(r),
    }),
    search: ['x.person_name', 'x.details'],
    sort: { id: 'x.id', srNo: 'x.sr_no', advanceDate: 'x.advance_date', personName: 'x.person_name', amount: 'x.amount' },
    defaultSort: 'x.sr_no',
    defaultOrder: 'desc',
    check: async (gpId, b) => dateInYear(b.financialYearId, b.advanceDate, 'advanceDate', 'दिनांक'),
    option: (r) => ({ id: r.id, label: `${r.sr_no}. ${r.person_name} — ₹${num(r.amount)}` }),
    refs: [],
  },
  {
    path: 'n17-loans',
    perm: C.PERM.n17,
    table: 'n17_loans',
    noun: 'कर्ज नोंद',
    autoNo: 'sr_no',
    join: fyJoin,
    extraSelect: ['f.label as f_label', db.raw(`${REPAID_SQL('principal')} as repaid_principal`), db.raw(`${REPAID_SQL('interest')} as repaid_interest`)],
    ...yearFilter,
    body: z
      .object({
        financialYearId: id('आर्थिक वर्ष निवडा'),
        source: oneOf(LOAN_SOURCES, 'कर्ज उभारणीची साधने निवडा'),
        sanctionOrder: reqStr(120, 'कर्ज मंजुरीचा आदेश आवश्यक'),
        sanctionNo: reqStr(60, 'कर्ज मंजुरीचा क्रमांक आवश्यक'),
        sanctionDate: date('कर्ज मंजुरीचा दिनांक निवडा'),
        purpose: reqStr(255, 'कर्जाचे प्रयोजन आवश्यक'),
        amount: posAmt('कर्जाची रक्कम ० पेक्षा जास्त हवी'),
        interestRate: z.coerce.number({ message: 'व्याज दर लिहा' }).min(0, 'व्याज दर ऋण असू शकत नाही').max(100, 'व्याज दर १०० पेक्षा जास्त असू शकत नाही').multipleOf(0.01),
        receivedDate: date('कर्ज मिळाल्याची तारीख निवडा'),
        installments: z.coerce.number({ message: 'हफ्त्यांची संख्या लिहा' }).int().min(1, 'किमान १ हफ्ता').max(600),
        firstDueDate: date('नियत तारीख निवडा'),
        installmentPrincipal: amt('मुद्दल योग्य नाही'),
        installmentInterest: amt('व्याज योग्य नाही'),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (b.receivedDate < b.sanctionDate) ctx.addIssue({ code: 'custom', path: ['receivedDate'], message: 'कर्ज मिळाल्याची तारीख मंजुरीनंतरची हवी' });
        if (b.firstDueDate < b.receivedDate) ctx.addIssue({ code: 'custom', path: ['firstDueDate'], message: 'नियत तारीख कर्ज मिळाल्यानंतरची हवी' });
        if (r2(b.installmentPrincipal * b.installments) > b.amount + 0.01 * b.installments) ctx.addIssue({ code: 'custom', path: ['installmentPrincipal'], message: 'हफ्त्यांचे एकूण मुद्दल कर्जाच्या रकमेपेक्षा जास्त होते' });
      }),
    cols: (b) => ({
      financial_year_id: b.financialYearId, source: b.source, sanction_order: b.sanctionOrder, sanction_no: b.sanctionNo, sanction_date: b.sanctionDate, purpose: b.purpose, amount: b.amount, interest_rate: b.interestRate,
      received_date: b.receivedDate, installments: b.installments, first_due_date: b.firstDueDate, installment_principal: b.installmentPrincipal, installment_interest: b.installmentInterest, remarks: b.remarks,
    }),
    toApi: (r) => {
      const repaid = num(r.repaid_principal);
      return {
        id: r.id, srNo: r.sr_no, financialYearId: r.financial_year_id, financialYear: r.f_label, source: r.source, sourceLabel: C.labelOf(LOAN_SOURCES, r.source), sanctionOrder: r.sanction_order, sanctionNo: r.sanction_no,
        sanctionDate: r.sanction_date, purpose: r.purpose, amount: num(r.amount), interestRate: num(r.interest_rate), receivedDate: r.received_date, installments: r.installments, firstDueDate: r.first_due_date,
        installmentPrincipal: num(r.installment_principal), installmentInterest: num(r.installment_interest), repaidPrincipal: repaid, repaidInterest: num(r.repaid_interest), outstanding: r2(num(r.amount) - repaid), remarks: r.remarks, ...audit(r),
      };
    },
    search: ['x.sanction_order', 'x.sanction_no', 'x.purpose'],
    sort: { id: 'x.id', srNo: 'x.sr_no', sanctionDate: 'x.sanction_date', amount: 'x.amount' },
    defaultSort: 'x.sr_no',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await dateInYear(b.financialYearId, b.receivedDate, 'receivedDate', 'कर्ज मिळाल्याची तारीख');
      if (exclude) {
        const paid = num((await db('n17_repayments').where('loan_id', exclude).whereNull('deleted_at').sum('principal as p').first()).p);
        if (b.amount < paid) throw ApiError.validation([{ field: 'amount', message: `₹${paid} मुद्दल आधीच परत केले आहे — कर्जाची रक्कम त्यापेक्षा कमी करता येत नाही` }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.sanction_order} (क्र. ${r.sanction_no}) — ${C.labelOf(LOAN_SOURCES, r.source)} — ₹${num(r.amount)}` }),
    refs: [['n17_repayments', 'loan_id']],
  },
  {
    path: 'n17-repayments',
    perm: C.PERM.n17,
    table: 'n17_repayments',
    noun: 'कर्ज परतफेड नोंद',
    join: (qb) => qb.join('n17_loans as l', 'l.id', 'x.loan_id'),
    extraSelect: ['l.sanction_order', 'l.sanction_no', 'l.source', 'l.amount as loan_amount'],
    filters: { loanId: optionalId },
    applyFilters: (qb, q) => { if (q.loanId) qb.where('x.loan_id', q.loanId); },
    body: z
      .object({
        loanId: id('कर्ज मंजुरीचा आदेश निवडा'),
        paidDate: date('प्रदान दिनांक निवडा'),
        principal: amt('मुद्दल योग्य नाही'),
        interest: amt('व्याज योग्य नाही'),
        remarks: optStr(255),
      })
      .refine((b) => b.principal + b.interest > 0, { path: ['principal'], message: 'मुद्दल किंवा व्याज भरा' }),
    cols: (b) => ({ loan_id: b.loanId, paid_date: b.paidDate, principal: b.principal, interest: b.interest, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, loanId: r.loan_id, loan: `${r.sanction_order} (क्र. ${r.sanction_no})`, sourceLabel: C.labelOf(LOAN_SOURCES, r.source), paidDate: r.paid_date,
      principal: num(r.principal), interest: num(r.interest), total: r2(num(r.principal) + num(r.interest)), remarks: r.remarks, ...audit(r),
    }),
    search: ['l.sanction_order', 'l.sanction_no', 'x.remarks'],
    sort: { id: 'x.id', paidDate: 'x.paid_date', principal: 'x.principal' },
    defaultSort: 'x.paid_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      const loan = await db('n17_loans').where({ id: b.loanId, grampanchayat_id: gpId }).whereNull('deleted_at').first('amount', 'received_date');
      if (!loan) throw ApiError.validation([{ field: 'loanId', message: 'कर्ज नोंद सापडली नाही' }]);
      if (b.paidDate < String(loan.received_date).slice(0, 10)) throw ApiError.validation([{ field: 'paidDate', message: 'प्रदान दिनांक कर्ज मिळाल्यानंतरचा हवा' }]);
      const q = db('n17_repayments').where('loan_id', b.loanId).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      const paid = num((await q.sum('principal as p').first()).p);
      const left = r2(num(loan.amount) - paid);
      if (b.principal > left) throw ApiError.validation([{ field: 'principal', message: `या कर्जाचे फक्त ₹${left} मुद्दल बाकी आहे` }]);
    },
    option: (r) => ({ id: r.id, label: `${r.sanction_order} — ${String(r.paid_date).slice(0, 10)}` }),
    refs: [],
  },
);

/* ---- नमुना १९ — रोजंदारीवरील कर्मचारी व मजुरी ---- */
const GENDERS = [
  { value: 'female', label: 'स्त्री' },
  { value: 'male', label: 'पुरुष' },
];
DEFS.push(
  {
    path: 'n19-workers',
    perm: C.PERM.n19,
    table: 'n19_workers',
    noun: 'रोजंदारी कर्मचारी',
    join: (qb) => qb.join('n13_posts as p', 'p.id', 'x.post_id'),
    extraSelect: ['p.name as post_name'],
    body: z.object({
      name: reqStr(150, 'कर्मचारी नाव आवश्यक'),
      postId: id('हुद्दा निवडा'),
      gender: oneOf(GENDERS, 'लिंग निवडा'),
      fatherName: reqStr(150, 'वडीलांचे नाव आवश्यक'),
      address: reqStr(255, 'पत्ता आवश्यक'),
    }),
    cols: (b) => ({ name: b.name, post_id: b.postId, gender: b.gender, father_name: b.fatherName, address: b.address }),
    toApi: (r) => ({ id: r.id, name: r.name, postId: r.post_id, post: r.post_name, gender: r.gender, genderLabel: C.labelOf(GENDERS, r.gender), fatherName: r.father_name, address: r.address, ...audit(r) }),
    search: ['x.name', 'x.father_name', 'x.address', 'p.name'],
    sort: { id: 'x.id', name: 'x.name', post: 'p.name' },
    defaultSort: 'x.name',
    check: async (gpId, b) => mustExist('n13_posts', gpId, b.postId, 'postId', 'हुद्दा अस्तित्वात नाही'),
    option: (r) => ({ id: r.id, label: `${r.name} — ${r.post_name}` }),
    refs: [['n19_attendance', 'worker_id'], ['n19_vouchers', 'worker_id', false]],
  },
  {
    path: 'n19-wages',
    perm: C.PERM.n19,
    table: 'n19_wages',
    noun: 'मजुरी',
    autoNo: 'wage_no',
    join: (qb) => qb.join('n13_posts as p', 'p.id', 'x.post_id'),
    extraSelect: ['p.name as post_name'],
    body: z.object({
      postId: id('हुद्दा निवडा'),
      dailyWage: z.coerce.number({ message: 'मजुरी लिहा' }).gt(0, 'मजुरी ० पेक्षा जास्त हवी').max(100000, 'मजुरी खूप जास्त आहे').multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
    }),
    cols: (b) => ({ post_id: b.postId, daily_wage: b.dailyWage }),
    toApi: (r) => ({ id: r.id, wageNo: r.wage_no, postId: r.post_id, post: r.post_name, dailyWage: num(r.daily_wage), ...audit(r) }),
    search: ['p.name'],
    sort: { id: 'x.id', wageNo: 'x.wage_no', post: 'p.name', dailyWage: 'x.daily_wage' },
    defaultSort: 'x.wage_no',
    unique: async (gpId, b, exclude) => {
      await mustExist('n13_posts', gpId, b.postId, 'postId', 'हुद्दा अस्तित्वात नाही');
      const q = db('n19_wages').where({ grampanchayat_id: gpId, post_id: b.postId }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'postId', message: 'या हुद्द्याची मजुरी आधीच ठरवलेली आहे — ती बदला' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.post_name} — ₹${num(r.daily_wage)}/दिवस` }),
    refs: [],
  },
);
// a हुद्दा used by daily-wage workers or wage rates can't be deleted either
DEFS.find((d) => d.path === 'n13-posts').refs.push(['n19_workers', 'post_id'], ['n19_wages', 'post_id']);

/* ---- नमुना २० — कामे: मास्टर्स, अंदाज, निविदा, मोजमाप वही ---- */
const WORK_CATEGORIES = [
  { value: 'construction', label: 'नवीन बांधकाम' },
  { value: 'repair', label: 'दुरुस्ती' },
  { value: 'road', label: 'रस्ता' },
  { value: 'water', label: 'पाणीपुरवठा' },
  { value: 'building', label: 'इमारत' },
  { value: 'other', label: 'इतर' },
];
const CONTRACTOR_CATEGORIES = [
  { value: 'zp', label: 'जिल्हा परिषद नोंदणीकृत कंत्राटदार' },
  { value: 'pwd', label: 'PWD नोंदणीकृत कंत्राटदार' },
  { value: 'unemployed_engineer', label: 'सुशिक्षित बेरोजगार अभियंता' },
  { value: 'labour_society', label: 'मजूर सहकारी संस्था' },
  { value: 'other', label: 'इतर' },
];
const TENDER_STATUS = [
  { value: 'open', label: 'प्रक्रियेत' },
  { value: 'awarded', label: 'मंजूर (कार्यारंभ)' },
  { value: 'cancelled', label: 'रद्द' },
];
const SCHEME_TYPES = [
  { value: 'central', label: 'केंद्र' },
  { value: 'state', label: 'राज्य' },
  { value: 'own', label: 'स्वनिधी' },
];
const FUND_TYPES = [
  { value: 'untied', label: 'अबंधित निधी' },
  { value: 'tied', label: 'बंधित निधी' },
];
const WORK_FOR = [
  { value: 'public', label: 'सार्वजनिक' },
  { value: 'women', label: 'महिला' },
  { value: 'youth', label: 'युवक' },
  { value: 'children', label: 'बालक' },
  { value: 'disabled', label: 'दिव्यांग' },
  { value: 'senior', label: 'ज्येष्ठ नागरिक' },
  { value: 'men', label: 'पुरुष' },
  { value: 'other', label: 'इतर' },
];
const WORK_OUTPUTS = [
  { value: 'asset', label: 'मालमत्ता निर्माण होणार' },
  { value: 'no_asset', label: 'मालमत्ता निर्माण होणार नाही' },
];
const optOf = (list) => z.preprocess(blank, z.enum(C.values(list)).optional()).transform((v) => v ?? null);
const optFile = z.preprocess(blank, z.string().regex(FILE_NAME, 'फाईल पुन्हा निवडा').optional()).transform((v) => v ?? null);
const workLabel = (r) => `${r.work_sr}. ${r.work_name}`;
const workJoin = (qb) => qb.join('n20_works as wk', 'wk.id', 'x.work_id');
const WORK_COLS = ['wk.sr_no as work_sr', 'wk.name as work_name'];
const workFilter = { filters: { workId: optionalId }, applyFilters: (qb, q) => { if (q.workId) qb.where('x.work_id', q.workId); } };
const optDec = (max, msg) => z.preprocess(blank, z.coerce.number({ message: msg }).gt(0, msg).max(max).optional()).transform((v) => v ?? null);
/** Latest bill date of a work (measurements on or before it are billed and locked). */
const lastBillDate = async (workId) => {
  const b = await db('n20_bills').where('work_id', workId).whereNull('deleted_at').max('bill_date as d').first();
  return b?.d ? String(b.d).slice(0, 10) : null;
};
const estimateOf = (gpId, workId) => db('n20_estimates').where({ grampanchayat_id: gpId, work_id: workId }).whereNull('deleted_at').first('id', 'estimate_date', 'amount');

DEFS.push(
  {
    path: 'n20-works',
    perm: C.PERM.n20,
    table: 'n20_works',
    noun: 'काम',
    autoNo: 'sr_no',
    body: z.object({
      category: oneOf(WORK_CATEGORIES, 'कामाचा प्रकार निवडा'),
      name: reqStr(255, 'कामाचे नाव आवश्यक'),
      schemeType: optOf(SCHEME_TYPES),
      schemeName: optStr(200),
      component: optStr(150),
      fundType: optOf(FUND_TYPES),
      details: optStr(2000),
      beneficiary: optOf(WORK_FOR),
      startDate: optDate,
      durationText: optStr(60),
      estimatedCost: optMoney,
      output: optOf(WORK_OUTPUTS),
      remarks: optStr(255),
    }),
    cols: (b) => ({
      category: b.category, name: b.name, scheme_type: b.schemeType, scheme_name: b.schemeName, component: b.component, fund_type: b.fundType, details: b.details,
      beneficiary: b.beneficiary, start_date: b.startDate, duration_text: b.durationText, estimated_cost: b.estimatedCost, output: b.output, remarks: b.remarks,
    }),
    toApi: (r) => ({
      id: r.id, srNo: r.sr_no, category: r.category, categoryLabel: C.labelOf(WORK_CATEGORIES, r.category), name: r.name, schemeType: r.scheme_type, schemeTypeLabel: C.labelOf(SCHEME_TYPES, r.scheme_type),
      schemeName: r.scheme_name, component: r.component, fundType: r.fund_type, details: r.details, beneficiary: r.beneficiary, startDate: r.start_date, durationText: r.duration_text,
      estimatedCost: num(r.estimated_cost), output: r.output, remarks: r.remarks, ...audit(r),
    }),
    search: ['x.name', 'x.remarks'],
    sort: { id: 'x.id', srNo: 'x.sr_no', name: 'x.name' },
    defaultSort: 'x.sr_no',
    option: (r) => ({ id: r.id, label: `${r.sr_no}. ${r.name}` }),
    refs: [['n20_estimates', 'work_id'], ['n20_tenders', 'work_id'], ['n20_measurements', 'work_id'], ['n20_bills', 'work_id'], ['work_approvals', 'work_id'], ['work_status', 'work_id'], ['work_payments', 'work_id']],
  },
  {
    path: 'n20-contractors',
    perm: C.PERM.n20,
    table: 'n20_contractors',
    noun: 'ठेकेदार',
    body: z.object({
      category: oneOf(CONTRACTOR_CATEGORIES, 'ठेकेदार प्रकार निवडा'),
      name: reqStr(150, 'कंत्राटदाराचे नाव आवश्यक'),
      address: reqStr(255, 'पत्ता आवश्यक'),
      licenceNo: reqStr(60, 'परवाना क्रमांक आवश्यक'),
      mobile: z.string({ message: 'मोबाईल क्रमांक आवश्यक' }).trim().regex(/^[6-9]\d{9}$/, 'मोबाईल क्रमांक १० अंकी (6-9 ने सुरू)'),
      email: z.preprocess(blank, z.string().trim().toLowerCase().email('ई-मेल योग्य नाही').max(150).optional()).transform((v) => v ?? null),
      pan: z.preprocess(blank, z.string().trim().toUpperCase().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'पॅन क्रमांक योग्य नाही (उदा. ABCDE1234F)').optional()).transform((v) => v ?? null),
      gstin: z.preprocess(blank, z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'जीएसटी क्रमांक योग्य नाही (१५ अक्षरे)').optional()).transform((v) => v ?? null),
      aadhaar: z.preprocess(blank, z.string().trim().regex(/^\d{12}$/, 'आधार क्रमांक १२ अंकी').optional()).transform((v) => v ?? null),
      bankName: optStr(150),
      accountNo: z.preprocess(blank, z.string().trim().regex(/^\d{6,30}$/, 'खाते क्रमांक फक्त अंकात लिहा').optional()).transform((v) => v ?? null),
      ifsc: z.preprocess(blank, z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'IFSC कोड योग्य नाही (उदा. SBIN0001234)').optional()).transform((v) => v ?? null),
    }),
    cols: (b) => ({ category: b.category, name: b.name, address: b.address, licence_no: b.licenceNo, mobile: b.mobile, email: b.email, pan: b.pan, gstin: b.gstin, aadhaar: b.aadhaar, bank_name: b.bankName, account_no: b.accountNo, ifsc: b.ifsc }),
    toApi: (r) => ({ id: r.id, category: r.category, categoryLabel: C.labelOf(CONTRACTOR_CATEGORIES, r.category), name: r.name, address: r.address, licenceNo: r.licence_no, mobile: r.mobile, email: r.email, pan: r.pan, gstin: r.gstin, aadhaar: r.aadhaar, bankName: r.bank_name, accountNo: r.account_no, ifsc: r.ifsc, ...audit(r) }),
    search: ['x.name', 'x.mobile', 'x.licence_no', 'x.pan', 'x.gstin'],
    sort: { id: 'x.id', name: 'x.name' },
    defaultSort: 'x.name',
    unique: async (gpId, b, exclude) => {
      const q = db('n20_contractors').where({ grampanchayat_id: gpId, licence_no: b.licenceNo }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'licenceNo', message: 'हा परवाना क्रमांक आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.name} (${r.licence_no})` }),
    refs: [['n20_tenders', 'contractor_id'], ['work_payments', 'contractor_id']],
  },
  {
    path: 'n20-estimates',
    perm: C.PERM.n20,
    table: 'n20_estimates',
    noun: 'कामाचा अंदाज',
    join: (qb) => workJoin(qb).join('financial_years as f', 'f.id', 'x.financial_year_id').join('m_fund_names as fn', 'fn.id', 'x.fund_id').join('m_up_lekhashirsh as ac', 'ac.id', 'x.account_id'),
    extraSelect: [...WORK_COLS, 'f.label as f_label', 'fn.name as fund_name', 'ac.name as account_name'],
    ...workFilter,
    body: z
      .object({
        workId: id('काम निवडा'),
        estimateNo: reqStr(60, 'अंदाजपत्रक क्रमांक आवश्यक'),
        estimateDate: date('अंदाजपत्रक दिनांक निवडा'),
        financialYearId: id('आर्थिक वर्ष निवडा'),
        fundId: id('योजना निवडा'),
        accountId: id('खाते निवडा'),
        amount: z.coerce.number({ message: 'अंदाजित रक्कम लिहा' }).gt(0, 'अंदाजित रक्कम ० पेक्षा जास्त हवी').max(9_999_999_999).multipleOf(0.01),
        tsNo: optStr(60), tsDate: optDate, tsAuthority: optStr(150),
        asNo: optStr(60), asDate: optDate, asAuthority: optStr(150),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (b.tsNo && !b.tsDate) ctx.addIssue({ code: 'custom', path: ['tsDate'], message: 'तांत्रिक मंजुरी दिनांक निवडा' });
        if (b.asNo && !b.asDate) ctx.addIssue({ code: 'custom', path: ['asDate'], message: 'प्रशासकीय मंजुरी दिनांक निवडा' });
        if (b.tsDate && b.tsDate < b.estimateDate) ctx.addIssue({ code: 'custom', path: ['tsDate'], message: 'मंजुरी अंदाजपत्रकानंतरची हवी' });
        if (b.asDate && b.asDate < b.estimateDate) ctx.addIssue({ code: 'custom', path: ['asDate'], message: 'मंजुरी अंदाजपत्रकानंतरची हवी' });
      }),
    cols: (b) => ({ work_id: b.workId, estimate_no: b.estimateNo, estimate_date: b.estimateDate, financial_year_id: b.financialYearId, fund_id: b.fundId, account_id: b.accountId, amount: b.amount, ts_no: b.tsNo, ts_date: b.tsDate, ts_authority: b.tsAuthority, as_no: b.asNo, as_date: b.asDate, as_authority: b.asAuthority, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, workId: r.work_id, work: workLabel(r), estimateNo: r.estimate_no, estimateDate: r.estimate_date, financialYearId: r.financial_year_id, financialYear: r.f_label, fundId: r.fund_id, fund: r.fund_name,
      accountId: r.account_id, account: r.account_name, amount: num(r.amount), tsNo: r.ts_no, tsDate: r.ts_date, tsAuthority: r.ts_authority, asNo: r.as_no, asDate: r.as_date, asAuthority: r.as_authority,
      sanctioned: Boolean(r.ts_no && r.as_no), remarks: r.remarks, ...audit(r),
    }),
    search: ['wk.name', 'x.estimate_no', 'x.ts_no', 'x.as_no'],
    sort: { id: 'x.id', estimateDate: 'x.estimate_date', work: 'wk.name', amount: 'x.amount' },
    defaultSort: 'x.estimate_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await mustExist('n20_works', gpId, b.workId, 'workId', 'काम सापडले नाही');
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'योजना सापडली नाही');
      const acc = await db('m_up_lekhashirsh').where('id', b.accountId).whereNull('deleted_at').first('transaction_type');
      if (!acc) throw ApiError.validation([{ field: 'accountId', message: 'खाते सापडले नाही' }]);
      if (acc.transaction_type && acc.transaction_type !== 'kharch') throw ApiError.validation([{ field: 'accountId', message: 'खर्च प्रकारचे खाते निवडा' }]);
      const fy = await db('financial_years').where('id', b.financialYearId).first('start_date', 'end_date', 'label');
      if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      if (b.estimateDate < String(fy.start_date).slice(0, 10) || b.estimateDate > String(fy.end_date).slice(0, 10)) throw ApiError.validation([{ field: 'estimateDate', message: `दिनांक आर्थिक वर्ष ${fy.label} मधील हवा` }]);
      const dup = db('n20_estimates').where({ grampanchayat_id: gpId, work_id: b.workId }).whereNull('deleted_at');
      if (exclude) dup.whereNot('id', exclude);
      if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'workId', message: 'या कामाचा अंदाज आधीच आहे — तो बदला' }]);
    },
    option: (r) => ({ id: r.id, label: `${workLabel(r)} — ₹${num(r.amount)}` }),
    refs: [],
  },
  {
    path: 'n20-tenders',
    perm: C.PERM.n20,
    table: 'n20_tenders',
    noun: 'निविदा',
    join: (qb) => workJoin(qb).leftJoin('n20_contractors as ct', 'ct.id', 'x.contractor_id'),
    extraSelect: [...WORK_COLS, 'ct.name as contractor_name'],
    ...workFilter,
    body: z
      .object({
        workId: id('काम निवडा'),
        tenderNo: reqStr(60, 'निविदा क्रमांक आवश्यक'),
        noticeDate: date('निविदा सूचना दिनांक निवडा'),
        openingDate: date('निविदा उघडण्याचा दिनांक निवडा'),
        status: oneOf(TENDER_STATUS, 'स्थिती निवडा'),
        contractorId: optId,
        acceptedAmount: optDec(9_999_999_999, 'स्वीकृत रक्कम योग्य नाही'),
        agreementNo: optStr(60),
        agreementDate: optDate,
        workOrderDate: optDate,
        completionMonths: z.preprocess(blank, z.coerce.number().int().min(1, 'किमान १ महिना').max(120).optional()).transform((v) => v ?? null),
        entryDate: optDate,
        openingAuthority: optStr(150),
        emdAmount: optMoney,
        orderFile: optFile,
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (b.openingDate < b.noticeDate) ctx.addIssue({ code: 'custom', path: ['openingDate'], message: 'निविदा सूचनेनंतरचा दिनांक हवा' });
        if (b.status === 'awarded') {
          const need = [['contractorId', 'ठेकेदार निवडा'], ['acceptedAmount', 'स्वीकृत रक्कम लिहा'], ['agreementNo', 'करारनामा क्रमांक लिहा'], ['agreementDate', 'करारनामा दिनांक निवडा'], ['workOrderDate', 'कार्यारंभ आदेश दिनांक निवडा']];
          for (const [k, m] of need) if (!b[k]) ctx.addIssue({ code: 'custom', path: [k], message: m });
          if (b.agreementDate && b.agreementDate < b.openingDate) ctx.addIssue({ code: 'custom', path: ['agreementDate'], message: 'करारनामा निविदा उघडल्यानंतरचा हवा' });
          if (b.workOrderDate && b.agreementDate && b.workOrderDate < b.agreementDate) ctx.addIssue({ code: 'custom', path: ['workOrderDate'], message: 'कार्यारंभ आदेश करारनाम्यानंतरचा हवा' });
        }
      }),
    cols: (b) => {
      const won = b.status === 'awarded';
      return {
        work_id: b.workId, tender_no: b.tenderNo, notice_date: b.noticeDate, opening_date: b.openingDate, status: b.status,
        contractor_id: won ? b.contractorId : null, accepted_amount: won ? b.acceptedAmount : null, agreement_no: won ? b.agreementNo : null, agreement_date: won ? b.agreementDate : null,
        work_order_date: won ? b.workOrderDate : null, completion_months: won ? b.completionMonths : null, order_file: won ? b.orderFile : null,
        entry_date: b.entryDate, opening_authority: b.openingAuthority, emd_amount: b.emdAmount, remarks: b.remarks,
      };
    },
    toApi: (r) => ({
      id: r.id, workId: r.work_id, work: workLabel(r), tenderNo: r.tender_no, noticeDate: r.notice_date, openingDate: r.opening_date, status: r.status, statusLabel: C.labelOf(TENDER_STATUS, r.status),
      contractorId: r.contractor_id, contractor: r.contractor_name, acceptedAmount: r.accepted_amount === null ? null : num(r.accepted_amount), agreementNo: r.agreement_no, agreementDate: r.agreement_date,
      workOrderDate: r.work_order_date, completionMonths: r.completion_months, entryDate: r.entry_date, openingAuthority: r.opening_authority, emdAmount: num(r.emd_amount), orderFile: r.order_file, remarks: r.remarks, ...audit(r),
    }),
    search: ['wk.name', 'x.tender_no', 'ct.name', 'x.agreement_no'],
    sort: { id: 'x.id', noticeDate: 'x.notice_date', work: 'wk.name' },
    defaultSort: 'x.notice_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await mustExist('n20_works', gpId, b.workId, 'workId', 'काम सापडले नाही');
      const est = await estimateOf(gpId, b.workId);
      if (!est) throw ApiError.validation([{ field: 'workId', message: 'या कामाचा अंदाज नाही — आधी "कामाचा अंदाजाची नोंदवही" भरा' }]);
      if (b.noticeDate < String(est.estimate_date).slice(0, 10)) throw ApiError.validation([{ field: 'noticeDate', message: 'निविदा अंदाजपत्रकानंतरची हवी' }]);
      if (b.contractorId) await mustExist('n20_contractors', gpId, b.contractorId, 'contractorId', 'ठेकेदार सापडला नाही');
      // one live tender per work (a cancelled tender can be followed by a new one)
      if (b.status !== 'cancelled') {
        const dup = db('n20_tenders').where({ grampanchayat_id: gpId, work_id: b.workId }).whereNot('status', 'cancelled').whereNull('deleted_at');
        if (exclude) dup.whereNot('id', exclude);
        if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'workId', message: 'या कामाची निविदा आधीच आहे — ती बदला किंवा रद्द करा' }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${workLabel(r)} — ${r.tender_no}` }),
    refs: [],
  },
  {
    path: 'n20-measurements',
    perm: C.PERM.n20,
    table: 'n20_measurements',
    noun: 'मोजमाप नोंद',
    join: workJoin,
    extraSelect: WORK_COLS,
    ...workFilter,
    body: z.object({
      workId: id('काम निवडा'),
      entryDate: date('मोजमाप दिनांक निवडा'),
      mbPage: optStr(20),
      description: reqStr(255, 'कामाचा तपशील आवश्यक'),
      unit: z.enum(C.values(C.UNITS), { message: 'परिमाण निवडा' }),
      nos: optDec(1_000_000, 'संख्या योग्य नाही'),
      length: optDec(1_000_000, 'लांबी योग्य नाही'),
      breadth: optDec(1_000_000, 'रुंदी योग्य नाही'),
      height: optDec(1_000_000, 'उंची योग्य नाही'),
      rate: z.coerce.number({ message: 'दर लिहा' }).gt(0, 'दर ० पेक्षा जास्त हवा').max(99_999_999).multipleOf(0.01),
      measuredBy: reqStr(150, 'मोजमाप घेणाऱ्याचे नाव आवश्यक'),
    }).refine((b) => b.nos || b.length || b.breadth || b.height, { path: ['nos'], message: 'संख्या किंवा मापे भरा' }),
    cols: (b) => {
      // quantity = nos × L × B × H (blank = not used); amount = quantity × rate
      const qty = Math.round([b.nos, b.length, b.breadth, b.height].filter((x) => x !== null).reduce((p, x) => p * x, 1) * 1000) / 1000;
      return { work_id: b.workId, entry_date: b.entryDate, mb_page: b.mbPage, description: b.description, unit: b.unit, nos: b.nos, length: b.length, breadth: b.breadth, height: b.height, quantity: qty, rate: b.rate, amount: Math.round(qty * b.rate * 100) / 100, measured_by: b.measuredBy };
    },
    toApi: (r) => ({
      id: r.id, workId: r.work_id, work: workLabel(r), entryDate: r.entry_date, mbPage: r.mb_page, description: r.description, unit: r.unit,
      nos: r.nos === null ? null : num(r.nos), length: r.length === null ? null : num(r.length), breadth: r.breadth === null ? null : num(r.breadth), height: r.height === null ? null : num(r.height),
      quantity: num(r.quantity), rate: num(r.rate), amount: num(r.amount), measuredBy: r.measured_by, ...audit(r),
    }),
    search: ['wk.name', 'x.description', 'x.mb_page', 'x.measured_by'],
    sort: { id: 'x.id', entryDate: 'x.entry_date', amount: 'x.amount' },
    defaultSort: 'x.entry_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await mustExist('n20_works', gpId, b.workId, 'workId', 'काम सापडले नाही');
      const est = await estimateOf(gpId, b.workId);
      if (!est) throw ApiError.validation([{ field: 'workId', message: 'या कामाचा अंदाज नाही — आधी अंदाज भरा' }]);
      if (b.entryDate < String(est.estimate_date).slice(0, 10)) throw ApiError.validation([{ field: 'entryDate', message: 'मोजमाप दिनांक अंदाजपत्रकानंतरचा हवा' }]);
      // a measurement on or before the latest bill is part of that bill
      const billed = await lastBillDate(b.workId);
      if (billed && b.entryDate <= billed) throw ApiError.validation([{ field: 'entryDate', message: `${billed} पर्यंतचे मोजमाप देयकात गेले आहे — त्यानंतरचा दिनांक हवा` }]);
      if (exclude) {
        const cur = await db('n20_measurements').where('id', exclude).first('entry_date', 'work_id');
        const curBilled = await lastBillDate(cur.work_id);
        if (curBilled && String(cur.entry_date).slice(0, 10) <= curBilled) throw ApiError.validation([{ field: 'entryDate', message: 'ही नोंद देयकात गेली आहे — बदलता येत नाही' }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.description} — ₹${num(r.amount)}` }),
    refs: [],
  },
);


// delete guards for नमुना २०
DEFS.find((d) => d.path === 'n20-estimates').beforeDelete = async (gpId, row) => {
  for (const t of ['n20_tenders', 'n20_measurements', 'n20_bills']) {
    if (await db(t).where('work_id', row.work_id).whereNull('deleted_at').first('id')) throw ApiError.conflict('या कामाची निविदा / मोजमाप / देयक आहे — अंदाज हटवता येणार नाही; तो बदला');
  }
};
DEFS.find((d) => d.path === 'n20-measurements').beforeDelete = async (gpId, row) => {
  const billed = await lastBillDate(row.work_id);
  if (billed && String(row.entry_date).slice(0, 10) <= billed) throw ApiError.conflict('ही मोजमाप नोंद देयकात गेली आहे — हटवता येणार नाही');
};

/* ---- नमुना २२ — ग्रा.प. स्थावर मालमत्ता ---- */
const ASSET_KINDS = [
  { value: 'building', label: 'इमारत' },
  { value: 'well', label: 'विहीर' },
  { value: 'tank', label: 'पाण्याची टाकी' },
  { value: 'market', label: 'बाजार ओटा / गाळे' },
  { value: 'school', label: 'शाळा / अंगणवाडी' },
  { value: 'hall', label: 'सभागृह' },
  { value: 'other', label: 'इतर' },
];
const ACQUIRED_BY = [
  { value: 'construction', label: 'बांधकाम' },
  { value: 'purchase', label: 'खरेदी' },
  { value: 'donation', label: 'दान' },
  { value: 'transfer', label: 'शासनाकडून हस्तांतरण' },
];
const ASSET_DISPOSAL = [
  { value: 'auction', label: 'लिलाव / विक्री' },
  { value: 'demolished', label: 'पाडले' },
  { value: 'transfer', label: 'हस्तांतरण' },
  { value: 'write_off', label: 'निर्लेखन' },
  { value: 'other', label: 'इतर' },
];
const assetJoin = (qb) => qb.join('n22_assets as a', 'a.id', 'x.asset_id');
const ASSET_COLS = ['a.sr_no as asset_sr', 'a.name as asset_name', 'a.acquired_date'];
const assetFilter = { filters: { assetId: optionalId }, applyFilters: (qb, q) => { if (q.assetId) qb.where('x.asset_id', q.assetId); } };
const disposalOf = (assetId, exclude) => {
  const q = db('n22_disposals').where('asset_id', assetId).whereNull('deleted_at');
  if (exclude) q.whereNot('id', exclude);
  return q.first('id', 'disposal_date');
};
const assetOf = async (gpId, assetId) => {
  const a = await db('n22_assets').where({ id: assetId, grampanchayat_id: gpId }).whereNull('deleted_at').first('id', 'acquired_date');
  if (!a) throw ApiError.validation([{ field: 'assetId', message: 'मालमत्ता सापडली नाही' }]);
  return { ...a, acquired: String(a.acquired_date).slice(0, 10) };
};

DEFS.push(
  {
    path: 'n22-assets',
    perm: C.PERM.n22,
    table: 'n22_assets',
    noun: 'स्थावर मालमत्ता',
    autoNo: 'sr_no',
    join: (qb) => qb.leftJoin('n20_works as wk', 'wk.id', 'x.work_id'),
    extraSelect: [
      'wk.name as work_name',
      db.raw('(select coalesce(sum(r.cost),0) from n22_repairs r where r.asset_id = x.id and r.deleted_at is null) as repairs_total'),
      db.raw('(select count(*) from n22_repairs r where r.asset_id = x.id and r.deleted_at is null) as repairs_count'),
      db.raw('(select d.disposal_date from n22_disposals d where d.asset_id = x.id and d.deleted_at is null limit 1) as disposed_on'),
    ],
    body: z
      .object({
        name: reqStr(200, 'मालमत्तेचे नाव आवश्यक'),
        kind: oneOf(ASSET_KINDS, 'मालमत्तेचा प्रकार निवडा'),
        location: reqStr(255, 'ठिकाण / सर्वे क्रमांक आवश्यक'),
        area: z.preprocess(blank, z.coerce.number().gt(0, 'क्षेत्रफळ ० पेक्षा जास्त हवे').max(99_999_999).optional()).transform((v) => v ?? null),
        acquiredBy: oneOf(ACQUIRED_BY, 'मालमत्ता कशी मिळाली ते निवडा'),
        acquiredDate: date('संपादन दिनांक निवडा'),
        cost: z.preprocess(blank, z.coerce.number().min(0, 'किंमत ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        workId: optId,
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (['construction', 'purchase'].includes(b.acquiredBy) && !(b.cost > 0)) ctx.addIssue({ code: 'custom', path: ['cost'], message: 'बांधकाम / खरेदीची मूळ किंमत लिहा' });
      }),
    cols: (b) => ({ name: b.name, kind: b.kind, location: b.location, area: b.area, acquired_by: b.acquiredBy, acquired_date: b.acquiredDate, cost: b.cost, work_id: b.workId, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, srNo: r.sr_no, name: r.name, kind: r.kind, kindLabel: C.labelOf(ASSET_KINDS, r.kind), location: r.location, area: r.area === null ? null : num(r.area),
      acquiredBy: r.acquired_by, acquiredByLabel: C.labelOf(ACQUIRED_BY, r.acquired_by), acquiredDate: r.acquired_date, cost: num(r.cost), workId: r.work_id, work: r.work_name,
      repairsTotal: num(r.repairs_total), repairsCount: Number(r.repairs_count), disposedOn: r.disposed_on || null, status: r.disposed_on ? 'विल्हेवाट' : 'ताब्यात', remarks: r.remarks, ...audit(r),
    }),
    search: ['x.name', 'x.location', 'x.remarks'],
    sort: { id: 'x.id', srNo: 'x.sr_no', name: 'x.name', acquiredDate: 'x.acquired_date', cost: 'x.cost' },
    defaultSort: 'x.sr_no',
    check: async (gpId, b, exclude) => {
      if (b.workId) await mustExist('n20_works', gpId, b.workId, 'workId', 'काम सापडले नाही');
      if (exclude) {
        // the acquisition date can't move past a repair or the disposal already recorded
        const first = await db('n22_repairs').where('asset_id', exclude).whereNull('deleted_at').min('repair_date as d').first();
        const disp = await disposalOf(exclude);
        const earliest = [first?.d, disp?.disposal_date].filter(Boolean).map((d) => String(d).slice(0, 10)).sort()[0];
        if (earliest && b.acquiredDate > earliest) throw ApiError.validation([{ field: 'acquiredDate', message: `${earliest} रोजीची दुरुस्ती / विल्हेवाट आहे — संपादन दिनांक त्यापूर्वीचा हवा` }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.sr_no}. ${r.name}${r.disposed_on ? ' (विल्हेवाट)' : ''}` }),
    refs: [['n22_repairs', 'asset_id'], ['n22_disposals', 'asset_id']],
  },
  {
    path: 'n22-repairs',
    perm: C.PERM.n22,
    table: 'n22_repairs',
    noun: 'दुरुस्ती नोंद',
    join: assetJoin,
    extraSelect: ASSET_COLS,
    ...assetFilter,
    body: z.object({
      assetId: id('मालमत्ता निवडा'),
      repairDate: date('दुरुस्ती दिनांक निवडा'),
      description: reqStr(255, 'दुरुस्तीचा तपशील आवश्यक'),
      doneBy: reqStr(150, 'दुरुस्ती करणाऱ्याचे नाव आवश्यक'),
      cost: z.coerce.number({ message: 'खर्च लिहा' }).gt(0, 'खर्च ० पेक्षा जास्त हवा').max(9_999_999_999).multipleOf(0.01),
      remarks: optStr(255),
    }),
    cols: (b) => ({ asset_id: b.assetId, repair_date: b.repairDate, description: b.description, done_by: b.doneBy, cost: b.cost, remarks: b.remarks }),
    toApi: (r) => ({ id: r.id, assetId: r.asset_id, asset: `${r.asset_sr}. ${r.asset_name}`, repairDate: r.repair_date, description: r.description, doneBy: r.done_by, cost: num(r.cost), remarks: r.remarks, ...audit(r) }),
    search: ['a.name', 'x.description', 'x.done_by'],
    sort: { id: 'x.id', repairDate: 'x.repair_date', cost: 'x.cost' },
    defaultSort: 'x.repair_date',
    defaultOrder: 'desc',
    check: async (gpId, b) => {
      const a = await assetOf(gpId, b.assetId);
      if (b.repairDate < a.acquired) throw ApiError.validation([{ field: 'repairDate', message: `दुरुस्ती संपादन दिनांकानंतरची (${a.acquired}) हवी` }]);
      const d = await disposalOf(b.assetId);
      if (d && b.repairDate > String(d.disposal_date).slice(0, 10)) throw ApiError.validation([{ field: 'repairDate', message: 'या मालमत्तेची विल्हेवाट झाली आहे — त्यानंतर दुरुस्ती नोंदवता येत नाही' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.asset_name} — ${r.description}` }),
    refs: [],
  },
  {
    path: 'n22-disposals',
    perm: C.PERM.n22,
    table: 'n22_disposals',
    noun: 'विल्हेवाट नोंद',
    join: assetJoin,
    extraSelect: [...ASSET_COLS, 'a.cost as asset_cost'],
    ...assetFilter,
    body: z
      .object({
        assetId: id('मालमत्ता निवडा'),
        disposalDate: date('विल्हेवाट दिनांक निवडा'),
        mode: oneOf(ASSET_DISPOSAL, 'विल्हेवाट प्रकार निवडा'),
        resolutionNo: reqStr(60, 'ठराव क्रमांक आवश्यक'),
        resolutionDate: date('ठराव दिनांक निवडा'),
        recoveredAmount: z.preprocess(blank, z.coerce.number().min(0).max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        remarks: optStr(255),
      })
      .refine((b) => b.resolutionDate <= b.disposalDate, { path: ['resolutionDate'], message: 'ठराव विल्हेवाटीपूर्वीचा / त्याच दिवशीचा हवा' }),
    cols: (b) => ({ asset_id: b.assetId, disposal_date: b.disposalDate, mode: b.mode, resolution_no: b.resolutionNo, resolution_date: b.resolutionDate, recovered_amount: b.recoveredAmount, remarks: b.remarks }),
    toApi: (r) => ({
      id: r.id, assetId: r.asset_id, asset: `${r.asset_sr}. ${r.asset_name}`, acquiredDate: r.acquired_date, assetCost: num(r.asset_cost), disposalDate: r.disposal_date, mode: r.mode, modeLabel: C.labelOf(ASSET_DISPOSAL, r.mode),
      resolutionNo: r.resolution_no, resolutionDate: r.resolution_date, recoveredAmount: num(r.recovered_amount), remarks: r.remarks, ...audit(r),
    }),
    search: ['a.name', 'x.resolution_no', 'x.remarks'],
    sort: { id: 'x.id', disposalDate: 'x.disposal_date' },
    defaultSort: 'x.disposal_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      const a = await assetOf(gpId, b.assetId);
      if (b.disposalDate < a.acquired) throw ApiError.validation([{ field: 'disposalDate', message: `विल्हेवाट संपादन दिनांकानंतरची (${a.acquired}) हवी` }]);
      if (await disposalOf(b.assetId, exclude)) throw ApiError.conflict('Exists', [{ field: 'assetId', message: 'या मालमत्तेची विल्हेवाट आधीच नोंदवली आहे' }]);
      const last = await db('n22_repairs').where('asset_id', b.assetId).whereNull('deleted_at').max('repair_date as d').first();
      if (last?.d && b.disposalDate < String(last.d).slice(0, 10)) throw ApiError.validation([{ field: 'disposalDate', message: `${String(last.d).slice(0, 10)} रोजीची दुरुस्ती आहे — विल्हेवाट त्यानंतरची हवी` }]);
    },
    option: (r) => ({ id: r.id, label: `${r.asset_name} — ${String(r.disposal_date).slice(0, 10)}` }),
    refs: [],
  },
);
// a नमुना २० work that built an asset can't be deleted
DEFS.find((d) => d.path === 'n20-works').refs.push(['n22_assets', 'work_id']);
DEFS.find((d) => d.path === 'n20-works').refs.push(['pr_fc15_entries', 'work_id']);

/* ---- नमुना २३ — रस्त्यांची नोंदवही ---- */
const SURFACES = [
  { value: 'metal', label: 'खडीचा' },
  { value: 'earthen', label: 'बिन खडीचा' },
  { value: 'tar', label: 'डांबरी' },
  { value: 'cement', label: 'सिमेंटचा' },
];
const roadLabel = (r) => `${r.reg_sr}. ${r.road_name} (${r.from_point} ते ${r.to_point})`;
DEFS.push(
  {
    path: 'n23-roads',
    perm: C.PERM.n23,
    table: 'n23_roads',
    noun: 'रस्ता नोंद',
    autoNo: 'sr_no',
    join: (qb) => qb.join('gp_roads as rd', 'rd.id', 'x.road_id'),
    extraSelect: [
      'rd.name as road_name', 'x.sr_no as reg_sr',
      db.raw('(select coalesce(sum(r.ordinary_cost + r.special_cost),0) from n23_repairs r where r.road_reg_id = x.id and r.deleted_at is null) as repairs_total'),
    ],
    body: z
      .object({
        roadId: id('रस्त्याचे नाव निवडा'),
        fromPoint: reqStr(150, 'पासून ठिकाण आवश्यक'),
        toPoint: reqStr(150, 'पर्यंत ठिकाण आवश्यक'),
        lengthM: z.coerce.number({ message: 'लांबी लिहा' }).gt(0, 'लांबी ० पेक्षा जास्त हवी').max(1_000_000, 'लांबी खूप जास्त आहे'),
        widthM: z.coerce.number({ message: 'रुंदी लिहा' }).gt(0, 'रुंदी ० पेक्षा जास्त हवी').max(200, 'रुंदी खूप जास्त आहे'),
        surface: oneOf(SURFACES, 'रस्त्याचा प्रकार निवडा'),
        completedDate: date('पूर्ण केल्याची तारीख निवडा'),
        costPerKm: z.coerce.number({ message: 'खर्च (प्रती कि.मी.) लिहा' }).min(0, 'खर्च ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01),
        remarks: optStr(255),
      })
      .refine((b) => b.fromPoint.trim() !== b.toPoint.trim(), { path: ['toPoint'], message: 'पासून व पर्यंत वेगळे हवे' }),
    cols: (b) => ({
      road_id: b.roadId, from_point: b.fromPoint, to_point: b.toPoint, length_m: b.lengthM, width_m: b.widthM, surface: b.surface, completed_date: b.completedDate,
      cost_per_km: b.costPerKm, total_cost: Math.round(b.costPerKm * (b.lengthM / 1000) * 100) / 100, remarks: b.remarks,
    }),
    toApi: (r) => ({
      id: r.id, srNo: r.sr_no, roadId: r.road_id, road: r.road_name, fromPoint: r.from_point, toPoint: r.to_point, lengthM: num(r.length_m), widthM: num(r.width_m),
      surface: r.surface, surfaceLabel: C.labelOf(SURFACES, r.surface), completedDate: r.completed_date, costPerKm: num(r.cost_per_km), totalCost: num(r.total_cost),
      repairsTotal: num(r.repairs_total), remarks: r.remarks, ...audit(r),
    }),
    search: ['rd.name', 'x.from_point', 'x.to_point', 'x.remarks'],
    sort: { id: 'x.id', srNo: 'x.sr_no', road: 'rd.name', completedDate: 'x.completed_date', lengthM: 'x.length_m' },
    defaultSort: 'x.sr_no',
    check: async (gpId, b, exclude) => {
      await mustExist('gp_roads', gpId, b.roadId, 'roadId', 'रस्ता सापडला नाही');
      const dup = db('n23_roads').where({ grampanchayat_id: gpId, road_id: b.roadId, from_point: b.fromPoint, to_point: b.toPoint }).whereNull('deleted_at');
      if (exclude) dup.whereNot('id', exclude);
      if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'toPoint', message: 'हा रस्त्याचा टप्पा आधीच नोंदवलेला आहे' }]);
      if (exclude) {
        const first = await db('n23_repairs').where('road_reg_id', exclude).whereNull('deleted_at').min('repair_date as d').first();
        if (first?.d && b.completedDate > String(first.d).slice(0, 10)) throw ApiError.validation([{ field: 'completedDate', message: `${String(first.d).slice(0, 10)} रोजीची दुरुस्ती आहे — पूर्ण तारीख त्यापूर्वीची हवी` }]);
      }
    },
    option: (r) => ({ id: r.id, label: roadLabel(r) }),
    refs: [['n23_repairs', 'road_reg_id']],
  },
  {
    path: 'n23-repairs',
    perm: C.PERM.n23,
    table: 'n23_repairs',
    noun: 'रस्ता दुरुस्ती नोंद',
    join: (qb) => qb.join('n23_roads as rr', 'rr.id', 'x.road_reg_id').join('gp_roads as rd', 'rd.id', 'rr.road_id').join('financial_years as f', 'f.id', 'x.financial_year_id'),
    extraSelect: ['rr.sr_no as reg_sr', 'rd.name as road_name', 'rr.from_point', 'rr.to_point', 'f.label as f_label'],
    filters: { roadRegId: optionalId },
    applyFilters: (qb, q) => { if (q.roadRegId) qb.where('x.road_reg_id', q.roadRegId); },
    body: z
      .object({
        roadRegId: id('रस्ता निवडा'),
        financialYearId: id('कालावधी (आर्थिक वर्ष) निवडा'),
        repairDate: date('दुरुस्ती दिनांक निवडा'),
        ordinaryCost: z.preprocess(blank, z.coerce.number().min(0).max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        ordinaryNature: optStr(255),
        specialCost: z.preprocess(blank, z.coerce.number().min(0).max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        specialNature: optStr(255),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (!(b.ordinaryCost > 0) && !(b.specialCost > 0)) ctx.addIssue({ code: 'custom', path: ['ordinaryCost'], message: 'चालू किंवा विशेष खर्च भरा' });
        if (b.ordinaryCost > 0 && !b.ordinaryNature) ctx.addIssue({ code: 'custom', path: ['ordinaryNature'], message: 'चालू दुरुस्तीचे स्वरूप लिहा' });
        if (b.specialCost > 0 && !b.specialNature) ctx.addIssue({ code: 'custom', path: ['specialNature'], message: 'विशेष दुरुस्तीचे स्वरूप लिहा' });
      }),
    cols: (b) => ({
      road_reg_id: b.roadRegId, financial_year_id: b.financialYearId, repair_date: b.repairDate,
      ordinary_cost: b.ordinaryCost, ordinary_nature: b.ordinaryCost > 0 ? b.ordinaryNature : null, special_cost: b.specialCost, special_nature: b.specialCost > 0 ? b.specialNature : null, remarks: b.remarks,
    }),
    toApi: (r) => ({
      id: r.id, roadRegId: r.road_reg_id, road: roadLabel(r), financialYearId: r.financial_year_id, financialYear: r.f_label, repairDate: r.repair_date,
      ordinaryCost: num(r.ordinary_cost), ordinaryNature: r.ordinary_nature, specialCost: num(r.special_cost), specialNature: r.special_nature,
      total: Math.round((num(r.ordinary_cost) + num(r.special_cost)) * 100) / 100, remarks: r.remarks, ...audit(r),
    }),
    search: ['rd.name', 'x.ordinary_nature', 'x.special_nature', 'x.remarks'],
    sort: { id: 'x.id', repairDate: 'x.repair_date' },
    defaultSort: 'x.repair_date',
    defaultOrder: 'desc',
    check: async (gpId, b) => {
      const road = await db('n23_roads').where({ id: b.roadRegId, grampanchayat_id: gpId }).whereNull('deleted_at').first('completed_date');
      if (!road) throw ApiError.validation([{ field: 'roadRegId', message: 'रस्ता नोंद सापडली नाही' }]);
      if (b.repairDate < String(road.completed_date).slice(0, 10)) throw ApiError.validation([{ field: 'repairDate', message: `दुरुस्ती रस्ता पूर्ण झाल्यानंतरची (${String(road.completed_date).slice(0, 10)}) हवी` }]);
      const fy = await db('financial_years').where('id', b.financialYearId).first('start_date', 'end_date', 'label');
      if (!fy) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      if (b.repairDate < String(fy.start_date).slice(0, 10) || b.repairDate > String(fy.end_date).slice(0, 10)) throw ApiError.validation([{ field: 'repairDate', message: `दिनांक आर्थिक वर्ष ${fy.label} मधील हवा` }]);
    },
    option: (r) => ({ id: r.id, label: `${r.road_name} — ${String(r.repair_date).slice(0, 10)}` }),
    refs: [],
  },
);
// a road name used in the road register can't be deleted
DEFS.find((d) => d.path === 'roads').refs.push(['n23_roads', 'road_id']);

/* ---- नमुना २४ — जमिनीची नोंदवही ---- */
const LAND_ACQUIRED = [
  { value: 'purchase', label: 'खरेदी' },
  { value: 'donation', label: 'दान / बक्षीसपत्र' },
  { value: 'govt_transfer', label: 'शासनाकडून हस्तांतरण' },
  { value: 'acquisition', label: 'भूसंपादन' },
  { value: 'exchange', label: 'अदलाबदल' },
  { value: 'other', label: 'इतर' },
];
const LAND_DISPOSAL = [
  { value: 'sale', label: 'विक्री' },
  { value: 'govt_transfer', label: 'शासनास हस्तांतरण' },
  { value: 'acquisition', label: 'भूसंपादन (शासनाकडून)' },
  { value: 'exchange', label: 'अदलाबदल' },
  { value: 'other', label: 'इतर' },
];
// areas are compared in units of 0.0001 हे. so decimals never drift
const HA = (v) => Math.round(Number(v || 0) * 10000);
const ha = (u) => (u / 10000).toFixed(4);
const area = (msg) => z.coerce.number({ message: msg }).gt(0, 'क्षेत्र ० पेक्षा जास्त हवे').max(99_999_999, 'क्षेत्र खूप जास्त आहे').multipleOf(0.0001, 'क्षेत्र ४ दशांशांपर्यंत लिहा');
const landDisposed = async (landId, exclude) => {
  const q = db('n24_disposals').where('land_id', landId).whereNull('deleted_at');
  if (exclude) q.whereNot('id', exclude);
  const r = await q.sum('area_ha as a').min('disposal_date as first').first();
  return { units: HA(r?.a), first: r?.first ? String(r.first).slice(0, 10) : null };
};
const surveyOf = (r) => `${r.survey_no}${r.hissa_no ? '/' + r.hissa_no : ''}`;
const DISPOSED_SQ = '(select coalesce(sum(d.area_ha),0) from n24_disposals d where d.land_id = x.id and d.deleted_at is null)';

DEFS.push(
  {
    path: 'n24-lands',
    perm: C.PERM.n24,
    table: 'n24_lands',
    noun: 'जमीन नोंद',
    autoNo: 'sr_no',
    extraSelect: [db.raw(`${DISPOSED_SQ} as disposed_ha`)],
    filters: { holding: z.preprocess(blank, z.enum(['held', 'partial', 'disposed']).optional()) },
    applyFilters: (qb, q) => {
      if (q.holding === 'held') qb.whereRaw(`${DISPOSED_SQ} = 0`);
      if (q.holding === 'partial') qb.whereRaw(`${DISPOSED_SQ} > 0 and ${DISPOSED_SQ} < x.area_ha`);
      if (q.holding === 'disposed') qb.whereRaw(`${DISPOSED_SQ} >= x.area_ha`);
    },
    body: z
      .object({
        surveyNo: reqStr(60, 'भूमापन / गट क्रमांक आवश्यक'),
        hissaNo: optStr(30),
        location: reqStr(150, 'गाव / ठिकाण आवश्यक'),
        areaHa: area('क्षेत्र (हेक्टर) लिहा'),
        assessment: z.preprocess(blank, z.coerce.number().min(0, 'आकारणी ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        purpose: reqStr(255, 'प्रयोजन / सध्याचा वापर आवश्यक'),
        acquiredBy: oneOf(LAND_ACQUIRED, 'जमीन कशी मिळाली ते निवडा'),
        acquiredFrom: reqStr(150, 'जमीन कोणाकडून मिळाली ते लिहा'),
        acquiredDate: date('जमीन मिळाल्याचा दिनांक निवडा'),
        cost: z.preprocess(blank, z.coerce.number().min(0, 'किंमत ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        orderNo: optStr(80),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (['purchase', 'acquisition'].includes(b.acquiredBy) && !(b.cost > 0)) ctx.addIssue({ code: 'custom', path: ['cost'], message: 'खरेदी / भूसंपादनाची किंमत लिहा' });
        if (['purchase', 'acquisition', 'govt_transfer', 'exchange'].includes(b.acquiredBy) && !b.orderNo) ctx.addIssue({ code: 'custom', path: ['orderNo'], message: 'ठराव / आदेश क्रमांक लिहा' });
      }),
    cols: (b) => ({
      survey_no: b.surveyNo, hissa_no: b.hissaNo, location: b.location, area_ha: b.areaHa, assessment: b.assessment, purpose: b.purpose,
      acquired_by: b.acquiredBy, acquired_from: b.acquiredFrom, acquired_date: b.acquiredDate, cost: b.cost, order_no: b.orderNo, remarks: b.remarks,
    }),
    toApi: (r) => {
      const total = HA(r.area_ha);
      const gone = HA(r.disposed_ha);
      return {
        id: r.id, srNo: r.sr_no, surveyNo: r.survey_no, hissaNo: r.hissa_no, survey: surveyOf(r), location: r.location, areaHa: num(r.area_ha), assessment: num(r.assessment),
        purpose: r.purpose, acquiredBy: r.acquired_by, acquiredByLabel: C.labelOf(LAND_ACQUIRED, r.acquired_by), acquiredFrom: r.acquired_from, acquiredDate: r.acquired_date,
        cost: num(r.cost), orderNo: r.order_no, disposedHa: Number(ha(gone)), remainingHa: Number(ha(total - gone)),
        status: gone === 0 ? 'ताब्यात' : gone >= total ? 'विल्हेवाट' : 'अंशतः विल्हेवाट', remarks: r.remarks, ...audit(r),
      };
    },
    search: ['x.survey_no', 'x.location', 'x.purpose', 'x.acquired_from', 'x.remarks'],
    sort: { id: 'x.id', srNo: 'x.sr_no', surveyNo: 'x.survey_no', areaHa: 'x.area_ha', acquiredDate: 'x.acquired_date', cost: 'x.cost' },
    defaultSort: 'x.sr_no',
    check: async (gpId, b, exclude) => {
      const dup = db('n24_lands').where({ grampanchayat_id: gpId, survey_no: b.surveyNo, location: b.location }).whereNull('deleted_at');
      if (b.hissaNo) dup.where('hissa_no', b.hissaNo); else dup.whereNull('hissa_no');
      if (exclude) dup.whereNot('id', exclude);
      if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'surveyNo', message: 'हा भूमापन / गट क्रमांक (हिस्सा) या गावात आधीच नोंदवलेला आहे' }]);
      if (exclude) {
        const d = await landDisposed(exclude);
        if (d.units > HA(b.areaHa)) throw ApiError.validation([{ field: 'areaHa', message: `${ha(d.units)} हे. क्षेत्राची विल्हेवाट नोंदवलेली आहे — क्षेत्र त्यापेक्षा कमी करता येत नाही` }]);
        if (d.first && b.acquiredDate > d.first) throw ApiError.validation([{ field: 'acquiredDate', message: `${d.first} रोजीची विल्हेवाट आहे — जमीन मिळाल्याचा दिनांक त्यापूर्वीचा हवा` }]);
      }
    },
    option: (r) => {
      const left = HA(r.area_ha) - HA(r.disposed_ha);
      return { id: r.id, label: `${r.sr_no}. गट ${surveyOf(r)}, ${r.location} (${left > 0 ? `शिल्लक ${ha(left)} हे.` : 'विल्हेवाट'})` };
    },
    refs: [['n24_disposals', 'land_id']],
  },
  {
    path: 'n24-disposals',
    perm: C.PERM.n24,
    table: 'n24_disposals',
    noun: 'जमीन विल्हेवाट नोंद',
    join: (qb) => qb.join('n24_lands as l', 'l.id', 'x.land_id'),
    extraSelect: ['l.sr_no as land_sr', 'l.survey_no', 'l.hissa_no', 'l.location', 'l.area_ha as land_area'],
    filters: { landId: optionalId },
    applyFilters: (qb, q) => { if (q.landId) qb.where('x.land_id', q.landId); },
    body: z
      .object({
        landId: id('जमीन निवडा'),
        disposalDate: date('विल्हेवाट दिनांक निवडा'),
        areaHa: area('विल्हेवाट क्षेत्र (हेक्टर) लिहा'),
        mode: oneOf(LAND_DISPOSAL, 'विल्हेवाटीचा प्रकार निवडा'),
        disposedTo: reqStr(150, 'जमीन कोणाला दिली ते लिहा'),
        resolutionNo: reqStr(60, 'ठराव क्रमांक आवश्यक'),
        resolutionDate: date('ठराव दिनांक निवडा'),
        sanctionOrder: optStr(120),
        amount: z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (b.resolutionDate > b.disposalDate) ctx.addIssue({ code: 'custom', path: ['resolutionDate'], message: 'ठराव विल्हेवाटीपूर्वीचा / त्याच दिवशीचा हवा' });
        if (['sale', 'acquisition'].includes(b.mode) && !(b.amount > 0)) ctx.addIssue({ code: 'custom', path: ['amount'], message: 'विक्री / भूसंपादनाची मिळालेली रक्कम लिहा' });
        // sale of panchayat land needs the competent authority's sanction
        if (b.mode === 'sale' && !b.sanctionOrder) ctx.addIssue({ code: 'custom', path: ['sanctionOrder'], message: 'विक्रीसाठी सक्षम प्राधिकाऱ्याचा मंजुरी आदेश क्रमांक लिहा' });
      }),
    cols: (b) => ({
      land_id: b.landId, disposal_date: b.disposalDate, area_ha: b.areaHa, mode: b.mode, disposed_to: b.disposedTo, resolution_no: b.resolutionNo,
      resolution_date: b.resolutionDate, sanction_order: b.sanctionOrder, amount: b.amount, remarks: b.remarks,
    }),
    toApi: (r) => ({
      id: r.id, landId: r.land_id, land: `${r.land_sr}. गट ${surveyOf(r)}, ${r.location}`, landAreaHa: num(r.land_area), disposalDate: r.disposal_date, areaHa: num(r.area_ha),
      mode: r.mode, modeLabel: C.labelOf(LAND_DISPOSAL, r.mode), disposedTo: r.disposed_to, resolutionNo: r.resolution_no, resolutionDate: r.resolution_date,
      sanctionOrder: r.sanction_order, amount: num(r.amount), remarks: r.remarks, ...audit(r),
    }),
    search: ['l.survey_no', 'l.location', 'x.disposed_to', 'x.resolution_no', 'x.remarks'],
    sort: { id: 'x.id', disposalDate: 'x.disposal_date', areaHa: 'x.area_ha' },
    defaultSort: 'x.disposal_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      const land = await db('n24_lands').where({ id: b.landId, grampanchayat_id: gpId }).whereNull('deleted_at').first('area_ha', 'acquired_date');
      if (!land) throw ApiError.validation([{ field: 'landId', message: 'जमीन नोंद सापडली नाही' }]);
      const acquired = String(land.acquired_date).slice(0, 10);
      if (b.disposalDate < acquired) throw ApiError.validation([{ field: 'disposalDate', message: `विल्हेवाट जमीन मिळाल्यानंतरची (${acquired}) हवी` }]);
      const d = await landDisposed(b.landId, exclude);
      const left = HA(land.area_ha) - d.units;
      if (HA(b.areaHa) > left) {
        throw ApiError.validation([{ field: 'areaHa', message: left > 0 ? `या जमिनीचे फक्त ${ha(left)} हे. क्षेत्र शिल्लक आहे` : 'या जमिनीचे सर्व क्षेत्र आधीच विल्हेवाट केलेले आहे' }]);
      }
    },
    option: (r) => ({ id: r.id, label: `गट ${surveyOf(r)} — ${String(r.disposal_date).slice(0, 10)}` }),
    refs: [],
  },
);

/* ---- नमुना २५ — गुंतवणूक नोंदवही ---- */
const money0 = z.preprocess(blank, z.coerce.number().gt(0, 'रक्कम ० पेक्षा जास्त हवी').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? null);
const optDay = z.preprocess(blank, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'दिनांक चुकीचा आहे').optional()).transform((v) => v ?? null);
const INV_STATE = {
  active: 'x.encash_date is null and x.maturity_date > CURRENT_DATE',
  matured: 'x.encash_date is null and x.maturity_date <= CURRENT_DATE',
  encashed: 'x.encash_date is not null',
};
const invState = (r, today) => {
  if (r.encash_date) return String(r.encash_date).slice(0, 10) < String(r.maturity_date).slice(0, 10) ? 'मुदतपूर्व परत घेतली' : 'परत घेतली';
  return String(r.maturity_date).slice(0, 10) <= today ? 'मुदत संपली — परत घेणे बाकी' : 'चालू';
};
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

DEFS.push(
  {
    path: 'n25-types',
    perm: C.PERM.n25,
    table: 'n25_types',
    noun: 'गुंतवणुकीचा प्रकार',
    autoNo: 'type_no',
    body: z.object({ name: reqStr(120, 'गुंतवणुकीच्या प्रकाराचे नाव आवश्यक') }),
    cols: (b) => ({ name: b.name }),
    toApi: (r) => ({ id: r.id, typeNo: r.type_no, name: r.name, ...audit(r) }),
    search: ['x.name'],
    sort: { id: 'x.id', typeNo: 'x.type_no', name: 'x.name' },
    defaultSort: 'x.type_no',
    unique: async (gpId, b, exclude) => {
      const q = db('n25_types').where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: 'हा गुंतवणुकीचा प्रकार आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: r.name }),
    refs: [['n25_investments', 'type_id']],
  },
  {
    path: 'n25-investments',
    perm: C.PERM.n25,
    table: 'n25_investments',
    noun: 'गुंतवणूक नोंद',
    autoNo: 'sr_no',
    join: (qb) => qb.join('n25_types as ty', 'ty.id', 'x.type_id').join('m_fund_names as fd', 'fd.id', 'x.fund_id'),
    extraSelect: ['ty.name as type_name', 'fd.name as fund_name'],
    filters: { typeId: optionalId, state: z.preprocess(blank, z.enum(['active', 'matured', 'encashed']).optional()) },
    applyFilters: (qb, q) => {
      if (q.typeId) qb.where('x.type_id', q.typeId);
      if (q.state) qb.whereRaw(INV_STATE[q.state]);
    },
    body: z
      .object({
        typeId: id('गुंतवणुकीचा प्रकार निवडा'),
        fundId: id('कोणत्या निधीतून ते निवडा'),
        investDate: date('गुंतवणुकीचा दिनांक निवडा'),
        institution: reqStr(150, 'बँक / संस्थेचे नाव आवश्यक'),
        certificateNo: reqStr(60, 'प्रमाणपत्र / पावती क्रमांक आवश्यक'),
        amount: z.coerce.number({ message: 'रक्कम लिहा' }).gt(0, 'रक्कम ० पेक्षा जास्त हवी').max(9_999_999_999).multipleOf(0.01),
        ratePct: z.coerce.number({ message: 'व्याजदर लिहा' }).min(0, 'व्याजदर ऋण असू शकत नाही').max(25, 'व्याजदर २५% पेक्षा जास्त असू शकत नाही').multipleOf(0.01),
        maturityDate: date('परिपक्वता दिनांक निवडा'),
        maturityAmount: money0,
        resolutionNo: reqStr(60, 'ठराव क्रमांक आवश्यक'),
        resolutionDate: date('ठराव दिनांक निवडा'),
        encashDate: optDay,
        encashAmount: money0,
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        const add = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
        if (b.maturityDate <= b.investDate) add('maturityDate', 'परिपक्वता दिनांक गुंतवणुकीनंतरचा हवा');
        if (b.maturityAmount !== null && b.maturityAmount < b.amount) add('maturityAmount', 'परिपक्वता रक्कम गुंतवलेल्या रकमेपेक्षा कमी असू शकत नाही');
        if (b.resolutionDate > b.investDate) add('resolutionDate', 'ठराव गुंतवणुकीपूर्वीचा / त्याच दिवशीचा हवा');
        if (b.encashDate && b.encashAmount === null) add('encashAmount', 'परत मिळालेली रक्कम लिहा');
        if (!b.encashDate && b.encashAmount !== null) add('encashDate', 'परत घेतल्याचा दिनांक निवडा');
        if (b.encashDate && b.encashDate < b.investDate) add('encashDate', 'परत घेतल्याचा दिनांक गुंतवणुकीनंतरचा हवा');
        if (b.encashDate && b.encashDate > localToday()) add('encashDate', 'भविष्यातील दिनांक चालणार नाही');
      }),
    cols: (b) => ({
      type_id: b.typeId, fund_id: b.fundId, invest_date: b.investDate, institution: b.institution, certificate_no: b.certificateNo, amount: b.amount, rate_pct: b.ratePct,
      maturity_date: b.maturityDate, maturity_amount: b.maturityAmount, resolution_no: b.resolutionNo, resolution_date: b.resolutionDate,
      encash_date: b.encashDate, encash_amount: b.encashAmount, remarks: b.remarks,
    }),
    toApi: (r) => {
      const amount = num(r.amount);
      const back = r.encash_amount === null ? null : num(r.encash_amount);
      return {
        id: r.id, srNo: r.sr_no, typeId: r.type_id, type: r.type_name, fundId: r.fund_id, fund: r.fund_name, investDate: r.invest_date, institution: r.institution,
        certificateNo: r.certificate_no, amount, ratePct: num(r.rate_pct), maturityDate: r.maturity_date, maturityAmount: r.maturity_amount === null ? null : num(r.maturity_amount),
        resolutionNo: r.resolution_no, resolutionDate: r.resolution_date, encashDate: r.encash_date || null, encashAmount: back,
        interest: back === null ? null : Math.round((back - amount) * 100) / 100, state: invState(r, localToday()), remarks: r.remarks, ...audit(r),
      };
    },
    search: ['x.institution', 'x.certificate_no', 'x.resolution_no', 'ty.name', 'x.remarks'],
    sort: { id: 'x.id', srNo: 'x.sr_no', investDate: 'x.invest_date', amount: 'x.amount', maturityDate: 'x.maturity_date' },
    defaultSort: 'x.sr_no',
    check: async (gpId, b, exclude) => {
      await mustExist('n25_types', gpId, b.typeId, 'typeId', 'गुंतवणुकीचा प्रकार सापडला नाही');
      await mustExist('m_fund_names', null, b.fundId, 'fundId', 'फंड अस्तित्वात नाही');
      const dup = db('n25_investments').where({ grampanchayat_id: gpId, institution: b.institution, certificate_no: b.certificateNo }).whereNull('deleted_at');
      if (exclude) dup.whereNot('id', exclude);
      if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'certificateNo', message: 'या बँक / संस्थेचा हा प्रमाणपत्र क्रमांक आधीच नोंदवलेला आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.sr_no}. ${r.type_name} — ${r.institution} (${r.certificate_no})` }),
    refs: [],
  },
);

/* ---- नमुना २७ — लेखापरीक्षणातील आक्षेपांच्या पूर्ततेचे मासिक विवरण ---- */
const P27 = (v) => Math.round(Number(v || 0) * 100); // paise, so amounts compare exactly
const R27 = (p) => p / 100;
const rs27 = (p) => `₹${R27(p).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthMr = (m) => (m ? `${C.MONTHS_MR[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : '');
const thisMonth27 = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const auditDone = async (auditId, exclude) => {
  const q = db('n27_monthly').where('audit_id', auditId).whereNull('deleted_at');
  if (exclude) q.whereNot('id', exclude);
  const r = await q.sum('complied_count as c').sum('recovered_amount as a').min('month as first').first();
  return { count: Number(r?.c || 0), paise: P27(r?.a), first: r?.first || null };
};
const auditLabel = (r) => `${r.report_no} — ${r.f_label} (${r.auditor})`;

DEFS.push(
  {
    path: 'n27-audits',
    perm: C.PERM.n27,
    table: 'n27_audits',
    noun: 'लेखापरीक्षण अहवाल',
    join: (qb) => qb.join('financial_years as f', 'f.id', 'x.financial_year_id'),
    extraSelect: [
      'f.label as f_label',
      db.raw('(select coalesce(sum(m.complied_count),0) from n27_monthly m where m.audit_id = x.id and m.deleted_at is null) as complied'),
      db.raw('(select coalesce(sum(m.recovered_amount),0) from n27_monthly m where m.audit_id = x.id and m.deleted_at is null) as recovered'),
    ],
    filters: { financialYearId: optionalId },
    applyFilters: (qb, q) => { if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId); },
    body: z
      .object({
        financialYearId: id('लेखापरीक्षण वर्ष निवडा'),
        auditor: reqStr(150, 'लेखापरीक्षक / कार्यालयाचे नाव आवश्यक'),
        reportNo: reqStr(60, 'अहवाल क्रमांक आवश्यक'),
        reportDate: date('अहवाल दिनांक निवडा'),
        receivedDate: date('अहवाल मिळाल्याचा दिनांक निवडा'),
        totalObjections: z.coerce.number({ message: 'आक्षेपांची संख्या लिहा' }).int('पूर्ण संख्या लिहा').min(1, 'किमान एक आक्षेप हवा').max(10000),
        recoverableAmount: z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        remarks: optStr(255),
      })
      .refine((b) => b.receivedDate >= b.reportDate, { path: ['receivedDate'], message: 'अहवाल मिळाल्याचा दिनांक अहवाल दिनांकानंतरचा हवा' }),
    cols: (b) => ({
      financial_year_id: b.financialYearId, auditor: b.auditor, report_no: b.reportNo, report_date: b.reportDate, received_date: b.receivedDate,
      total_objections: b.totalObjections, recoverable_amount: b.recoverableAmount, remarks: b.remarks,
    }),
    toApi: (r) => {
      const left = r.total_objections - Number(r.complied);
      const due = R27(P27(r.recoverable_amount) - P27(r.recovered));
      return {
        id: r.id, financialYearId: r.financial_year_id, financialYear: r.f_label, auditor: r.auditor, reportNo: r.report_no, reportDate: r.report_date, receivedDate: r.received_date,
        totalObjections: r.total_objections, recoverableAmount: num(r.recoverable_amount), complied: Number(r.complied), pending: left, recovered: num(r.recovered), due,
        state: left === 0 && due === 0 ? 'पूर्तता पूर्ण' : 'पूर्तता बाकी', remarks: r.remarks, ...audit(r),
      };
    },
    search: ['x.auditor', 'x.report_no', 'x.remarks'],
    sort: { id: 'x.id', reportDate: 'x.report_date', reportNo: 'x.report_no' },
    defaultSort: 'x.report_date',
    unique: async (gpId, b, exclude) => {
      const q = db('n27_audits').where({ grampanchayat_id: gpId, report_no: b.reportNo }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'reportNo', message: 'हा अहवाल क्रमांक आधीच नोंदवलेला आहे' }]);
    },
    check: async (gpId, b, exclude) => {
      if (!(await db('financial_years').where('id', b.financialYearId).first('id'))) throw ApiError.validation([{ field: 'financialYearId', message: 'आर्थिक वर्ष अस्तित्वात नाही' }]);
      if (b.receivedDate > localToday()) throw ApiError.validation([{ field: 'receivedDate', message: 'भविष्यातील दिनांक चालणार नाही' }]);
      if (exclude) {
        const d = await auditDone(exclude);
        if (b.totalObjections < d.count) throw ApiError.validation([{ field: 'totalObjections', message: `${d.count} आक्षेपांची पूर्तता नोंदवलेली आहे — संख्या त्यापेक्षा कमी करता येत नाही` }]);
        if (P27(b.recoverableAmount) < d.paise) throw ApiError.validation([{ field: 'recoverableAmount', message: `${rs27(d.paise)} वसुली नोंदवलेली आहे — रक्कम त्यापेक्षा कमी करता येत नाही` }]);
        if (d.first && b.receivedDate.slice(0, 7) > d.first) throw ApiError.validation([{ field: 'receivedDate', message: `${monthMr(d.first)} चे विवरण आहे — अहवाल त्यापूर्वी मिळालेला हवा` }]);
      }
    },
    option: (r) => ({ id: r.id, label: auditLabel(r) }),
    refs: [['n27_monthly', 'audit_id']],
  },
  {
    path: 'n27-monthly',
    perm: C.PERM.n27,
    table: 'n27_monthly',
    noun: 'मासिक विवरण नोंद',
    join: (qb) => qb.join('n27_audits as a', 'a.id', 'x.audit_id').join('financial_years as f', 'f.id', 'a.financial_year_id'),
    extraSelect: [
      'a.report_no', 'a.auditor', 'a.received_date', 'a.total_objections', 'a.recoverable_amount', 'f.label as f_label',
      db.raw('(select coalesce(sum(m.complied_count),0) from n27_monthly m where m.audit_id = x.audit_id and m.month < x.month and m.deleted_at is null) as prev_count'),
      db.raw('(select coalesce(sum(m.recovered_amount),0) from n27_monthly m where m.audit_id = x.audit_id and m.month < x.month and m.deleted_at is null) as prev_amount'),
    ],
    filters: { auditId: optionalId },
    applyFilters: (qb, q) => { if (q.auditId) qb.where('x.audit_id', q.auditId); },
    body: z.object({
      auditId: id('लेखापरीक्षण अहवाल निवडा'),
      month: z.string({ message: 'महिना निवडा' }).regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'महिना निवडा'),
      compliedCount: z.preprocess(blank, z.coerce.number().int('पूर्ण संख्या लिहा').min(0, 'संख्या ऋण असू शकत नाही').max(10000).optional()).transform((v) => v ?? 0),
      recoveredAmount: z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
      remarks: optStr(255),
    }),
    cols: (b) => ({ audit_id: b.auditId, month: b.month, complied_count: b.compliedCount, recovered_amount: b.recoveredAmount, remarks: b.remarks }),
    toApi: (r) => {
      const prev = Number(r.prev_count);
      const total = prev + r.complied_count;
      const prevP = P27(r.prev_amount);
      const totP = prevP + P27(r.recovered_amount);
      return {
        id: r.id, auditId: r.audit_id, audit: auditLabel(r), financialYear: r.f_label, receivedDate: r.received_date, month: r.month, monthLabel: monthMr(r.month),
        totalObjections: r.total_objections, prevComplied: prev, compliedCount: r.complied_count, totalComplied: total, pending: r.total_objections - total,
        recoverableAmount: num(r.recoverable_amount), prevRecovered: R27(prevP), recoveredAmount: num(r.recovered_amount), totalRecovered: R27(totP), due: R27(P27(r.recoverable_amount) - totP),
        remarks: r.remarks, ...audit(r),
      };
    },
    search: ['a.report_no', 'a.auditor', 'x.remarks'],
    sort: { id: 'x.id', month: 'x.month' },
    defaultSort: 'x.month',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      const a = await db('n27_audits').where({ id: b.auditId, grampanchayat_id: gpId }).whereNull('deleted_at').first('received_date', 'total_objections', 'recoverable_amount');
      if (!a) throw ApiError.validation([{ field: 'auditId', message: 'लेखापरीक्षण अहवाल सापडला नाही' }]);
      const got = String(a.received_date).slice(0, 7);
      if (b.month < got) throw ApiError.validation([{ field: 'month', message: `अहवाल ${monthMr(got)} मध्ये मिळाला — त्यानंतरचा महिना निवडा` }]);
      if (b.month > thisMonth27()) throw ApiError.validation([{ field: 'month', message: 'पुढील महिन्याचे विवरण नोंदवता येत नाही' }]);
      const dup = db('n27_monthly').where({ grampanchayat_id: gpId, audit_id: b.auditId, month: b.month }).whereNull('deleted_at');
      if (exclude) dup.whereNot('id', exclude);
      if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'month', message: 'या अहवालाचे या महिन्याचे विवरण आधीच नोंदवलेले आहे' }]);
      const d = await auditDone(b.auditId, exclude);
      const leftCount = a.total_objections - d.count;
      if (b.compliedCount > leftCount) throw ApiError.validation([{ field: 'compliedCount', message: leftCount > 0 ? `फक्त ${leftCount} आक्षेपांची पूर्तता बाकी आहे` : 'या अहवालातील सर्व आक्षेपांची पूर्तता आधीच झाली आहे' }]);
      const leftP = P27(a.recoverable_amount) - d.paise;
      if (P27(b.recoveredAmount) > leftP) throw ApiError.validation([{ field: 'recoveredAmount', message: leftP > 0 ? `फक्त ${rs27(leftP)} वसुली बाकी आहे` : 'या अहवालातील सर्व रक्कम आधीच वसूल झाली आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.report_no} — ${monthMr(r.month)}` }),
    refs: [],
  },
);

/* ---- नमुना ३० — ग्रामपंचायत लेखापरीक्षण आक्षेप पूर्तता नोंदवही ---- */
const OBJ_STATE = {
  pending: 'x.compliance_date is null and x.dropped_date is null',
  complied: 'x.compliance_date is not null and x.sent_date is null and x.dropped_date is null',
  sent: 'x.sent_date is not null and x.dropped_date is null',
  dropped: 'x.dropped_date is not null',
};
const objState = (r) => (r.dropped_date ? 'आक्षेप वगळला' : r.sent_date ? 'पूर्तता पाठवली — वगळणे बाकी' : r.compliance_date ? 'पूर्तता केली — पाठवणे बाकी' : 'पूर्तता बाकी');
const d10 = (v) => (v ? String(v).slice(0, 10) : null);

DEFS.push({
  path: 'n30-objections',
  perm: C.PERM.n30,
  table: 'n30_objections',
  noun: 'आक्षेप नोंद',
  join: (qb) => qb.join('n27_audits as a', 'a.id', 'x.audit_id').join('financial_years as f', 'f.id', 'a.financial_year_id'),
  extraSelect: ['a.report_no', 'a.auditor', 'a.received_date', 'f.label as f_label'],
  filters: { auditId: optionalId, state: z.preprocess(blank, z.enum(['pending', 'complied', 'sent', 'dropped']).optional()) },
  applyFilters: (qb, q) => {
    if (q.auditId) qb.where('x.audit_id', q.auditId);
    if (q.state) qb.whereRaw(OBJ_STATE[q.state]);
  },
  body: z
    .object({
      auditId: id('लेखापरीक्षण अहवाल निवडा'),
      paraNo: reqStr(30, 'परिच्छेद क्रमांक आवश्यक'),
      details: reqStr(500, 'आक्षेपाचा तपशील आवश्यक'),
      amount: z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
      responsible: optStr(150),
      actionTaken: optStr(500),
      complianceDate: optDate,
      recoveredAmount: z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(9_999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
      sentDate: optDate,
      droppedDate: optDate,
      droppedOrder: optStr(80),
      remarks: optStr(255),
    })
    .superRefine((b, ctx) => {
      const add = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
      if (b.complianceDate && !b.actionTaken) add('actionTaken', 'पूर्ततेसाठी केलेली कार्यवाही लिहा');
      if (b.recoveredAmount > b.amount) add('recoveredAmount', 'वसूल रक्कम आक्षेपाधीन रकमेपेक्षा जास्त असू शकत नाही');
      if (b.recoveredAmount > 0 && !b.complianceDate) add('complianceDate', 'वसुली नोंदवण्यासाठी पूर्तता दिनांक भरा');
      if (b.sentDate && !b.complianceDate) add('sentDate', 'आधी पूर्तता दिनांक भरा');
      if (b.sentDate && b.complianceDate && b.sentDate < b.complianceDate) add('sentDate', 'पूर्तता पाठवल्याचा दिनांक पूर्तता दिनांकानंतरचा हवा');
      if (b.droppedDate && !b.sentDate) add('droppedDate', 'आधी पूर्तता पाठवल्याचा दिनांक भरा');
      if (b.droppedDate && b.sentDate && b.droppedDate < b.sentDate) add('droppedDate', 'आक्षेप वगळल्याचा दिनांक पूर्तता पाठवल्यानंतरचा हवा');
      if (b.droppedDate && !b.droppedOrder) add('droppedOrder', 'वगळल्याचा आदेश / पत्र क्रमांक लिहा');
      const today = localToday();
      for (const k of ['complianceDate', 'sentDate', 'droppedDate']) if (b[k] && b[k] > today) add(k, 'भविष्यातील दिनांक चालणार नाही');
    }),
  cols: (b) => ({
    audit_id: b.auditId, para_no: b.paraNo, details: b.details, amount: b.amount, responsible: b.responsible, action_taken: b.actionTaken,
    compliance_date: b.complianceDate, recovered_amount: b.recoveredAmount, sent_date: b.sentDate, dropped_date: b.droppedDate,
    dropped_order: b.droppedDate ? b.droppedOrder : null, remarks: b.remarks,
  }),
  toApi: (r) => ({
    id: r.id, auditId: r.audit_id, audit: `${r.report_no} — ${r.f_label}`, auditYear: r.f_label, reportNo: r.report_no, paraNo: r.para_no, details: r.details,
    amount: num(r.amount), responsible: r.responsible, actionTaken: r.action_taken, complianceDate: d10(r.compliance_date), recoveredAmount: num(r.recovered_amount),
    due: Math.round((num(r.amount) - num(r.recovered_amount)) * 100) / 100, sentDate: d10(r.sent_date), droppedDate: d10(r.dropped_date), droppedOrder: r.dropped_order,
    state: objState(r), remarks: r.remarks, ...audit(r),
  }),
  search: ['a.report_no', 'x.para_no', 'x.details', 'x.responsible', 'x.remarks'],
  sort: { id: 'x.id', paraNo: 'x.para_no', amount: 'x.amount', complianceDate: 'x.compliance_date' },
  defaultSort: 'x.id',
  check: async (gpId, b, exclude) => {
    const a = await db('n27_audits').where({ id: b.auditId, grampanchayat_id: gpId }).whereNull('deleted_at').first('received_date', 'total_objections');
    if (!a) throw ApiError.validation([{ field: 'auditId', message: 'लेखापरीक्षण अहवाल सापडला नाही' }]);
    const dup = db('n30_objections').where({ grampanchayat_id: gpId, audit_id: b.auditId, para_no: b.paraNo }).whereNull('deleted_at');
    if (exclude) dup.whereNot('id', exclude);
    if (await dup.first('id')) throw ApiError.conflict('Exists', [{ field: 'paraNo', message: 'या अहवालातील हा परिच्छेद आधीच नोंदवलेला आहे' }]);
    const cnt = db('n30_objections').where({ audit_id: b.auditId }).whereNull('deleted_at');
    if (exclude) cnt.whereNot('id', exclude);
    const { c } = await cnt.count('* as c').first();
    if (Number(c) >= a.total_objections) throw ApiError.validation([{ field: 'auditId', message: `या अहवालात एकूण ${a.total_objections} आक्षेप आहेत — सर्व आधीच नोंदवले आहेत` }]);
    const got = d10(a.received_date);
    if (b.complianceDate && b.complianceDate < got) throw ApiError.validation([{ field: 'complianceDate', message: `पूर्तता अहवाल मिळाल्यानंतरची (${got}) हवी` }]);
  },
  option: (r) => ({ id: r.id, label: `${r.report_no} — परिच्छेद ${r.para_no}` }),
  refs: [],
});
// a नमुना २७ report can't be deleted while its objections are registered, nor cut below their number
{
  const rep = DEFS.find((d) => d.path === 'n27-audits');
  rep.refs.push(['n30_objections', 'audit_id']);
  const before = rep.check;
  rep.check = async (gpId, b, exclude) => {
    await before(gpId, b, exclude);
    if (!exclude) return;
    const { c } = await db('n30_objections').where('audit_id', exclude).whereNull('deleted_at').count('* as c').first();
    if (b.totalObjections < Number(c)) throw ApiError.validation([{ field: 'totalObjections', message: `नमुना ३० मध्ये ${c} आक्षेप नोंदवलेले आहेत — संख्या त्यापेक्षा कमी करता येत नाही` }]);
    const first = await db('n30_objections').where('audit_id', exclude).whereNull('deleted_at').min('compliance_date as d').first();
    if (first?.d && b.receivedDate > d10(first.d)) throw ApiError.validation([{ field: 'receivedDate', message: `${d10(first.d)} रोजीची पूर्तता आहे — अहवाल त्यापूर्वी मिळालेला हवा` }]);
  };
}

/* ---- नमुना ३१ — प्रवास भत्ता देयक ---- */
const TRAVEL_BASIS = [
  { value: 'km', label: 'दर प्रति कि.मी.' },
  { value: 'actual', label: 'प्रत्यक्ष भाडे' },
];
const TRAVEL_CATEGORIES = [
  { value: 'sarpanch', label: 'सरपंच' },
  { value: 'upsarpanch', label: 'उपसरपंच' },
  { value: 'member', label: 'सदस्य' },
  { value: 'employee', label: 'कर्मचारी' },
];
const MEMBER_DESIGNATIONS = TRAVEL_CATEGORIES.filter((c) => c.value !== 'employee');
const p31 = (v) => Math.round(Number(v || 0) * 100);
const r31 = (p) => p / 100;
const day31 = (v) => (v ? String(v).slice(0, 10) : null);
const money31 = (v) => z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(9_999_999).multipleOf(0.01, 'जास्तीत जास्त २ दशांश').optional()).transform((x) => x ?? null);
const nameMaster31 = (path, table, noun, max, label, refs) => ({
  path,
  perm: C.PERM.n31,
  table,
  noun,
  body: z.object({ name: reqStr(max, `${label} आवश्यक`) }),
  cols: (b) => ({ name: b.name }),
  toApi: (r) => ({ id: r.id, name: r.name, ...audit(r) }),
  search: ['x.name'],
  sort: { id: 'x.id', name: 'x.name' },
  defaultSort: 'x.name',
  unique: async (gpId, b, exclude) => {
    const q = db(table).where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
    if (exclude) q.whereNot('id', exclude);
    if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: `हे नाव आधीच नोंदवलेले आहे` }]);
  },
  option: (r) => ({ id: r.id, label: r.name }),
  refs,
});
/** the rate in force on a date: the latest active one whose effective date is on or before it */
const rateOn31 = (table, gpId, where, d) => db(table).where({ grampanchayat_id: gpId, is_active: 1, ...where }).whereNull('deleted_at').where('effective_from', '<=', d).orderBy('effective_from', 'desc').first();
const rateDup31 = async (table, gpId, where, from, exclude, field) => {
  const q = db(table).where({ grampanchayat_id: gpId, ...where, effective_from: from }).whereNull('deleted_at');
  if (exclude) q.whereNot('id', exclude);
  if (await q.first('id')) throw ApiError.conflict('Exists', [{ field, message: 'या दिनांकापासूनचा दर आधीच नोंदवलेला आहे' }]);
};

DEFS.push(
  {
    ...nameMaster31('n31-modes', 'n31_modes', 'प्रवास प्रकार', 100, 'प्रवास प्रकार', [['n31_ta_rates', 'mode_id'], ['n31_bills', 'mode_id']]),
    body: z.object({ name: reqStr(100, 'प्रवास प्रकार आवश्यक'), basis: oneOf(TRAVEL_BASIS, 'भत्ता कसा द्यायचा ते निवडा') }),
    cols: (b) => ({ name: b.name, basis: b.basis }),
    toApi: (r) => ({ id: r.id, name: r.name, basis: r.basis, basisLabel: C.labelOf(TRAVEL_BASIS, r.basis), ...audit(r) }),
    check: async (gpId, b, exclude) => {
      if (!exclude || b.basis === 'km') return;
      if (await db('n31_ta_rates').where('mode_id', exclude).whereNull('deleted_at').first('id')) {
        throw ApiError.validation([{ field: 'basis', message: 'या प्रकाराचे प्रति कि.मी. दर नोंदवलेले आहेत — प्रत्यक्ष भाडे करता येत नाही' }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.name} (${C.labelOf(TRAVEL_BASIS, r.basis)})`, basis: r.basis }),
  },
  nameMaster31('n31-reasons', 'n31_reasons', 'प्रवासाचे कारण', 150, 'प्रवासाचे कारण', [['n31_bills', 'reason_id']]),
  {
    path: 'n31-ta-rates',
    perm: C.PERM.n31,
    table: 'n31_ta_rates',
    noun: 'प्रवास भत्ता दर',
    join: (qb) => qb.join('n31_modes as m', 'm.id', 'x.mode_id'),
    extraSelect: ['m.name as mode_name'],
    body: z.object({
      modeId: id('प्रवास प्रकार निवडा'),
      ratePerKm: z.coerce.number({ message: 'दर लिहा' }).gt(0, 'दर ० पेक्षा जास्त हवा').max(1000, 'दर खूप जास्त आहे').multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
      effectiveFrom: date('कोणत्या दिनांकापासून लागू ते निवडा'),
    }),
    cols: (b) => ({ mode_id: b.modeId, rate_per_km: b.ratePerKm, effective_from: b.effectiveFrom }),
    toApi: (r) => ({ id: r.id, modeId: r.mode_id, mode: r.mode_name, ratePerKm: num(r.rate_per_km), effectiveFrom: day31(r.effective_from), ...audit(r) }),
    search: ['m.name'],
    sort: { id: 'x.id', effectiveFrom: 'x.effective_from', ratePerKm: 'x.rate_per_km' },
    defaultSort: 'x.effective_from',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      const m = await db('n31_modes').where({ id: b.modeId, grampanchayat_id: gpId }).whereNull('deleted_at').first('basis');
      if (!m) throw ApiError.validation([{ field: 'modeId', message: 'प्रवास प्रकार सापडला नाही' }]);
      if (m.basis !== 'km') throw ApiError.validation([{ field: 'modeId', message: 'हा प्रकार प्रत्यक्ष भाड्याचा आहे — त्याला प्रति कि.मी. दर लागत नाही' }]);
      await rateDup31('n31_ta_rates', gpId, { mode_id: b.modeId }, b.effectiveFrom, exclude, 'effectiveFrom');
    },
    option: (r) => ({ id: r.id, label: `${r.mode_name} — ₹${num(r.rate_per_km)}/कि.मी.` }),
    refs: [],
  },
  {
    path: 'n31-da-rates',
    perm: C.PERM.n31,
    table: 'n31_da_rates',
    noun: 'दैनंदिन भत्ता दर',
    body: z.object({
      category: oneOf(TRAVEL_CATEGORIES, 'कोणासाठी ते निवडा'),
      perDay: z.coerce.number({ message: 'दर लिहा' }).min(0, 'दर ऋण असू शकत नाही').max(100000).multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
      effectiveFrom: date('कोणत्या दिनांकापासून लागू ते निवडा'),
    }),
    cols: (b) => ({ category: b.category, per_day: b.perDay, effective_from: b.effectiveFrom }),
    toApi: (r) => ({ id: r.id, category: r.category, categoryLabel: C.labelOf(TRAVEL_CATEGORIES, r.category), perDay: num(r.per_day), effectiveFrom: day31(r.effective_from), ...audit(r) }),
    search: [],
    sort: { id: 'x.id', effectiveFrom: 'x.effective_from', perDay: 'x.per_day' },
    defaultSort: 'x.effective_from',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => rateDup31('n31_da_rates', gpId, { category: b.category }, b.effectiveFrom, exclude, 'effectiveFrom'),
    option: (r) => ({ id: r.id, label: `${C.labelOf(TRAVEL_CATEGORIES, r.category)} — ₹${num(r.per_day)}/दिवस` }),
    refs: [],
  },
  {
    path: 'n31-members',
    perm: C.PERM.n31,
    table: 'n31_members',
    noun: 'सदस्य',
    body: z
      .object({
        name: reqStr(150, 'सदस्याचे नाव आवश्यक'),
        designation: oneOf(MEMBER_DESIGNATIONS, 'पद निवडा'),
        wardNo: optStr(20),
        mobile: z.preprocess(blank, z.string().regex(/^[6-9]\d{9}$/, '१० अंकी मोबाईल क्रमांक लिहा').optional()).transform((v) => v ?? null),
        termFrom: date('कार्यकाळ सुरू दिनांक निवडा'),
        termTo: optDate,
      })
      .refine((b) => !b.termTo || b.termTo >= b.termFrom, { path: ['termTo'], message: 'कार्यकाळ संपण्याचा दिनांक सुरू दिनांकानंतरचा हवा' }),
    cols: (b) => ({ name: b.name, designation: b.designation, ward_no: b.wardNo, mobile: b.mobile, term_from: b.termFrom, term_to: b.termTo }),
    toApi: (r) => ({
      id: r.id, name: r.name, designation: r.designation, designationLabel: C.labelOf(MEMBER_DESIGNATIONS, r.designation), wardNo: r.ward_no, mobile: r.mobile,
      termFrom: day31(r.term_from), termTo: day31(r.term_to), ...audit(r),
    }),
    search: ['x.name', 'x.ward_no', 'x.mobile'],
    sort: { id: 'x.id', name: 'x.name', termFrom: 'x.term_from' },
    defaultSort: 'x.name',
    check: async (gpId, b, exclude) => {
      if (b.designation !== 'member') {
        // one sarpanch / upa-sarpanch at a time
        const q = db('n31_members').where({ grampanchayat_id: gpId, designation: b.designation, is_active: 1 }).whereNull('deleted_at')
          .where((w) => w.whereNull('term_to').orWhere('term_to', '>=', b.termFrom));
        if (b.termTo) q.where('term_from', '<=', b.termTo);
        if (exclude) q.whereNot('id', exclude);
        const other = await q.first('name');
        if (other) throw ApiError.validation([{ field: 'designation', message: `या कालावधीत ${other.name} हे ${C.labelOf(MEMBER_DESIGNATIONS, b.designation)} आहेत` }]);
      }
      if (exclude) {
        const q = db('n31_bills').where('member_id', exclude).whereNull('deleted_at').where((w) => { w.where('depart_date', '<', b.termFrom); if (b.termTo) w.orWhere('depart_date', '>', b.termTo); });
        const out = await q.first('bill_no');
        if (out) throw ApiError.validation([{ field: 'termFrom', message: `देयक क्र. ${out.bill_no} या कार्यकाळाबाहेर जाते — कार्यकाळ बदलता येत नाही` }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.name} (${C.labelOf(MEMBER_DESIGNATIONS, r.designation)}${r.ward_no ? `, प्रभाग ${r.ward_no}` : ''})` }),
    refs: [['n31_bills', 'member_id']],
  },
  {
    path: 'n31-bills',
    perm: C.PERM.n31,
    table: 'n31_bills',
    noun: 'प्रवास भत्ता देयक',
    autoNo: 'bill_no',
    join: (qb) => qb
      .join('financial_years as f', 'f.id', 'x.financial_year_id')
      .join('n31_modes as m', 'm.id', 'x.mode_id')
      .join('n31_reasons as rs', 'rs.id', 'x.reason_id')
      .leftJoin('n31_members as mb', 'mb.id', 'x.member_id')
      .leftJoin('n13_employees as e', 'e.id', 'x.employee_id'),
    extraSelect: ['f.label as f_label', 'm.name as mode_name', 'm.basis', 'rs.name as reason_name', 'mb.name as member_name', 'e.name as employee_name'],
    ...yearFilter,
    body: z
      .object({
        financialYearId: id('आर्थिक वर्ष निवडा'),
        billDate: date('देयक दिनांक निवडा'),
        travellerKind: z.enum(['member', 'employee'], { message: 'प्रवास करणारे सदस्य की कर्मचारी ते निवडा' }),
        memberId: optId,
        employeeId: optId,
        reasonId: id('प्रवासाचे कारण निवडा'),
        fromPlace: reqStr(150, 'कोठून ते लिहा'),
        toPlace: reqStr(150, 'कोठे ते लिहा'),
        departDate: date('प्रवास सुरू दिनांक निवडा'),
        returnDate: date('परत आल्याचा दिनांक निवडा'),
        modeId: id('प्रवास प्रकार निवडा'),
        distanceKm: z.preprocess(blank, z.coerce.number().min(0).max(10000, 'अंतर खूप जास्त आहे').multipleOf(0.1, 'अंतर १ दशांशापर्यंत लिहा').optional()).transform((v) => v ?? 0),
        fare: money31(),
        otherAmount: money31(),
        otherDetails: optStr(255),
        resolutionNo: optStr(60),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        const add = (path, message) => ctx.addIssue({ code: 'custom', path: [path], message });
        if (b.travellerKind === 'member' && !b.memberId) add('memberId', 'सदस्य निवडा');
        if (b.travellerKind === 'employee' && !b.employeeId) add('employeeId', 'कर्मचारी निवडा');
        if (b.fromPlace.trim() === b.toPlace.trim()) add('toPlace', 'कोठून व कोठे वेगळे हवे');
        if (b.returnDate < b.departDate) add('returnDate', 'परत आल्याचा दिनांक प्रवास सुरू झाल्यानंतरचा हवा');
        if (b.billDate < b.returnDate) add('billDate', 'देयक प्रवास संपल्यानंतरचे हवे');
        if (b.otherAmount > 0 && !b.otherDetails) add('otherDetails', 'इतर खर्चाचा तपशील लिहा');
      }),
    cols: (b) => ({
      financial_year_id: b.financialYearId, bill_date: b.billDate, traveller_kind: b.travellerKind,
      member_id: b.travellerKind === 'member' ? b.memberId : null, employee_id: b.travellerKind === 'employee' ? b.employeeId : null, category: b._calc.category,
      reason_id: b.reasonId, from_place: b.fromPlace, to_place: b.toPlace, depart_date: b.departDate, return_date: b.returnDate, mode_id: b.modeId,
      distance_km: b._calc.km ? b.distanceKm : 0, fare: b._calc.km ? null : b.fare, ta_rate: b._calc.taRate, ta_amount: r31(b._calc.taP),
      da_days: b._calc.days, da_rate: r31(b._calc.daRateP), da_amount: r31(b._calc.daP), other_amount: b.otherAmount || 0, other_details: b.otherAmount > 0 ? b.otherDetails : null,
      total: r31(b._calc.taP + b._calc.daP + p31(b.otherAmount)), resolution_no: b.resolutionNo, remarks: b.remarks,
    }),
    toApi: (r) => ({
      id: r.id, billNo: r.bill_no, financialYearId: r.financial_year_id, financialYear: r.f_label, billDate: day31(r.bill_date), travellerKind: r.traveller_kind,
      memberId: r.member_id, employeeId: r.employee_id, traveller: r.traveller_kind === 'member' ? r.member_name : r.employee_name, category: r.category, categoryLabel: C.labelOf(TRAVEL_CATEGORIES, r.category),
      reasonId: r.reason_id, reason: r.reason_name, fromPlace: r.from_place, toPlace: r.to_place, departDate: day31(r.depart_date), returnDate: day31(r.return_date),
      modeId: r.mode_id, mode: r.mode_name, basis: r.basis, distanceKm: num(r.distance_km), fare: r.fare === null ? null : num(r.fare), taRate: r.ta_rate === null ? null : num(r.ta_rate),
      taAmount: num(r.ta_amount), daDays: r.da_days, daRate: num(r.da_rate), daAmount: num(r.da_amount), otherAmount: num(r.other_amount), otherDetails: r.other_details,
      total: num(r.total), resolutionNo: r.resolution_no, remarks: r.remarks, ...audit(r),
    }),
    search: ['mb.name', 'e.name', 'x.from_place', 'x.to_place', 'rs.name'],
    sort: { id: 'x.id', billNo: 'x.bill_no', billDate: 'x.bill_date', departDate: 'x.depart_date', total: 'x.total' },
    defaultSort: 'x.bill_no',
    defaultOrder: 'desc',
    check: async (gpId, b) => {
      await dateInYear(b.financialYearId, b.billDate, 'billDate', 'देयक दिनांक');
      const today = localToday();
      if (b.returnDate > today) throw ApiError.validation([{ field: 'returnDate', message: 'पूर्ण झालेल्या प्रवासाचेच देयक करता येते' }]);
      let category;
      if (b.travellerKind === 'member') {
        const m = await db('n31_members').where({ id: b.memberId, grampanchayat_id: gpId }).whereNull('deleted_at').first('designation', 'term_from', 'term_to', 'name');
        if (!m) throw ApiError.validation([{ field: 'memberId', message: 'सदस्य सापडला नाही' }]);
        if (b.departDate < day31(m.term_from) || (m.term_to && b.departDate > day31(m.term_to))) throw ApiError.validation([{ field: 'departDate', message: `प्रवास ${m.name} यांच्या कार्यकाळातील हवा` }]);
        category = m.designation;
      } else {
        const e = await db('n13_employees').where({ id: b.employeeId, grampanchayat_id: gpId }).whereNull('deleted_at').first('joining_date');
        if (!e) throw ApiError.validation([{ field: 'employeeId', message: 'कर्मचारी सापडला नाही' }]);
        if (b.departDate < day31(e.joining_date)) throw ApiError.validation([{ field: 'departDate', message: 'प्रवास कर्मचारी रुजू झाल्यानंतरचा हवा' }]);
        category = 'employee';
      }
      await mustExist('n31_reasons', gpId, b.reasonId, 'reasonId', 'प्रवासाचे कारण सापडले नाही');
      const mode = await db('n31_modes').where({ id: b.modeId, grampanchayat_id: gpId }).whereNull('deleted_at').first('basis', 'name');
      if (!mode) throw ApiError.validation([{ field: 'modeId', message: 'प्रवास प्रकार सापडला नाही' }]);
      const km = mode.basis === 'km';
      let taP;
      let taRate = null;
      if (km) {
        if (!(b.distanceKm > 0)) throw ApiError.validation([{ field: 'distanceKm', message: 'जाणे-येणे एकूण अंतर (कि.मी.) लिहा' }]);
        const rate = await rateOn31('n31_ta_rates', gpId, { mode_id: b.modeId }, b.departDate);
        if (!rate) throw ApiError.validation([{ field: 'modeId', message: `${mode.name} चा ${b.departDate} रोजी लागू प्रवास भत्ता दर नाही — 'प्रवास भत्ता दर माहिती' मध्ये भरा` }]);
        taRate = num(rate.rate_per_km);
        taP = Math.round(b.distanceKm * p31(taRate));
      } else {
        if (!(b.fare > 0)) throw ApiError.validation([{ field: 'fare', message: 'प्रत्यक्ष भाडे (₹) लिहा' }]);
        taP = p31(b.fare);
      }
      const da = await rateOn31('n31_da_rates', gpId, { category }, b.departDate);
      if (!da) throw ApiError.validation([{ field: 'departDate', message: `${C.labelOf(TRAVEL_CATEGORIES, category)} साठी ${b.departDate} रोजी लागू दैनंदिन भत्ता दर नाही — 'दैनंदिन भत्ता दर माहिती' मध्ये भरा` }]);
      const days = Math.round((Date.parse(b.returnDate) - Date.parse(b.departDate)) / 86400000) + 1;
      const daRateP = p31(da.per_day);
      b._calc = { category, km, taRate, taP, days, daRateP, daP: days * daRateP };
    },
    option: (r) => ({ id: r.id, label: `देयक ${r.bill_no} — ${r.traveller_kind === 'member' ? r.member_name : r.employee_name}` }),
    refs: [],
  },
);
// a नमुना १३ employee with travel bills can't be deleted
DEFS.find((d) => d.path === 'n13-employees').refs.push(['n31_bills', 'employee_id']);

/* ---- नमुना ३३ — वृक्ष नोंदवही ---- */
const TREE_KINDS = [
  { value: 'fruit', label: 'फळझाड' },
  { value: 'shade', label: 'सावलीचे झाड' },
  { value: 'timber', label: 'इमारती लाकूड' },
  { value: 'ornamental', label: 'शोभेचे झाड' },
  { value: 'medicinal', label: 'औषधी' },
  { value: 'other', label: 'इतर' },
];
const FELL_REASONS = [
  { value: 'dead', label: 'वाळलेले / मृत झाड' },
  { value: 'dangerous', label: 'धोकादायक झाड' },
  { value: 'development', label: 'विकास कामासाठी' },
  { value: 'disease', label: 'रोगग्रस्त' },
  { value: 'other', label: 'इतर' },
];
const count33 = (msg, min = 0) => z.coerce.number({ message: msg }).int('पूर्ण संख्या लिहा').min(min, min ? `किमान ${min}` : 'संख्या ऋण असू शकत नाही').max(1_000_000);
const felled33 = async (treeId, exclude) => {
  const q = db('n33_fellings').where('tree_id', treeId).whereNull('deleted_at');
  if (exclude) q.whereNot('id', exclude);
  const r = await q.sum('count as c').min('fell_date as first').first();
  return { count: Number(r?.c || 0), first: r?.first ? String(r.first).slice(0, 10) : null };
};
const FELLED_SQ = '(select coalesce(sum(fl.count),0) from n33_fellings fl where fl.tree_id = x.id and fl.deleted_at is null)';

DEFS.push(
  {
    path: 'n33-types',
    perm: C.PERM.n33,
    table: 'n33_types',
    noun: 'वृक्ष प्रकार',
    body: z.object({ name: reqStr(120, 'वृक्षाचे नाव आवश्यक'), kind: oneOf(TREE_KINDS, 'झाडाचा प्रकार निवडा') }),
    cols: (b) => ({ name: b.name, kind: b.kind }),
    toApi: (r) => ({ id: r.id, name: r.name, kind: r.kind, kindLabel: C.labelOf(TREE_KINDS, r.kind), ...audit(r) }),
    search: ['x.name'],
    sort: { id: 'x.id', name: 'x.name' },
    defaultSort: 'x.name',
    unique: async (gpId, b, exclude) => {
      const q = db('n33_types').where({ grampanchayat_id: gpId, name: b.name }).whereNull('deleted_at');
      if (exclude) q.whereNot('id', exclude);
      if (await q.first('id')) throw ApiError.conflict('Exists', [{ field: 'name', message: 'हे नाव आधीच नोंदवलेले आहे' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.name} (${C.labelOf(TREE_KINDS, r.kind)})` }),
    refs: [['n33_trees', 'type_id']],
  },
  {
    path: 'n33-trees',
    perm: C.PERM.n33,
    table: 'n33_trees',
    noun: 'वृक्ष नोंद',
    autoNo: 'sr_no',
    join: (qb) => qb.join('n33_types as ty', 'ty.id', 'x.type_id'),
    extraSelect: ['ty.name as type_name', 'ty.kind as type_kind', db.raw(`${FELLED_SQ} as felled`)],
    filters: { typeId: optionalId },
    applyFilters: (qb, q) => { if (q.typeId) qb.where('x.type_id', q.typeId); },
    body: z
      .object({
        typeId: id('वृक्ष प्रकार निवडा'),
        location: reqStr(255, 'लागवडीचे ठिकाण आवश्यक'),
        plantedDate: date('लागवड दिनांक निवडा'),
        plantedCount: count33('लावलेल्या झाडांची संख्या लिहा', 1),
        survivingCount: count33('जगलेल्या झाडांची संख्या लिहा'),
        scheme: optStr(150),
        cost: z.preprocess(blank, z.coerce.number().min(0, 'खर्च ऋण असू शकत नाही').max(999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        caretaker: optStr(150),
        remarks: optStr(255),
      })
      .refine((b) => b.survivingCount <= b.plantedCount, { path: ['survivingCount'], message: 'जगलेली झाडे लावलेल्या झाडांपेक्षा जास्त असू शकत नाहीत' }),
    cols: (b) => ({ type_id: b.typeId, location: b.location, planted_date: b.plantedDate, planted_count: b.plantedCount, surviving_count: b.survivingCount, scheme: b.scheme, cost: b.cost, caretaker: b.caretaker, remarks: b.remarks }),
    toApi: (r) => {
      const felled = Number(r.felled);
      return {
        id: r.id, srNo: r.sr_no, typeId: r.type_id, type: r.type_name, kindLabel: C.labelOf(TREE_KINDS, r.type_kind), location: r.location, plantedDate: String(r.planted_date).slice(0, 10),
        plantedCount: r.planted_count, survivingCount: r.surviving_count, survivalPct: r.planted_count ? Math.round((r.surviving_count * 1000) / r.planted_count) / 10 : 0,
        felled, standing: r.surviving_count - felled, scheme: r.scheme, cost: num(r.cost), caretaker: r.caretaker, remarks: r.remarks, ...audit(r),
      };
    },
    search: ['ty.name', 'x.location', 'x.scheme', 'x.caretaker'],
    sort: { id: 'x.id', srNo: 'x.sr_no', plantedDate: 'x.planted_date', plantedCount: 'x.planted_count' },
    defaultSort: 'x.sr_no',
    check: async (gpId, b, exclude) => {
      await mustExist('n33_types', gpId, b.typeId, 'typeId', 'वृक्ष प्रकार सापडला नाही');
      if (b.plantedDate > localToday()) throw ApiError.validation([{ field: 'plantedDate', message: 'भविष्यातील दिनांक चालणार नाही' }]);
      if (exclude) {
        const f = await felled33(exclude);
        if (b.survivingCount < f.count) throw ApiError.validation([{ field: 'survivingCount', message: `${f.count} झाडांची तोड नोंदवलेली आहे — जगलेली झाडे त्यापेक्षा कमी असू शकत नाहीत` }]);
        if (f.first && b.plantedDate > f.first) throw ApiError.validation([{ field: 'plantedDate', message: `${f.first} रोजीची तोड आहे — लागवड त्यापूर्वीची हवी` }]);
      }
    },
    option: (r) => ({ id: r.id, label: `${r.sr_no}. ${r.type_name} — ${r.location} (उभी ${r.surviving_count - Number(r.felled)})` }),
    refs: [['n33_fellings', 'tree_id']],
  },
  {
    path: 'n33-fellings',
    perm: C.PERM.n33,
    table: 'n33_fellings',
    noun: 'वृक्ष-तोड नोंद',
    join: (qb) => qb.join('n33_trees as t', 't.id', 'x.tree_id').join('n33_types as ty', 'ty.id', 't.type_id').join('financial_years as f', 'f.id', 'x.financial_year_id'),
    extraSelect: ['t.sr_no as tree_sr', 't.location', 'ty.name as type_name', 'f.label as f_label'],
    ...yearFilter,
    body: z
      .object({
        financialYearId: id('आर्थिक वर्ष निवडा'),
        treeId: id('वृक्ष नोंद निवडा'),
        fellDate: date('तोड दिनांक निवडा'),
        count: count33('तोडलेल्या झाडांची संख्या लिहा', 1),
        reason: oneOf(FELL_REASONS, 'तोडीचे कारण निवडा'),
        permissionNo: reqStr(80, 'वृक्ष तोड परवानगी क्रमांक आवश्यक'),
        permissionDate: date('परवानगी दिनांक निवडा'),
        soldTo: optStr(150),
        saleAmount: z.preprocess(blank, z.coerce.number().min(0, 'रक्कम ऋण असू शकत नाही').max(999_999_999).multipleOf(0.01).optional()).transform((v) => v ?? 0),
        replantedCount: z.preprocess(blank, count33('बदल्यात लावलेल्या झाडांची संख्या योग्य नाही').optional()).transform((v) => v ?? 0),
        remarks: optStr(255),
      })
      .superRefine((b, ctx) => {
        if (b.permissionDate > b.fellDate) ctx.addIssue({ code: 'custom', path: ['permissionDate'], message: 'परवानगी तोडीपूर्वीची / त्याच दिवशीची हवी' });
        if (b.saleAmount > 0 && !b.soldTo) ctx.addIssue({ code: 'custom', path: ['soldTo'], message: 'लाकूड कोणाला विकले ते लिहा' });
      }),
    cols: (b) => ({
      tree_id: b.treeId, financial_year_id: b.financialYearId, fell_date: b.fellDate, count: b.count, reason: b.reason, permission_no: b.permissionNo, permission_date: b.permissionDate,
      sold_to: b.soldTo, sale_amount: b.saleAmount, replanted_count: b.replantedCount, remarks: b.remarks,
    }),
    toApi: (r) => ({
      id: r.id, treeId: r.tree_id, tree: `${r.tree_sr}. ${r.type_name} — ${r.location}`, financialYearId: r.financial_year_id, financialYear: r.f_label, fellDate: String(r.fell_date).slice(0, 10),
      count: r.count, reason: r.reason, reasonLabel: C.labelOf(FELL_REASONS, r.reason), permissionNo: r.permission_no, permissionDate: String(r.permission_date).slice(0, 10),
      soldTo: r.sold_to, saleAmount: num(r.sale_amount), replantedCount: r.replanted_count, remarks: r.remarks, ...audit(r),
    }),
    search: ['ty.name', 't.location', 'x.permission_no', 'x.sold_to'],
    sort: { id: 'x.id', fellDate: 'x.fell_date', count: 'x.count' },
    defaultSort: 'x.fell_date',
    defaultOrder: 'desc',
    check: async (gpId, b, exclude) => {
      await dateInYear(b.financialYearId, b.fellDate, 'fellDate', 'तोड दिनांक');
      if (b.fellDate > localToday()) throw ApiError.validation([{ field: 'fellDate', message: 'भविष्यातील दिनांक चालणार नाही' }]);
      const t = await db('n33_trees').where({ id: b.treeId, grampanchayat_id: gpId }).whereNull('deleted_at').first('planted_date', 'surviving_count');
      if (!t) throw ApiError.validation([{ field: 'treeId', message: 'वृक्ष नोंद सापडली नाही' }]);
      const planted = String(t.planted_date).slice(0, 10);
      if (b.fellDate < planted) throw ApiError.validation([{ field: 'fellDate', message: `तोड लागवडीनंतरची (${planted}) हवी` }]);
      const f = await felled33(b.treeId, exclude);
      const standing = t.surviving_count - f.count;
      if (b.count > standing) throw ApiError.validation([{ field: 'count', message: standing > 0 ? `या नोंदीतील फक्त ${standing} झाडे उभी आहेत` : 'या नोंदीतील सर्व झाडे आधीच तोडलेली आहेत' }]);
    },
    option: (r) => ({ id: r.id, label: `${r.type_name} — ${String(r.fell_date).slice(0, 10)}` }),
    refs: [],
  },
);

/* ---- नमुना ३२ — कर्ज रक्कम परतावा (कर्जाऊ रकमांची वसुली) ---- */
const REC_MODES = [
  { value: 'cash', label: 'रोख' },
  { value: 'cheque', label: 'धनादेश' },
  { value: 'salary', label: 'वेतनातून कपात' },
  { value: 'other', label: 'इतर' },
];
const p32 = (v) => Math.round(Number(v || 0) * 100);
const r32 = (p) => p / 100;
const rs32 = (p) => `₹${r32(p).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const LEDGER_SQ = (col) => `(select coalesce(sum(rc.amount),0) from n32_recoveries rc where rc.advance_id = ${col} and rc.deleted_at is null)`;
const ledgerOf32 = async (advanceId, exclude) => {
  const q = db('n32_recoveries').where('advance_id', advanceId).whereNull('deleted_at');
  if (exclude) q.whereNot('id', exclude);
  const r = await q.sum('amount as a').min('recovery_date as first').first();
  return { p: p32(r?.a), first: r?.first ? String(r.first).slice(0, 10) : null };
};

DEFS.push({
  path: 'n32-recoveries',
  perm: C.PERM.n32,
  table: 'n32_recoveries',
  noun: 'वसुली नोंद',
  join: (qb) => qb.join('n17_advances as a', 'a.id', 'x.advance_id').join('financial_years as f', 'f.id', 'x.financial_year_id'),
  extraSelect: [
    'a.sr_no as adv_sr', 'a.person_name', 'a.amount as adv_amount', 'a.recovered_amount as adv_earlier', 'f.label as f_label',
    db.raw('(select coalesce(sum(r2.amount),0) from n32_recoveries r2 where r2.advance_id = x.advance_id and r2.deleted_at is null and (r2.recovery_date < x.recovery_date or (r2.recovery_date = x.recovery_date and r2.id <= x.id))) as upto'),
  ],
  filters: { advanceId: optionalId, financialYearId: optionalId },
  applyFilters: (qb, q) => {
    if (q.advanceId) qb.where('x.advance_id', q.advanceId);
    if (q.financialYearId) qb.where('x.financial_year_id', q.financialYearId);
  },
  body: z.object({
    advanceId: id('कर्जाऊ रक्कम नोंद निवडा'),
    financialYearId: id('आर्थिक वर्ष निवडा'),
    recoveryDate: date('वसुली दिनांक निवडा'),
    amount: z.coerce.number({ message: 'वसूल रक्कम लिहा' }).gt(0, 'रक्कम ० पेक्षा जास्त हवी').max(9_999_999_999).multipleOf(0.01, 'जास्तीत जास्त २ दशांश'),
    mode: oneOf(REC_MODES, 'वसुली कशी झाली ते निवडा'),
    receiptNo: optStr(60),
    remarks: optStr(255),
  }).refine((b) => b.mode === 'salary' || b.receiptNo, { path: ['receiptNo'], message: 'पावती / संदर्भ क्रमांक लिहा' }),
  cols: (b) => ({ advance_id: b.advanceId, financial_year_id: b.financialYearId, recovery_date: b.recoveryDate, amount: b.amount, mode: b.mode, receipt_no: b.receiptNo, remarks: b.remarks }),
  toApi: (r) => {
    const balance = p32(r.adv_amount) - p32(r.adv_earlier) - p32(r.upto);
    return {
      id: r.id, advanceId: r.advance_id, advance: `${r.adv_sr}. ${r.person_name}`, advanceAmount: num(r.adv_amount), financialYearId: r.financial_year_id, financialYear: r.f_label,
      recoveryDate: String(r.recovery_date).slice(0, 10), amount: num(r.amount), mode: r.mode, modeLabel: C.labelOf(REC_MODES, r.mode), receiptNo: r.receipt_no,
      balanceAfter: r32(balance), remarks: r.remarks, ...audit(r),
    };
  },
  search: ['a.person_name', 'x.receipt_no', 'x.remarks'],
  sort: { id: 'x.id', recoveryDate: 'x.recovery_date', amount: 'x.amount' },
  defaultSort: 'x.recovery_date',
  defaultOrder: 'desc',
  check: async (gpId, b, exclude) => {
    await dateInYear(b.financialYearId, b.recoveryDate, 'recoveryDate', 'वसुली दिनांक');
    if (b.recoveryDate > localToday()) throw ApiError.validation([{ field: 'recoveryDate', message: 'भविष्यातील दिनांक चालणार नाही' }]);
    const a = await db('n17_advances').where({ id: b.advanceId, grampanchayat_id: gpId }).whereNull('deleted_at').first('advance_date', 'amount', 'recovered_amount', 'person_name');
    if (!a) throw ApiError.validation([{ field: 'advanceId', message: 'कर्जाऊ रक्कम नोंद सापडली नाही' }]);
    const given = String(a.advance_date).slice(0, 10);
    if (b.recoveryDate < given) throw ApiError.validation([{ field: 'recoveryDate', message: `वसुली रक्कम दिल्यानंतरची (${given}) हवी` }]);
    const l = await ledgerOf32(b.advanceId, exclude);
    const left = p32(a.amount) - p32(a.recovered_amount) - l.p;
    if (p32(b.amount) > left) throw ApiError.validation([{ field: 'amount', message: left > 0 ? `${a.person_name} यांच्याकडून फक्त ${rs32(left)} येणे बाकी आहे` : 'ही रक्कम पूर्ण वसूल झाली आहे' }]);
  },
  option: (r) => ({ id: r.id, label: `${r.person_name} — ${String(r.recovery_date).slice(0, 10)}` }),
  refs: [],
});

// नमुना १७ कर्जाऊ रकमा: count the नमुना ३२ recoveries in the total recovered and the balance, and keep the
// advance consistent with them. The advance's own figure stays "recovered before the ledger".
{
  const adv = DEFS.find((d) => d.path === 'n17-advances');
  adv.extraSelect = [...(adv.extraSelect || []), db.raw(`${LEDGER_SQ('x.id')} as ledger_recovered`)];
  const baseToApi = adv.toApi;
  adv.toApi = (r) => {
    const out = baseToApi(r);
    const ledgerP = p32(r.ledger_recovered);
    const totalP = p32(r.recovered_amount) + ledgerP;
    return { ...out, ledgerRecovered: r32(ledgerP), recoveredTotal: r32(totalP), balance: r32(p32(r.amount) - totalP) };
  };
  const baseOption = adv.option;
  adv.option = (r) => ({ ...baseOption(r), label: `${r.sr_no}. ${r.person_name} — ₹${num(r.amount)} (बाकी ${rs32(p32(r.amount) - p32(r.recovered_amount) - p32(r.ledger_recovered))})` });
  const baseCheck = adv.check;
  adv.check = async (gpId, b, exclude) => {
    if (baseCheck) await baseCheck(gpId, b, exclude);
    if (!exclude) return;
    const l = await ledgerOf32(exclude);
    if (!l.p) return;
    if (p32(b.amount) < p32(b.recoveredAmount) + l.p) throw ApiError.validation([{ field: 'amount', message: `पूर्वीची वसुली व नमुना ३२ मधील ${rs32(l.p)} वसुली मिळून ${rs32(p32(b.recoveredAmount) + l.p)} होते — कर्जाऊ रक्कम त्यापेक्षा कमी असू शकत नाही` }]);
    if (b.advanceDate > l.first) throw ApiError.validation([{ field: 'advanceDate', message: `${l.first} रोजीची वसुली आहे — दिनांक त्यापूर्वीचा हवा` }]);
  };
  adv.refs = [...(adv.refs || []), ['n32_recoveries', 'advance_id']];
}

/* registers of the old panel, described field by field (gpRegisters.js) */
DEFS.push(...require('./gpRegisters').DEFS);

/* ------------------------------------------------------------------ */
/* router factory                                                      */
/* ------------------------------------------------------------------ */
const AE_STATUS = z.enum(['active', 'inactive', 'pending', 'all']).optional().default('all');

function masterRouter(def) {
  const router = Router({ mergeParams: true });
  const base = (gpId) => {
    const qb = db(`${def.table} as x`).where('x.grampanchayat_id', gpId).whereNull('x.deleted_at');
    if (def.join) def.join(qb);
    return qb;
  };
  const SELECT = ['x.*', ...(def.extraSelect || [])];

  async function getOne(gpId, rowId) {
    const r = await base(gpId).where('x.id', rowId).first(SELECT);
    if (!r) throw ApiError.notFound(`${def.noun} सापडले नाही`);
    return r;
  }
  async function checks(gpId, b, exclude) {
    if (def.unique) await def.unique(gpId, b, exclude);
    if (def.check) await def.check(gpId, b, exclude);
  }

  // नमुना ८ masters: entries from the app wait for approval on the website (appEntries.js)
  const viaApp = AE.TABLES.has(def.table);
  const listQuery = listQuerySchema.extend({ ...(def.filters || {}), ...(viaApp ? { status: AE_STATUS } : {}) });

  router.get('/', allow(def.perm, 'list'), validate({ query: listQuery }), async (req, res) => {
    const q = req.valid.query;
    const { data, meta } = await runList(
      {
        base: () => base(req.gp.id),
        select: SELECT,
        searchColumns: def.search,
        sortMap: def.sort,
        defaultSort: def.defaultSort,
        naturalSort: 'x.id',
        statusColumn: 'x.is_active',
        applyFilters: (qb) => {
          if (def.applyFilters) def.applyFilters(qb, q);
          if (q.status === 'pending') AE.wherePending(qb);
        },
        map: def.toApi,
      },
      q,
    );
    ok(res, data, viaApp ? { ...meta, pending: await AE.countPending(def.table, req.gp.id) } : meta);
  });

  // Active rows for dropdowns. Any role that may list the property register may read them too.
  router.get('/options', allow([...def.perm, ...C.PERM.register], 'list'), async (req, res) => {
    const rows = await base(req.gp.id).where('x.is_active', 1).orderBy(def.defaultSort, def.defaultOrder || 'asc').orderBy('x.id').limit(2000).select(SELECT);
    ok(res, rows.map(def.option));
  });

  if (def.summary) router.get('/summary', allow(def.perm, 'list'), async (req, res) => ok(res, (await def.summary(req.gp.id)).map(([label, value, unit]) => ({ label, value, unit }))));

  router.get('/:id', allow(def.perm, 'view'), validate({ params: idParam }), async (req, res) => {
    const r = await getOne(req.gp.id, req.valid.params.id);
    ok(res, { ...def.toApi(r), ...(def.toDetail ? def.toDetail(r) : {}) });
  });

  router.post('/', allow(def.perm, 'create'), validate({ body: def.body }), async (req, res) => {
    const b = req.valid.body;
    await checks(req.gp.id, b);
    // optional running number per gram panchayat (def.autoNo = column), assigned on create only
    const newId = await db.transaction(async (trx) => {
      const extra = {};
      if (def.autoNo) {
        await serialLock(trx, `${def.table}:${req.gp.id}`);
        const last = await trx(def.table).where({ grampanchayat_id: req.gp.id, ...Object.fromEntries((def.autoNoBy || []).map(([col, name]) => [col, b[name]])) }).modify(forUpdateMysql).max(`${def.autoNo} as m`).first();
        extra[def.autoNo] = (last?.m || 0) + 1;
      }
      const rowId = await insertId(trx(def.table).insert({ ...def.cols(b), ...extra, ...(viaApp ? AE.createdCols(req) : {}), grampanchayat_id: req.gp.id, created_by: req.user.id, updated_by: req.user.id }));
      return rowId;
    });
    created(res, def.toApi(await getOne(req.gp.id, newId)));
  });

  router.put('/:id', allow(def.perm, 'edit'), validate({ params: idParam, body: def.body }), async (req, res) => {
    const rowId = req.valid.params.id;
    await getOne(req.gp.id, rowId);
    await checks(req.gp.id, req.valid.body, rowId);
    await db(def.table).where('id', rowId).update({ ...def.cols(req.valid.body), updated_by: req.user.id });
    ok(res, def.toApi(await getOne(req.gp.id, rowId)), undefined, 'Updated');
  });

  router.patch('/:id/status', allow(def.perm, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
    const rowId = req.valid.params.id;
    await getOne(req.gp.id, rowId);
    if (def.beforeStatus) await def.beforeStatus(req.gp.id, await db(def.table).where('id', rowId).first(), req.valid.body.isActive);
    await db(def.table).where('id', rowId).update({ is_active: req.valid.body.isActive, ...(viaApp ? AE.statusCols(req) : {}), updated_by: req.user.id });
    ok(res, def.toApi(await getOne(req.gp.id, rowId)), undefined, 'Status updated');
  });

  router.delete('/:id', allow(def.perm, 'delete'), validate({ params: idParam }), async (req, res) => {
    const rowId = req.valid.params.id;
    await getOne(req.gp.id, rowId);
    if (def.beforeDelete) await def.beforeDelete(req.gp.id, await db(def.table).where('id', rowId).first());
    // refs: [table, column, softDeleted = true] — rows that still point at this record
    for (const [table, col, soft = true] of def.refs || []) {
      const q = db(table).where(col, rowId);
      if (soft) q.whereNull('deleted_at');
      if (await q.first('id')) {
        throw ApiError.conflict(`${def.noun} इतर नोंदींमध्ये वापरले आहे; हटवता येणार नाही. निष्क्रिय करा.`);
      }
    }
    await db(def.table).where('id', rowId).update({ deleted_at: new Date(), updated_by: req.user.id });
    ok(res, {}, undefined, 'Deleted');
  });

  return router;
}

/** Mounts every village master under `/n8/<path>`. */
function mountMasters(router) {
  for (const def of DEFS) router.use(`/n8/${def.path}`, masterRouter(def));
}

module.exports = { mountMasters, mustExist, DEFS, periodLabel, periodOptionLabel };
