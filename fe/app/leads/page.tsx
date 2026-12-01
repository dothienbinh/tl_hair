import { Suspense } from 'react';
import { LeadsBoard } from '../../components/leads-board';

export default function LeadsPage() {
  return <Suspense fallback={<p className="crm-page">Đang tải…</p>}><LeadsBoard /></Suspense>;
}
