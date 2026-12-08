import { Suspense } from 'react';
import { AppShell } from '../../../components/app-shell';
import { QuoteScreen } from '../../../components/pricing-screens';
export default function SavedQuotesPage() { return <Suspense fallback={<AppShell title="Báo giá đã lưu"><div className="page-body">Đang tải báo giá…</div></AppShell>}><QuoteScreen initialTab="saved" /></Suspense>; }
