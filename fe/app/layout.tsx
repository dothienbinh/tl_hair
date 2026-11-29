import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'TL Hair | Sales Command Center',
  description: 'Bảng điều hành lead, outreach và nội dung của TL Hair.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
