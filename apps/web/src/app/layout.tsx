import type { Metadata, Viewport } from 'next';
import { PwaRegistrar } from '@customer/components/PwaManager';
import './globals.css';

export const viewport: Viewport = {
  themeColor: '#D4AF37',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'INDIABIZZ — Official Online Store',
  description: 'Premium multi-category B2C e-commerce ecosystem by INDIABIZZ.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'INDIABIZZ',
  },
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/brand/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/brand/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: '/brand/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ibz-bg font-sans text-ibz-text antialiased selection:bg-ibz-gold selection:text-black">
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
