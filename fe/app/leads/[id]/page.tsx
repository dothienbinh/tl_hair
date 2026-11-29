'use client';

import { useParams } from 'next/navigation';
import { LeadDetail } from '../../../components/lead-detail';

export default function LeadDetailPage() {
  const params = useParams<{ id: string }>();
  return <LeadDetail id={params.id} />;
}
