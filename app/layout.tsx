import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { PAGE_TITLE } from '../js/language.js';
import './globals.css';

const fontStylesheet = 'https://fonts.googleapis.com/css2?family=Funnel+Display:wght@400..600&family=Funnel+Sans:wght@400..600&family=DM+Mono:wght@400;500&display=swap';
const description = 'Correct perspective, even out lighting and reduce color casts in photos. Export the cleaned image or copy text in your browser.';

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description,
  icons: { icon: '/assets/icon.svg' },
  other: { 'page-type': 'software', 'site-kind': 'software' },
  openGraph: {
    title: PAGE_TITLE,
    description,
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
