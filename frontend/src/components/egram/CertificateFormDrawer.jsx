import { useEffect, useState } from 'react';
import { notifySuccess, showApiError } from '../../utils/notify';
import useForm from '../../utils/useForm';
import { Button, Drawer, FormField, Input, Select } from '../ui';
import useSources from './useSources';

const GENDERS = ['पुरुष', 'स्त्री', 'इतर'].map((v) => ({ value: v, label: v }));
const PURPOSE = [['purpose', 'प्रमाणपत्राचा उद्देश']];
/** Extra fields per दाखला, kept in `details` under the same keys the mobile app uses. */
const DETAILS = {
  birth: [['childName', 'बाळाचे नाव'], ['dateOfBirth', 'जन्म दिनांक'], ['placeOfBirth', 'जन्म ठिकाण'], ['gender', 'लिंग'], ['motherName', 'आईचे नाव']],
  death: [['deceasedName', 'मृत व्यक्तीचे नाव'], ['dateOfDeath', 'मृत्यू दिनांक'], ['placeOfDeath', 'मृत्यू ठिकाण'], ['age', 'वय']],
  marriage: [['husbandName', 'पतीचे नाव'], ['wifeName', 'पत्नीचे नाव'], ['marriageDate', 'विवाह दिनांक'], ['venue', 'विवाह ठिकाण']],
  no_dues: PURPOSE,
  property: PURPOSE,
  bpl: [['familyNo', 'दारिद्र्यरेषा कुटुंब क्रमांक'], ['bplYear', 'यादीचे वर्ष'], ['address', 'पत्ता'], ...PURPOSE],
  niradhar: [['dateOfBirth', 'जन्म दिनांक'], ['age', 'वय'], ['address', 'पत्ता'], ...PURPOSE],
};
const REGISTER = ['birth', 'death', 'marriage'];
const NEEDS_PROPERTY = ['no_dues', 'property'];
const EMPTY = { type: '', propertyId: '', financialYearId: '', registrationNo: '', registrationYear: '', applicantNameMr: '', applicantNameEn: '', fatherName: '', mobile: '', aadhaar: '', ...Object.fromEntries(Object.values(DETAILS).flat().map(([k]) => [k, ''])) };

/** Office entry of a दाखला application; it is approved from the list like any other. */
export default function CertificateFormDrawer({ gpId, api, onClose, onSaved }) {
  const [types, setTypes] = useState([]);
  const src = useSources(gpId, ['properties', 'financialYears']);
  const form = useForm(EMPTY, { type: { required: true }, applicantNameMr: { required: true } });
  const v = form.values;
  useEffect(() => { api.types().then((l) => setTypes(l.map((t) => ({ value: t.value, label: t.label })))).catch(showApiError); }, [api]);
  const fields = DETAILS[v.type] || [];
  const input = (k, label, p = {}) => (
    <FormField key={k} id={`cf-${k}`} label={label} required={p.required} error={form.errors[k]}>
      {k === 'gender'
        ? <Select id={`cf-${k}`} options={GENDERS} value={v[k]} onChange={(x) => form.setField(k, x || '')} />
        : <Input id={`cf-${k}`} type={/date/i.test(k) ? 'date' : 'text'} inputMode={p.digits ? 'numeric' : undefined} maxLength={p.digits || p.max || 150} value={v[k]} error={form.errors[k]} onChange={(e) => form.setField(k, p.digits ? e.target.value.replace(/\D/g, '') : e.target.value)} />}
    </FormField>
  );
  const save = async () => {
    if (!form.validate(NEEDS_PROPERTY.includes(v.type) ? { propertyId: { required: true } } : undefined)) return;
    const body = {
      ...Object.fromEntries(['type', 'registrationNo', 'registrationYear', 'applicantNameMr', 'fatherName', 'mobile', 'aadhaar'].map((k) => [k, v[k]])),
      applicantNameEn: v.applicantNameEn || v.applicantNameMr,
      propertyId: NEEDS_PROPERTY.includes(v.type) ? v.propertyId : null, financialYearId: v.type === 'no_dues' ? v.financialYearId : null,
      details: Object.fromEntries(fields.map(([k]) => [k, v[k]]).filter(([, x]) => x)),
    };
    let out;
    if (await form.submit(async () => { out = await api.create(body); })) {
      notifySuccess('दाखला अर्ज नोंदवला');
      onSaved(out);
    }
  };
  return (
    <Drawer open onClose={onClose} title="नवीन दाखला अर्ज" description="कार्यालयातून नोंद; नंतर यादीतून मंजूर करून छापा" footer={<><Button variant="secondary" onClick={onClose}>रद्द करा</Button><Button type="submit" form="cert-form" loading={form.saving}>साठवा (Save)</Button></>}>
      <form id="cert-form" noValidate className="grid gap-5 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <FormField id="cf-type" label="दाखला प्रकार" required error={form.errors.type} className="sm:col-span-2"><Select id="cf-type" options={types} value={v.type} error={form.errors.type} isClearable={false} onChange={(x) => form.setField('type', x)} /></FormField>
        {NEEDS_PROPERTY.includes(v.type) && <FormField id="cf-prop" label="मालमत्ता" required error={form.errors.propertyId} className="sm:col-span-2"><Select id="cf-prop" options={src.properties || []} value={v.propertyId} error={form.errors.propertyId} onChange={(x) => form.setField('propertyId', x ? String(x) : '')} /></FormField>}
        {v.type === 'no_dues' && <FormField id="cf-fy" label="आर्थिक वर्ष"><Select id="cf-fy" options={src.financialYears || []} value={v.financialYearId} onChange={(x) => form.setField('financialYearId', x ? String(x) : '')} /></FormField>}
        {input('applicantNameMr', 'अर्जदाराचे नाव', { required: true })}
        {input('applicantNameEn', 'नाव (इंग्रजी)')}
        {input('fatherName', 'वडिलांचे / पतीचे नाव')}
        {input('mobile', 'मोबाईल', { digits: 10 })}
        {input('aadhaar', 'आधार क्रमांक', { digits: 12 })}
        {REGISTER.includes(v.type) && input('registrationNo', 'नोंदणी क्र.', { max: 30 })}
        {REGISTER.includes(v.type) && input('registrationYear', 'नोंदणी वर्ष', { max: 10 })}
        {fields.map(([k, label]) => input(k, label, { max: 300 }))}
      </form>
    </Drawer>
  );
}
