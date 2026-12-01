import { useState } from 'react';
import { ChevronDown, Download, FileUp, Upload } from 'lucide-react';
import { usersApi } from '../../api/users';
import { Button, FormField, Modal, Select } from '../ui';
import { notifyError, notifySuccess, showApiError } from '../../utils/notify';

const COLUMNS = [
  'Sr.No.', 'LGDId', 'Percentage', 'UniqueNo.', 'Division', 'CSCID', 'LEN', 'MID', 'CSCIDCreationDate', 'CSCIDActiveStatus',
  'CSC2.0ID', 'GramPanchayatName', 'Taluka', 'District', 'GPStatus', 'VLEName*', "Mother's Name", 'Gender (M/F)', 'Maritial Status',
  'Date Of Birth', 'Blood Group', 'Permanent Address', 'Current Address', 'Contact No.', 'LEN 1', 'LEN 2', 'WhatsApp No.', 'EmailID*',
  'PANNo.', 'LEN PAN', 'MID PAN', 'LAST PAN', 'AadharCardNo.', 'LEN Aadhar', 'BankName', 'Branch', 'BankAccountNo', 'IFSCCode',
  'LEN IFSC', 'MID IFSC', 'LEFT IFSC', 'CSCID',
];

const RULES = [
  'एकाच ई-मेलच्या अनेक ओळी = Cluster: प्रत्येक ओळीची ग्रामपंचायत त्या वापरकर्त्याला जोडली जाते.',
  'EmailID हा unique id आहे — असलेला वापरकर्ता अद्ययावत होतो (upsert), नवीन असल्यास तयार होतो.',
  'नवीन वापरकर्त्यांचा डीफॉल्ट पासवर्ड 123456 असेल; पहिल्या लॉगिननंतर तो बदलावा लागेल.',
  'LGDId अचूक असावा — त्यावरूनच ग्रामपंचायत जुळवली जाते; न जुळणाऱ्या ओळी वगळल्या जातात.',
];

/** CSV import: role (applied to every row) + file → { created, updated, skipped, errors }. */
export default function ImportUsersModal({ open, onClose, onDone, roles }) {
  const [roleId, setRoleId] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState({});

  const close = () => {
    setFile(null);
    setResult(null);
    setErrors({});
    onClose();
  };

  const pick = (f) => {
    if (f && !/\.csv$/i.test(f.name)) return notifyError('फक्त .csv फाईल चालेल');
    setFile(f || null);
    setResult(null);
    setErrors((e) => ({ ...e, file: undefined }));
  };

  const upload = async () => {
    const errs = {};
    if (!roleId) errs.roleId = 'भूमिका निवडा';
    if (!file) errs.file = 'CSV फाईल निवडा';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const r = await usersApi.importCsv(file, roleId);
      setResult(r);
      if (r.created || r.updated) {
        notifySuccess(`आयात पूर्ण: ${r.created || 0} नवीन, ${r.updated || 0} अद्ययावत`);
        onDone();
      }
    } catch (err) {
      showApiError(err, 'आयात अयशस्वी');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      width="max-w-2xl"
      title="युजर्स आयात करा (Import CSV)"
      description="भूमिका निवडा, नमुना CSV मध्ये माहिती भरा आणि अपलोड करा."
      footer={
        <>
          <Button variant="secondary" onClick={close}>बंद करा</Button>
          <Button icon={Upload} loading={busy} onClick={upload}>आयात करा</Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <FormField id="importRole" label="भूमिका (Role — सर्व ओळींना लागू)" required error={errors.roleId}>
            <Select id="importRole" placeholder="भूमिका निवडा" options={roles} value={roleId} error={errors.roleId} isClearable={false} onChange={(x) => { setRoleId(x ? String(x) : ''); setErrors((e) => ({ ...e, roleId: undefined })); }} />
          </FormField>
          <Button variant="secondary" icon={Download} onClick={() => usersApi.downloadTemplate().catch((e) => showApiError(e))}>
            नमुना CSV
          </Button>
        </div>

        <FormField label="CSV फाईल" required error={errors.file}>
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-7 text-center transition-colors focus-within:ring-2 focus-within:ring-brand-500/50 ${drag ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-500/10' : errors.file ? 'border-rose-300' : 'border-slate-200 hover:border-slate-300 dark:border-slate-700'}`}
          >
            <FileUp className="size-7 text-slate-400" aria-hidden="true" />
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{file ? file.name : 'CSV फाईल येथे ड्रॅग करा किंवा क्लिक करा'}</span>
            <span className="text-xs text-slate-500">{file ? `${(file.size / 1024).toFixed(1)} KB` : '.csv · UTF-8 · 42 columns'}</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
        </FormField>

        <ul className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
          {RULES.map((r, i) => (
            <li key={i} className="flex gap-2">
              <span className="font-semibold text-brand-600 tabular-nums">{i + 1}.</span>
              {r}
            </li>
          ))}
        </ul>

        <details className="group rounded-xl border border-slate-200 dark:border-slate-700">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200">
            CSV columns ({COLUMNS.length})
            <ChevronDown className="size-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ol className="grid list-inside list-decimal grid-cols-1 gap-x-6 gap-y-0.5 border-t border-slate-100 px-4 py-3 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-3 dark:border-slate-800 dark:text-slate-400">
            {COLUMNS.map((c, i) => (
              <li key={i} className="truncate font-mono">{c}</li>
            ))}
          </ol>
        </details>

        {result && (
          <div className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700" role="status">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['नवीन (Created)', result.created, 'text-emerald-600'],
                ['अद्ययावत (Updated)', result.updated, 'text-brand-600'],
                ['वगळले (Skipped)', result.skipped, 'text-amber-600'],
                ['त्रुटी (Errors)', result.errors?.length || 0, 'text-rose-600'],
              ].map(([l, v, c]) => (
                <div key={l} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <p className={`text-xl font-semibold tabular-nums ${c}`}>{v ?? 0}</p>
                  <p className="text-xs text-slate-500">{l}</p>
                </div>
              ))}
            </div>
            {result.errors?.length > 0 && (
              <ul className="scrollbar-thin mt-3 max-h-40 list-inside list-disc overflow-auto text-xs text-rose-600 dark:text-rose-400">
                {result.errors.map((e, i) => (
                  <li key={i}>Row {e.row}: {e.message}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
