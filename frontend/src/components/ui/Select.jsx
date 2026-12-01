import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import ReactSelect from 'react-select';
import { ChevronDown, Loader2, Search } from 'lucide-react';
import cn from './cn';

const NO_OPTIONS = () => 'काही सापडले नाही';
const LOADING = () => 'लोड होत आहे…';
const LIST_MAX = 256; // option list height cap (px)
const SEARCH_H = 64; // search box area above the list (px)
const PANEL_EST = LIST_MAX + SEARCH_H; // used to decide whether to open upwards

/** `निवडा…` → `--निवडा--`, the label of the empty first option (as in the old portal). */
const emptyLabelOf = (placeholder) => `--${String(placeholder).replace(/[…\s.]+$/, '')}--`;

/** Fixed position under (or above) the trigger, kept in sync on scroll/resize. */
function usePanelPosition(open, anchorRef) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return undefined;
    }
    const update = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = Math.max(r.width, 220);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const below = window.innerHeight - r.bottom;
      const up = below < PANEL_EST && r.top > below;
      // shrink the list so the search box never goes off-screen
      const room = (up ? r.top : below) - 12;
      const listMax = Math.max(120, Math.min(LIST_MAX, room - SEARCH_H));
      setPos(up ? { left, width, listMax, bottom: window.innerHeight - r.top + 4 } : { left, width, listMax, top: r.bottom + 4 });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [open, anchorRef]);
  return pos;
}

/**
 * Single choice, styled like the old portal's dropdowns: a button showing the current choice;
 * opening it shows a search box on top and the list below, with `--निवडा--` first (clears the value).
 */
function SingleSelect({ id, value, onChange, options, placeholder, error, isDisabled, isLoading, isClearable, onInputChange, className, ariaLabel }) {
  const autoId = useId();
  const triggerId = id || autoId;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const pos = usePanelPosition(open, btnRef);

  const emptyLabel = emptyLabelOf(placeholder);
  const selected = options.find((o) => String(o.value) === String(value)) || null;
  const listOptions = isClearable ? [{ value: '', label: emptyLabel, isEmpty: true }, ...options] : options;

  const close = (refocus) => {
    setOpen(false);
    if (query) {
      setQuery('');
      onInputChange?.('', { action: 'menu-close' });
    }
    if (refocus) btnRef.current?.focus();
  };

  // click outside closes
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (btnRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return;
      close(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  });

  useEffect(() => {
    if (isDisabled && open) close(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDisabled]);

  const typeToOpen = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
    } else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // start typing on the closed dropdown → open with that text in the search box
      e.preventDefault();
      setQuery(e.key);
      onInputChange?.(e.key, { action: 'input-change' });
      setOpen(true);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        id={triggerId}
        type="button"
        disabled={isDisabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-invalid={error ? 'true' : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        onKeyDown={typeToOpen}
        className={cn(
          'flex h-10 w-full items-center gap-2 rounded-lg border bg-white px-3 text-left text-sm shadow-sm transition-colors focus-visible:outline-none dark:bg-slate-900',
          isDisabled && 'cursor-not-allowed bg-slate-50 opacity-70 dark:bg-slate-800/60',
          error
            ? 'border-rose-400 dark:border-rose-500/70'
            : open
              ? 'border-blue-500 ring-4 ring-blue-500/15'
              : 'border-slate-300 hover:border-slate-400 focus-visible:border-blue-500 focus-visible:ring-4 focus-visible:ring-blue-500/15 dark:border-slate-700',
          className
        )}
      >
        <span className={cn('min-w-0 flex-1 truncate', selected ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500')}>{selected ? selected.label : emptyLabel}</span>
        {isLoading ? (
          <Loader2 className="size-4 shrink-0 animate-spin text-slate-400" aria-hidden="true" />
        ) : (
          <ChevronDown className={cn('size-4 shrink-0 text-slate-500 transition-transform duration-150', open && 'rotate-180')} aria-hidden="true" />
        )}
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            className="fixed z-[80] overflow-hidden rounded-md border border-slate-300 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900"
            style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }}
          >
            <div className="relative">
              <Search className="pointer-events-none absolute top-[19px] left-[18px] z-10 size-4 text-slate-400" aria-hidden="true" />
              <ReactSelect
                autoFocus
                menuIsOpen
                unstyled
                inputId={`${triggerId}-search`}
                aria-label={`${ariaLabel || 'पर्याय'} शोधा`}
                options={listOptions}
                value={selected}
                inputValue={query}
                // when the caller searches on the server, show its results as they are
                filterOption={onInputChange ? null : undefined}
                onInputChange={(text, meta) => {
                  if (meta.action !== 'input-change') return;
                  setQuery(text);
                  onInputChange?.(text, meta);
                }}
                onChange={(opt) => {
                  onChange(opt ? opt.value : '');
                  close(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation(); // keep an enclosing modal open
                    close(true);
                  } else if (e.key === 'Tab') {
                    e.preventDefault();
                    close(true);
                  }
                }}
                isLoading={isLoading}
                maxMenuHeight={pos.listMax}
                controlShouldRenderValue={false}
                hideSelectedOptions={false}
                backspaceRemovesValue={false}
                isClearable={false}
                tabSelectsValue={false}
                placeholder=""
                noOptionsMessage={NO_OPTIONS}
                loadingMessage={LOADING}
                components={{ DropdownIndicator: null, IndicatorSeparator: null }}
                styles={{ menu: (b) => ({ ...b, position: 'static', marginTop: 0 }) }}
                classNames={{
                  container: () => 'p-2',
                  control: ({ isFocused }) =>
                    cn('min-h-9 rounded border bg-white pr-2 pl-8 text-sm dark:bg-slate-900', isFocused ? 'border-blue-500 ring-2 ring-blue-500/20' : 'border-slate-300 dark:border-slate-700'),
                  input: () => 'text-slate-900 dark:text-slate-100',
                  indicatorsContainer: () => 'text-slate-400',
                  menu: () => '-mx-2 -mb-2 mt-2 border-t border-slate-200 dark:border-slate-700',
                  menuList: () => 'py-1 scrollbar-thin',
                  option: ({ isFocused, isSelected, data }) =>
                    cn(
                      'cursor-pointer px-3 py-2 text-[14.5px] leading-snug',
                      isFocused
                        ? 'bg-blue-600 text-white'
                        : isSelected
                          ? 'bg-slate-100 font-medium text-slate-900 dark:bg-slate-800 dark:text-white'
                          : data.isEmpty
                            ? 'text-slate-500'
                            : 'text-slate-800 dark:text-slate-200'
                    ),
                  noOptionsMessage: () => 'px-3 py-2 text-sm text-slate-500',
                  loadingMessage: () => 'px-3 py-2 text-sm text-slate-500',
                }}
              />
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

/** Multiple choice (tags in the field), react-select themed with Tailwind. */
function MultiSelect({ id, value, onChange, options, placeholder, error, isDisabled, isLoading, isClearable, onInputChange, className, ariaLabel }) {
  const selected = options.filter((o) => (value || []).map(String).includes(String(o.value)));
  return (
    <ReactSelect
      inputId={id}
      aria-label={ariaLabel}
      aria-invalid={error ? 'true' : undefined}
      className={className}
      unstyled
      options={options}
      value={selected}
      isMulti
      isClearable={isClearable}
      isDisabled={isDisabled}
      isLoading={isLoading}
      placeholder={placeholder}
      noOptionsMessage={NO_OPTIONS}
      loadingMessage={LOADING}
      onInputChange={onInputChange}
      menuPlacement="auto"
      menuPortalTarget={typeof document !== 'undefined' ? document.body : undefined}
      styles={{ menuPortal: (b) => ({ ...b, zIndex: 80 }) }}
      onChange={(opt) => onChange((opt || []).map((o) => o.value))}
      classNames={{
        control: ({ isFocused, isDisabled: dis }) =>
          cn(
            'min-h-10 rounded-lg border bg-white px-3 text-sm shadow-sm transition-colors dark:bg-slate-900',
            dis && 'cursor-not-allowed bg-slate-50 opacity-70 dark:bg-slate-800/60',
            error
              ? 'border-rose-400 dark:border-rose-500/70'
              : isFocused
                ? 'border-blue-500 ring-4 ring-blue-500/15'
                : 'border-slate-300 hover:border-slate-400 dark:border-slate-700'
          ),
        valueContainer: () => 'gap-1 py-1',
        placeholder: () => 'text-slate-500',
        input: () => 'text-slate-900 dark:text-slate-100',
        multiValue: () => 'items-center gap-1 rounded-md bg-blue-50 py-0.5 pr-1 pl-2 text-blue-800 dark:bg-blue-500/15 dark:text-blue-200',
        multiValueLabel: () => 'text-xs font-medium',
        multiValueRemove: () => 'rounded hover:bg-blue-100 hover:text-blue-900 dark:hover:bg-blue-500/30',
        indicatorsContainer: () => 'gap-1 text-slate-400',
        clearIndicator: () => 'rounded p-1 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800',
        dropdownIndicator: () => 'p-1 hover:text-slate-700',
        indicatorSeparator: () => 'my-2 w-px bg-slate-200 dark:bg-slate-700',
        menu: () => 'mt-1 overflow-hidden rounded-md border border-slate-300 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900',
        menuList: () => 'max-h-64 py-1 scrollbar-thin',
        option: ({ isFocused, isSelected }) =>
          cn(
            'cursor-pointer px-3 py-2 text-[14.5px]',
            isFocused ? 'bg-blue-600 text-white' : isSelected ? 'bg-slate-100 font-medium text-slate-900' : 'text-slate-800 dark:text-slate-200'
          ),
        noOptionsMessage: () => 'px-3 py-2 text-sm text-slate-500',
        loadingMessage: () => 'px-3 py-2 text-sm text-slate-500',
      }}
    />
  );
}

/**
 * Dropdown used across the admin (district, taluka, grampanchayat, …).
 * Value is the raw id (or array of ids when `isMulti`). `options` = [{ value, label }].
 * `onChange(value)` receives the id(s), '' when cleared.
 */
export default function Select({ isMulti = false, options = [], placeholder = 'निवडा…', isClearable = true, 'aria-label': ariaLabel, ...rest }) {
  const props = { ...rest, options, placeholder, isClearable, ariaLabel };
  return isMulti ? <MultiSelect {...props} /> : <SingleSelect {...props} />;
}
