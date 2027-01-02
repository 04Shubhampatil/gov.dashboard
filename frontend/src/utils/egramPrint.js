import { useEffect, useState } from 'react';
import { financialYearsApi } from '../api/financialYears';

/** Financial years for dropdowns, with the current one pre-selected by callers. */
export function useFinancialYears() {
  const [years, setYears] = useState([]);
  useEffect(() => {
    financialYearsApi
      .options()
      .then((l) => setYears(l.map((f) => ({ value: f.id, label: f.label, isCurrent: f.isCurrent }))))
      .catch(() => setYears([]));
  }, []);
  return years;
}

export const rs = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dmy = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export { esc };

/** Styles shared by every printed page. */
export const PRINT_CSS = `  *{box-sizing:border-box} body{font-family:'Noto Sans Devanagari','Inter',system-ui,sans-serif;margin:0;color:#0f172a;font-size:13px}
  .doc{padding:18px 22px;page-break-after:always} .doc:last-child{page-break-after:auto}
  h1{font-size:18px;margin:0;text-align:center} h2{font-size:14px;margin:2px 0 0;text-align:center;font-weight:600}
  .sub{text-align:center;color:#475569;margin:2px 0 10px;font-size:12px}
  .meta{display:flex;flex-wrap:wrap;gap:4px 18px;margin:10px 0;font-size:12.5px} .meta b{font-weight:600}
  table{border-collapse:collapse;width:100%;margin-top:6px} th,td{border:1px solid #94a3b8;padding:5px 7px;text-align:left;vertical-align:top}
  th{background:#f1f5f9;font-weight:600} td.n,th.n{text-align:right;font-variant-numeric:tabular-nums} tr.tot td{font-weight:700;background:#f8fafc}
  .sign{display:flex;justify-content:space-between;margin-top:36px;font-size:12px} .note{font-size:11.5px;color:#475569;margin-top:10px}
  .stamp{border:1px dashed #94a3b8;border-radius:6px;padding:6px 10px;display:inline-block;font-size:11px;color:#64748b}
  .cancel{color:#b91c1c;font-weight:700;border:2px solid #b91c1c;display:inline-block;padding:2px 10px;transform:rotate(-6deg)}
`;

/**
 * Opens a print window with the given body HTML (A4). The user prints or saves as PDF.
 * The inline script: its sha256 is listed in the Content-Security-Policy of vercel.json: change both together.
 */
export function printDocument(title, bodyHtml, { landscape = false } = {}) {
  const w = window.open('', '_blank', 'width=1000,height=800');
  if (!w) throw new Error('Pop-up blocked — allow pop-ups to print');
  w.document.open();
  w.document.write(`<!doctype html><html lang="mr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
${PRINT_CSS}  @page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:10mm}
</style></head><body>${bodyHtml}
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script></body></html>`);
  w.document.close();
}

export const gpHead = (gp, title, sub) => `
  <h1>ग्रामपंचायत ${esc(gp.nameMr || gp.nameEn)}</h1>
  <div class="sub">ता. ${esc(gp.blockMr || gp.blockEn)}, जि. ${esc(gp.districtMr || gp.districtEn)}</div>
  <h2>${esc(title)}</h2>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}`;

/**
 * One report table under the ग्रामपंचायत heading. `heads` = [label | { label, n: true }] (n = right-aligned number);
 * `total` = last row in bold.
 */
export function tableHtml(gp, title, sub, heads, rows, total) {
  const num = heads.map((h) => (h.n ? ' class="n"' : ''));
  const line = (cells) => cells.map((c, i) => `<td${num[i] || ''}>${esc(c)}</td>`).join('');
  return `<div class="doc">${gpHead(gp, title, sub)}
    <table><thead><tr>${heads.map((h, i) => `<th${num[i]}>${esc(h.label || h)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${line(r)}</tr>`).join('')}${total ? `<tr class="tot">${line(total)}</tr>` : ''}</tbody></table>
    <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span>सरपंच</span><span>ग्रामसेवक / सचिव</span></div>
  </div>`;
}

/** नमुना १० — कर व फी पावती (one receipt). */
export function receiptHtml(gp, r) {
  const rows = r.heads
    .filter((h) => h.old || h.current)
    .map((h) => `<tr><td>${esc(h.label)}</td><td class="n">${rs(h.old)}</td><td class="n">${rs(h.current)}</td><td class="n">${rs(h.total)}</td></tr>`)
    .join('');
  const extra = [
    ['दंड (मागील)', r.penaltyOld],
    ['दंड (चालू)', r.penaltyCurrent],
    ['नोटीस फी', r.noticeFee],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td>${k}</td><td class="n"></td><td class="n"></td><td class="n">${rs(v)}</td></tr>`)
    .join('');
  const pay =
    r.paymentMode === 'cheque'
      ? `चेक क्र. ${esc(r.chequeNo)} दि. ${dmy(r.chequeDate)} · ${esc(r.draweeBank)} → ${esc(r.bank)}`
      : r.paymentMode === 'cash'
        ? 'रोख'
        : `${esc(r.paymentModeLabel)} · संदर्भ ${esc(r.ref1)}${r.ref2 ? ` / ${esc(r.ref2)}` : ''} → ${esc(r.bank)}`;
  return `<div class="doc">
    ${gpHead(gp, 'नमुना क्र. १० — कर व फी बाबत पावती', `आर्थिक वर्ष ${r.financialYear}`)}
    ${r.isCancelled ? `<p style="text-align:center"><span class="cancel">रद्द पावती — ${esc(r.cancelReason)}</span></p>` : ''}
    <div class="meta">
      <span>बुक नं.: <b>${esc(r.bookNo)}</b></span><span>पावती नं.: <b>${esc(r.receiptNo)}</b></span><span>दिनांक: <b>${dmy(r.receiptDate)}</b></span>
      <span>मालमत्ता क्र.: <b>${esc(r.propertyNo)}</b></span><span>वॉर्ड: <b>${esc(r.ward)}</b></span>
    </div>
    <div class="meta"><span>रक्कम भरणाऱ्याचे नाव: <b>${esc(r.payerName)}</b></span></div>
    <table><thead><tr><th>कराचे नाव</th><th class="n">मागील</th><th class="n">चालू</th><th class="n">एकूण</th></tr></thead>
    <tbody>${rows}${extra}
      ${r.discount ? `<tr><td>सूट (−)</td><td class="n"></td><td class="n"></td><td class="n">−${rs(r.discount)}</td></tr>` : ''}
      <tr class="tot"><td>एकूण जमा रक्कम</td><td class="n"></td><td class="n"></td><td class="n">${rs(r.amount)}</td></tr></tbody></table>
    <div class="meta"><span>वसूल प्रकार: <b>${pay}</b></span></div>
    <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span>वसूल करणाऱ्याची सही</span><span>ग्रामसेवक / सचिव</span></div>
  </div>`;
}

/** नमुना १२ — आकस्मित खर्चाचे प्रमाणक (one voucher). */
export function n12VoucherHtml(gp, v) {
  const line = (k, a) => (a ? `<tr><td>${esc(k)}</td><td class="n">${rs(a)}</td></tr>` : '');
  const pay =
    v.paymentMode === 'cheque'
      ? `चेक क्र. ${esc(v.chequeNo)} (बुक ${esc(v.chequeBook)}) दि. ${dmy(v.paymentDate)} · ${esc(v.bank)}`
      : v.paymentMode === 'cash'
        ? 'रोख'
        : `${esc(v.paymentModeLabel)} · ${esc(v.ref1)}${v.ref2 ? ` / ${esc(v.ref2)}` : ''} · ${esc(v.bank)} · ${dmy(v.paymentDate)}`;
  return `<div class="doc">
    ${gpHead(gp, 'नमुना क्र. १२ — आकस्मित खर्चाचे प्रमाणक', `आर्थिक वर्ष ${v.financialYear} · ${esc(v.fund)}`)}
    ${v.isCancelled ? `<p style="text-align:center"><span class="cancel">रद्द — ${esc(v.cancelReason)}</span></p>` : ''}
    <div class="meta"><span>व्हा. क्र.: <b>${esc(v.voucherNo)}</b></span><span>खर्च दिनांक: <b>${dmy(v.expenseDate)}</b></span>${v.issuedDate ? `<span>काढले: <b>${dmy(v.issuedDate)}</b></span>` : ''}</div>
    <div class="meta"><span>कोणास अदा केले: <b>${esc(v.payeeName)}</b></span><span>खाते नाव: <b>${esc(v.account)}${v.accountHeadNo ? ` (${esc(v.accountHeadNo)})` : ''}</b></span><span>खर्च प्रकार: <b>${esc(v.expenseTypeLabel)}</b></span></div>
    <div class="meta"><span>कोणत्या कारणासाठी: <b>${esc(v.purpose)}</b></span>${v.resolutionNo ? `<span>ठराव: <b>${esc(v.resolutionNo)} / ${dmy(v.resolutionDate)}</b></span>` : ''}</div>
    ${v.itemName || v.rate ? `<div class="meta"><span>वस्तू: <b>${esc(v.itemName || '—')}</b></span><span>दर: <b>${rs(v.rate)}</b> × <b>${esc(v.quantity ?? '')} ${esc(v.unit || '')}</b></span></div>` : ''}
    <table><thead><tr><th>बिल रक्कम</th><th class="n">रक्कम</th></tr></thead><tbody>
      <tr><td>मूळ रक्कम</td><td class="n">${rs(v.baseAmount)}</td></tr>
      ${line(`CGST ${v.cgstPct}%`, v.cgstAmount)}${line(`SGST ${v.sgstPct}%`, v.sgstAmount)}${line('सुरक्षा ठेव', v.securityDeposit)}${line('लेबर सेस', v.labourCess)}${line('विमा', v.insurance)}${line('रॉयल्टी', v.royalty)}${line('इतर', v.otherCharges)}${line('शुल्क', v.fees)}
      <tr class="tot"><td>एकूण बिल रक्कम</td><td class="n">${rs(v.billAmount)}</td></tr></tbody></table>
    <table><thead><tr><th>कपाती</th><th class="n">रक्कम</th></tr></thead><tbody>
      ${line(`GST ${v.dedGstPct}%`, v.dedGst)}${line(`आयकर ${v.dedIncomeTaxPct}%`, v.dedIncomeTax)}${line(`सुरक्षा ठेव ${v.dedSecurityPct}%`, v.dedSecurity)}${line(`लेबर सेस ${v.dedLabourPct}%`, v.dedLabour)}${line(`विमा ${v.dedInsurancePct}%`, v.dedInsurance)}${line('रॉयल्टी', v.dedRoyalty)}${line('इतर', v.dedOther)}
      <tr class="tot"><td>एकूण कपाती</td><td class="n">${rs(v.totalDeductions)}</td></tr>
      <tr><td>शिल्लक देय रक्कम</td><td class="n">${rs(v.payableAmount)}</td></tr>
      <tr class="tot"><td>अदा केलेली रक्कम</td><td class="n">${rs(v.paidAmount)}</td></tr></tbody></table>
    <div class="meta"><span>अदा प्रकार: <b>${pay}</b></span></div>
    <div class="sign"><span>तयार करणार</span><span>ग्रामसेवक / सचिव</span><span>सरपंच</span></div>
  </div>`;
}

/** नमुना ७ — सामान्य पावती (one receipt). */
export function n7ReceiptHtml(gp, r) {
  const pay =
    r.paymentMode === 'cheque'
      ? `चेक क्र. ${esc(r.chequeNo)} दि. ${dmy(r.chequeDate)} · ${esc(r.draweeBank)} → ${esc(r.bank)}`
      : r.paymentMode === 'cash'
        ? 'रोख'
        : `${esc(r.paymentModeLabel)} · संदर्भ ${esc(r.ref1)}${r.ref2 ? ` / ${esc(r.ref2)}` : ''} → ${esc(r.bank)}`;
  return `<div class="doc">
    ${gpHead(gp, 'नमुना क्र. ७ — सामान्य पावती', `आर्थिक वर्ष ${r.financialYear}`)}
    ${r.isCancelled ? `<p style="text-align:center"><span class="cancel">रद्द पावती — ${esc(r.cancelReason)}</span></p>` : ''}
    <div class="meta">
      <span>बुक नं.: <b>${esc(r.bookNo)}</b></span><span>पावती नं.: <b>${esc(r.receiptNo)}</b></span><span>जमा दिनांक: <b>${dmy(r.receiptDate)}</b></span>
    </div>
    <div class="meta"><span>जमा करणाऱ्याचे नाव: <b>${esc(r.payerName)}</b></span><span>जमा प्रकार: <b>${esc(r.jamaTypeLabel)}</b></span></div>
    <table><thead><tr><th>फंडाचे नाव</th><th>खाते नाव</th><th class="n">जमा रक्कम</th></tr></thead>
    <tbody><tr><td>${esc(r.fund)}</td><td>${esc(r.account)}${r.accountHeadNo ? ` (${esc(r.accountHeadNo)})` : ''}</td><td class="n">${rs(r.amount)}</td></tr>
      <tr class="tot"><td colspan="2">एकूण जमा रक्कम</td><td class="n">${rs(r.amount)}</td></tr></tbody></table>
    <div class="meta"><span>वसूल प्रकार: <b>${pay}</b></span>${r.remarks ? `<span>शेरा: ${esc(r.remarks)}</span>` : ''}</div>
    <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span>रक्कम स्वीकारणाऱ्याची सही</span><span>ग्रामसेवक / सचिव</span></div>
  </div>`;
}

/** नमुना ११ — किरकोळ मागणी पावती (one receipt). */
export function n11ReceiptHtml(gp, r) {
  const pay =
    r.paymentMode === 'cheque'
      ? `चेक क्र. ${esc(r.chequeNo)} दि. ${dmy(r.chequeDate)} · ${esc(r.draweeBank)} → ${esc(r.bank)}`
      : r.paymentMode === 'cash'
        ? 'रोख'
        : `${esc(r.paymentModeLabel)} · संदर्भ ${esc(r.ref1)}${r.ref2 ? ` / ${esc(r.ref2)}` : ''} → ${esc(r.bank)}`;
  return `<div class="doc">
    ${gpHead(gp, 'किरकोळ मागणी पावती (नमुना क्र. ११)', `आर्थिक वर्ष ${r.financialYear}`)}
    ${r.isCancelled ? `<p style="text-align:center"><span class="cancel">रद्द पावती — ${esc(r.cancelReason)}</span></p>` : ''}
    <div class="meta">
      <span>बुक नं.: <b>${esc(r.bookNo)}</b></span><span>पावती नं.: <b>${esc(r.receiptNo)}</b></span><span>दिनांक: <b>${dmy(r.receiptDate)}</b></span>
      ${r.fund ? `<span>खाते: <b>${esc(r.fund)}</b></span>` : ''}
    </div>
    <div class="meta"><span>मागणीदार: <b>${esc(r.demandantNo)} · ${esc(r.name)}</b></span><span>मागणीचे स्वरूप: <b>${esc(r.type)}</b></span><span>मागणीचा क्र.: <b>${esc(r.demandNo)}</b></span></div>
    <table><thead><tr><th>तपशील</th><th class="n">रक्कम</th></tr></thead>
    <tbody>
      ${r.oldPaid ? `<tr><td>मागील बाकी</td><td class="n">${rs(r.oldPaid)}</td></tr>` : ''}
      ${r.currentPaid ? `<tr><td>चालू रक्कम</td><td class="n">${rs(r.currentPaid)}</td></tr>` : ''}
      <tr class="tot"><td>एकूण जमा रक्कम</td><td class="n">${rs(r.amount)}</td></tr></tbody></table>
    <div class="meta"><span>वसूल पध्दत: <b>${pay}</b></span></div>
    <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span>वसूल करणाऱ्याची सही</span><span>ग्रामसेवक / सचिव</span></div>
  </div>`;
}

/** नमुना ९ क — कर मागणी बिल (one property). */
export function billHtml(gp, d, billDate) {
  const rows = d.heads
    .map((h) => `<tr><td>${esc(h.label)}</td><td class="n">${rs(h.pendingOld)}</td><td class="n">${rs(h.pendingCurrent)}</td><td class="n">${rs(h.pending)}</td></tr>`)
    .join('');
  const penalty = d.penaltyOld.pending + d.penaltyCurrent.pending;
  return `<div class="doc">
    ${gpHead(gp, 'नमुना ९ क — कर मागणी बिल (कलम १२९ (१))', `आर्थिक वर्ष ${d.financialYear} · बिल दिनांक ${dmy(billDate)}`)}
    <div class="meta">
      <span>मालमत्ता क्र.: <b>${esc(d.propertyNo)}</b></span><span>वॉर्ड: <b>${esc(d.ward)}</b></span><span>रस्ता: <b>${esc(d.road)}</b></span>
    </div>
    <div class="meta"><span>कर देणाऱ्याचे नाव: <b>${esc(d.owner)}</b></span><span>भोगवटादार: <b>${esc(d.occupant)}</b></span></div>
    <table><thead><tr><th>कराचे नाव</th><th class="n">मागील बाकी</th><th class="n">चालू कर</th><th class="n">एकूण देय</th></tr></thead>
    <tbody>${rows}
      ${penalty ? `<tr><td>दंड</td><td class="n"></td><td class="n"></td><td class="n">${rs(penalty)}</td></tr>` : ''}
      ${d.noticeFee.pending ? `<tr><td>नोटीस फी</td><td class="n"></td><td class="n"></td><td class="n">${rs(d.noticeFee.pending)}</td></tr>` : ''}
      ${d.discount.pending ? `<tr><td>सूट (−)</td><td class="n"></td><td class="n"></td><td class="n">−${rs(d.discount.pending)}</td></tr>` : ''}
      <tr class="tot"><td>एकूण देय रक्कम</td><td class="n"></td><td class="n"></td><td class="n">${rs(d.pending)}</td></tr></tbody></table>
    <p class="note">वरील कराची रक्कम ग्रामपंचायत कार्यालयात भरून पावती घ्यावी.</p>
    <div class="sign"><span class="stamp">ग्रामपंचायत शिक्का</span><span></span><span>ग्रामसेवक / सचिव</span></div>
  </div>`;
}
