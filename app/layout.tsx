import type { Metadata, Viewport } from 'next';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: '术 (Shu) · 奇门与紫微中央控制总台',
  description: '玄学双璧：紫微斗数与阴盘奇门遁甲中央案例归档与控制大盘',
  icons: {
    icon: '/icon.svg',
    shortcut: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body style={{ margin: 0, padding: 0, background: '#f8f7f4', color: '#1a1918' }}>
        {children}
      </body>
    </html>
  );
}
