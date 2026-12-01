import { useEffect, useState } from 'react';
import { mastersApi } from '../api/masters';
import { NativeSelect, Select } from './ui';

/** Options for a metadata `select` field: static `options`, or loaded from `optionsFrom` filtered by `dependsOn` values. */
export function useMetaOptions(field, values) {
  const deps = (field.dependsOn || []).map((d) => values[d] ?? '');
  const depsKey = deps.join('|');
  const missingDep = deps.some((d) => d === '' || d === null);
  const [opts, setOpts] = useState(field.options || []);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!field.optionsFrom) {
      setOpts(field.options || []);
      return;
    }
    if (missingDep) {
      setOpts([]);
      return;
    }
    const params = Object.fromEntries((field.dependsOn || []).map((d) => [d, values[d]]));
    setLoading(true);
    mastersApi
      .options(field.optionsFrom, params)
      .then((list) => setOpts(list.map((o) => ({ value: String(o.id), label: o.name }))))
      .catch(() => setOpts([]))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.optionsFrom, depsKey]);

  return { options: opts, loading, disabled: Boolean(field.optionsFrom) && missingDep };
}

/** Select rendered from master field metadata (react-select for remote lists, native for small static lists). */
export default function MetaSelect({ field, values, value, onChange, error, id, placeholder = 'निवडा', ariaLabel, className }) {
  const { options, loading, disabled } = useMetaOptions(field, values);
  if (!field.optionsFrom) {
    return (
      <NativeSelect id={id} aria-label={ariaLabel} className={className} placeholder={placeholder} options={options.map((o) => ({ value: String(o.value), label: o.label }))} value={value ?? ''} error={error} onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <Select
      id={id}
      aria-label={ariaLabel}
      className={className}
      placeholder={disabled ? `आधी ${field.dependsOn?.length ? 'वरील पर्याय' : ''} निवडा` : placeholder}
      options={options}
      value={value ?? ''}
      isLoading={loading}
      isDisabled={disabled}
      error={error}
      onChange={(v) => onChange(v === '' ? '' : String(v))}
    />
  );
}
