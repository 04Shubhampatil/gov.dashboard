import { useEffect, useState } from 'react';
import { ChevronDown, Landmark } from 'lucide-react';
import { useGp, gpPath } from '../../context/GpContext';
import { Button, FormField, Modal, Select } from '../ui';
import cn from '../ui/cn';

const toOption = (g) => ({
  value: g.id,
  label: `${g.nameMr || g.nameEn}${g.nameMr && g.nameEn ? ` (${g.nameEn})` : ''} — ${gpPath(g)}${g.lgdCode ? ` · LGD ${g.lgdCode}` : ''}`,
});

/**
 * Header chip "ग्रामपंचायत: जिल्हा | तालुका | ग्रामपंचायत" (as in the legacy gram-sevak header).
 * Opens a picker when the user is assigned to several GPs.
 */
export default function GpPicker({ className = 'flex' }) {
  const { gp, gpId, setGpId, canSwitch, assigned, loading } = useGp();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState([]);
  const [pick, setPick] = useState('');

  useEffect(() => {
    if (open) setOptions(assigned.map((g) => toOption({ ...g, districtMr: g.districtNameMr, districtEn: g.districtNameEn, blockMr: g.blockNameMr, blockEn: g.blockNameEn })));
  }, [open, assigned]);

  const text = gp ? gpPath(gp) : loading ? 'लोड होत आहे…' : 'ग्रामपंचायत निवडा';
  const label = (
    <>
      <span className="text-ad-muted">ग्रामपंचायत:</span> <span className="truncate font-semibold text-ad-text">{text}</span>
    </>
  );

  if (!canSwitch) {
    return (
      <p className={cn('min-w-0 items-center gap-1.5 truncate text-sm', className)} title={text}>
        <Landmark className="size-4 shrink-0 text-ad-primary" aria-hidden="true" />
        <span className="truncate">{label}</span>
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPick(gpId ? String(gpId) : '');
          setOpen(true);
        }}
        className={cn(
          'min-w-0 items-center gap-1.5 rounded-lg border border-ad-border bg-white px-2.5 py-1.5 text-sm transition-colors hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-ad-primary/30 focus-visible:outline-none',
          className
        )}
        title="ग्रामपंचायत बदला (Change gram panchayat)"
      >
        <Landmark className="size-4 shrink-0 text-ad-primary" aria-hidden="true" />
        <span className="truncate">{label}</span>
        <ChevronDown className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="ग्रामपंचायत निवडा"
        description="तुम्हाला नेमलेल्या ग्रामपंचायतींपैकी एक निवडा."
        icon={<Landmark className="size-5 text-ad-primary" aria-hidden="true" />}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>रद्द करा</Button>
            <Button
              disabled={!pick}
              onClick={() => {
                setGpId(Number(pick));
                setOpen(false);
              }}
            >
              निवडा
            </Button>
          </>
        }
      >
        <FormField id="gp-pick" label="ग्रामपंचायत">
          <Select
            id="gp-pick"
            options={options}
            value={pick}
            isClearable={false}
            placeholder="ग्रामपंचायत निवडा…"
            onChange={(v) => setPick(String(v))}
          />
        </FormField>
      </Modal>
    </>
  );
}
