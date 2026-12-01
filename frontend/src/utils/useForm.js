import { useCallback, useState } from 'react';
import { validate as runValidate, detailsToErrors } from './validation';
import { apiError } from '../api/client';
import { notifyError } from './notify';

/**
 * Small form-state hook shared by every page.
 * `schema` follows utils/validation.js `validate()`.
 */
export default function useForm(initial, schema = {}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const setField = useCallback((name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    setErrors((e) => (e[name] ? { ...e, [name]: undefined } : e));
  }, []);

  const reset = useCallback((next = initial) => {
    setValues(next);
    setErrors({});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const validate = useCallback(
    (extraSchema) => {
      const errs = runValidate(values, { ...schema, ...(extraSchema || {}) });
      setErrors(errs);
      return Object.keys(errs).length === 0;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [values]
  );

  /** Runs `fn` with saving state; maps API 422 details to field errors. Returns true on success. */
  const submit = useCallback(async (fn) => {
    setSaving(true);
    try {
      await fn();
      return true;
    } catch (err) {
      const e = apiError(err);
      if (e.code === 'VALIDATION_ERROR' || e.code === 'CONFLICT') {
        const mapped = detailsToErrors(e.details);
        if (Object.keys(mapped).length) setErrors((prev) => ({ ...prev, ...mapped }));
        else notifyError('त्रुटी', e.message);
      } else {
        notifyError('त्रुटी', e.message);
      }
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  return { values, setValues, errors, setErrors, setField, reset, validate, submit, saving };
}
