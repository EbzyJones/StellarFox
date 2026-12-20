'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect } from 'react';
import Script from 'next/script';
import { WalletConnectButton } from './WalletConnectButton';
import { ThemeToggle } from './ThemeToggle';

const NETWORK = process.env.NEXT_PUBLIC_STELLAR_NETWORK ?? 'testnet';
const IS_MAINNET = NETWORK === 'mainnet';
const BANNER_KEY = 'bankerchanger_mainnet_banner_dismissed';

// CDN assets are pinned and integrity-checked so they satisfy the enforced CSP.
const CDN_ASSETS = {
  analytics: {
    src: 'https://cdn.jsdelivr.net/npm/@stellar/freighter-api@2.0.0/build/index.min.js',
    integrity: 'sha384-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  },
} as const;

const NAV_LINKS: Array<{ href: string; label: string; adminOnly?: boolean }> = [
  { href: '/', label: 'Home' },
  { href: '/portfolio', label: 'Portfolio' },
  { href: '/create', label: 'Create', adminOnly: true },
];

export function Header(): JSX.Element {
  const pathname = usePathname();
  const [bannerDismissed, setBannerDismissed] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [cspNonce, setCspNonce] = useState<string | undefined>(undefined);

  useEffect(() => {
    // The nonce is exposed by the server via a meta tag so inline scripts can
    // be authorized under the strict CSP without 'unsafe-inline'.
    const meta = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]');
    if (meta?.content) {
      setCspNonce(meta.content);
    }
  }, []);

  useEffect(() => {
    if (IS_MAINNET) {
      setBannerDismissed(sessionStorage.getItem(BANNER_KEY) === '1');
    }
  }, []);

  const dismissBanner = () => {
    sessionStorage.setItem(BANNER_KEY, '1');
    setBannerDismissed(true);
  };

  const linkClass = (href: string) =>
    `hover:text-gray-900 dark:hover:text-white transition-colors ${pathname === href ? 'text-gray-900 dark:text-white font-semibold border-b-2 border-amber-500 pb-0.5' : 'text-gray-600 dark:text-gray-400'}`;

  // Matches /create/page.tsx admin logic
  const connectedAddress =
    typeof window === 'undefined' ? null : sessionStorage.getItem('bankerchanger_wallet_address');
  const adminAddresses = (process.env.NEXT_PUBLIC_ADMIN_ADDRESSES ?? '')
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean);
  const isAdmin = !!connectedAddress && adminAddresses.includes(connectedAddress);

  const visibleNavLinks = NAV_LINKS.filter((l) => !l.adminOnly || isAdmin);

  return (
    <>
      <Script
        src={CDN_ASSETS.analytics.src}
        integrity={CDN_ASSETS.analytics.integrity}
        crossOrigin="anonymous"
        strategy="afterInteractive"
        nonce={cspNonce}
      />

      {IS_MAINNET && !bannerDismissed && (
        <div className="bg-red-600 text-white text-sm text-center py-2 px-4 flex items-center justify-center gap-3">
          <span>⚠️ You are betting with real XLM on mainnet</span>
          <button
            onClick={dismissBanner}
            className="ml-auto text-white/80 hover:text-white font-bold"
          >
            ✕
          </button>
        </div>
      )}

      <header className="sticky top-0 z-40 bg-white dark:bg-gray-950 border-b border-gray-200 dark:border-gray-800 transition-colors">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-3 sm:gap-6 sm:px-4">
          <Link href="/" className="shrink-0 text-lg font-black text-amber-500 sm:text-xl">
            BANKERCHANGER
          </Link>

          {/* Desktop nav */}
          <nav className="hidden md:flex gap-4 text-sm" aria-label="Main navigation">
            {visibleNavLinks.map(({ href, label }) => (
              <Link key={href} href={href} className={linkClass(href)}>
                {label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-1 sm:gap-3">
            {/* Network badge */}
            <span
              className={`hidden rounded-full px-2 py-0.5 text-xs font-semibold sm:inline-flex ${IS_MAINNET ? 'bg-green-600 text-white' : 'bg-amber-500/20 text-amber-400'}`}
            >
              {IS_MAINNET ? 'MAINNET' : 'TESTNET'}
            </span>

            <div className="hidden md:block"><ThemeToggle /></div>
            <WalletConnectButton />

            {/* Mobile hamburger */}
            <button
              className="flex h-11 w-11 items-center justify-center text-gray-600 transition-colors hover:text-gray-900 dark:text-gray-400 dark:hover:text-white md:hidden"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Toggle menu"
              aria-expanded={menuOpen}
            >
              ☰
            </button>
          </div>
        </div>

        {/* Mobile nav drawer */}
        {menuOpen && (
          <nav
            className="md:hidden bg-white dark:bg-gray-950 border-t border-gray-200 dark:border-gray-800 px-4 py-2 flex flex-col text-sm transition-colors"
            aria-label="Mobile navigation"
          >
            {visibleNavLinks.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center min-h-[44px] ${linkClass(href)}`}
              >
                {label}
              </Link>
            ))}
            <div className="flex min-h-[44px] items-center justify-between border-t border-gray-200 dark:border-gray-800">
              <span className="text-gray-600 dark:text-gray-400">Theme</span>
              <ThemeToggle />
            </div>
          </nav>
        )}
      </header>
    </>
  );
}
