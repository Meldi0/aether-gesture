import type { Metadata, Viewport } from 'next';
import { Outfit, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Aether Gesture — Interactive AI Hand Tracking Stage',
  description:
    'Real-time AI hand tracking visual experience with atmospheric rain, floating 3D heart, and dynamic disco lighting.',
  openGraph: {
    title: 'Aether Gesture — Interactive AI Hand Tracking Stage',
    description:
      'Real-time AI hand tracking visual experience with atmospheric rain, floating 3D heart, and dynamic disco lighting.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Aether Gesture — Interactive AI Hand Tracking Stage',
    description:
      'Real-time AI hand tracking visual experience with atmospheric rain, floating 3D heart, and dynamic disco lighting.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#09090d] text-zinc-100 font-sans antialiased selection:bg-rose-500/30 selection:text-white overflow-hidden"
      >
        {children}
      </body>
    </html>
  );
}
