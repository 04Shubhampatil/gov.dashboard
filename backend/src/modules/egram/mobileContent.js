const fs = require('fs');
const path = require('path');
const { Router } = require('express');
const { z } = require('zod');
const db = require('../../config/db');
const ApiError = require('../../utils/ApiError');
const { validate } = require('../../middleware/validate');
const { ok, created } = require('../../utils/response');
const { idParam } = require('../../utils/list');
const { UPLOAD_DIR } = require('../../config/uploads');
const { allow } = require('./gpAccess');
const S = require('../mobile/shared');
const { toBanner, toPlace } = require('../mobile/content');

/**
 * ॲप बॅनर व पर्यटन स्थळे — home-screen banners and places to visit shown in the mobile app.
 * Mounted at /egram/:gpId/mobile/content (GP portal; module `mobile-content`).
 *   GET    /banners | /places                 all rows of this village (active + inactive), sorted
 *   POST   /banners | /places                 multipart; `image` file (JPG/PNG/WebP ≤ 6 MB) + fields
 *   PUT    /banners/:id | /places/:id         multipart; `image` optional (replaces the old one)
 *   PATCH  /banners/:id/status | /places/:id/status   { isActive }
 *   DELETE /banners/:id | /places/:id
 */
const router = Router({ mergeParams: true });
const K = ['mobile-content'];

const blank = (v) => (v === '' || v === null ? undefined : v);
const optStr = (max) => z.preprocess(blank, z.string().trim().max(max).optional()).transform((v) => v ?? null);
const flag = z.preprocess((v) => (v === 'true' || v === '1' || v === 1 ? true : v === 'false' || v === '0' || v === 0 ? false : v), z.boolean().optional());
const sortOrder = z.preprocess(blank, z.coerce.number().int().min(0).max(9999).optional()).transform((v) => v ?? 0);

const removeFile = (file) => {
  if (file) fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(file))).catch(() => {});
};

const KINDS = {
  banners: {
    table: 'mobile_banners',
    map: toBanner,
    notFound: 'बॅनर सापडला नाही',
    schema: z.object({
      title: z.string({ message: 'शीर्षक आवश्यक' }).trim().min(2, 'शीर्षक आवश्यक').max(200),
      description: optStr(500),
      sortOrder,
      isActive: flag,
    }),
    cols: (b) => ({ title: b.title, description: b.description, sort_order: b.sortOrder }),
    msg: { created: 'बॅनर जोडला', updated: 'बॅनर अद्ययावत केला', deleted: 'बॅनर हटवला' },
  },
  places: {
    table: 'mobile_places',
    map: toPlace,
    notFound: 'पर्यटन स्थळ सापडले नाही',
    schema: z.object({
      name: z.string({ message: 'स्थळाचे नाव आवश्यक' }).trim().min(2, 'स्थळाचे नाव आवश्यक').max(200),
      nameEn: optStr(200),
      category: optStr(100),
      description: optStr(5000),
      sortOrder,
      isActive: flag,
    }),
    cols: (b) => ({ name: b.name, name_en: b.nameEn, category: b.category, description: b.description, sort_order: b.sortOrder }),
    msg: { created: 'पर्यटन स्थळ जोडले', updated: 'पर्यटन स्थळ अद्ययावत केले', deleted: 'पर्यटन स्थळ हटवले' },
  },
};

for (const [kind, k] of Object.entries(KINDS)) {
  const find = (gpId, id) => db(k.table).where({ id, grampanchayat_id: gpId }).first();
  const mustFind = async (gpId, id) => {
    const r = await find(gpId, id);
    if (!r) throw ApiError.notFound(k.notFound);
    return r;
  };
  /** multer stored the file before validation ran: drop it again when the request fails */
  const cleanup = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (e) {
      removeFile(req.file?.filename);
      throw e;
    }
  };
  const validBody = (req, _res, next) => {
    const r = k.schema.safeParse(req.body || {});
    if (!r.success) {
      removeFile(req.file?.filename);
      return next(ApiError.validation(r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }))));
    }
    req.valid = { ...(req.valid || {}), body: r.data };
    return next();
  };

  router.get(`/${kind}`, allow(K, 'list'), async (req, res) => {
    const rows = await db(k.table).where('grampanchayat_id', req.gp.id).orderBy('sort_order').orderBy('id');
    ok(res, rows.map((r) => k.map(r, req)));
  });

  router.post(
    `/${kind}`,
    allow(K, 'create'),
    S.photoUpload.single('image'),
    validBody,
    cleanup(async (req, res) => {
      if (!req.file) throw ApiError.validation([{ field: 'image', message: 'फोटो निवडा' }]);
      const b = req.valid.body;
      const [id] = await db(k.table).insert({ ...k.cols(b), grampanchayat_id: req.gp.id, image_file: req.file.filename, is_active: b.isActive ?? true, created_by: req.user.id, updated_by: req.user.id });
      created(res, k.map(await find(req.gp.id, id), req), k.msg.created);
    }),
  );

  router.put(
    `/${kind}/:id`,
    allow(K, 'edit'),
    validate({ params: idParam }),
    S.photoUpload.single('image'),
    validBody,
    cleanup(async (req, res) => {
      const old = await mustFind(req.gp.id, req.valid.params.id);
      const b = req.valid.body;
      const row = { ...k.cols(b), updated_by: req.user.id };
      if (b.isActive !== undefined) row.is_active = b.isActive;
      if (req.file) row.image_file = req.file.filename;
      await db(k.table).where('id', old.id).update(row);
      if (req.file) removeFile(old.image_file);
      ok(res, k.map(await find(req.gp.id, old.id), req), undefined, k.msg.updated);
    }),
  );

  router.patch(`/${kind}/:id/status`, allow(K, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) => {
    const r = await mustFind(req.gp.id, req.valid.params.id);
    await db(k.table).where('id', r.id).update({ is_active: req.valid.body.isActive, updated_by: req.user.id });
    ok(res, k.map(await find(req.gp.id, r.id), req), undefined, req.valid.body.isActive ? 'सुरू केले' : 'बंद केले');
  });

  router.delete(`/${kind}/:id`, allow(K, 'delete'), validate({ params: idParam }), async (req, res) => {
    const r = await mustFind(req.gp.id, req.valid.params.id);
    await db(k.table).where('id', r.id).del();
    removeFile(r.image_file);
    ok(res, {}, undefined, k.msg.deleted);
  });
}

module.exports = router;
