import type { Metadata, Viewport } from 'next';
import './globals.css';
import './re-pair.css';

export const metadata: Metadata = { title: 'Re-Pair · Bulan, Sorsogon' };
export const viewport: Viewport = { themeColor: '#f6f8fa' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
