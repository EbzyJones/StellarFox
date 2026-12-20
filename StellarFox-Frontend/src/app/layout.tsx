import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Inter } from 'next/font/google';
import { Header } from '../components/layout/Header';
import { SkipLink } from '../components/layout/SkipLink';
import { QueryProvider } from '../providers/QueryProvider';
import { ToastProvider } from '../components/ui/ToastProvider';
import { AnalyticsProvider } from '../providers/AnalyticsProvider';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

/**
 * CDN assets loaded by the root layout.
 * Each entry must carry a Subresource Integrity (SRI) hash so the browser
 * refuses to execute tampered resources.
 */
const CDN_ASSETS = [
  {
    href: 'https://cdn.jsdelivr.net/npm/@fontsource/inter@5.0.16/index.min.css',
    integrity: 'sha384-REPLACE_WITH_BUILD_GENERATED_SRI_HASH',
    crossOrigin: 'anonymous' as const,
  },
];

export const metadata: Metadata = {
  title: {
    default: 'BANKERCHANGER — Boxing Prediction Markets',
    template: '%s — BANKERCHANGER',
  },
  description: 'Decentralized boxing prediction market powered by Stellar Soroban smart contracts.',
  openGraph: {
    siteName: 'BANKERCHANGER',
    type: 'website',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }): JSX.Element {
  // Per-request CSP nonce injected by middleware (see src/middleware.ts).
  // Next.js reads this header automatically for its own inline scripts.
  const nonce = headers().get('x-csp-nonce') ?? undefined;

  return (
    <html lang="en" className={inter.className}>
      {/* Inline script runs before paint to set dark/light class — prevents flash */}
      <head>
        {CDN_ASSETS.map((asset) => (
          <link
            key={asset.href}
            rel="stylesheet"
            href={asset.href}
            integrity={asset.integrity}
            crossOrigin={asset.crossOrigin}
          />
        ))}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `(function(){var t=localStorage.getItem('bankerchanger_theme');var d=t?t==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;if(d)document.documentElement.classList.add('dark');})();`,
          }}
        />
      </head>
      <body className="bg-white dark:bg-gray-950 text-gray-900 dark:text-white min-h-screen transition-colors">
        <AnalyticsProvider>
          <QueryProvider>
            <ToastProvider>
              <SkipLink />
              <Header />
              <main id="main-content" className="focus:outline-none">
                {children}
              </main>
            </ToastProvider>
          </QueryProvider>
        </AnalyticsProvider>
      </body>
    </html>
  );
}
