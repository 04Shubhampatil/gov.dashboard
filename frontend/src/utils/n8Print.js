import { PRINT_CSS, esc, printDocument } from './egramPrint';
import { downloadPagePdf } from './pagePdf';

/** नमुना नं. ८ नियम ३२(१) — कर आकारणी नोंदवही, the 27-column printed register (A4 landscape). */

const SQFT_PER_SQM = 10.7639;
const FT_PER_M = 3.28084;

const mr = (v) => String(v ?? '').replace(/\d/g, (d) => '०१२३४५६७८९'[d]);
const n2 = (v) => mr(Number(v || 0).toFixed(2));
/** Whole numbers without decimals, others with two. */
const amt = (v) => (Number.isInteger(Number(v || 0)) ? mr(Number(v || 0)) : n2(v));

/** घरपट्टी as the register writes it: "१४६६.०". */
const house = (v) => (Number.isInteger(Number(v || 0)) ? `${amt(v)}.०` : n2(v));

/** Financial years covered: "२०२६-२०२७", or "२०२६-२०२७ ते २०२९-२०३०" for a longer period. */
function yearsLabel(period) {
  const from = period?.fromDate || new Date().toISOString().slice(0, 10);
  const to = period?.toDate || from;
  const start = (d) => Number(d.slice(0, 4)) - (Number(d.slice(5, 7)) < 4 ? 1 : 0);
  const fy = (y) => mr(`${y}-${y + 1}`);
  return start(from) === start(to) ? fy(start(from)) : `${fy(start(from))} ते ${fy(start(to))}`;
}

const STYLE = `<style>
  .n8{padding:0;font-size:9px;line-height:1.5;color:#000}
  .n8 h1{font-size:19px;font-weight:700;margin:0 0 4px}
  .n8 .h{display:grid;grid-template-columns:1fr auto 1fr;align-items:end;padding:0 40px 4px;font-weight:700}
  .n8 .h span:first-child{font-size:12px}
  .n8 table{table-layout:fixed;margin:0;width:99.8%}
  .n8 th,.n8 td{border:1px solid #000;background:none;padding:3px 2px;text-align:center;color:#000;overflow-wrap:anywhere}
  .n8 th{font-size:9.5px;font-weight:700;vertical-align:middle;line-height:1.35;overflow-wrap:normal}
  .n8 th.s{font-size:7.5px;padding:3px 0}
  .n8 td{vertical-align:top}
  .n8 .v{writing-mode:vertical-rl;white-space:nowrap;display:inline-block;overflow-wrap:normal}
  .n8 tbody{break-inside:avoid}
  .n8 .band td{text-align:left;padding:4px 5px;font-weight:700;font-size:10px} .n8 .band td+td{font-size:12px}
  .n8 td.big{font-size:12px;font-weight:700} .n8 tr.sum td{font-weight:700;vertical-align:middle;padding:6px 2px}
  @page{size:A4 landscape;margin:11mm 7mm 8mm;@top-right{content:"पान नं. " counter(page,devanagari);font-size:11px}}
  @page:first{@top-right{content:"पान नं. १ ते " counter(pages,devanagari);font-size:11px}}
</style>`;

const WIDTHS = [36, 42, 40, 52, 88, 98, 142, 32, 104, 36, 32, 36, 32, 30, 40, 34, 82, 42, 42, 42, 86, 30, 32, 42, 34, 36, 150];
const TOTAL = WIDTHS.reduce((a, b) => a + b, 0);
const COLS = `<colgroup>${WIDTHS.map((w) => `<col style="width:${((w * 100) / TOTAL).toFixed(2)}%">`).join('')}</colgroup>`;

const v = (s) => `<span class="v">${s}</span>`;
const th2 = (s) => `<th rowspan="2">${s}</th>`;
const HEAD = `<thead>
  <tr>
    ${th2('अ.क्र')}${th2(v('रस्त्याचे नाव'))}${th2(v('सर्व्हे न.'))}${th2('मिळकत क्र.')}${th2('मालकाचे नाव')}${th2('भोगवटा धारकाचे नाव')}
    ${th2('मालमत्तेचे वर्णन')}${th2(v('बांध वर्ष'))}${th2('क्षे. (चौ.फु.) [चौ.मी.]')}
    <th colspan="3">रेडीरेकनर दर</th>
    ${th2(v('घसारा दर'))}${th2(v('भारांक'))}${th2(v('भांडवली मूल्य'))}${th2(v('कराचा दर'))}
    <th colspan="5">कराची रक्कम (रुपये)</th>
    <th colspan="5">अपीलाचे निकाल आणि त्यानंतर केलेले फेरफार</th>
    ${th2('नंतर वाढ किंवा घट झालेल्या बाबतीत आदेशाच्या संदर्भात शेरा')}
  </tr>
  <tr>
    ${['जमीन', 'इमारत', 'बांधकाम'].map((s) => `<th>${v(s)}</th>`).join('')}
    <th>घरपट्टी</th><th>दिवा</th><th>${v('आरोग्य')}</th><th>पाणी</th><th>एकुण</th>
    ${['घर', 'दिवा', 'आरोग्य', 'पाणी', 'एकुण'].map((s) => `<th class="s">${s}</th>`).join('')}
  </tr>
  <tr>${WIDTHS.map((_, i) => `<th>${mr(i + 1)}</th>`).join('')}</tr>
</thead>`;

function year(f) {
  if (f.constructionYear) return v(mr(f.constructionYear));
  return f.age ? v(`${mr(f.age)} वर्षे`) : '-';
}

function area(f) {
  const ft = f.unit === 'm' ? FT_PER_M : 1;
  const size = f.length && f.width ? `${n2(f.length * ft)} * ${n2(f.width * ft)}<br>=` : '';
  return `<b>${f.isOpenLand ? 'खुली जागा' : 'बांधकाम'}-<br>${size}${n2(f.areaSqft)} चौ.फु.<br>[${n2(f.areaSqft / SQFT_PER_SQM)}] चौ.मी.</b>`;
}

/** Columns 7–16: one line per floor, because each floor has its own rates. */
const floorCells = (f, toilet) => (f
  ? [
      `<b>${esc(f.milkat)}${toilet ? ', शौचालय' : ''}</b><br>${esc(String(f.floor || '').split(' / ')[0])}`,
      year(f),
      area(f),
      v(amt(f.landRate)),
      '०',
      v(amt(f.constructionRate)),
      f.isOpenLand ? '-' : v(n2(f.depreciationPct / 100)),
      v(n2(f.usageFactor)),
      v(mr(Math.round(f.valuation))),
      v(`${mr(Number(f.taxRate))} पैसे.`),
    ]
  : [toilet ? '<b>शौचालय</b>' : '-', ...Array(9).fill('-')]
).map((c) => `<td>${c}</td>`).join('');

function propertyHtml(r) {
  const floors = r.floors.length ? r.floors : [null];
  const cell = (c, cls) => `<td rowspan="${floors.length}"${cls ? ` class="${cls}"` : ''}>${c}</td>`;
  const survey = `सि.स.नं- ${mr(esc(r.citySurveyNo))}, गट नं.- ${mr(esc(r.gatNo))}`;
  const remark = [r.exemption ? `सूट ₹${amt(r.exemption)}` : '', r.remarks ? esc(r.remarks) : ''].filter(Boolean).join('<br>');
  const before = [mr(r.srNo), v(esc(r.road)), v(survey), '', '', r.occupantIsOwner ? 'खुद्द' : esc(r.occupant)].map((c) => cell(c)).join('');
  const after = [
    cell(house(r.buildingTax + r.openLandTax), 'big'),
    cell(amt(r.lightTax)),
    cell(amt(r.healthTax)),
    cell(amt(r.waterTax)),
    cell(amt(r.totalTax), 'big'),
    ...Array(5).fill(cell('०')),
    cell(remark || '-'),
  ].join('');
  return `<tbody>
    <tr class="band"><td colspan="4">मि.क्र. ${mr(esc(r.propertyNo))}</td><td colspan="23">${esc([r.owner, r.spouse].filter(Boolean).join(', '))}</td></tr>
    ${floors.map((f, i) => `<tr>${i ? '' : before}${floorCells(f, !i && r.hasToilet)}${i ? '' : after}</tr>`).join('')}
  </tbody>`;
}

export function namuna8Html({ gp, period, rows, totals: t }, extra) {
  const sum = [t.buildingTax + t.openLandTax, t.lightTax, t.healthTax, t.waterTax, t.totalTax];
  return `${STYLE}<div class="doc n8">
    <h1>ग्रा.पं. ${esc(gp.nameMr || gp.nameEn)} ता. ${esc(gp.blockMr || gp.blockEn)} जि. ${esc(gp.districtMr || gp.districtEn)}</h1>
    <div class="h"><span>नमुना नं.८ नियम ३२(१)</span><span>सन.${yearsLabel(period)} या वर्षासाठी कर आकारणी नोंदवही${extra ? ` (${mr(esc(extra))})` : ''}</span></div>
    <table>${COLS}${HEAD}${rows.map(propertyHtml).join('')}
      <tbody><tr class="sum"><td colspan="14">एकुण</td><td>${v(mr(Math.round(t.valuation)))}</td><td></td>${sum.map((x) => `<td>${amt(Math.round(x * 100) / 100)}</td>`).join('')}<td colspan="6"></td></tr></tbody>
    </table>
  </div>`;
}

/** Downloads the नमुना ८ of one property (register data with a single row) as a PDF file. */
export const downloadNamuna8 = (data) =>
  downloadPagePdf(`नमुना ८ — मालमत्ता क्र. ${data.rows[0].propertyNo} — ${data.rows[0].owner}`, { css: PRINT_CSS, bodyHtml: namuna8Html(data), corner: 'पान नं. १ ते १' });

export const printNamuna8 = (title, data, extra) => printDocument(title, namuna8Html(data, extra), { landscape: true });
