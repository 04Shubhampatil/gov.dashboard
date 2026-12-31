import { useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { API_BASE } from '../../api/client';
import { egramApi } from '../../api/egram';
import { notifyError, showApiError } from '../../utils/notify';
import { IconButton } from '../ui';

const MAX = 4 * 1024 * 1024;

/** Opens a file kept by POST /egram/:gpId/files. */
export function FileLink({ name }) {
  if (!name) return '—';
  return (
    <a href={`${API_BASE}/uploads/${name}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
      <ExternalLink className="size-3.5" aria-hidden="true" /> फाईल पहा
    </a>
  );
}

/** File input that uploads at once; `value` is the stored file name. */
export default function FileField({ id, gpId, value, onChange }) {
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX) {
      notifyError('फाईल मोठी आहे', '४ MB पेक्षा लहान PDF / JPG / PNG निवडा.');
      return;
    }
    setBusy(true);
    try {
      onChange((await egramApi.uploadFile(gpId, file)).name);
    } catch (err) {
      showApiError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <input id={id} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={pick} disabled={busy} className="block max-w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200" />
      {busy && <span className="text-sm text-slate-500" role="status">अपलोड होत आहे…</span>}
      {value && !busy && (
        <span className="inline-flex items-center gap-1">
          <FileLink name={value} />
          <IconButton icon={X} label="फाईल काढा" tone="danger" onClick={() => onChange('')} />
        </span>
      )}
    </div>
  );
}
