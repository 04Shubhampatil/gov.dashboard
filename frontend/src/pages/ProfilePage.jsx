import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { authApi } from '../api/auth';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/layout/PageHeader';
import DetailList from '../components/DetailList';
import { Badge, Button, Card, CardBody, CardHeader, FormField, Input } from '../components/ui';
import useForm from '../utils/useForm';
import { notifySuccess } from '../utils/notify';
import { toMarathiDigits } from '../utils/marathi';

const EMPTY = { currentPassword: '', newPassword: '', confirm: '' };

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }, [hash]);
  const form = useForm(EMPTY, {
    currentPassword: { required: true },
    newPassword: { required: true, rule: 'password', message: '*किमान ८ अक्षरे, अक्षर व अंक आवश्यक' },
    confirm: { required: true, custom: (v, all) => (v !== all.newPassword ? '*पासवर्ड जुळत नाही' : null) },
  });
  const name = user?.fullName || user?.username || '';
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  const save = async () => {
    if (!form.validate()) return;
    const ok = await form.submit(() => authApi.changePassword(form.values.currentPassword, form.values.newPassword));
    if (ok) {
      notifySuccess('पासवर्ड बदलला');
      form.reset(EMPTY);
      authApi.me().then((d) => setUser(d.user)).catch(() => {});
    }
  };

  const pw = (key, label, autoComplete) => (
    <FormField id={key} label={label} required error={form.errors[key]}>
      <Input id={key} type="password" autoComplete={autoComplete} value={form.values[key]} error={form.errors[key]} onChange={(e) => form.setField(key, e.target.value)} />
    </FormField>
  );

  return (
    <>
      <PageHeader title="Profile" description="तुमची माहिती आणि पासवर्ड" />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardBody className="flex flex-col items-center text-center">
            <span className="flex size-20 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-violet-600 text-2xl font-semibold text-white">{initials || 'U'}</span>
            <p className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">{name}</p>
            <p className="text-sm text-slate-500">@{user?.username}</p>
            {user?.role && <Badge tone="brand" className="mt-3">{user.role.nameMr || user.role.name}</Badge>}
          </CardBody>
          <div className="border-t border-slate-100 p-5 dark:border-slate-800">
            <DetailList items={[{ label: 'मोबाईल', value: toMarathiDigits(user?.mobile) }, { label: 'ई-मेल', value: user?.email }]} />
          </div>
        </Card>

        <Card id="change-password" className="scroll-mt-24 lg:col-span-2">
          <CardHeader title={<span className="flex items-center gap-2"><KeyRound className="size-4 text-brand-600" aria-hidden="true" />पासवर्ड बदला</span>} description="Change password — other sessions stay signed in until their tokens expire." />
          <CardBody>
            <form noValidate onSubmit={(e) => { e.preventDefault(); save(); }} className="flex max-w-md flex-col gap-5">
              {pw('currentPassword', 'सध्याचा पासवर्ड', 'current-password')}
              {pw('newPassword', 'नवीन पासवर्ड', 'new-password')}
              {pw('confirm', 'नवीन पासवर्ड पुन्हा', 'new-password')}
              <div className="flex gap-2">
                <Button type="submit" loading={form.saving}>पासवर्ड बदला</Button>
                <Button variant="ghost" onClick={() => form.reset(EMPTY)}>Reset</Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
