import type { Metadata } from 'next';
import { AuthGate } from '../components/auth-gate';
import './globals.css';
import './tokens.css';
import './components.css';
import './design-extra.css';
import './phase-two.css';

export const metadata: Metadata = {
  title: 'TL Hair',
  description: 'Khách hàng, nhắc lại và báo cáo của TL Hair.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body><AuthGate>{children}</AuthGate></body>
    </html>
  );
}
