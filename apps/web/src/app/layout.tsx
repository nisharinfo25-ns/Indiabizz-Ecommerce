import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'INDIABIZZ — Official Online Store | Code & Construct',
  description: 'Premium multi-category B2C shopping ecosystem by INDIABIZZ, developed by Code & Construct.',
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
        {children}
      </body>
    </html>
  );
}
