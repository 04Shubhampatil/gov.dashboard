const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize, authorizeAny } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { idParam, listQuerySchema } = require('../../utils/list');
const svc = require('./roles.service');

const router = Router();
const M = 'privileges';

const roleBody = z.object({
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9-]+$/, 'Lowercase letters, digits and dashes only').optional(),
  name: z.string().trim().min(1).max(100),
  nameMr: z.string().trim().max(100).optional().nullable(),
});

const flags = { list: z.boolean(), create: z.boolean(), edit: z.boolean(), view: z.boolean(), delete: z.boolean(), toggle: z.boolean() };
const permissionsBody = z.object({
  permissions: z.array(z.object({ moduleId: z.number().int().positive(), ...flags })).max(500),
});

// Role options are needed by anyone who can manage users (role dropdown), not only privilege admins.
router.get('/options', authorizeAny([[M, 'list'], ['users', 'list']]), validate({ query: z.object({ assignable: z.enum(['true', 'false']).optional() }) }), async (req, res) =>
  ok(res, await svc.roleOptions({ assignable: req.valid.query.assignable === 'true' })),
);

router.get('/', authorize(M, 'list'), validate({ query: listQuerySchema.extend({ order: z.enum(['asc', 'desc']).optional() }) }), async (req, res) => {
  const { data, meta } = await svc.listRoles(req.valid.query);
  ok(res, data, meta);
});

router.get('/:id', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await svc.getRole(req.valid.params.id)));
router.post('/', authorize(M, 'create'), validate({ body: roleBody }), async (req, res) => created(res, await svc.createRole(req.valid.body)));
router.put('/:id', authorize(M, 'edit'), validate({ params: idParam, body: roleBody }), async (req, res) =>
  ok(res, await svc.updateRole(req.valid.params.id, req.valid.body), undefined, 'Updated'),
);
router.patch('/:id/status', authorize(M, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) =>
  ok(res, await svc.setStatus(req.valid.params.id, req.valid.body.isActive), undefined, 'Status updated'),
);

router.get('/:id/permissions', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await svc.getPermissions(req.valid.params.id)));
router.put('/:id/permissions', authorize(M, 'edit'), validate({ params: idParam, body: permissionsBody }), async (req, res) =>
  ok(res, await svc.setPermissions(req.valid.params.id, req.valid.body.permissions), undefined, 'Permissions saved'),
);

module.exports = router;
