import { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { useGp } from '../../../context/GpContext';
import { egramApi } from '../../../api/egram';
import PageHeader from '../../../components/layout/PageHeader';
import RequireGp from '../../../components/egram/RequireGp';
import { Button, Card, EmptyState, Skeleton } from '../../../components/ui';
import { exportCells } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { esc, gpHead, printDocument, useFinancialYears } from '../../../utils/egramPrint';
import { toMarathiDigits } from '../../../utils/marathi';
import FilterCard, { KINDS, NO_FILTER, inKind, matching } from './FilterCard';

const GROUPS = ['मागणी', 'वसूल', 'बाकी'];
const PARTS = ['मागील', 'चालू', 'एकूण'];
const LEFT = ['अ. क्र.', 'वॉर्ड नाव', 'मिळकत क्र.', 'कर दात्याचे नाव'];

const paise = (v) => Math.round((Number(v) || 0) * 100);
const money = (v) => toMarathiDigits(Number(v).toLocaleString('en-IN', Number.isInteger(v) ? undefined : { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/**
 * The nine figures of a demand: मागणी, वसूल, बाकी × मागील, चालू, एकूण.
 * "घरपट्टी" is every tax but पाणीपट्टी, with दंड, नोटीस फी and सूट, so घरपट्टी + पाणीपट्टी = सर्व कर.
 */
function figures(r, kind) {
  const heads = r.heads.filter((h) => inKind(kind, h.key));
  const sum = (k) => heads.reduce((s, h) => s + paise(h[k]), 0);
  const extra = kind !== 'water';
  const demand = [
    sum('old') + (extra ? paise(r.penaltyOld.amount) : 0),
    sum('current') + (extra ? paise(r.penaltyCurrent.amount) + paise(r.noticeFee.amount) - paise(r.discount.amount) : 0),
  ];
  const got = [
    sum('collectedOld') + (extra ? paise(r.penaltyOld.collected) : 0),
    sum('collectedCurrent') + (extra ? paise(r.penaltyCurrent.collected) + paise(r.noticeFee.collected) - paise(r.discount.used) : 0),
  ];
  const due = demand.map((d, i) => d - got[i]);
  return [demand, got, due].flatMap(([old, current]) => [old, current, old + current]).map((p) => p / 100);
}

/** नमुना ९ — कर थकबाकी यादी: properties with a balance, last year's dues and this year's tax in separate columns. */
function Screen() {
  const { gp } = useGp();
  const api = useMemo(() => egramApi.n9(gp.id), [gp.id]);
  const years = useFinancialYears();
  const [yearId, setYearId] = useState('');
  const [kind, setKind] = useState('all');
  const [f, setF] = useState(NO_FILTER);
  const [rows, setRows] = useState(null);

  useEffect(() => {
    const cur = years.find((y) => y.isCurrent) || years[0];
    if (cur) setYearId((x) => x || String(cur.value));
  }, [years]);
  useEffect(() => {
    if (!yearId) return undefined;
    let live = true;
    setRows(null);
    setF(NO_FILTER);
    api
      .register({ financialYearId: yearId, arrearsOnly: 'true' })
      .then((d) => live && setRows(d.rows))
      .catch((err) => {
        if (!live) return;
        setRows([]);
        showApiError(err);
      });
    return () => { live = false; };
  }, [api, yearId]);

  const all = rows || [];
  const list = matching(all, f)
    .map((r) => ({ ...r, cells: figures(r, kind) }))
    .filter((r) => r.cells[8] > 0);
  const totals = GROUPS.flatMap((_, g) => PARTS.map((_p, p) => list.reduce((s, r) => s + paise(r.cells[g * 3 + p]), 0) / 100));

  const year = years.find((y) => String(y.value) === yearId)?.label || '';
  const kindLabel = kind === 'all' ? '' : ` (${KINDS.find((k) => k.key === kind).label})`;
  const title = `थकबाकी यादी सन ${toMarathiDigits(year)}${kindLabel}`;
  const left = (r, i) => [i + 1, r.ward, r.propertyNo, r.owner];

  const excel = () =>
    exportCells(
      `कर थकबाकी यादी ${year}${kindLabel}`,
      [
        ['नमुना क्रमांक ९'],
        [title],
        [`ग्रामपंचायत: ${gp.nameMr || gp.nameEn}   तालुका: ${gp.blockMr || gp.blockEn}   जिल्हा: ${gp.districtMr || gp.districtEn}`],
        [...LEFT, ...GROUPS.flatMap((g) => PARTS.map((p) => `${g} - ${p}`))],
        ...list.map((r, i) => [...left(r, i), ...r.cells]),
        ['', '', '', 'एकूण थकबाकी रक्कम', ...totals],
      ],
      { titleRows: 3, widths: [8, 18, 12, 34, ...Array(9).fill(14)] },
    ).catch(showApiError);

  const print = () => {
    const nums = (cells) => cells.map((v) => `<td class="n">${money(v)}</td>`).join('');
    try {
      printDocument(
        title,
        `<div class="doc">${gpHead(gp, 'नमुना क्रमांक ९', title)}
        <table><thead>
          <tr>${LEFT.map((h) => `<th rowspan="2">${h}</th>`).join('')}${GROUPS.map((g) => `<th colspan="3" style="text-align:center">${g}</th>`).join('')}</tr>
          <tr>${GROUPS.map(() => PARTS.map((p) => `<th class="n">${p}</th>`).join('')).join('')}</tr>
        </thead><tbody>
          ${list.map((r, i) => `<tr>${left(r, i).map((c) => `<td>${toMarathiDigits(esc(c))}</td>`).join('')}${nums(r.cells)}</tr>`).join('')}
          <tr class="tot"><td colspan="4">एकूण थकबाकी रक्कम</td>${nums(totals)}</tr>
        </tbody></table></div>`,
        { landscape: true },
      );
    } catch (e) {
      showApiError(e);
    }
  };

  const th = 'border border-slate-300 px-3 py-2 font-semibold';
  const td = 'border border-slate-200 px-3 py-2';
  const tone = (i) => (i === 6 || i === 8 ? 'font-semibold text-amber-700' : '');

  return (
    <>
      <PageHeader
        title="कर थकबाकी यादी"
        subtitle="नमुना क्रमांक ९ — अहवाल"
        description="ज्या मालमत्तांवर कर बाकी आहे त्यांची मागील व चालू बाकी"
        actions={
          list.length > 0 && (
            <>
              <Button variant="secondary" icon={FileSpreadsheet} onClick={excel}>Excel</Button>
              <Button variant="secondary" icon={Printer} onClick={print}>प्रिंट</Button>
            </>
          )
        }
      />
      <FilterCard rows={all} kind={kind} onKind={setKind} years={years} yearId={yearId} onYear={setYearId} filter={f} onFilter={setF} />

      {!rows ? (
        <Skeleton className="h-64 w-full" />
      ) : !list.length ? (
        <EmptyState title="थकबाकी नाही" description="या निवडीमध्ये कोणत्याही मालमत्तेवर कर बाकी नाही. कर मागणी तयार केली नसेल तर आधी 'वार्षिक कर मागणी' तयार करा." />
      ) : (
        <Card className="overflow-hidden">
          <h2 className="px-5 pt-4 text-center text-base font-semibold text-slate-900">{title}</h2>
          <div className="overflow-x-auto p-5 pt-3">
            <table className="w-full min-w-[1050px] border-collapse text-sm">
              <caption className="sr-only">{title}</caption>
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  {LEFT.map((h) => <th key={h} rowSpan={2} className={`${th} text-left`}>{h}</th>)}
                  {GROUPS.map((g) => <th key={g} colSpan={3} className={`${th} text-center`}>{g}</th>)}
                </tr>
                <tr>{GROUPS.map((g) => PARTS.map((p) => <th key={g + p} className={`${th} text-right`}>{p}</th>))}</tr>
              </thead>
              <tbody>
                {list.map((r, i) => (
                  <tr key={r.id}>
                    <td className={td}>{toMarathiDigits(i + 1)}</td>
                    <td className={td}>{r.ward}</td>
                    <td className={`${td} font-semibold text-slate-900`}>{r.propertyNo}</td>
                    <td className={td}>{r.owner}</td>
                    {r.cells.map((v, j) => <td key={j} className={`${td} text-right tabular-nums ${tone(j)}`}>{money(v)}</td>)}
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td colSpan={4} className={td}>एकूण थकबाकी रक्कम</td>
                  {totals.map((v, j) => <td key={j} className={`${td} text-right tabular-nums ${tone(j)}`}>{money(v)}</td>)}
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}

export default function ArrearsPage() {
  return (
    <RequireGp>
      <Screen />
    </RequireGp>
  );
}
