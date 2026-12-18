import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { PAGE_TITLE } from '../js/language.js';
import './globals.css';

const fontStylesheet = 'https://fonts.googleapis.com/css2?family=Funnel+Display:wght@400..600&family=Funnel+Sans:wght@400..600&family=DM+Mono:wght@400;500&display=swap';
const description = 'Snap a slide or whiteboard and get a straight, clean image with text you can copy. Runs in your browser, your photos never leave your device.';

// Shared link previews (X, Discord, Slack, Messenger) read these tags.
const shareImage = {
  url: '/assets/og.png',
  width: 1200,
  height: 630,
  alt: 'Odrys: a tilted slide photo next to its straightened, clean version',
};

export const metadata: Metadata = {
  metadataBase: new URL('https://odrys.gdlev.dev'),
  title: PAGE_TITLE,
  description,
  icons: { icon: '/assets/icon.svg' },
  other: { 'page-type': 'software', 'site-kind': 'software' },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'Odrys',
    title: PAGE_TITLE,
    description,
    images: [shareImage],
  },
  twitter: {
    card: 'summary_large_image',
    title: PAGE_TITLE,
    description,
    images: [shareImage],
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f7f7f5',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-view="start" data-type="software">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" crossOrigin="anonymous" />
        <link rel="stylesheet" href={fontStylesheet} />
      </head>
      <body>{children}</body>
    </html>
  );
}
