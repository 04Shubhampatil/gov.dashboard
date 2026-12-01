import { useEffect, useMemo, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { mastersApi } from '../api/masters';
import { MASTER_TITLES } from '../config/masters';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DataTable from '../components/DataTable';
import RowActions from '../components/RowActions';
import DetailList from '../components/DetailList';
import MetaSelect from '../components/MetaSelect';
import { Badge, Button, Checkbox, Drawer, FormField, Input, Skeleton, StatusBadge } from '../components/ui';
import useForm from '../utils/useForm';
import useCrud from '../utils/useCrud';
import { MSG } from '../utils/validation';
import { notifySuccess, showApiError } from '../utils/notify';
import { toMarathiDigits } from '../utils/marathi';

const FORM_ID = 'master-form';

/** Metadata fallback when GET /masters has no entry (old backend). */
const fallbackMeta = (key) => {
  const title = MASTER_TITLES[key];
  return title ? { key, titleMr: title, nameLabel: title, fields: [{ name: 'name', label: title, type: 'text', required: true }], columns: [{ field: 'name', label: title }] } : null;
};

const emptyFor = (fields) => Object.fromEntries([['id', 0], ...fields.map((f) => [f.name, f.type === 'boolean' ? false : ''])]);
const fmtNum = (n) => (n === null || n === undefined || n === '' ? '' : Number(n).toLocaleString('en-IN', { maximumFractionDigits: 4 }));

/** Display value of a column/field for a row (relation objects, static option labels, booleans, decimals). */
function displayValue(row, fieldName, fields) {
  const f = fields.find((x) => x.name === fieldName) || fields.find((x) => x.name === `${fieldName}Id`);
  const raw = row[fieldName];
  if (raw && typeof raw === 'object') return raw.name ?? raw.nameMr ?? raw.nameEn ?? '';
  if (f?.type === 'boolean') return raw ? 'होय' : 'नाही';
  if (f?.type === 'decimal') return fmtNum(raw);
  if (f?.options) return f.options.find((o) => String(o.value) === String(raw))?.label ?? raw ?? '';
  if (f?.optionsFrom && !raw) {
    const rel = row[f.name.replace(/Id$/, '')];
    return rel?.name ?? '';
  }
  return raw ?? '';
}

/** Toolbar filter for one select field (dependent lists use the other filter values). */
function FilterSelect({ field, filters, setFilters, fields }) {
  if (field.optionsFrom && field.dependsOn?.some((d) => !filters[d])) return null;
  return (
    <MetaSelect
      field={field}
      values={filters}
      value={filters[field.name] || ''}
      ariaLabel={`${field.label} filter`}
      placeholder={`सर्व — ${field.label}`}
      className="w-full sm:w-48"
      onChange={(val) =>
        setFilters((f) => {
          const next = { ...f, [field.name]: val };
          fields.forEach((x) => x.dependsOn?.includes(field.name) && (next[x.name] = ''));
          return next;
        })
      }
    />
  );
}

/** Generic page for the dropdown masters, rendered from GET /masters field metadata. */
export default function MasterPage() {
  const { key } = useParams();
  const { can } = useAuth();
  const [catalogue, setCatalogue] = useState(null);
  const [drawer, setDrawer] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [filters, setFilters] = useState({});
  const api = useMemo(() => ({ remove: (id) => mastersApi.remove(key, id), setStatus: (id, a) => mastersApi.setStatus(key, id, a) }), [key]);
  const crud = useCrud(api);

  useEffect(() => {
    mastersApi.catalogue().then(setCatalogue).catch(() => setCatalogue([]));
  }, []);

  const meta = useMemo(() => {
    if (!catalogue) return null;
    const m = catalogue.find((x) => x.key === key);
    if (m && m.fields?.length) return { ...m, columns: m.columns?.length ? m.columns : [{ field: 'name', label: m.nameLabel || m.titleMr }] };
    return fallbackMeta(key);
  }, [catalogue, key]);
  const fields = useMemo(() => meta?.fields || [], [meta]);
  const title = meta?.titleMr || meta?.title || MASTER_TITLES[key] || '';

  const schema = useMemo(() => {
    const s = {};
    fields.forEach((f) => {
      s[f.name] = {
        required: f.required,
        rule: f.name === 'name' ? 'marathiTextWithBrackets' : f.type === 'decimal' ? 'decimal4' : f.pattern ? new RegExp(f.pattern) : undefined,
        message: f.type === 'decimal' ? '*योग्य दर भरा' : undefined,
      };
    });
    if (fields.some((f) => f.name === 'minRate') && fields.some((f) => f.name === 'maxRate')) {
      s.maxRate = { ...s.maxRate, custom: (v, all) => (all.minRate !== '' && Number(v) < Number(all.minRate) ? '*कमाल दर किमान दरापेक्षा कमी नसावा' : null) };
    }
    return s;
  }, [fields]);

  const form = useForm(emptyFor(fields), {});
  const v = form.values;

  useEffect(() => {
    setDrawer(null);
    setFilters({});
    form.reset(emptyFor(fields));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fields]);

  if (catalogue && !meta) return <Navigate to="/dashboard" replace />;

  const setField = (name, value) => {
    form.setField(name, value);
    // clear fields that depend on this one (e.g. mukhyaId on transactionType / fundId)
    fields.forEach((f) => f.dependsOn?.includes(name) && form.setField(f.name, ''));
  };

  const openAdd = () => {
    form.reset({ ...emptyFor(fields), ...Object.fromEntries(fields.filter((f) => f.type === 'select' && filters[f.name]).map((f) => [f.name, filters[f.name]])) });
    setDrawer('form');
  };

  const openEdit = async (row) => {
    try {
      const d = await mastersApi.get(key, row.id);
      const vals = { id: d.id };
      fields.forEach((f) => {
        const raw = d[f.name];
        vals[f.name] = f.type === 'boolean' ? Boolean(raw) : raw === null || raw === undefined ? '' : String(raw);
      });
      form.reset(vals);
      setDrawer('form');
    } catch (err) {
      showApiError(err);
    }
  };

  const openView = async (row) => {
    try {
      setViewing(await mastersApi.get(key, row.id));
      setDrawer('view');
    } catch (err) {
      showApiError(err);
    }
  };

  const checkName = async () => {
    const name = String(v.name || '').trim();
    if (!name) return;
    try {
      const { exists } = await mastersApi.checkName(key, name, v.id || undefined);
      if (exists) form.setErrors((e) => ({ ...e, name: MSG.exists }));
    } catch {
      /* non-blocking */
    }
  };

  const save = async () => {
    if (!form.validate(schema)) return;
    const body = {};
    fields.forEach((f) => {
      const raw = v[f.name];
      if (f.type === 'boolean') body[f.name] = Boolean(raw);
      else if (f.type === 'decimal') body[f.name] = raw === '' ? null : Number(raw);
      else if (f.type === 'select') body[f.name] = raw === '' ? null : f.optionsFrom ? Number(raw) : raw;
      else body[f.name] = String(raw ?? '').trim() || null;
    });
    const ok = await form.submit(() => (v.id ? mastersApi.update(key, v.id, body) : mastersApi.create(key, body)));
    if (ok) {
      notifySuccess(v.id ? 'माहिती अद्ययावत केली' : 'नवीन नोंद जोडली');
      setDrawer(null);
      crud.reload();
    }
  };

  const columns = [
    { header: 'अ.क्रं.', serial: true, sortKey: 'id', className: 'w-20' },
    ...(meta?.columns || []).map((c) => {
      const f = fields.find((x) => x.name === c.field);
      const isRel = !f && fields.some((x) => x.name === `${c.field}Id`);
      return {
        header: c.label,
        key: c.field,
        sortKey: isRel ? undefined : c.field,
        align: f?.type === 'decimal' ? 'right' : undefined,
        render: (r) => {
          const val = displayValue(r, c.field, fields);
          if (c.field === 'name') return <span className="font-medium text-slate-900 dark:text-white">{val}</span>;
          if (f?.type === 'boolean') return r[c.field] ? <Badge tone="brand">होय</Badge> : <span className="text-slate-400">—</span>;
          if (f?.options) return <Badge tone={r[c.field] === 'jama' ? 'success' : r[c.field] === 'kharch' ? 'danger' : 'neutral'}>{val}</Badge>;
          if (f?.type === 'decimal') return <span className="tabular-nums">{val}</span>;
          return val === '' ? <span className="text-slate-400">—</span> : val;
        },
        excel: (r) => displayValue(r, c.field, fields),
      };
    }),
    { header: 'स्थिती (Status)', key: 'isActive', render: (r) => <StatusBadge active={r.isActive} />, excel: (r) => (r.isActive ? 'Active' : 'Inactive') },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={key} row={r} onView={openView} onEdit={openEdit} onToggle={crud.toggle} onDelete={crud.remove} /> },
  ];

  const selectFields = fields.filter((f) => f.type === 'select');
  const filterBar = selectFields.length ? (
    <>
      {selectFields.map((f) => (
        <FilterSelect key={f.name} field={f} filters={filters} setFilters={setFilters} fields={fields} />
      ))}
    </>
  ) : null;

  const addButton = can(key, 'create') ? (
    <Button icon={Plus} onClick={openAdd}>
      {title} माहिती जोडा
    </Button>
  ) : null;

  const renderField = (f, i) => {
    const err = form.errors[f.name];
    const id = `m-${f.name}`;
    if (f.type === 'boolean') {
      return (
        <label key={f.name} className="flex cursor-pointer items-center gap-2.5 self-end rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200">
          <Checkbox checked={v[f.name]} onChange={(val) => setField(f.name, val)} label={f.label} />
          {f.label}
        </label>
      );
    }
    return (
      <FormField key={f.name} id={id} label={f.label} required={f.required} error={err} className={f.name === 'name' ? 'sm:col-span-2' : undefined} hint={f.name === 'name' ? 'duplicate तपासणी आपोआप होते' : f.dependsOn ? `${f.dependsOn.map((d) => fields.find((x) => x.name === d)?.label || d).join(' व ')} नुसार` : undefined}>
        {f.type === 'select' ? (
          <MetaSelect id={id} field={f} values={v} value={v[f.name]} error={err} onChange={(val) => setField(f.name, val)} />
        ) : (
          <Input
            id={id}
            data-autofocus={i === 0 ? true : undefined}
            inputMode={f.type === 'decimal' ? 'decimal' : undefined}
            className={f.type === 'decimal' ? 'tabular-nums' : f.pattern ? 'font-mono' : undefined}
            value={v[f.name] ?? ''}
            error={err}
            placeholder={f.type === 'decimal' ? '0.00' : f.label}
            onBlur={f.name === 'name' ? checkName : undefined}
            onChange={(e) => setField(f.name, f.type === 'decimal' ? e.target.value.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1') : e.target.value)}
          />
        )}
      </FormField>
    );
  };

  // name first for simple masters; for account heads the selects come first like the legacy form
  const ordered = [...fields.filter((f) => f.type === 'select'), ...fields.filter((f) => f.type !== 'select')];

  return (
    <>
      <PageHeader title={title} subtitle="Dependency master" description={meta?.title} actions={addButton} />

      {!meta ? (
        <Skeleton className="h-96 w-full rounded-2xl" />
      ) : (
        <DataTable
          key={key}
          columns={columns}
          fetcher={(p) => mastersApi.list(key, p)}
          params={filters}
          filters={filterBar}
          reloadKey={crud.reloadKey}
          excelName={title}
          caption={title}
          emptyDescription={`${title} अंतर्गत अजून नोंद नाही.`}
          emptyAction={addButton}
        />
      )}

      <Drawer
        open={drawer === 'form'}
        onClose={() => setDrawer(null)}
        title={v.id ? `${title} — बदल करा` : `${title} — नवीन नोंद`}
        description={meta?.title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          {ordered.map(renderField)}
        </form>
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(viewing)} onClose={() => setDrawer(null)} title={viewing?.name} description={`${title} · माहिती`}>
        {viewing && (
          <DetailList
            items={[
              ...ordered.map((f) => ({ label: f.label, value: f.type === 'boolean' ? (viewing[f.name] ? 'होय' : 'नाही') : displayValue(viewing, f.optionsFrom ? f.name.replace(/Id$/, '') : f.name, fields) || displayValue(viewing, f.name, fields) })),
              { label: 'स्थिती (Status)', value: <StatusBadge active={viewing.isActive} /> },
              { label: 'Created', value: viewing.createdAt ? toMarathiDigits(new Date(viewing.createdAt).toLocaleDateString('en-IN')) : '' },
            ]}
          />
        )}
      </Drawer>
    </>
  );
}
