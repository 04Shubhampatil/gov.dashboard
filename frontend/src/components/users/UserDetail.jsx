import { Badge, StatusBadge } from '../ui';
import DetailList from '../DetailList';
import { toMarathiDigits } from '../../utils/marathi';
import { CSC_STATUS, GENDERS, MARITAL, computeDerived, gpLabel } from '../../utils/userFields';

const date = (d) => (d ? toMarathiDigits(String(d).slice(0, 10)) : '');
const lbl = (list, v) => list.find((x) => x.value === v)?.label || v;

function Group({ title, items }) {
  return (
    <section>
      <h3 className="mb-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">{title}</h3>
      <DetailList items={items} />
    </section>
  );
}

/** Full read-only user view — every legacy field including derived ones. */
export default function UserDetail({ user: u }) {
  const d = { ...computeDerived(u), ...(u.derived || {}) };
  const elected = u.isElected ?? false;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-4">
        {u.profilePicUrl ? (
          <img src={u.profilePicUrl} alt="" className="size-16 rounded-full object-cover ring-2 ring-white shadow" />
        ) : (
          <span className="flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-600 text-xl font-semibold text-white">
            {(u.fullName || '?').trim()[0]}
          </span>
        )}
        <div className="flex flex-wrap gap-1.5">
          {u.role && <Badge tone="brand">{u.role.nameMr || u.role.name}</Badge>}
          <StatusBadge active={u.isActive} />
          <Badge tone={u.isVerified ? 'success' : 'warning'}>{u.isVerified ? 'Verified' : 'Verification pending'}</Badge>
          {u.mustChangePassword && <Badge tone="warning">Default password</Badge>}
        </div>
      </div>

      <Group
        title="भूमिका व ग्रामपंचायत (Role & GP mapping)"
        items={[
          { label: 'भूमिका (Role)', value: u.role ? `${u.role.nameMr || ''} ${u.role.name ? `(${u.role.name})` : ''}` : 'Not Assigned' },
          { label: 'GP Status', value: u.gpStatus === 'cluster' ? 'Cluster' : 'Single' },
          {
            label: 'ग्रामपंचायती',
            full: true,
            value: u.grampanchayats?.length ? (
              <ul className="list-inside list-disc space-y-0.5">
                {u.grampanchayats.map((g) => (
                  <li key={g.id}>
                    {gpLabel(g)} {g.lgdCode && <span className="font-mono text-xs text-slate-500">· {g.lgdCode}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="font-medium text-rose-600">Not Assigned</span>
            ),
          },
        ]}
      />

      <Group
        title="वैयक्तिक माहिती (Personal)"
        items={[
          { label: 'पूर्ण नाव (Full name)', value: u.fullName },
          ...(u.firstName || u.middleName ? [{ label: 'First / Middle name', value: [u.firstName, u.middleName].filter(Boolean).join(' ') }] : []),
          { label: 'आईचे नाव', value: u.mothersName },
          { label: 'लिंग', value: lbl(GENDERS, u.gender) },
          { label: 'वैवाहिक स्थिती', value: lbl(MARITAL, u.maritalStatus) },
          { label: 'जन्मतारीख', value: date(u.dob) },
          { label: 'रक्त गट', value: u.bloodGroup },
          { label: 'कायमचा पत्ता', value: u.permanentAddress, full: true },
          { label: 'सध्याचा पत्ता', value: u.currentAddress, full: true },
          ...(u.pincode || u.address
            ? [
                { label: 'पत्ता (Address)', value: u.address, full: true },
                { label: 'Pincode', value: u.pincode },
                { label: 'Office', value: u.officeName },
                { label: 'Taluka / District / State', value: [u.taluka, u.districtName, u.state].filter(Boolean).join(', ') },
              ]
            : []),
        ]}
      />

      <Group
        title="संपर्क व ओळख (Contact & identity)"
        items={[
          { label: 'ई-मेल (Email)', value: u.email },
          { label: 'संपर्क क्रमांक', value: toMarathiDigits(u.mobile) },
          { label: 'व्हाट्सअॅप क्रमांक', value: toMarathiDigits(u.whatsapp) },
          { label: 'PAN', value: u.pan && <span className="font-mono">{u.pan}</span> },
          { label: 'LEN PAN', value: d.panLength },
          { label: 'MID PAN', value: d.panMid },
          { label: 'LAST PAN', value: d.panLast },
          { label: 'आधार क्रमांक', value: u.aadhaar && <span className="font-mono">{u.aadhaar}</span> },
          { label: 'LEN Aadhaar', value: d.aadhaarLength },
        ]}
      />

      {!elected && (
        <>
          <Group
            title="ऑपरेटर व CSC (Operator & CSC)"
            items={[
              { label: 'LGD ID', value: u.lgdId },
              { label: 'Percentage', value: u.percentage },
              { label: 'Unique No.', value: u.uniqueNo },
              { label: 'CSC ID', value: u.cscId && <span className="font-mono">{u.cscId}</span> },
              { label: 'LEN CSC', value: d.cscLength },
              { label: 'MID CSC', value: d.cscMid },
              { label: 'CSC ID creation date', value: date(u.cscCreatedOn) },
              { label: 'CSC ID active status', value: u.cscActive === null || u.cscActive === undefined ? '' : lbl(CSC_STATUS, String(u.cscActive)) },
              { label: 'CSC 2.0 ID', value: u.csc2Id },
              { label: 'LEN 1', value: u.len1 },
              { label: 'LEN 2', value: u.len2 },
            ]}
          />
          <Group
            title="बँक तपशील (Bank)"
            items={[
              { label: 'Bank name', value: u.bankName },
              { label: 'Branch', value: u.bankBranch },
              { label: 'Account no.', value: u.bankAccountNo && <span className="font-mono">{u.bankAccountNo}</span> },
              { label: 'IFSC', value: u.ifsc && <span className="font-mono">{u.ifsc}</span> },
              { label: 'LEN IFSC', value: d.ifscLength },
              { label: 'LEFT IFSC', value: d.ifscLeft },
              { label: 'MID IFSC', value: d.ifscMid },
            ]}
          />
        </>
      )}

      <Group
        title="खाते (Account)"
        items={[
          { label: 'Last login', value: u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-IN') : 'Never' },
          { label: 'Created', value: u.createdAt ? new Date(u.createdAt).toLocaleString('en-IN') : '' },
        ]}
      />
    </div>
  );
}
