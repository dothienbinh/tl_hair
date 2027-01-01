import type { Metadata } from 'next';
import { AuthGate } from '../components/auth-gate';
import { ToastProvider } from '../components/toast-provider';
import './globals.css';
import './tokens.css';
import './components.css';
import './design-extra.css';
import './phase-two.css';
import './pricing.css';
import './sales-tracking.css';
import './mobile.css';

export const metadata: Metadata = {
  title: 'TL Hair',
  description: 'Khách hàng và báo cáo của TL Hair.',
  icons: { icon: '/logo-icon.svg' },
};

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body><ToastProvider><AuthGate>{children}</AuthGate></ToastProvider></body>
    </html>
  );
}
