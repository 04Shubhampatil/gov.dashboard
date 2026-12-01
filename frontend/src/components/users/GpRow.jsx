import { useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { grampanchayatsApi } from '../../api/grampanchayats';
import useGeo from '../../utils/useGeo';
import { FormField, IconButton, Select } from '../ui';

/**
 * One "GP mapping" row: Division → District → Block → GP (multi for Cluster, single for Single).
 * `row` = { key, divisionId, districtId, blockId, gpIds: number[] }.
 * `known` maps GP id → label so already-selected GPs stay visible when the block changes.
 */
export default function GpRow({ row, index, multi, known, onKnown, onChange, onRemove, error }) {
  const geo = useGeo(row.divisionId, row.districtId);
  const [opts, setOpts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState('');
  const id = (f) => `gp-${row.key}-${f}`;

  useEffect(() => {
    if (!row.blockId && q.trim().length < 2) {
      setOpts([]);
      return undefined;
    }
    setLoading(true);
    const t = setTimeout(() => {
      grampanchayatsApi
        .options({ blockId: row.blockId || undefined, search: q.trim() || undefined })
        .then((list) => {
          const o = list.map((g) => ({ value: g.id, label: `${g.nameMr || g.nameEn} · ${g.nameEn} (${g.lgdCode})` }));
          setOpts(o);
          onKnown(Object.fromEntries(o.map((x) => [x.value, x.label])));
        })
        .catch(() => setOpts([]))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [row.blockId, q]);

  const options = useMemo(() => {
    const ids = new Set(opts.map((o) => String(o.value)));
    const extra = row.gpIds.filter((g) => !ids.has(String(g))).map((g) => ({ value: g, label: known[g] || `#${g}` }));
    return [...extra, ...opts];
  }, [opts, row.gpIds, known]);

  const set = (k) => (v) =>
    onChange({
      ...row,
      [k]: v,
      ...(k === 'divisionId' ? { districtId: '', blockId: '' } : {}),
      ...(k === 'districtId' ? { blockId: '' } : {}),
    });

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-700 dark:bg-slate-800/30">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">ग्रामपंचायत #{index + 1}</p>
        {onRemove && <IconButton icon={Trash2} label="ही ओळ काढा (Remove row)" tone="danger" onClick={onRemove} />}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField id={id('division')} label="विभाग (Division)">
          <Select id={id('division')} options={geo.divisions} value={row.divisionId} onChange={set('divisionId')} isLoading={geo.loading.divisions} />
        </FormField>
        <FormField id={id('district')} label="जिल्हा (District)">
          <Select id={id('district')} options={geo.districts} value={row.districtId} onChange={set('districtId')} isDisabled={!row.divisionId} isLoading={geo.loading.districts} />
        </FormField>
        <FormField id={id('block')} label="तालुका (Block)">
          <Select id={id('block')} options={geo.blocks} value={row.blockId} onChange={set('blockId')} isDisabled={!row.districtId} isLoading={geo.loading.blocks} />
        </FormField>
        <FormField id={id('gp')} label={multi ? 'ग्रामपंचायत (एक किंवा अधिक)' : 'ग्रामपंचायत'} required error={error} className="sm:col-span-3" hint="तालुका निवडा किंवा नावाची २+ अक्षरे टाइप करा">
          <Select
            id={id('gp')}
            isMulti={multi}
            placeholder="ग्रामपंचायत निवडा…"
            options={options}
            value={multi ? row.gpIds : (row.gpIds[0] ?? '')}
            onChange={(v) => set('gpIds')(multi ? v : v ? [v] : [])}
            onInputChange={(text, meta) => meta.action === 'input-change' && setQ(text)}
            isLoading={loading}
            error={error}
          />
        </FormField>
      </div>
    </div>
  );
}
