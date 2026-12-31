import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Plus, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useGp } from '../../context/GpContext';
import { egramApi } from '../../api/egram';
import { GP_MASTERS } from '../../config/gpMasters';
import PageHeader from '../../components/layout/PageHeader';
import DataTable from '../../components/DataTable';
import RowActions from '../../components/RowActions';
import DetailList from '../../components/DetailList';
import RequireGp from '../../components/egram/RequireGp';
import PendingAppBar from '../../components/egram/PendingAppBar';
import FileField, { FileLink } from '../../components/egram/FileField';
import useSources from '../../components/egram/useSources';
import RateSheetTable from '../../components/egram/RateSheetTable';
import RateSheetImport, { RATE_SHEETS } from '../../components/egram/RateSheetImport';
import { MeterNote, PrintMeterBill } from '../../components/egram/MeterBits';
import { Button, Card, Drawer, EmptyState, FormField, Input, Select, StatusBadge, Textarea } from '../../components/ui';
import useForm from '../../utils/useForm';
import useCrud from '../../utils/useCrud';
import { notifySuccess, showApiError } from '../../utils/notify';
import { rs } from '../../utils/egramPrint';

const FORM_ID = 'gp-master-form';
/** नमुना ८ masters: entries from the mobile app wait for approval here (backend egram/appEntries.js). */
const APP_ENTRY_MASTERS = new Set(['periods', 'wards', 'roads', 'persons', 'tax-rates', 'light-health-rates', 'water-rates', 'rr-rates']);
const fmtDate = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
const str = (v) => (v === null || v === undefined ? '' : String(v));

function MasterScreen({ path, cfg }) {
  const { can } = useAuth();
  const { gp } = useGp();
  const api = useMemo(() => egramApi.master(gp.id, path), [gp.id, path]);
  const sourceNames = useMemo(() => [...new Set([...cfg.fields.map((f) => f.source).filter(Boolean), cfg.filterSource].filter(Boolean))], [cfg]);
  const src = useSources(gp.id, sourceNames);
  const [drawer, setDrawer] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [filter, setFilter] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const crud = useCrud(api, cfg.nameOf);
  const filterKey = cfg.filterKey || 'periodId';
  const [totals, setTotals] = useState([]);
  useEffect(() => {
    if (cfg.summary) api.summary().then(setTotals).catch(() => setTotals([]));
  }, [api, cfg.summary, crud.reloadKey]);

  const empty = useMemo(() => Object.fromEntries([['id', 0], ...cfg.fields.map((f) => [f.name, f.initial ?? ''])]), [cfg]);
  const schema = useMemo(
    () =>
      Object.fromEntries(
        cfg.fields.map((f) => [
          f.name,
          {
            required: f.required,
            custom: (v) => {
              if (v === '' || v === null) return null;
              if (f.digits && !new RegExp(`^\\d{${f.digits}}$`).test(v)) return `*${f.digits} अंकी क्रमांक भरा`;
              if (f.type === 'decimal' && !new RegExp(`^\\d+(\\.\\d{1,${f.decimals || 2}})?$`).test(v)) return f.decimals ? `*योग्य संख्या भरा (${f.decimals} दशांशांपर्यंत)` : '*योग्य रक्कम भरा (उदा. 12.50)';
              if (f.type === 'int' && !/^\d+$/.test(v)) return '*पूर्णांक भरा';
              return null;
            },
          },
        ]),
      ),
    [cfg],
  );
  const form = useForm(empty, schema);
  const v = form.values;

  useEffect(() => {
    setDrawer(null);
    setFilter('');
  }, [path]);

  const openAdd = () => {
    form.reset({ ...empty, ...(cfg.filterSource && filter ? { [filterKey]: filter } : {}) });
    setDrawer('form');
  };
  const openEdit = async (row) => {
    try {
      const d = await api.get(row.id);
      form.reset(Object.fromEntries([['id', d.id], ...cfg.fields.map((f) => [f.name, str(d[f.name])])]));
      setDrawer('form');
    } catch (err) {
      showApiError(err);
    }
  };
  const openView = async (row) => {
    try {
      setViewing(await api.get(row.id));
      setDrawer('view');
    } catch (err) {
      showApiError(err);
    }
  };

  const save = async () => {
    if (!form.validate()) return;
    const body = Object.fromEntries(
      cfg.fields.map((f) => {
        const raw = v[f.name];
        if (raw === '' || raw === null || (f.clearWhenHidden && f.showIf && !f.showIf(v, src))) return [f.name, null];
        if (f.type === 'decimal' || f.type === 'int' || f.source) return [f.name, Number(raw)];
        return [f.name, raw];
      }),
    );
    const done = await form.submit(() => (v.id ? api.update(v.id, body) : api.create(body)));
    if (done) {
      notifySuccess(v.id ? 'माहिती अद्ययावत केली' : 'माहिती जोडली');
      setDrawer(null);
      crud.reload();
    }
  };

  const optionsOf = (f) => f.options || src[f.source] || [];
  const display = (f, row) => {
    const raw = row[f.name];
    if (raw === null || raw === undefined || raw === '') return '—';
    if (f.type === 'date') return fmtDate(raw);
    if (f.type === 'file') return <FileLink name={raw} />;
    if (f.type === 'select') return optionsOf(f).find((o) => String(o.value) === String(raw))?.label ?? raw;
    return String(raw);
  };

  const columns = [
    { header: 'अ.क्रं.', serial: true, sortKey: 'id', className: 'w-16' },
    ...(cfg.columns || []).map((c) => ({
      header: c.header,
      key: c.key,
      sortKey: c.sortKey,
      align: c.align,
      render: (r) => {
        const val = c.file ? <FileLink name={r[c.key]} /> : c.render ? c.render(r) : c.date ? fmtDate(r[c.key]) : r[c.key] ?? '—';
        return c.strong ? <span className="font-medium text-slate-900 dark:text-white">{val}</span> : val;
      },
      excel: (r) => (c.render ? c.render(r) : c.date ? fmtDate(r[c.key]) : r[c.key] ?? ''),
    })),
    { header: 'स्थिती', key: 'isActive', render: (r) => <StatusBadge active={r.isActive} pending={r.pending} />, excel: (r) => (r.isActive ? 'सक्रिय' : r.pending ? 'मंजुरी बाकी (ॲप)' : 'निष्क्रिय') },
    { header: 'कृती', export: false, align: 'right', render: (r) => <RowActions module={cfg.module} row={r} onView={openView} onEdit={openEdit} onToggle={crud.toggle} onDelete={crud.remove} extra={path === 'meter-bills' ? <PrintMeterBill gpId={gp.id} id={r.id} /> : undefined} /> },
  ];

  return (
    <>
      <PageHeader
        title={cfg.title}
        subtitle={cfg.subtitle}
        description={cfg.description}
        actions={can(cfg.module, 'create') && <Button icon={Plus} onClick={openAdd}>{cfg.addLabel}</Button>}
      />

      {APP_ENTRY_MASTERS.has(path) && <PendingAppBar api={api} reloadKey={crud.reloadKey} only={onlyPending} setOnly={setOnlyPending} onNew={crud.reload} />}

      {cfg.summary && totals.length > 0 && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {totals.map((t) => (
            <Card key={t.label} className="p-4">
              <p className="text-xs font-medium text-slate-500">{t.label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{t.unit === 'rs' ? rs(t.value) : t.value}</p>
            </Card>
          ))}
        </div>
      )}

      {RATE_SHEETS[path] && can(cfg.module, 'create') && <RateSheetImport gp={gp} sheet={RATE_SHEETS[path]} onSaved={crud.reload} />}

      {cfg.asSheet && (
        <RateSheetTable
          gp={gp}
          sheet={RATE_SHEETS[path]}
          module={cfg.module}
          api={api}
          params={{ [filterKey]: filter, ...(onlyPending ? { status: 'pending' } : {}) }}
          reloadKey={crud.reloadKey}
          filterLabel={filterKey === 'periodId' ? 'कालावधी' : 'आर्थिक वर्ष'}
          choices={src[cfg.filterSource] || []}
          filter={filter}
          onFilter={setFilter}
          emptyAction={can(cfg.module, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>{cfg.addLabel}</Button>}
          onView={openView}
          onEdit={openEdit}
          onToggle={crud.toggle}
          onDelete={crud.remove}
        />
      )}
      {!cfg.asSheet && <DataTable
        key={path}
        columns={columns}
        fetcher={api.list}
        params={{ ...(cfg.filterSource || cfg.filterOptions ? { [filterKey]: filter } : {}), ...(onlyPending ? { status: 'pending' } : {}) }}
        filters={
          (cfg.filterSource || cfg.filterOptions) && (
            <Select className="w-full sm:w-64" aria-label={cfg.filterLabel || (filterKey === 'periodId' ? 'कालावधी' : 'आर्थिक वर्ष')} placeholder={cfg.filterPlaceholder || (filterKey === 'periodId' ? 'सर्व कालावधी' : 'सर्व वर्षे')} options={cfg.filterOptions || src[cfg.filterSource] || []} value={filter} onChange={(x) => setFilter(x ? String(x) : '')} />
          )
        }
        reloadKey={crud.reloadKey}
        excelName={cfg.title}
        caption={cfg.subtitle}
        emptyAction={can(cfg.module, 'create') && <Button icon={Plus} variant="secondary" onClick={openAdd}>{cfg.addLabel}</Button>}
      />}

      <Drawer
        open={drawer === 'form'}
        onClose={() => setDrawer(null)}
        title={v.id ? `${cfg.title} — बदल` : cfg.addLabel}
        description={cfg.description}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDrawer(null)}>रद्द करा</Button>
            <Button type="submit" form={FORM_ID} loading={form.saving}>साठवा (Save)</Button>
          </>
        }
      >
        <form id={FORM_ID} noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="grid gap-5 sm:grid-cols-2">
          {cfg.fields.map((f, i) => {
            if (f.showIf && !f.showIf(v, src)) return null;
            const fid = `gm-${f.name}`;
            const hint = typeof f.hint === 'function' ? f.hint(v, src) : f.hint;
            return (
              <FormField key={f.name} id={fid} label={f.label} required={f.required} error={form.errors[f.name]} hint={hint} className={f.wide ? 'sm:col-span-2' : undefined}>
                {f.type === 'select' ? (
                  <Select id={fid} options={optionsOf(f)} value={v[f.name]} error={form.errors[f.name]} isClearable={!f.required} onChange={(x) => form.setField(f.name, x === '' ? '' : String(x))} />
                ) : f.type === 'file' ? (
                  <FileField id={fid} gpId={gp.id} value={v[f.name]} onChange={(x) => form.setField(f.name, x)} />
                ) : f.type === 'textarea' ? (
                  <Textarea id={fid} rows={4} maxLength={f.max} value={v[f.name]} error={form.errors[f.name]} onChange={(e) => form.setField(f.name, e.target.value)} />
                ) : (
                  <Input
                    id={fid}
                    data-autofocus={i === 0 ? true : undefined}
                    type={f.type === 'date' ? 'date' : f.type === 'month' ? 'month' : 'text'}
                    inputMode={f.inputMode || (f.type === 'decimal' ? 'decimal' : f.type === 'int' ? 'numeric' : undefined)}
                    maxLength={f.digits || f.max}
                    value={v[f.name]}
                    error={form.errors[f.name]}
                    onChange={(e) => {
                      let x = e.target.value;
                      if (f.digits || f.type === 'int' || f.inputMode === 'numeric') x = x.replace(/\D/g, '');
                      if (f.type === 'decimal') x = x.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1');
                      form.setField(f.name, x);
                    }}
                  />
                )}
              </FormField>
            );
          })}
          {v.meterId && <MeterNote gpId={gp.id} meterId={v.meterId} editing={Boolean(v.id)} />}
        </form>
      </Drawer>

      <Drawer open={drawer === 'view' && Boolean(viewing)} onClose={() => setDrawer(null)} title={viewing ? cfg.nameOf(viewing) : ''} description={cfg.title}>
        {viewing && (
          <DetailList
            items={[
              ...cfg.fields.map((f) => ({ label: f.label, value: display(f, viewing) })),
              { label: 'स्थिती', value: <StatusBadge active={viewing.isActive} pending={viewing.pending} /> },
            ]}
          />
        )}
      </Drawer>
    </>
  );
}

/** /gp/n8/:master — one of the village masters in config/gpMasters.js. */
export default function GpMasterPage() {
  const { master } = useParams();
  const { can } = useAuth();
  const cfg = GP_MASTERS[master];
  if (!cfg) return <EmptyState title="पान सापडले नाही" description="Page not found" />;
  if (!can(cfg.module, 'list')) return <EmptyState icon={ShieldAlert} title="परवानगी नाही" description="You do not have permission to view this page. Ask an administrator for access." />;
  return (
    <RequireGp>
      <MasterScreen key={master} path={master} cfg={cfg} />
    </RequireGp>
  );
}
