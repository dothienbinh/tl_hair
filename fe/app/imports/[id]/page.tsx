'use client';

import { useParams } from 'next/navigation';
import { ImportDetail } from '../../../components/import-detail';

export default function ImportDetailPage() {
  const params = useParams<{ id: string }>();
  return <ImportDetail id={params.id} />;
}
