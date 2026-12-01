import { toMarathiDigits } from '../../utils/marathi';

/** Chart colours — mirror the `ad-*` tokens in index.css. */
export const C = {
  blue: '#2563EB',
  blueSoft: '#BFD3FB',
  green: '#16A36A',
  purple: '#7952E8',
  amber: '#F59E0B',
  red: '#DC4545',
  track: '#EEF2F7',
  grid: '#EEF1F6',
  axis: '#64748B',
  label: '#334155',
};

export const MONTHS_MR = ['जाने', 'फेब्रु', 'मार्च', 'एप्रि', 'मे', 'जून', 'जुलै', 'ऑग', 'सप्टें', 'ऑक्टो', 'नोव्हें', 'डिसें'];
export const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DAYS_MR = ['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
export const DAYS_MR_FULL = ['रविवार', 'सोमवार', 'मंगळवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];

/** Number in Marathi digits with Indian grouping. */
export const n = (v) => toMarathiDigits(Number(v ?? 0).toLocaleString('en-IN'));
export const mr = (v) => toMarathiDigits(v);
export const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
/** % change; null when there is nothing earlier to compare with (never a fabricated ∞%). */
export const change = (now, prev) => (prev > 0 ? Math.round(((now - prev) / prev) * 100) : null);

export const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'सुप्रभात' : h < 17 ? 'नमस्कार' : 'शुभ संध्याकाळ';
};

export const todayMr = () => new Date().toLocaleDateString('mr-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

const rtf = new Intl.RelativeTimeFormat('mr', { numeric: 'auto' });
/** "५ मिनिटांपूर्वी", "काल" … */
export function relTime(iso) {
  let v = (new Date(iso).getTime() - Date.now()) / 1000;
  const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.35, 'week'], [12, 'month'], [Infinity, 'year']];
  for (const [size, unit] of steps) {
    if (Math.abs(v) < size) return rtf.format(Math.round(v), unit);
    v /= size;
  }
  return '';
}

export const timeMr = (d) => toMarathiDigits(d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
