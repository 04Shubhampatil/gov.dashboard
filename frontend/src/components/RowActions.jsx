import { Link } from 'react-router-dom';
import { Check, Eye, Pencil, Power, Trash2, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button, IconButton } from './ui';

/** Row action icon buttons (view / edit / toggle status / delete), each gated by `can(module, action)`. A row waiting for approval (`row.pending`) gets a full "सक्रिय करा" button. */
export default function RowActions({ module, row, onView, onEdit, onToggle, onDelete, usersLink, extra }) {
  const { can } = useAuth();
  return (
    <div className="flex items-center justify-end gap-0.5">
      {row.pending && onToggle && can(module, 'toggle') && (
        <Button size="sm" variant="success" icon={Check} className="mr-1 whitespace-nowrap" onClick={() => onToggle(row)}>
          सक्रिय करा
        </Button>
      )}
      {onView && can(module, 'view') && <IconButton icon={Eye} label="पहा (View)" tone="brand" onClick={() => onView(row)} />}
      {onEdit && can(module, 'edit') && <IconButton icon={Pencil} label="बदल (Edit)" tone="brand" onClick={() => onEdit(row)} />}
      {usersLink && (
        <span className="group/tt relative inline-flex">
          <Link to={usersLink} aria-label="वापरकर्ते (Users)" className="inline-flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-brand-50 hover:text-brand-700 dark:text-slate-400 dark:hover:bg-brand-500/10 dark:hover:text-brand-300">
            <Users className="size-4" aria-hidden="true" />
          </Link>
          <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-30 mb-1.5 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 shadow-pop transition-opacity group-hover/tt:opacity-100 group-focus-within/tt:opacity-100">
            वापरकर्ते (Users)
          </span>
        </span>
      )}
      {!row.pending && onToggle && can(module, 'toggle') && (
        <IconButton
          icon={Power}
          label={row.isActive ? 'निष्क्रिय करा (Deactivate)' : 'सक्रिय करा (Activate)'}
          tone={row.isActive ? 'danger' : 'success'}
          onClick={() => onToggle(row)}
        />
      )}
      {extra}
      {onDelete && can(module, 'delete') && <IconButton icon={Trash2} label="हटवा (Delete)" tone="danger" onClick={() => onDelete(row)} />}
    </div>
  );
}
