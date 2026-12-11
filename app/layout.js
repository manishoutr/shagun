import { Poppins } from 'next/font/google';
import './globals.css';

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
});

const SITE = process.env.NEXT_PUBLIC_SITE_URL || 'https://shagun-one-gamma.vercel.app';

export const metadata = {
  metadataBase: new URL(SITE),
  title: 'Shagun — give gold, not a bank transfer',
  description: 'A wedding invitation where guests gift gold in grams. It lands in the couple’s wallet in seconds.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon.png', type: 'image/png', sizes: '64x64' },
    ],
    shortcut: '/favicon.ico',
    apple: '/icon.png',
  },
  openGraph: {
    type: 'website',
    url: SITE,
    siteName: 'Shagun',
    title: 'Ananya & Rohan — give gold, not an envelope of cash',
    description: 'Pick 0.1g, 0.5g or 1g. It lands in the couple’s wedding gold in seconds, on Solana devnet.',
    images: [{ url: '/og.png', width: 1280, height: 720, alt: 'The Shagun wedding invitation, with gold in grams' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Ananya & Rohan — give gold, not an envelope of cash',
    description: 'Pick 0.1g, 0.5g or 1g. It lands in the couple’s wedding gold in seconds, on Solana devnet.',
    images: ['/og.png'],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={poppins.variable}>
      <body>{children}</body>
    </html>
  );
}
