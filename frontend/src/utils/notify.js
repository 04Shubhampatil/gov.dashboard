import { toast } from 'sonner';
import { apiError } from '../api/client';

export const notifySuccess = (message = 'माहिती यशस्वीरित्या साठवली') => toast.success(message);
export const notifyError = (message, description) => toast.error(message || 'त्रुटी', { description });

/** Toasts an axios error (validation errors are shown inline instead) and returns the normalised error. */
export function showApiError(err, fallback = 'काहीतरी चूक झाली') {
  const e = apiError(err);
  if (e.code !== 'VALIDATION_ERROR') notifyError(fallback, e.message);
  return e;
}
