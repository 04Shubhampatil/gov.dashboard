const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Router } = require('express');
const multer = require('multer');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize, authorizeAny } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { idParam, optionalId } = require('../../utils/list');
const ApiError = require('../../utils/ApiError');
const schemas = require('./users.schemas');
const svc = require('./users.service');
const { importUsers, TEMPLATE } = require('./users.import');
const { UPLOAD_DIR } = require('../../config/uploads');

const router = Router();
const M = 'users';

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, file.originalname.toLowerCase().endsWith('.csv')),
});

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const picUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    // Random name: never trust the client filename.
    filename: (_req, file, cb) => cb(null, `user-${crypto.randomBytes(12).toString('hex')}${IMAGE_TYPES[file.mimetype]}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(IMAGE_TYPES[file.mimetype] ? null : ApiError.badRequest('Profile picture must be JPG, PNG or WebP'), !!IMAGE_TYPES[file.mimetype]),
});

router.get('/', authorize(M, 'list'), validate({ query: schemas.listUsers }), async (req, res) => {
  const { data, meta } = await svc.listUsers(req.valid.query);
  ok(res, data, meta);
});

router.get('/stats', authorize(M, 'list'), validate({ query: z.object({ grampanchayatId: optionalId, roleId: optionalId }) }), async (req, res) =>
  ok(res, await svc.stats(req.valid.query)),
);

router.get(
  '/check-availability',
  authorizeAny([[M, 'create'], [M, 'edit']]),
  validate({ query: z.object({ email: z.string().trim().max(150).optional(), mobile: z.string().trim().max(10).optional(), excludeId: optionalId }) }),
  async (req, res) => ok(res, await svc.checkAvailability(req.valid.query)),
);

router.get('/import/template', authorize(M, 'create'), (_req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="users-import-template.csv"');
  res.send(TEMPLATE);
});

router.post('/import', authorize(M, 'create'), csvUpload.single('file'), async (req, res) => {
  if (!req.file) throw ApiError.validation([{ field: 'file', message: 'युजर्सची CSV फाईल निवडा (only .csv is supported)' }]);
  const roleId = Number(req.body.roleId);
  if (!roleId) throw ApiError.validation([{ field: 'roleId', message: 'युजरची भूमिका (Role) निवडा' }]);
  ok(res, await importUsers(req.file.buffer, roleId, req.user.id), undefined, 'Import finished');
});

router.get('/:id', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await svc.getUserById(req.valid.params.id)));

router.post('/', authorize(M, 'create'), validate({ body: schemas.createUser }), async (req, res) =>
  created(res, await svc.createUser(req.valid.body, req.user.id)),
);

router.put('/:id', authorize(M, 'edit'), validate({ params: idParam, body: schemas.updateUser }), async (req, res) =>
  ok(res, await svc.updateUser(req.valid.params.id, req.valid.body, req.user.id), undefined, 'Updated'),
);

router.patch('/:id/status', authorize(M, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) =>
  ok(res, await svc.setStatus(req.valid.params.id, req.valid.body.isActive, req.user.id), undefined, 'Status updated'),
);

router.patch('/:id/verification', authorize(M, 'toggle'), validate({ params: idParam, body: z.object({ isVerified: z.boolean() }) }), async (req, res) =>
  ok(res, await svc.setVerification(req.valid.params.id, req.valid.body.isVerified, req.user.id), undefined, 'Verification updated'),
);

router.post('/:id/profile-pic', authorize(M, 'edit'), validate({ params: idParam }), picUpload.single('file'), async (req, res) => {
  if (!req.file) throw ApiError.validation([{ field: 'file', message: 'Choose an image' }]);
  try {
    const { previous, profilePicUrl } = await svc.setProfilePic(req.valid.params.id, req.file.filename, req.user.id);
    if (previous) fs.promises.unlink(path.join(UPLOAD_DIR, path.basename(previous))).catch(() => {});
    ok(res, { profilePicUrl }, undefined, 'Profile picture updated');
  } catch (e) {
    fs.promises.unlink(req.file.path).catch(() => {});
    throw e;
  }
});

router.delete('/:id', authorize(M, 'delete'), validate({ params: idParam }), async (req, res) => {
  await svc.removeUser(req.valid.params.id, req.user.id);
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
