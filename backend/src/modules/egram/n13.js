const { Router } = require('express');
const db = require('../../config/db');
const { ok } = require('../../utils/response');
const { num } = require('../../utils/helpers');
const { allow } = require('./gpAccess');
const C = require('./constants');

/**
 * नमुना १३ — कर्मचारी वर्गाची सूची व वेतन श्रेणी नोंद वही.
 * The register prints the appointments (कर्मचारी वर्गाची श्रेणी) in the columns of the legacy report, with
 * the sanctioned-post list (कर्मचारी वर्गाची सूची) and the posts / vacancy totals. Inactive rows are left out.
 */
const router = Router({ mergeParams: true });
const TYPE = { full: 'पूर्णकालीक', part: 'अंशकालीक' };

router.get('/register', allow(C.PERM.n13, 'list'), async (req, res) => {
  const gpId = req.gp.id;
  const [appointments, sanctioned] = await Promise.all([
    db('n13_appointments as x').leftJoin('m_tax_types as tt', 'tt.id', 'x.tax_type_id').where({ 'x.grampanchayat_id': gpId, 'x.is_active': 1 }).whereNull('x.deleted_at').orderBy('x.sr_no').select('x.*', 'tt.name as tax_name'),
    db('n13_sanctioned_posts').where({ grampanchayat_id: gpId, is_active: 1 }).whereNull('deleted_at').orderBy('sr_no').select('*'),
  ]);
  const rows = appointments.map((r) => ({
    id: r.id, srNo: r.sr_no, postName: r.post_name, postCount: r.post_count, sanctionedPosts: r.sanctioned_posts, orderNo: r.order_no, orderDate: r.order_date,
    appointmentType: TYPE[r.appointment_type], payScale: r.pay_scale, employeeName: r.employee_name, appointmentDate: r.appointment_date,
    pay: num(r.pay), vacantPosts: r.vacant_posts, address: r.address, taxType: r.tax_name,
  }));
  const posts = sanctioned.map((r) => ({
    id: r.id, srNo: r.sr_no, postName: r.post_name, postCount: r.post_count, sanctionedPosts: r.sanctioned_posts, orderNo: r.order_no, orderDate: r.order_date, appointmentType: TYPE[r.appointment_type], payScale: r.pay_scale,
  }));
  const sum = (list, k) => list.reduce((s, r) => s + Number(r[k] || 0), 0);
  ok(res, {
    gp: req.gp,
    rows,
    posts,
    totals: {
      appointed: rows.length,
      sanctioned: sum(posts, 'sanctionedPosts'),
      vacant: sum(rows, 'vacantPosts'),
      monthlyPay: +sum(rows, 'pay').toFixed(2),
    },
  });
});

module.exports = { router };
