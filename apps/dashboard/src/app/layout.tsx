import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PREPROMO AI Dashboard',
  description: 'Content review and pipeline management',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
