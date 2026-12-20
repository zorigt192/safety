import type { Metadata, Viewport } from 'next';
import './globals.css';

const siteUrl =
  process.env.APP_URL && /^https?:\/\//.test(process.env.APP_URL)
    ? process.env.APP_URL
    : 'http://localhost:3000';

export const viewport: Viewport = {
  themeColor: '#080F20',
};

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'ARAAP UB — Агаарын чанар ба цаг агаарын самбар',
  description: 'Улаанбаатар хотын агаарын чанар ба цаг агаарын ухаалаг хяналтын самбар.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Агаар',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
  openGraph: {
    title: 'ARAAP UB — Агаарын чанар ба цаг агаарын самбар',
    description: 'Улаанбаатар хотын агаарын чанар ба цаг агаарын ухаалаг хяналтын самбар.',
    type: 'website',
    images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'ARAAP UB' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ARAAP UB — Агаарын чанар ба цаг агаарын самбар',
    description: 'Улаанбаатар хотын агаарын чанар ба цаг агаарын ухаалаг хяналтын самбар.',
    images: ['/icon-512.png'],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="mn" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Manrope:wght@300;500;600;700&display=swap"
        />
      </head>
      <body
        className="bg-light-background dark:bg-dark-background text-light-on-surface dark:text-dark-on-surface font-body antialiased selection:bg-primary selection:text-on-primary"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
