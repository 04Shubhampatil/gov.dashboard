const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId } = require('../../utils/list');
const ApiError = require('../../utils/ApiError');
const { MASTERS, getMaster, describe } = require('../../config/masters');
const { serviceFor } = require('./masters.service');

const router = Router();

/** Resolves :key to its master config + service, 404 for unknown keys. */
router.param('key', (req, _res, next, key) => {
  const master = getMaster(key);
  if (!master) return next(ApiError.notFound(`Unknown master "${key}"`));
  req.master = master;
  req.masterSvc = serviceFor(key);
  return next();
});

const perm = (action) => authorize((req) => req.master.key, action);
const idP = z.object({ key: z.string(), id: idParam.shape.id });
// Validate with the per-master schema built from config.
const body = (req, res, next) => validate({ body: req.masterSvc.body })(req, res, next);
const filters = (extra = {}) => (req, res, next) => validate({ query: req.masterSvc.filterSchema.merge(z.object(extra)) })(req, res, next);

/** Catalogue + field metadata so clients render forms/tables without hard-coding them. */
router.get('/', (_req, res) => ok(res, MASTERS.map(describe)));

router.get('/:key', perm('list'), (req, res, next) => validate({ query: listQuerySchema.merge(req.masterSvc.filterSchema) })(req, res, next), async (req, res) => {
  const { data, meta } = await req.masterSvc.list(req.valid.query);
  ok(res, data, meta);
});

// Dropdown options: readable by any authenticated user, since other forms depend on them.
router.get('/:key/options', filters(), async (req, res) => ok(res, await req.masterSvc.options(req.valid.query)));

router.get('/:key/check-name', perm('list'), validate({ query: z.object({ name: z.string().trim().min(1).max(200), excludeId: optionalId }) }), async (req, res) =>
  ok(res, { exists: await req.masterSvc.nameExists(req.valid.query.name, req.valid.query.excludeId) }),
);

router.get('/:key/:id', perm('view'), validate({ params: idP }), async (req, res) => ok(res, await req.masterSvc.get(req.valid.params.id)));

router.post('/:key', perm('create'), body, async (req, res) => created(res, await req.masterSvc.create(req.valid.body, req.user.id)));

router.put('/:key/:id', perm('edit'), validate({ params: idP }), body, async (req, res) =>
  ok(res, await req.masterSvc.update(req.valid.params.id, req.valid.body, req.user.id), undefined, 'Updated'),
);

router.patch('/:key/:id/status', perm('toggle'), validate({ params: idP, body: z.object({ isActive: z.boolean() }) }), async (req, res) =>
  ok(res, await req.masterSvc.setStatus(req.valid.params.id, req.valid.body.isActive, req.user.id), undefined, 'Status updated'),
);

router.delete('/:key/:id', perm('delete'), validate({ params: idP }), async (req, res) => {
  await req.masterSvc.remove(req.valid.params.id, req.user.id);
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
