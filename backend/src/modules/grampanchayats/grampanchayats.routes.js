const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../../middleware/validate');
const { authorize, authorizeAny } = require('../../middleware/auth');
const { ok, created } = require('../../utils/response');
const { listQuerySchema, idParam, optionalId } = require('../../utils/list');
const svc = require('./grampanchayats.service');

const router = Router();
const M = 'grampanchayat';

const EN = /^[a-zA-Z0-9\s\-,.()/]+$/;
const MR = /^[ऀ-ॿa-zA-Z0-9\s\-,.()/]+$/;
const LGD = /^[0-9]{1,20}$/;
const optMr = z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(150).regex(MR, 'Marathi letters only').optional().nullable());

const body = z
  .object({
    nameEn: z.string().trim().min(1, 'Required').max(150).regex(EN, 'English letters only'),
    nameMr: z.string().trim().min(1, 'Required').max(150).regex(MR, 'Marathi letters only'),
    lgdCode: z.string().trim().regex(LGD, 'LGD code must be numeric'),
    // Either an existing block…
    blockId: z.coerce.number().int().positive().optional(),
    // …or the legacy free-text location (created/updated as needed).
    divisionId: z.coerce.number().int().positive().optional(),
    districtNameEn: z.string().trim().max(150).regex(EN, 'English letters only').optional(),
    districtNameMr: optMr,
    districtLgdCode: z.string().trim().regex(LGD, 'LGD code must be numeric').optional(),
    blockNameEn: z.string().trim().max(150).regex(EN, 'English letters only').optional(),
    blockNameMr: optMr,
    blockLgdCode: z.string().trim().regex(LGD, 'LGD code must be numeric').optional(),
  })
  .superRefine((b, ctx) => {
    if (b.blockId) return;
    for (const f of ['divisionId', 'districtNameEn', 'districtLgdCode', 'blockNameEn', 'blockLgdCode']) {
      if (!b[f]) ctx.addIssue({ code: 'custom', path: [f], message: 'Required' });
    }
  });

const listQ = listQuerySchema.extend({ divisionId: optionalId, districtId: optionalId, blockId: optionalId });

router.get('/', authorize(M, 'list'), validate({ query: listQ }), async (req, res) => {
  const { data, meta } = await svc.list(req.valid.query);
  ok(res, data, meta);
});

// GP picker in the user form needs this too.
router.get('/options', authorizeAny([[M, 'list'], ['users', 'list']]), validate({ query: z.object({ blockId: optionalId, search: z.string().trim().max(100).optional() }) }), async (req, res) =>
  ok(res, await svc.options(req.valid.query)),
);

router.get('/:id', authorize(M, 'view'), validate({ params: idParam }), async (req, res) => ok(res, await svc.get(req.valid.params.id)));
router.post('/', authorize(M, 'create'), validate({ body }), async (req, res) => created(res, await svc.create(req.valid.body, req.user.id)));
router.put('/:id', authorize(M, 'edit'), validate({ params: idParam, body }), async (req, res) =>
  ok(res, await svc.update(req.valid.params.id, req.valid.body, req.user.id), undefined, 'Updated'),
);
router.patch('/:id/status', authorize(M, 'toggle'), validate({ params: idParam, body: z.object({ isActive: z.boolean() }) }), async (req, res) =>
  ok(res, await svc.setStatus(req.valid.params.id, req.valid.body.isActive, req.user.id), undefined, 'Status updated'),
);
router.delete('/:id', authorize(M, 'delete'), validate({ params: idParam }), async (req, res) => {
  await svc.remove(req.valid.params.id, req.user.id);
  ok(res, {}, undefined, 'Deleted');
});

module.exports = router;
