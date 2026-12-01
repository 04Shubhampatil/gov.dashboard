const { Router } = require('express');
const db = require('../../config/db');
const { ok } = require('../../utils/response');
const { bool } = require('../../utils/helpers');

const router = Router();

/** Privilege catalogue: panel modules + the 89 legacy e-Gram modules. Any authenticated user may read it. */
router.get('/', async (_req, res) => {
  const rows = await db('modules').orderBy('sort_order');
  ok(
    res,
    rows.map((m) => ({
      id: m.id,
      key: m.key,
      title: m.title,
      titleMr: m.title_mr,
      url: m.url,
      groupKey: m.group_key,
      privilegeFor: m.privilege_for,
      srNo: m.sr_no,
      isLegacy: bool(m.is_legacy),
      sortOrder: m.sort_order,
    })),
  );
});

module.exports = router;
