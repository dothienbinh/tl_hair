import { Suspense } from 'react';
import { AppShell } from '../../components/app-shell';
import { QuoteScreen } from '../../components/pricing-screens';
export default function QuotePage() { return <Suspense fallback={<AppShell title="Báo giá đơn hàng"><div className="page-body">Đang tải báo giá…</div></AppShell>}><QuoteScreen initialTab="calculate" /></Suspense>; }
