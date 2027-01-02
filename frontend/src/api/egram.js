import client, { unwrap, unwrapList } from './client';
import { crud } from './resources';

/** e-Gram (gram panchayat) workspace — see backend modules/egram. Every call is scoped to one GP. */
export const egramApi = {
  gps: (search) => client.get('/egram/gps', { params: search ? { search } : {} }).then(unwrap),

  /**
   * ॲप बॅनर व पर्यटन स्थळे — backend modules/egram/mobileContent.js. `kind` is 'banners' or 'places'.
   * save() sends multipart (fields + optional `image` file).
   */
  mobileContent: (gpId, kind) => {
    const base = `/egram/${gpId}/mobile/content/${kind}`;
    const form = (fields, file) => {
      const fd = new FormData();
      Object.entries(fields).forEach(([k, v]) => fd.append(k, v === null || v === undefined ? '' : String(v)));
      if (file) fd.append('image', file);
      return fd;
    };
    const multipart = { headers: { 'Content-Type': 'multipart/form-data' } };
    return {
      list: () => client.get(base).then(unwrap),
      create: (fields, file) => client.post(base, form(fields, file), multipart).then(unwrap),
      update: (id, fields, file) => client.put(`${base}/${id}`, form(fields, file), multipart).then(unwrap),
      setStatus: (id, isActive) => client.patch(`${base}/${id}/status`, { isActive }).then(unwrap),
      remove: (id) => client.delete(`${base}/${id}`).then(unwrap),
    };
  },

  /** ॲप वापरकर्ते: citizens who sign in to the mobile app — backend modules/egram/mobileUsers.js. */
  appUsers: (gpId) => {
    const base = `/egram/${gpId}/mobile/users`;
    return {
      list: (params) => client.get(base, { params }).then(unwrapList),
      setStatus: (id, isActive) => client.patch(`${base}/${id}/status`, { isActive }).then(unwrap),
    };
  },

  /** दाखले अर्ज from the mobile app (citizens and office) — backend modules/egram/mobile.js. */
  certificates: (gpId) => {
    const base = `/egram/${gpId}/mobile/certificates`;
    return {
      list: (params) => client.get(base, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/${id}`).then(unwrap),
      types: () => client.get(`/egram/${gpId}/mobile/meta`).then(unwrap).then((m) => m.officeCertificateTypes || m.certificateTypes),
      create: (body) => client.post(base, body).then(unwrap),
      approve: (id, remark) => client.post(`${base}/${id}/approve`, { remark: remark || undefined }).then(unwrap),
      reject: (id, remark) => client.post(`${base}/${id}/reject`, { remark }).then(unwrap),
    };
  },

  /** तक्रारी from the mobile app (citizens and staff) — backend modules/egram/mobile.js. */
  grievances: (gpId) => {
    const base = `/egram/${gpId}/mobile/grievances`;
    return {
      list: (params) => client.get(base, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/${id}`).then(unwrap),
      /** remark (required) + up to 4 photos; sent as multipart like the app does. */
      resolve: (id, remark, files = []) => {
        const fd = new FormData();
        fd.append('remark', remark);
        files.slice(0, 4).forEach((f) => fd.append('photos', f));
        return client.post(`${base}/${id}/resolve`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }).then(unwrap);
      },
    };
  },
  gp: (gpId) => client.get(`/egram/${gpId}`).then(unwrap),
  summary: (gpId) => client.get(`/egram/${gpId}/summary`).then(unwrap),

  /** Village master CRUD: periods, wards, roads, persons, tax-rates, rr-rates, water-rates, light-health-rates. */
  master: (gpId, path) => {
    const base = `/egram/${gpId}/n8/${path}`;
    return { ...crud(base), options: () => client.get(`${base}/options`).then(unwrap), summary: () => client.get(`${base}/summary`).then(unwrap) };
  },

  properties: (gpId) => {
    const base = `/egram/${gpId}/n8/properties`;
    return {
      ...crud(base),
      options: () => client.get(`${base}/options`).then(unwrap),
      calc: (body) => client.post(`${base}/calc`, body).then(unwrap),
      masters: (periodId) => client.get(`${base}/masters`, { params: { periodId: periodId || undefined } }).then(unwrap),
      checkNo: (no, excludeId) => client.get(`${base}/check-no`, { params: { no, excludeId } }).then(unwrap),
    };
  },

  assessmentRegister: (gpId, params) => client.get(`/egram/${gpId}/n8/assessment-register`, { params }).then(unwrap),

  /** One document / photo for a register form → { name, url }. */
  uploadFile: (gpId, file) => {
    const fd = new FormData();
    fd.append('file', file);
    return client.post(`/egram/${gpId}/files`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }).then(unwrap);
  },

  /** Rows of one Excel sheet → { saved, errors: [{ rows, message }] }. */
  importRows: (gpId, sheet, rows) => client.post(`/egram/${gpId}/import/${sheet}`, { rows }).then(unwrap),
  /** क्षेत्रफळ and कर of a properties sheet, nothing saved → [{ rows, floors, totals } | { rows, message }]. */
  previewProperties: (gpId, rows) => client.post(`/egram/${gpId}/import/properties/preview`, { rows }).then(unwrap),

  /** नमुना ८ work on registered properties: फेरफार, बोजा, क्रमांक बदल, पुन्हा आकारणी, प्रमाणीकरण — backend n8.changes.js. */
  changes: (gpId) => {
    const base = `/egram/${gpId}/n8`;
    return {
      propertyOptions: () => client.get(`${base}/property-options`).then(unwrap),
      transfers: (params) => client.get(`${base}/ferfar`, { params }).then(unwrapList),
      transfer: (id) => client.get(`${base}/ferfar/${id}`).then(unwrap),
      createTransfer: (body) => client.post(`${base}/ferfar`, body).then(unwrap),
      decideTransfer: (id, body) => client.post(`${base}/ferfar/${id}/decision`, body).then(unwrap),
      removeTransfer: (id) => client.delete(`${base}/ferfar/${id}`).then(unwrap),
      state: (params) => client.get(`${base}/property-state`, { params }).then(unwrapList),
      setBoja: (id, body) => client.put(`${base}/boja/${id}`, body).then(unwrap),
      setPropertyNo: (id, body) => client.put(`${base}/property-no/${id}`, body).then(unwrap),
      certify: (ids, certified) => client.post(`${base}/certify`, { ids, certified }).then(unwrap),
      history: (params) => client.get(`${base}/changes`, { params }).then(unwrapList),
      recalcPreview: (body) => client.post(`${base}/recalc/preview`, body).then(unwrap),
      recalcApply: (body) => client.post(`${base}/recalc/apply`, body).then(unwrap),
      summary: (periodId) => client.get(`${base}/summary`, { params: { periodId } }).then(unwrap),
      certifySummary: (body) => client.post(`${base}/summary`, body).then(unwrap),
      removeSummary: (id) => client.delete(`${base}/summary/${id}`).then(unwrap),
      diff: (financialYearId) => client.get(`${base}/diff`, { params: { financialYearId } }).then(unwrap),
    };
  },

  /** कलम १२९ (२) नोटीस (kind 'notice') व १२९ (३) जप्ती अधिपत्र ('japti'). */
  notices: (gpId, kind) => {
    const base = `/egram/${gpId}/n9/notices`;
    return {
      list: () => client.get(base, { params: { kind } }).then(unwrap),
      eligible: (params) => client.get(`${base}/eligible`, { params: { ...params, kind } }).then(unwrap),
      get: (id) => client.get(`${base}/${id}`).then(unwrap),
      create: (body) => client.post(base, { ...body, kind }).then(unwrap),
      remove: (id) => client.delete(`${base}/${id}`).then(unwrap),
    };
  },

  /** पाणी मीटर reports (rates, meters, bills and receipts are masters). */
  waterMeter: (gpId) => {
    const base = `/egram/${gpId}/water-meter`;
    return {
      ledger: (financialYearId) => client.get(`${base}/ledger`, { params: { financialYearId } }).then(unwrap),
      state: (meterId) => client.get(`${base}/meters/${meterId}/state`).then(unwrap),
      bill: (id) => client.get(`${base}/bills/${id}`).then(unwrap),
    };
  },

  /** सभा: agenda, attendance, ठराव — shared with the mobile app. */
  sabhas: (gpId) => {
    const base = `/egram/${gpId}/mobile`;
    return {
      types: () => client.get(`${base}/meta`).then(unwrap).then((m) => m.sabhaTypes),
      list: () => client.get(`${base}/sabhas`).then(unwrap),
      get: (id) => client.get(`${base}/sabhas/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/sabhas`, body).then(unwrap),
      update: (id, body) => client.put(`${base}/sabhas/${id}`, body).then(unwrap),
      attendance: (id, rows) => client.put(`${base}/sabhas/${id}/attendance`, { rows }).then(unwrap),
      addResolution: (id, body) => client.post(`${base}/sabhas/${id}/resolutions`, body).then(unwrap),
      decideResolution: (id, approve, body) => client.post(`${base}/resolutions/${id}/${approve ? 'approve' : 'reject'}`, body).then(unwrap),
      complete: (id, minutes) => client.post(`${base}/sabhas/${id}/complete`, { minutes }).then(unwrap),
    };
  },

  /** जन्म / मृत्यू / विवाह नोंदवही — shared with the mobile app. */
  civil: (gpId) => {
    const base = `/egram/${gpId}/mobile/registers`;
    return {
      meta: () => client.get(`${base}/meta`).then(unwrap),
      list: (params) => client.get(base, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/${id}`).then(unwrap),
      create: (body) => client.post(base, body).then(unwrap),
      verify: (id) => client.post(`${base}/${id}/verify`).then(unwrap),
      certificate: (id) => client.post(`${base}/${id}/certificate`).then(unwrap),
    };
  },

  /** नमुना ९ — annual tax demand. */
  n9: (gpId) => {
    const base = `/egram/${gpId}/n9`;
    return {
      preview: (financialYearId) => client.get(`${base}/generate/preview`, { params: { financialYearId } }).then(unwrap),
      generate: (financialYearId) => client.post(`${base}/generate`, { financialYearId }).then(unwrap),
      list: (params) => client.get(`${base}/demands`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/demands/${id}`).then(unwrap),
      update: (id, body) => client.put(`${base}/demands/${id}`, body).then(unwrap),
      remove: (id) => client.delete(`${base}/demands/${id}`).then(unwrap),
      register: (params) => client.get(`${base}/register`, { params }).then(unwrap),
      bills: (params) => client.get(`${base}/bills`, { params }).then(unwrap),
    };
  },

  /** नमुना २१ — कर्मचारी पगार. */
  n21: (gpId) => {
    const base = `/egram/${gpId}/n21`;
    return {
      list: (params) => client.get(`${base}/salaries`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/salaries/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/salaries`, body).then(unwrap),
      cancel: (id, reason) => client.post(`${base}/salaries/${id}/cancel`, { reason }).then(unwrap),
      defaults: (params) => client.get(`${base}/defaults`, { params }).then(unwrap),
      register: (params) => client.get(`${base}/register`, { params }).then(unwrap),
    };
  },

  /** नमुना २६ — मासिक जमा व खर्च विवरण. */
  n26: (gpId) => ({
    statement: (params) => client.get(`/egram/${gpId}/n26/statement`, { params }).then(unwrap),
  }),
  /** मासिक प्रगती अहवाल (प्रपत्र १ ते २२, १५ वा वित्त आयोग). */
  progress: (gpId) => ({
    report: (slug, params) => client.get(`/egram/${gpId}/progress/${slug}`, { params }).then(unwrap),
  }),
  /** नमुना २९ — कर्ज परतफेड नोंदवही. */
  n29: (gpId) => ({
    register: (params) => client.get(`/egram/${gpId}/n29/register`, { params }).then(unwrap),
  }),
  /** नमुना २८ — मागासवर्गीय खर्चाचे मासिक विवरण. */
  n28: (gpId) => ({
    statement: (params) => client.get(`/egram/${gpId}/n28/statement`, { params }).then(unwrap),
  }),
  /** नमुना २० — कामाचे देयक व गोषवारा. */
  n20: (gpId) => {
    const base = `/egram/${gpId}/n20`;
    return {
      position: (params) => client.get(`${base}/position`, { params }).then(unwrap),
      bills: (params) => client.get(`${base}/bills`, { params }).then(unwrapList),
      createBill: (body) => client.post(`${base}/bills`, body).then(unwrap),
      removeBill: (id) => client.delete(`${base}/bills/${id}`).then(unwrap),
      vouchers: () => client.get(`${base}/vouchers`).then(unwrap),
      abstract: () => client.get(`${base}/abstract`).then(unwrap),
    };
  },

  /** नमुना १९ — रोजंदारी हजेरी व खर्च पावती. */
  n19: (gpId) => {
    const base = `/egram/${gpId}/n19`;
    return {
      attendance: {
        list: (params) => client.get(`${base}/attendance`, { params }).then(unwrapList),
        get: (id) => client.get(`${base}/attendance/${id}`).then(unwrap),
        create: (body) => client.post(`${base}/attendance`, body).then(unwrap),
        update: (id, body) => client.put(`${base}/attendance/${id}`, body).then(unwrap),
        remove: (id) => client.delete(`${base}/attendance/${id}`).then(unwrap),
      },
      vouchers: {
        list: (params) => client.get(`${base}/vouchers`, { params }).then(unwrapList),
        get: (id) => client.get(`${base}/vouchers/${id}`).then(unwrap),
        create: (body) => client.post(`${base}/vouchers`, body).then(unwrap),
        cancel: (id, reason) => client.post(`${base}/vouchers/${id}/cancel`, { reason }).then(unwrap),
      },
      payable: (month) => client.get(`${base}/payable`, { params: { month } }).then(unwrap),
      muster: (params) => client.get(`${base}/muster`, { params }).then(unwrap),
    };
  },

  /** नमुना १८ — किरकोळ रोकड वही. */
  n18: (gpId) => {
    const base = `/egram/${gpId}/n18`;
    return {
      list: (params) => client.get(`${base}/vouchers`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/vouchers/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/vouchers`, body).then(unwrap),
      update: (id, body) => client.put(`${base}/vouchers/${id}`, body).then(unwrap),
      remove: (id) => client.delete(`${base}/vouchers/${id}`).then(unwrap),
      advances: (params) => client.get(`${base}/advances`, { params }).then(unwrap),
      summary: (params) => client.get(`${base}/summary`, { params }).then(unwrap),
    };
  },

  /** नमुना १६ — जडवस्तू (purchase vouchers for the dead-stock register). */
  n16: (gpId) => ({
    vouchers: () => client.get(`/egram/${gpId}/n16/vouchers`).then(unwrap),
  }),

  /** नमुना १४ — मुद्रांक हिशेब नोंदवही. */
  n14: (gpId) => {
    const base = `/egram/${gpId}/n14`;
    return {
      ledger: (params) => client.get(`${base}/ledger`, { params }).then(unwrap),
      vouchers: (params) => client.get(`${base}/vouchers`, { params }).then(unwrap),
      get: (id) => client.get(`${base}/entries/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/entries`, body).then(unwrap),
      update: (id, body) => client.put(`${base}/entries/${id}`, body).then(unwrap),
      remove: (id) => client.delete(`${base}/entries/${id}`).then(unwrap),
    };
  },

  /** नमुना १३ — कर्मचारी नोंदवही. */
  n13: (gpId) => ({
    register: () => client.get(`/egram/${gpId}/n13/register`).then(unwrap),
  }),

  /** नमुना २ — पुनर्विनियोजन व नियतवाटप and पुरवणी अंदाजपत्रक. */
  n2: (gpId) => {
    const base = `/egram/${gpId}/n2`;
    return {
      list: (params) => client.get(`${base}/entries`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/entries/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/entries`, body).then(unwrap),
      update: (id, body) => client.put(`${base}/entries/${id}`, body).then(unwrap),
      remove: (id) => client.delete(`${base}/entries/${id}`).then(unwrap),
      heads: (params) => client.get(`${base}/heads`, { params }).then(unwrap),
      supplementary: (params) => client.get(`${base}/supplementary`, { params }).then(unwrap),
    };
  },

  /** नमुना ६ — जमा-खर्चाचे वर्गीकरण. */
  n6: (gpId) => ({
    monthly: (params) => client.get(`/egram/${gpId}/n6/monthly`, { params }).then(unwrap),
    yearly: (params) => client.get(`/egram/${gpId}/n6/yearly`, { params }).then(unwrap),
  }),

  /** नमुना ४ — मत्ता व दायित्वे (one statement per year). */
  n4: (gpId) => ({
    get: (params) => client.get(`/egram/${gpId}/n4/statement`, { params }).then(unwrap),
    save: (body) => client.put(`/egram/${gpId}/n4/statement`, body).then(unwrap),
  }),

  /** नमुना ३ — वार्षिक जमा खर्च. */
  n3: (gpId) => ({
    report: (params) => client.get(`/egram/${gpId}/n3/report`, { params }).then(unwrap),
  }),

  /** नमुना ५ / ५ क — रोकड वही व ताळमेळ पत्रक (reports derived from the other registers). */
  n5: (gpId) => {
    const base = `/egram/${gpId}/n5`;
    return {
      daybook: (params) => client.get(`${base}/daybook`, { params }).then(unwrap),
      monthly: (params) => client.get(`${base}/monthly`, { params }).then(unwrap),
      receiptsRegister: (params) => client.get(`${base}/receipts-register`, { params }).then(unwrap),
      taxRegister: (params) => client.get(`${base}/tax-register`, { params }).then(unwrap),
      reconcile: (params) => client.get(`${base}/reconcile`, { params }).then(unwrap),
      reconcileYearly: (params) => client.get(`${base}/reconcile-yearly`, { params }).then(unwrap),
    };
  },

  /** नमुना १ — अंदाजपत्रक. */
  n1: (gpId) => {
    const base = `/egram/${gpId}/n1`;
    return {
      list: (params) => client.get(`${base}/lines`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/lines/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/lines`, body).then(unwrap),
      update: (id, body) => client.put(`${base}/lines/${id}`, body).then(unwrap),
      remove: (id) => client.delete(`${base}/lines/${id}`).then(unwrap),
      approve: (body) => client.post(`${base}/approve`, body).then(unwrap),
      reject: (ids, remark) => client.post(`${base}/reject`, { ids, remark }).then(unwrap),
      report: (params) => client.get(`${base}/report`, { params }).then(unwrap),
    };
  },

  /** नमुना १२ — खर्चाचे प्रमाणक. */
  n12: (gpId) => {
    const base = `/egram/${gpId}/n12`;
    return {
      options: (params) => client.get(`${base}/options`, { params }).then(unwrap),
      usedCheques: (bookId) => client.get(`${base}/used-cheques/${bookId}`).then(unwrap),
      calc: (body) => client.post(`${base}/calc`, body).then(unwrap),
      list: (params) => client.get(`${base}/vouchers`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/vouchers/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/vouchers`, body).then(unwrap),
      update: (id, body) => client.put(`${base}/vouchers/${id}`, body).then(unwrap),
      issue: (id, issuedDate) => client.post(`${base}/vouchers/${id}/issue`, { issuedDate }).then(unwrap),
      cancel: (id, reason) => client.post(`${base}/vouchers/${id}/cancel`, { reason }).then(unwrap),
      report: (params) => client.get(`${base}/report`, { params }).then(unwrap),
    };
  },

  /** नमुना ७ — सामान्य पावती. */
  n7: (gpId) => {
    const base = `/egram/${gpId}/n7`;
    return {
      books: (financialYearId) => client.get(`${base}/books`, { params: { financialYearId } }).then(unwrap),
      list: (params) => client.get(`${base}/receipts`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/receipts/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/receipts`, body).then(unwrap),
      cancel: (id, reason) => client.post(`${base}/receipts/${id}/cancel`, { reason }).then(unwrap),
      report: (params) => client.get(`${base}/report`, { params }).then(unwrap),
    };
  },

  /** नमुना ११ — किरकोळ मागणी. */
  n11: (gpId) => {
    const base = `/egram/${gpId}/n11`;
    return {
      suggest: (demandantId, financialYearId) => client.get(`${base}/suggest`, { params: { demandantId, financialYearId } }).then(unwrap),
      list: (params) => client.get(`${base}/demands`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/demands/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/demands`, body).then(unwrap),
      update: (id, body) => client.put(`${base}/demands/${id}`, body).then(unwrap),
      remove: (id) => client.delete(`${base}/demands/${id}`).then(unwrap),
      payable: (financialYearId) => client.get(`${base}/payable`, { params: { financialYearId } }).then(unwrap),
      books: (financialYearId) => client.get(`${base}/books`, { params: { financialYearId } }).then(unwrap),
      receipts: (params) => client.get(`${base}/receipts`, { params }).then(unwrapList),
      createReceipt: (body) => client.post(`${base}/receipts`, body).then(unwrap),
      cancelReceipt: (id, reason) => client.post(`${base}/receipts/${id}/cancel`, { reason }).then(unwrap),
      report: (params) => client.get(`${base}/report`, { params }).then(unwrap),
    };
  },

  /** नमुना १० — collection receipts. */
  n10: (gpId) => {
    const base = `/egram/${gpId}/n10`;
    return {
      payable: (financialYearId) => client.get(`${base}/payable`, { params: { financialYearId } }).then(unwrap),
      books: (financialYearId) => client.get(`${base}/books`, { params: { financialYearId } }).then(unwrap),
      demand: (id) => client.get(`${base}/demand/${id}`).then(unwrap),
      list: (params) => client.get(`${base}/receipts`, { params }).then(unwrapList),
      get: (id) => client.get(`${base}/receipts/${id}`).then(unwrap),
      create: (body) => client.post(`${base}/receipts`, body).then(unwrap),
      cancel: (id, reason) => client.post(`${base}/receipts/${id}/cancel`, { reason }).then(unwrap),
    };
  },
};
