import { Suspense } from 'react';
import { AppShell } from '../../../components/app-shell';
import { QuoteDetailScreen } from '../../../components/pricing-screens';
export default function QuoteDetailPage() { return <Suspense fallback={<AppShell title="Chi tiết báo giá"><div className="page-body">Đang tải…</div></AppShell>}><QuoteDetailScreen /></Suspense>; }
