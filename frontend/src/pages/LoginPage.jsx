import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Info, Loader2, Lock, LogIn, Sprout, User, Users, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { hasSession, homeOf, portalOfPath } from '../api/tokenStore';
import { apiError } from '../api/client';
import logoSrc from '../assets/logo.png';
import emblemSrc from '../assets/emblem.png';
import villageSrc from '../assets/login-village.webp';
import cn from '../components/ui/cn';

const FEATURES = [
  { icon: Users, text: 'सशक्त ग्रामपंचायत' },
  { icon: Zap, text: 'डिजिटल महाराष्ट्र' },
  { icon: Sprout, text: 'समृद्ध गाव' },
];

/** Aaple Sarkar logo on a white chip so its colours stay true on the photo. The caller sets `display`. */
function LogoChip({ className }) {
  return (
    <span className={cn('rounded-xl bg-white/95 px-3 py-2 shadow-sm ring-1 ring-black/5', className)}>
      <img src={logoSrc} alt="आपले सरकार" width={167} height={100} className="h-11 w-auto sm:h-12" draggable="false" />
    </span>
  );
}

/** Thin saffron–white–green divider. */
function TriDivider({ className }) {
  return (
    <span className={cn('flex h-1 w-24 overflow-hidden rounded-full', className)} aria-hidden="true">
      <span className="flex-1 bg-eg-saffron" />
      <span className="flex-1 bg-white" />
      <span className="flex-1 bg-eg-secondary" />
    </span>
  );
}

const inputCls = (error) =>
  cn(
    'h-12 w-full rounded-xl border bg-white pr-4 pl-11 text-[15px] text-eg-text shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors placeholder:text-slate-400',
    'focus:ring-4 focus:outline-none',
    error ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15' : 'border-eg-border hover:border-slate-300 focus:border-eg-primary focus:ring-eg-primary/15'
  );

/** One login page for everyone; after signing in each account goes to its own panel. */
const TEXT = {
  badge: 'आपले सरकार — ई-ग्राम',
  title: 'लॉगिन',
  subtitle: 'प्रशासन, ग्रामसेवक, सरपंच, उपसरपंच, सदस्य व ऑपरेटरसाठी',
  tagline: 'ग्रामपंचायत सॉफ्टवेअर',
};

export default function LoginPage() {
  const { user, login } = useAuth();
  const text = TEXT;
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ login: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  // already signed in (to either panel): straight to that dashboard
  if (user) return <Navigate to={homeOf('admin')} replace />;
  // (not when a page just sent us here: that session could not be restored, so show the form)
  if (hasSession('gp') && !location.state?.from) return <Navigate to={homeOf('gp')} replace />;

  const set = (k) => (e) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    setErrors((er) => ({ ...er, [k]: undefined }));
    setFormError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!values.login.trim()) errs.login = 'यूजर नाव / ई-मेल / मोबाईल क्रमांक टाका';
    if (!values.password) errs.password = 'पासवर्ड टाका';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const r = await login(values.login.trim(), values.password);
      // back to the page that asked for the login, if it belongs to this account's panel
      const from = location.state?.from;
      navigate(from && portalOfPath(from) === r.portal ? from : r.home, { replace: true });
    } catch (err) {
      const ae = apiError(err);
      setFormError(
        ae.code === 'UNAUTHORIZED' || ae.code === 'INVALID_CREDENTIALS'
          ? 'चुकीचे यूजर नाव किंवा पासवर्ड. कृपया पुन्हा प्रयत्न करा.'
          : ae.code === 'RATE_LIMITED'
            ? 'खूप प्रयत्न झाले. थोड्या वेळाने पुन्हा प्रयत्न करा.'
            : ae.message || 'सर्व्हरशी संपर्क होऊ शकला नाही. पुन्हा प्रयत्न करा.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-eg-bg font-sans text-eg-text lg:h-dvh lg:flex-row lg:overflow-hidden">
      {/* ── Left: village photograph + branding (55%) ── */}
      <section className="relative isolate flex min-h-[200px] shrink-0 flex-col overflow-hidden sm:min-h-[320px] lg:h-full lg:w-[55%]" aria-label="ई-ग्राम">
        <img src={villageSrc} alt="" aria-hidden="true" className="absolute inset-0 -z-20 size-full object-cover object-[50%_45%]" />
        {/* dark green overlay for legible text; slightly heavier at the bottom */}
        <div className="absolute inset-0 -z-10 bg-eg-dark/60" aria-hidden="true" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-eg-dark/80 via-eg-dark/10 to-eg-dark/40" aria-hidden="true" />

        <div className="flex h-full flex-col px-6 py-6 sm:px-10 sm:py-8 xl:px-14 xl:py-10">
          {/* phones show the logo beside the emblem in the form instead */}
          <LogoChip className="hidden self-start sm:inline-flex" />

          <div className="flex flex-1 flex-col justify-center py-6 lg:py-0">
            <h1 className="text-5xl leading-none font-bold tracking-tight text-white sm:text-6xl xl:text-7xl">इ - ग्राम</h1>
            <p className="mt-4 text-xl font-medium text-white/90 sm:text-2xl xl:text-[28px]">{text.tagline}</p>
            <TriDivider className="mt-6" />

            <ul className="mt-8 hidden flex-wrap gap-3 sm:flex">
              {FEATURES.map((f) => (
                <li key={f.text} className="flex items-center gap-2.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-[15px] font-medium text-white backdrop-blur-sm">
                  <f.icon className="size-[18px] text-eg-saffron" strokeWidth={2} aria-hidden="true" />
                  {f.text}
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden items-center gap-3 lg:flex">
            <span className="h-px w-10 bg-eg-saffron" aria-hidden="true" />
            <p className="text-lg font-medium text-white/95 italic">माझा गाव... माझा अभिमान...</p>
          </div>
        </div>
      </section>

      {/* ── Right: login form (45%) ── */}
      <main className="flex flex-1 items-center justify-center px-5 py-7 sm:px-10 lg:h-full lg:w-[45%] lg:overflow-y-auto lg:py-8">
        <div className="w-full max-w-[420px]">
          <div className="flex items-center justify-center gap-5">
            <img src={emblemSrc} alt="महाराष्ट्र शासन" width={87} height={86} className="size-16 object-contain sm:size-[72px]" draggable="false" />
            <span className="h-12 w-px bg-eg-border" aria-hidden="true" />
            <img src={logoSrc} alt="आपले सरकार" width={167} height={100} className="h-14 w-auto sm:h-16" draggable="false" />
          </div>

          <div className="mt-6 text-center lg:mt-8">
            <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
              {text.badge}
            </span>
            <h2 className="mt-3 text-2xl font-semibold text-eg-text">{text.title}</h2>
            <p className="mt-1.5 text-sm text-slate-500">{text.subtitle}</p>
          </div>

          <div className="mt-7 rounded-2xl border border-eg-border bg-white p-6 shadow-[0_1px_3px_rgba(16,24,40,0.05),0_12px_32px_-12px_rgba(11,56,37,0.12)] sm:p-7">
            {formError && (
              <div role="alert" className="mb-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-700">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            )}

            <form className="flex flex-col gap-5" onSubmit={submit} noValidate>
              <div>
                <label htmlFor="login" className="mb-1.5 block text-sm font-semibold text-eg-text">
                  यूजर नाव
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    id="login"
                    name="username"
                    autoComplete="username"
                    autoFocus
                    placeholder="यूजर नाव टाका"
                    value={values.login}
                    onChange={set('login')}
                    aria-invalid={!!errors.login}
                    aria-describedby={errors.login ? 'login-error' : 'login-hint'}
                    className={inputCls(errors.login)}
                  />
                </div>
                {errors.login ? (
                  <p id="login-error" className="mt-1.5 text-[13px] text-rose-600">{errors.login}</p>
                ) : (
                  <p id="login-hint" className="mt-1.5 text-[13px] text-slate-500">ई-मेल, यूजर नाव किंवा मोबाईल क्रमांक वापरा</p>
                )}
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-eg-text">
                  पासवर्ड
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    id="password"
                    name="password"
                    type={show ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="पासवर्ड टाका"
                    value={values.password}
                    onChange={set('password')}
                    aria-invalid={!!errors.password}
                    aria-describedby={errors.password ? 'password-error' : undefined}
                    className={cn(inputCls(errors.password), 'pr-12')}
                  />
                  <button
                    type="button"
                    onClick={() => setShow((s) => !s)}
                    aria-label={show ? 'पासवर्ड लपवा' : 'पासवर्ड दाखवा'}
                    aria-pressed={show}
                    className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-eg-text focus-visible:ring-2 focus-visible:ring-eg-primary/40 focus-visible:outline-none"
                  >
                    {show ? <EyeOff className="size-[18px]" aria-hidden="true" /> : <Eye className="size-[18px]" aria-hidden="true" />}
                  </button>
                </div>
                {errors.password && <p id="password-error" className="mt-1.5 text-[13px] text-rose-600">{errors.password}</p>}
              </div>

              <button
                type="submit"
                disabled={busy}
                aria-busy={busy}
                className="mt-1 flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-eg-primary text-base font-semibold text-white shadow-[0_6px_16px_-6px_rgba(23,107,58,0.6)] transition-colors hover:bg-[#125a30] focus-visible:ring-4 focus-visible:ring-eg-primary/25 focus-visible:outline-none active:bg-eg-dark disabled:cursor-not-allowed disabled:opacity-70"
              >
                {busy ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : <LogIn className="size-5" aria-hidden="true" />}
                {busy ? 'लॉगिन होत आहे…' : 'लॉगिन'}
              </button>
            </form>
          </div>

          <p className="mt-5 flex items-center justify-center gap-2 text-center text-sm text-slate-500">
            <Info className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
            समस्या आल्यास आपल्या प्रशासकाशी संपर्क साधा
          </p>
          <p className="mt-4 hidden text-center text-xs text-slate-400 sm:block">© {new Date().getFullYear()} आपले सरकार · ई-ग्राम</p>
        </div>
      </main>
    </div>
  );
}
