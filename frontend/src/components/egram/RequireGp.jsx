import { Landmark, Loader2 } from 'lucide-react';
import { useGp } from '../../context/GpContext';
import { EmptyState } from '../ui';

/** Renders children only once a gram panchayat is selected; otherwise explains what to do. */
export default function RequireGp({ children }) {
  const { gp, gpId, loading, error, assigned } = useGp();
  if (gp) return children;
  if (loading || (gpId && !gp && !error)) {
    return (
      <div className="flex h-48 items-center justify-center text-slate-400" role="status" aria-label="लोड होत आहे">
        <Loader2 className="size-6 animate-spin" aria-hidden="true" />
      </div>
    );
  }
  return (
    <EmptyState
      icon={Landmark}
      title={assigned.length ? 'ग्रामपंचायत उघडता आली नाही' : 'ग्रामपंचायत नेमलेली नाही'}
      description={assigned.length ? 'थोड्या वेळाने पुन्हा प्रयत्न करा.' : 'तुमच्या खात्याला अजून कोणतीही ग्रामपंचायत नेमलेली नाही. प्रशासकाशी संपर्क साधा.'}
    />
  );
}
