const crypto = require('crypto');
const { Router } = require('express');
const multer = require('multer');
const env = require('../../config/env');
const ApiError = require('../../utils/ApiError');
const { created } = require('../../utils/response');
const { uploadStorage } = require('../../config/uploads');
const { allow } = require('./gpAccess');
const C = require('./constants');

/**
 * One document or photo for a register form (मंजुरी पत्र, नकाशा, फोटो …). The form keeps the returned name and
 * sends it with the record. Like every upload it is served at /uploads/<name>, under a name that cannot be guessed.
 */
const router = Router({ mergeParams: true });
const TYPES = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const upload = multer({
  storage: uploadStorage((_req, file) => `d-${crypto.randomUUID()}${TYPES[file.mimetype]}`),
  // Vercel refuses request bodies above 4.5 MB
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => (TYPES[file.mimetype] ? cb(null, true) : cb(ApiError.badRequest('फाईल PDF / JPG / PNG असावी'))),
}).single('file');

const P = C.PERM;
router.post('/', allow([...P.works, ...P.registers, ...P.sabha, ...P.waterMeter, ...P.n8Transfer, ...P.n20], 'create'), (req, res, next) =>
  upload(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(ApiError.badRequest('फाईल ४ MB पेक्षा लहान हवी'));
    if (err) return next(err);
    if (!req.file) return next(ApiError.badRequest('फाईल निवडा'));
    return created(res, { name: req.file.filename, url: `${env.apiPrefix}/uploads/${req.file.filename}` });
  }),
);

module.exports = router;
