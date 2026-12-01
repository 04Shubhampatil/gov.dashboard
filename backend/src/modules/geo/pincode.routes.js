const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const { validate } = require('../../middleware/validate');
const { ok } = require('../../utils/response');
const ApiError = require('../../utils/ApiError');

/**
 * Pincode → State / District / Taluka / post-office names (legacy "getStateDistPin").
 * Source: India Post data via api.postalpincode.in (override with PINCODE_API_URL).
 * Results are cached in `pincode_cache` so each pincode is fetched once.
 */
const router = Router();
const API = process.env.PINCODE_API_URL || 'https://api.postalpincode.in/pincode/';
const TTL_DAYS = 90;

async function lookup(pincode) {
  const cached = await db('pincode_cache').where('pincode', pincode).first();
  if (cached && Date.now() - new Date(cached.fetched_at).getTime() < TTL_DAYS * 864e5) {
    return typeof cached.payload === 'string' ? JSON.parse(cached.payload) : cached.payload;
  }

  let json;
  try {
    const res = await fetch(API + pincode, { signal: AbortSignal.timeout(8000) });
    json = await res.json();
  } catch {
    if (cached) return typeof cached.payload === 'string' ? JSON.parse(cached.payload) : cached.payload;
    throw new ApiError(503, 'PINCODE_UNAVAILABLE', 'Pincode service is unavailable right now; enter State/District/Taluka manually');
  }

  const offices = Array.isArray(json) && json[0]?.Status === 'Success' ? json[0].PostOffice || [] : [];
  if (!offices.length) return null;
  const first = offices[0];
  const payload = {
    pincode,
    state: first.State,
    district: first.District,
    taluka: first.Block && first.Block !== 'NA' ? first.Block : first.Division,
    offices: [...new Set(offices.map((o) => o.Name))].sort(),
  };
  await db('pincode_cache').insert({ pincode, payload: JSON.stringify(payload), fetched_at: new Date() }).onConflict('pincode').merge();
  return payload;
}

router.get('/:pincode', validate({ params: z.object({ pincode: z.string().regex(/^[1-9][0-9]{5}$/, 'Pincode must be 6 digits') }) }), async (req, res) => {
  const data = await lookup(req.valid.params.pincode);
  if (!data) throw ApiError.notFound('Pincode not found');
  ok(res, data);
});

module.exports = router;
