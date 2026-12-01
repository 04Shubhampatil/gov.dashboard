import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const KEY = 'gd_pw_banner_dismissed';

/** Shown to users still on the default (CSV-import) password. Dismissible for this browser session. */
export default function PasswordBanner() {
  const { user, portal } = useAuth();
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === '1';
    } catch {
      return false;
    }
  });
  if (!user?.mustChangePassword || hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* storage unavailable */
    }
  };

  return (
    <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
      <KeyRound className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p className="flex-1">
        तुम्ही अजून डीफॉल्ट पासवर्ड वापरत आहात. सुरक्षेसाठी कृपया{' '}
        <Link to={portal === 'gp' ? '/gp/profile#change-password' : '/profile#change-password'} className="font-semibold underline underline-offset-2 hover:no-underline">
          पासवर्ड बदला
        </Link>
        . <span className="text-amber-700 dark:text-amber-300/80">(You are using the default password — please change it.)</span>
      </p>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="-m-1 rounded-md p-1 hover:bg-amber-100 dark:hover:bg-amber-500/20">
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
