import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Overlay';
import Button from './Button';

const ConfirmContext = createContext(null);

/**
 * Promise-based confirm dialog.
 * const confirm = useConfirm(); if (await confirm({ title, description, confirmLabel, tone })) …
 */
export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback(
    (opts = {}) =>
      new Promise((resolve) => {
        resolver.current = resolve;
        setState({ title: 'खात्री करा', confirmLabel: 'होय', cancelLabel: 'रद्द करा', tone: 'danger', ...opts });
      }),
    []
  );

  const close = (result) => {
    resolver.current?.(result);
    resolver.current = null;
    setState(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(state)}
        onClose={() => close(false)}
        title={state?.title}
        description={state?.description}
        width="max-w-md"
        icon={
          <span className={`flex size-10 shrink-0 items-center justify-center rounded-full ${state?.tone === 'danger' ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400' : 'bg-amber-100 text-amber-600 dark:bg-amber-500/15'}`}>
            <AlertTriangle className="size-5" aria-hidden="true" />
          </span>
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => close(false)}>
              {state?.cancelLabel}
            </Button>
            <Button variant={state?.tone === 'danger' ? 'danger' : 'primary'} onClick={() => close(true)} data-autofocus>
              {state?.confirmLabel}
            </Button>
          </>
        }
      />
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return ctx;
}
