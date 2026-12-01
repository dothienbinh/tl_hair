import type { Metadata } from 'next';
import { Be_Vietnam_Pro } from 'next/font/google';
import { AuthGate } from '../components/auth-gate';
import './globals.css';
import './tokens.css';
import './components.css';
import './design-extra.css';

const sans = Be_Vietnam_Pro({
  subsets: ['vietnamese', 'latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-sans',
});

export const metadata: Metadata = {
  title: 'TL Hair',
  description: 'Khách hàng, nhắc lại và báo cáo của TL Hair.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={sans.variable}>
      <body className={sans.className}><AuthGate>{children}</AuthGate></body>
    </html>
  );
}
