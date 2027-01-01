import { Card, FormField, Select, Tabs } from '../../../components/ui';

export const KINDS = [
  { key: 'all', label: 'सर्व कर' },
  { key: 'house', label: 'घरपट्टी' },
  { key: 'water', label: 'पाणीपट्टी' },
];
/** घरपट्टी = every tax but पाणीपट्टी. */
export const inKind = (kind, headKey) => kind === 'all' || (headKey === 'water') === (kind === 'water');

export const NO_FILTER = { wardId: '', road: '', propertyId: '' };
export const inArea = (rows, f) => rows.filter((r) => (!f.wardId || String(r.wardId) === f.wardId) && (!f.road || r.road === f.road));
export const matching = (rows, f) => inArea(rows, f).filter((r) => !f.propertyId || String(r.propertyId) === f.propertyId);

const optionsOf = (rows, value, label) => [...new Map(rows.filter((r) => r[value]).map((r) => [r[value], label(r)]))].map(([v, l]) => ({ value: v, label: l }));

/** कर प्रकार, आर्थिक वर्ष, वॉर्ड, रस्ता and मिळकत क्रमांक over the demand rows of one year (the choices come from the rows). */
export default function FilterCard({ rows, kind, onKind, years, yearId, onYear, filter: f, onFilter }) {
  const set = (k) => (v) => onFilter({ ...f, propertyId: '', [k]: v ? String(v) : '' });
  return (
    <Card className="mb-5 p-5">
      <Tabs tabs={KINDS} value={kind} onChange={onKind} className="mb-5" />
      <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField id="a-fy" label="आर्थिक वर्ष" required>
          <Select id="a-fy" options={years} value={yearId} isClearable={false} onChange={(v) => onYear(v ? String(v) : '')} />
        </FormField>
        <FormField id="a-ward" label="वॉर्ड">
          <Select id="a-ward" options={optionsOf(rows, 'wardId', (r) => r.ward)} value={f.wardId} onChange={set('wardId')} placeholder="सर्व वॉर्ड" />
        </FormField>
        <FormField id="a-road" label="रस्ता">
          <Select id="a-road" options={optionsOf(rows, 'road', (r) => r.road)} value={f.road} onChange={set('road')} placeholder="सर्व रस्ते" />
        </FormField>
        <FormField id="a-prop" label="मिळकत क्रमांक">
          <Select id="a-prop" options={optionsOf(inArea(rows, f), 'propertyId', (r) => `${r.propertyNo} · ${r.owner}`)} value={f.propertyId} onChange={set('propertyId')} placeholder="सर्व मिळकती" />
        </FormField>
      </div>
    </Card>
  );
}
