import client, { unwrapList } from '../api/client';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import { Badge } from '../components/ui';

const SOURCE = { api: 'Server', web: 'वेबसाइट', process: 'Server (background)' };
const fetchLogs = (params) => client.get('/error-logs', { params }).then(unwrapList);
const when = (d) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'medium' });

const COLUMNS = [
  { header: 'वेळ', key: 'createdAt', sortKey: 'createdAt', render: (r) => <span className="whitespace-nowrap">{when(r.createdAt)}</span>, excel: (r) => when(r.createdAt) },
  { header: 'त्रुटी क्र.', key: 'requestId', render: (r) => <code className="text-xs">{r.requestId || '—'}</code> },
  { header: 'कुठे', key: 'path', render: (r) => <><Badge tone={r.source === 'web' ? 'brand' : 'warning'}>{SOURCE[r.source] || r.source}</Badge><div className="mt-1 text-xs break-all text-slate-500">{r.method} {r.path}</div></>, excel: (r) => `${SOURCE[r.source] || r.source} ${r.method || ''} ${r.path || ''}` },
  {
    header: 'त्रुटी',
    key: 'message',
    render: (r) => (
      <div className="max-w-xl">
        <p className="break-words">{r.message}</p>
        {r.stack && <details className="mt-1 text-xs text-slate-500"><summary className="cursor-pointer">तांत्रिक माहिती</summary><pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap">{r.stack}</pre></details>}
      </div>
    ),
  },
  { header: 'वापरकर्ता', key: 'user', render: (r) => r.user || '—' },
];

/** Error नोंदी: unexpected errors of the last 90 days, for the super admin. */
export default function ErrorLogPage() {
  return (
    <>
      <PageHeader title="Error नोंदी" subtitle="Error log" description="Server आणि वेबसाइटवर आलेल्या अनपेक्षित त्रुटी, नवीन आधी. ९० दिवसांनंतर आपोआप हटवल्या जातात." />
      <DataTable columns={COLUMNS} fetcher={fetchLogs} excelName="Error नोंदी" caption="Error नोंदी" searchPlaceholder="त्रुटी क्र., पान, संदेश…" emptyTitle="एकही त्रुटी नाही" emptyDescription="गेल्या ९० दिवसांत अनपेक्षित त्रुटी आलेली नाही." />
    </>
  );
}
