const crypto = require('crypto');
const { Router } = require('express');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const db = require('../../config/db');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const { GP_ROLES } = require('../../config/modules');
const authSvc = require('../auth/auth.service');
const { sha256, mobileOk, publicVillage, gpInfo, toGpInfo } = require('./shared');
const content = require('./content');
const { insertId } = require('../../db/dialect');
const { dbRateStore } = require('../../utils/dbRateStore');
const { sweepExpired } = require('../../utils/sweep');

/**
 * Public part of the mobile-app API (no token):
 *   GET  /mobile/geo/districts | blocks?districtId | gps?blockId   location pickers on the login screen
 *   GET  /mobile/village/:gpId                                      guest view (profile, notices, sabhas)
 *   POST /mobile/otp/request   { gpId, mobile }                     send a 4-digit OTP
 *   POST /mobile/otp/verify    { gpId, mobile, otp, loginAs }       citizen → citizen session; staff role → normal GP-portal tokens
 *
 * SMS: there is no SMS gateway yet. Outside production, or in production with OTP_DEV_ECHO=true (testing
 * phase), the code is returned in the response as `devOtp` (the app shows it on the OTP screen) and printed in
 * the API log. OTP_TEST_NUMBERS (comma-separated mobiles) limits that to those numbers; empty = every number.
 * Turn OTP_DEV_ECHO off before real use: with it on, anyone who knows a mobile number can sign in as that person.
 */
const router = Router();

const OTP_TTL_MIN = 5;
const OTP_MAX_ATTEMPTS = 5;
const CITIZEN_SESSION_DAYS = 90;
const TEST_NUMBERS = new Set((process.env.OTP_TEST_NUMBERS || '').split(',').map((x) => x.trim()).filter(Boolean));
/** Whether the code is shown (no SMS gateway): always in development; in production only in test mode. */
const echoOtp = (mobile) => !env.isProd || (process.env.OTP_DEV_ECHO === 'true' && (!TEST_NUMBERS.size || TEST_NUMBERS.has(mobile)));
const STAFF_LOGIN_AS = GP_ROLES; // gram-sevak, sarpanch, deputy-sarpanch, member, operator

let limiterNo = 0;
const limiter = (limit, minutes) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    store: dbRateStore(`otp${++limiterNo}`),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'खूप प्रयत्न झाले. थोड्या वेळाने पुन्हा प्रयत्न करा.' } }),
  });

const id = z.coerce.number().int().positive();
const mobile = z.string().trim().refine(mobileOk, 'मोबाइल नंबर १० अंकी असावा');

/* ------------------------------------------------------------------ */
/* location pickers                                                    */
/* ------------------------------------------------------------------ */
router.get('/geo/districts', async (_req, res) => {
  const rows = await db('districts').where('is_active', 1).orderBy('name_en').orderBy('id').select('id', 'name_en', 'name_mr');
  ok(res, rows.map((r) => ({ id: r.id, nameEn: r.name_en, nameMr: r.name_mr })));
});

router.get('/geo/blocks', validate({ query: z.object({ districtId: id }) }), async (req, res) => {
  const rows = await db('blocks').where({ district_id: req.valid.query.districtId, is_active: 1 }).orderBy('name_en').orderBy('id').select('id', 'name_en', 'name_mr');
  ok(res, rows.map((r) => ({ id: r.id, nameEn: r.name_en, nameMr: r.name_mr })));
});

router.get('/geo/gps', validate({ query: z.object({ blockId: id }) }), async (req, res) => {
  const rows = await db('grampanchayats').where({ block_id: req.valid.query.blockId, is_active: 1 }).whereNull('deleted_at').orderBy('name_en').orderBy('id').select('id', 'name_en', 'name_mr', 'lgd_code');
  ok(res, rows.map((r) => ({ id: r.id, nameEn: r.name_en, nameMr: r.name_mr, lgdCode: r.lgd_code })));
});

/* ------------------------------------------------------------------ */
/* guest                                                               */
/* ------------------------------------------------------------------ */
/** Guest home: village profile, notices, sabhas + the home-screen content (gpOverview, banners, places, events, ticker). */
router.get('/village/:gpId', validate({ params: z.object({ gpId: id }) }), async (req, res) => {
  const gpId = req.valid.params.gpId;
  const village = await publicVillage(gpId);
  const [gpOverview, home] = await Promise.all([content.gpOverview(gpId, village.gp), content.homeContent(gpId, req)]);
  ok(res, { ...village, gpOverview, ...home });
});

/* ------------------------------------------------------------------ */
/* OTP login                                                           */
/* ------------------------------------------------------------------ */
router.post('/otp/request', limiter(8, 15), validate({ body: z.object({ gpId: id, mobile }) }), async (req, res) => {
  const { gpId, mobile: m } = req.valid.body;
  const g = await gpInfo(gpId);
  if (!g || !g.is_active) throw ApiError.validation([{ field: 'gpId', message: 'ग्रामपंचायत निवडा' }]);

  await sweepExpired();
  // one live code per mobile + village; a new request replaces the old one
  await db('otp_codes').where({ mobile: m, grampanchayat_id: gpId, purpose: 'login' }).whereNull('used_at').update({ used_at: new Date() });
  const code = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  await db('otp_codes').insert({
    mobile: m,
    purpose: 'login',
    grampanchayat_id: gpId,
    code_hash: sha256(`${gpId}:${m}:${code}`),
    expires_at: new Date(Date.now() + OTP_TTL_MIN * 60 * 1000),
    ip: req.ip?.slice(0, 45) || null,
  });
  const echo = echoOtp(m);
  if (echo) console.log(`[OTP] ${m} @ GP ${gpId}: ${code} (test mode — no SMS gateway configured)`);
  ok(res, { sent: true, expiresInSec: OTP_TTL_MIN * 60, ...(echo ? { devOtp: code } : {}) }, undefined, 'OTP पाठवला');
});

const verifySchema = z.object({
  gpId: id,
  mobile,
  otp: z.string().trim().regex(/^\d{4}$/, 'OTP ४ अंकी असावा'),
  loginAs: z.enum(['citizen', ...STAFF_LOGIN_AS], { message: 'लॉगिन प्रकार निवडा' }),
  deviceName: z.string().max(100).optional(),
});

router.post('/otp/verify', limiter(20, 15), validate({ body: verifySchema }), async (req, res) => {
  const b = req.valid.body;
  const row = await db('otp_codes')
    .where({ mobile: b.mobile, grampanchayat_id: b.gpId, purpose: 'login' })
    .whereNull('used_at')
    .orderBy('id', 'desc')
    .first();
  if (!row || new Date(row.expires_at) < new Date()) throw ApiError.validation([{ field: 'otp', message: 'OTP कालबाह्य झाला. पुन्हा OTP मिळवा.' }]);
  if (row.attempts >= OTP_MAX_ATTEMPTS) throw ApiError.validation([{ field: 'otp', message: 'खूप चुकीचे प्रयत्न. पुन्हा OTP मिळवा.' }]);
  const good = crypto.timingSafeEqual(Buffer.from(row.code_hash), Buffer.from(sha256(`${b.gpId}:${b.mobile}:${b.otp}`)));
  if (!good) {
    await db('otp_codes').where('id', row.id).increment('attempts', 1);
    throw ApiError.validation([{ field: 'otp', message: 'OTP चुकीचा आहे' }]);
  }

  const ctx = { ip: req.ip, userAgent: req.get('user-agent'), deviceName: b.deviceName || 'e-Gram mobile' };

  if (b.loginAs === 'citizen') {
    await db('otp_codes').where('id', row.id).update({ used_at: new Date() });
    const out = await db.transaction(async (trx) => {
      let c = await trx('citizens').where({ grampanchayat_id: b.gpId, mobile: b.mobile }).first();
      if (!c) {
        const cid = await insertId(trx('citizens').insert({ grampanchayat_id: b.gpId, mobile: b.mobile }));
        c = await trx('citizens').where('id', cid).first();
      }
      if (!c.is_active) throw ApiError.forbidden('हे खाते बंद केले आहे. ग्रामपंचायत कार्यालयाशी संपर्क करा.');
      await trx('citizens').where('id', c.id).update({ last_login_at: new Date() });
      const token = `c.${crypto.randomBytes(32).toString('base64url')}`;
      await trx('citizen_sessions').insert({
        citizen_id: c.id,
        token_hash: sha256(token),
        device_name: ctx.deviceName.slice(0, 100),
        expires_at: new Date(Date.now() + CITIZEN_SESSION_DAYS * 864e5),
      });
      return { token, citizen: c };
    });
    const g = await gpInfo(b.gpId);
    return ok(res, { kind: 'citizen', token: out.token, citizen: toCitizen(out.citizen), gp: toGpInfo(g) }, undefined, 'लॉगिन झाले');
  }

  // staff: an active GP-portal account with this mobile and role, linked to the chosen village
  const user = await db('users as u')
    .join('roles as r', 'r.id', 'u.role_id')
    .join('user_grampanchayats as ug', 'ug.user_id', 'u.id')
    .whereNull('u.deleted_at')
    .where({ 'u.mobile': b.mobile, 'r.slug': b.loginAs, 'ug.grampanchayat_id': b.gpId, 'u.is_active': 1, 'r.is_active': 1 })
    .first('u.*');
  if (!user) {
    await db('otp_codes').where('id', row.id).increment('attempts', 1);
    throw ApiError.validation([{ field: 'loginAs', message: 'या मोबाइल नंबरवर या ग्रामपंचायतीसाठी निवडलेल्या भूमिकेचे खाते नाही' }]);
  }
  await db('otp_codes').where('id', row.id).update({ used_at: new Date(), user_id: user.id });
  const { tokens } = await db.transaction(async (trx) => {
    await trx('users').where('id', user.id).update({ last_login_at: new Date() });
    return authSvc.buildTokens(trx, user, { ...ctx, portal: 'gp' });
  });
  const session = await authSvc.sessionPayload(user.id, 'gp');
  const g = await gpInfo(b.gpId);
  ok(res, { kind: 'staff', ...session, tokens, gp: toGpInfo(g) }, undefined, 'लॉगिन झाले');
});

const toCitizen = (c) => ({ id: c.id, mobile: c.mobile, nameEn: c.name_en, nameMr: c.name_mr, email: c.email, address: c.address, grampanchayatId: c.grampanchayat_id });

module.exports = { router, toCitizen };
