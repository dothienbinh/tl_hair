import { Suspense } from 'react';
import { AppShell } from '../../components/app-shell';
import { PricingSettingsScreen } from '../../components/pricing-screens';
export default function PricingSettingsPage() { return <Suspense fallback={<AppShell title="Cài đặt giá"><div className="page-body">Đang tải cài đặt…</div></AppShell>}><PricingSettingsScreen /></Suspense>; }
