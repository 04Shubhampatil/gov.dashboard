const { Router } = require('express');
const db = require('../../config/db');
const { ok } = require('../../utils/response');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const C = require('./constants');

/**
 * नमुना १६ helpers. The registers themselves are village masters (gpMasters.js: n16-stock, n16-disposals);
 * this lists the issued नमुना १२ vouchers of type "जडवस्तू संग्रह नोंद करणे" a purchase can be linked to.
 */
const router = Router({ mergeParams: true });

router.get('/vouchers', allow(C.PERM.n16, 'list'), async (req, res) => {
  const rows = await db('n12_vouchers as v').join('financial_years as f', 'f.id', 'v.financial_year_id')
    .where({ 'v.grampanchayat_id': req.gp.id, 'v.expense_type': 'jadvastu' }).whereNull('v.cancelled_at').whereNotNull('v.issued_date')
    .orderBy('v.issued_date', 'desc').limit(500).select('v.id', 'v.voucher_no', 'v.payee_name', 'v.paid_amount', 'f.label as fy');
  ok(res, rows.map((v) => ({ id: v.id, label: `${v.fy} · व्हा. ${v.voucher_no} — ${v.payee_name} — ₹${num(v.paid_amount)}` })));
});

module.exports = { router };
