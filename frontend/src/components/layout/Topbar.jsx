import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogIn, LogOut, Mail, Menu, Search, User } from 'lucide-react';
import useMenu from '../../config/useMenu';
import GpPicker from './GpPicker';
import { useAuth } from '../../context/AuthContext';
import { notifyError } from '../../utils/notify';
import cn from '../ui/cn';

const initials = (name = '') =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase() || 'U';

/** Search across menu pages; arrow keys + Enter to navigate. */
function GlobalSearch() {
  const { links } = useMenu();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const ref = useRef(null);
  const inputRef = useRef(null);

  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const seen = new Set();
    return links
      .filter((l) => [l.label, l.en, l.group, l.section].filter(Boolean).some((s) => s.toLowerCase().includes(t)))
      .filter((l) => !seen.has(l.to) && seen.add(l.to))
      .slice(0, 8);
  }, [q, links]);

  useEffect(() => {
    const onDoc = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const go = (l) => {
    navigate(l.to);
    setQ('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div ref={ref} className="relative hidden w-full max-w-sm lg:block">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="global-search-list"
        aria-label="पृष्ठ शोधा (Search pages)"
        placeholder="शोधा… (Search pages)"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setIdx(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setIdx((i) => Math.min(i + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setIdx((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter' && results[idx]) {
            go(results[idx]);
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
        className="h-9 w-full rounded-lg border border-ad-border bg-ad-bg pr-14 pl-9 text-sm text-ad-text placeholder:text-slate-400 transition-colors focus:border-ad-primary focus:bg-white focus:ring-4 focus:ring-ad-primary/10 focus:outline-none"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 rounded border border-slate-200 bg-white px-1.5 text-[10px] font-medium text-slate-400 dark:border-slate-700 dark:bg-slate-900">
        Ctrl K
      </kbd>
      {open && q.trim() && (
        <ul id="global-search-list" role="listbox" className="absolute top-full right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-pop dark:border-slate-700 dark:bg-slate-900">
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-slate-500">काही सापडले नाही</li>
          ) : (
            results.map((l, i) => {
              const Icon = l.icon;
              return (
                <li key={l.to} role="option" aria-selected={i === idx}>
                  <button
                    type="button"
                    onMouseEnter={() => setIdx(i)}
                    onClick={() => go(l)}
                    className={cn('flex w-full items-center gap-3 px-3 py-2 text-left text-sm', i === idx ? 'bg-slate-100 dark:bg-slate-800' : '')}
                  >
                    {Icon && <Icon className="size-4 text-slate-400" aria-hidden="true" />}
                    <span className="flex-1 truncate text-slate-800 dark:text-slate-200">{l.label}</span>
                    <span className="truncate text-xs text-slate-400">{l.group || l.section}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

function UserMenu() {
  const { user, logout, loginPath, portal } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const name = user?.fullName || user?.username || '';

  useEffect(() => {
    const onDoc = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const doLogout = async () => {
    setOpen(false);
    await logout();
    navigate(loginPath, { replace: true });
  };

  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-700 hover:bg-slate-100 focus:bg-slate-100 focus:outline-none dark:text-slate-200 dark:hover:bg-slate-800 dark:focus:bg-slate-800';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="वापरकर्ता मेनू (User menu)"
        className="flex items-center gap-2 rounded-lg p-1 pr-1.5 hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:outline-none"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-ad-sidebar text-xs font-semibold text-white">{initials(name)}</span>
        <span className="hidden max-w-[140px] truncate text-sm font-medium text-ad-text xl:block">{name}</span>
        <ChevronDown className="hidden size-4 text-slate-400 xl:block" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-56 animate-scale-in rounded-xl border border-slate-200 bg-white p-1.5 shadow-pop dark:border-slate-700 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <p className="truncate text-sm font-medium text-slate-900 dark:text-white">{name}</p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
          </div>
          <div className="pt-1">
            <Link role="menuitem" to={portal === 'gp' ? '/gp/profile' : '/profile'} onClick={() => setOpen(false)} className={item}>
              <User className="size-4 text-slate-400" aria-hidden="true" /> Profile
            </Link>
            <button role="menuitem" type="button" onClick={doLogout} className={cn(item, 'text-rose-600 dark:text-rose-400')}>
              <LogOut className="size-4" aria-hidden="true" /> Logout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const EPR_LOGIN_URL = import.meta.env.VITE_EPR_LOGIN_URL;
const iconBtn =
  'relative size-9 items-center justify-center rounded-lg text-ad-muted transition-colors hover:bg-slate-100 hover:text-ad-text focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:outline-none';
const eprCls =
  'inline-flex h-9 items-center gap-1.5 rounded-lg bg-ad-primary px-2.5 text-sm sm:px-3.5 font-semibold whitespace-nowrap text-white shadow-sm transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-ad-primary/40 focus-visible:ring-offset-2 focus-visible:outline-none sm:inline-flex';

/** Compact white top bar: menu toggle, role title, page search, messages, notifications, EPR login, user menu. */
export default function Topbar({ onOpenMobile, onToggleRail }) {
  const { user } = useAuth();
  const { portal } = useAuth();
  const roleTitle = user?.role?.nameMr || user?.role?.name || '';
  const inGp = portal === 'gp';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-ad-border bg-white/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-white/85 sm:gap-3 sm:px-6 lg:px-8">
      <button type="button" onClick={onOpenMobile} aria-label="मेनू उघडा (Open menu)" className={cn(iconBtn, '-ml-1.5 inline-flex lg:hidden')}>
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <button type="button" onClick={onToggleRail} aria-label="साइडबार लहान/मोठा करा (Toggle sidebar)" title="साइडबार लहान/मोठा करा" className={cn(iconBtn, '-ml-1.5 hidden lg:inline-flex')}>
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <div className="flex min-w-0 items-center gap-2">
        <p className="text-[17px] font-semibold whitespace-nowrap text-ad-text">{roleTitle}</p>
        {inGp ? (
          <GpPicker className="hidden max-w-[460px] md:flex" />
        ) : (
          <span className="hidden rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-ad-muted xl:inline">Admin Console</span>
        )}
      </div>

      <div className="flex flex-1 justify-end px-1 lg:justify-center">
        <GlobalSearch />
      </div>

      <div className="flex items-center gap-0.5 sm:gap-1">
        <button type="button" aria-label="संदेश (Messages)" title="संदेश (Messages)" className={cn(iconBtn, 'inline-flex')}>
          <Mail className="size-[19px]" aria-hidden="true" />
        </button>
        <button type="button" aria-label="सूचना — नवीन सूचना आहेत (Notifications, unread)" title="सूचना (Notifications)" className={cn(iconBtn, 'inline-flex')}>
          <Bell className="size-[19px]" aria-hidden="true" />
          <span className="absolute top-2 right-2 size-2 rounded-full bg-rose-500 ring-2 ring-white" aria-hidden="true" />
        </button>
        <span className="mx-1.5 hidden h-6 w-px bg-ad-border sm:block" aria-hidden="true" />
        {EPR_LOGIN_URL ? (
          <a href={EPR_LOGIN_URL} target="_blank" rel="noopener noreferrer" className={eprCls} title="EPR login">
            <LogIn className="size-4" aria-hidden="true" /> <span className="sr-only sm:not-sr-only">EPR login</span>
          </a>
        ) : (
          <button type="button" className={eprCls} title="EPR login" onClick={() => notifyError('EPR login', 'EPR login URL सेट केलेला नाही (set VITE_EPR_LOGIN_URL in frontend/.env)')}>
            <LogIn className="size-4" aria-hidden="true" /> <span className="sr-only sm:not-sr-only">EPR login</span>
          </button>
        )}
        <span className="ml-1">
          <UserMenu />
        </span>
      </div>
    </header>
  );
}
