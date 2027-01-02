import { Link, Navigate, useParams } from 'react-router-dom';
import { Construction } from 'lucide-react';
import { soonTitle } from '../../config/egramMenu';
import { PROGRESS_REPORTS } from '../../config/progressReports';
import { EmptyState } from '../../components/ui';

/** Placeholder for e-Gram screens that are listed in the menu but not built yet. */
export default function ComingSoonPage() {
  const { slug } = useParams();
  const link = soonTitle(slug);
  // these are built now; old links and bookmarks go to the real page
  if (PROGRESS_REPORTS[slug]) return <Navigate to={`/gp/progress/${slug}`} replace />;
  return (
    <EmptyState
      icon={Construction}
      title={link ? link.label : 'हे पान लवकरच'}
      description={`${link?.section ? `${link.section} · ` : ''}हे पान नवीन प्रणालीमध्ये अजून तयार होत आहे. नमुना क्रमांक ८ ची कामे आता उपलब्ध आहेत.`}
      action={
        <Link to="/gp/n8/properties" className="inline-flex h-10 items-center rounded-lg bg-ad-primary px-4 text-sm font-semibold text-white hover:bg-blue-700">
          नमुना क्रमांक ८ उघडा
        </Link>
      }
    />
  );
}
