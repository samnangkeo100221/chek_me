import type { Metadata, Viewport } from 'next';
import { Kantumruy_Pro, JetBrains_Mono } from 'next/font/google';
import PWARegister from '@/components/PWARegister';
import OfflineIndicator from '@/components/OfflineIndicator';
import './globals.css';

const kantumruyPro = Kantumruy_Pro({
  subsets: ['khmer', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-kantumruy',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#090b10',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  title: 'អាហារដ្ឋាន ចឹកមី - Food POS',
  description: 'ប្រព័ន្ធគ្រប់គ្រងការលក់តាមតុ មុខម្ហូប និងរបាយការណ៍ចំណេញ-ខាត អាហារដ្ឋាន ចឹកមី',
  manifest: '/manifest.webmanifest',
  applicationName: 'ចឹកមី POS',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'ចឹកមី POS',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: '48x48' },
      { url: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { url: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'អាហារដ្ឋាន ចឹកមី - Food POS',
    description: 'ប្រព័ន្ធគ្រប់គ្រងការលក់តាមតុ មុខម្ហូប និងរបាយការណ៍ចំណេញ-ខាត អាហារដ្ឋាន ចឹកមី',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'អាហារដ្ឋាន ចឹកមី - Food POS',
    description: 'ប្រព័ន្ធគ្រប់គ្រងការលក់តាមតុ មុខម្ហូប និងរបាយការណ៍ចំណេញ-ខាត អាហារដ្ឋាន ចឹកមី',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="km"
      className={`dark theme-midnight ${kantumruyPro.variable} ${jetbrainsMono.variable}`}
      data-theme="dark"
      suppressHydrationWarning
    >
      <body className="font-sans antialiased min-h-screen" suppressHydrationWarning>
        <PWARegister />
        {children}
        <OfflineIndicator />
      </body>
    </html>
  );
}
