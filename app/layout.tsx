import type { Metadata, Viewport } from 'next';
import { Manrope, IBM_Plex_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const manrope = Manrope({
  subsets: ['latin', 'cyrillic'],
  weight: ['300', '500', '600', '700'],
  variable: '--font-manrope',
  display: 'swap',
});

const ibmPlex = IBM_Plex_Sans({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '600'],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: '#080F20',
};

export const metadata: Metadata = {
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
    <html
      lang="mn"
      className={`dark ${manrope.variable} ${ibmPlex.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body
        className="bg-light-background dark:bg-dark-background text-light-on-surface dark:text-dark-on-surface font-body antialiased selection:bg-primary selection:text-on-primary"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
