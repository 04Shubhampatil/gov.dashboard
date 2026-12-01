import { useEffect, useState } from 'react';
import { FileSpreadsheet, Printer, Search } from 'lucide-react';
import { mastersApi } from '../../../api/masters';
import { Button, Card, EmptyState, Skeleton } from '../../../components/ui';
import { exportExcel, printTable } from '../../../utils/excel';
import { showApiError } from '../../../utils/notify';
import { rs } from '../../../utils/egramPrint';

/** Fund (योजना) options for the cash-book filters. */
export function useFunds() {
  const [funds, setFunds] = useState([]);
  useEffect(() => {
    mastersApi.options('fund-name').then((l) => setFunds(l.map((x) => ({ value: x.id, label: x.name })))).catch(() => setFunds([]));
  }, []);
  return funds;
}

/** Today's date in the browser's own calendar (toISOString would give yesterday before 05:30 IST). */
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const thisMonth = () => today().slice(0, 7);

/** Excel + print buttons for a flat table. */
export function ReportActions({ title, headers, rows, show }) {
  if (!show) return null;
  return (
    <>
      <Button variant="secondary" icon={FileSpreadsheet} onClick={() => exportExcel(title, headers, rows())}>Excel</Button>
      <Button variant="secondary" icon={Printer} onClick={() => { try { printTable(title, headers, rows()); } catch (e) { showApiError(e); } }}>प्रिंट</Button>
    </>
  );
}

/** Filter bar: children are the inputs; the run button sits at the end. */
export function FilterCard({ children, onRun, loading, disabled }) {
  return (
    <Card className="mb-5 p-5">
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {children}
        <Button icon={Search} onClick={onRun} loading={loading} disabled={disabled}>रिपोर्ट</Button>
      </div>
    </Card>
  );
}

/** Report body states shared by every नमुना ५ screen. */
export function ReportBody({ loading, data, empty, children }) {
  if (loading && !data) return <Skeleton className="h-64 w-full" />;
  if (!data) return <EmptyState icon={Search} title="निवड करून 'रिपोर्ट' दाबा" />;
  if (empty) return <EmptyState title="या निवडीसाठी नोंदी नाहीत" />;
  return children;
}

/** A row of labelled amounts (रोख / बँक / एकूण). */
export function BalanceStrip({ items }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((it) => (
        <Card key={it.label} className={`p-4 ${it.tone || ''}`}>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{it.label}</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{rs(it.total)}</p>
          {it.cash !== undefined && (
            <p className="mt-1 text-xs text-slate-500">रोख {rs(it.cash)} · बँक {rs(it.bank)}</p>
          )}
        </Card>
      ))}
    </div>
  );
}

export const th = (right) => `px-3 py-2.5 font-medium ${right ? 'text-right' : ''}`;
export const td = 'px-3 py-2';
export const num = 'px-3 py-2 text-right tabular-nums';
