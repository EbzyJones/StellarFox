/** @type {import('next').NextConfig} */

// eslint-disable-next-line @typescript-eslint/no-var-requires
const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});

const isDev = process.env.NODE_ENV !== 'production';

// CSP violation reporting endpoints (report-uri legacy + report-to modern)
const CSP_REPORT_URI =
  process.env.NEXT_PUBLIC_CSP_REPORT_URI || '/api/csp-report';
const CSP_REPORT_GROUP = 'csp-endpoint';

// Trusted CDN origins allowed to serve scripts/styles/fonts/images.
// Override via NEXT_PUBLIC_CDN_URL (comma-separated list) in production.
const CDN_ORIGINS = (process.env.NEXT_PUBLIC_CDN_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

// Build a Content-Security-Policy header value.
// Inline scripts are permitted only via a per-request nonce (set by
// middleware on the `x-nonce` request header) plus 'strict-dynamic', so
// no 'unsafe-inline' is ever required for scripts.
function buildCsp(nonce) {
  const scriptSrc = [
    "'self'",
    nonce ? `'nonce-${nonce}'` : null,
    "'strict-dynamic'",
    ...CDN_ORIGINS,
    // Next.js dev mode needs eval for HMR / react-refresh.
    isDev ? "'unsafe-eval'" : null,
  ].filter(Boolean);

  const styleSrc = [
    "'self'",
    "'unsafe-inline'", // required by styled-jsx / inline style attributes
    ...CDN_ORIGINS,
  ];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    `style-src ${styleSrc.join(' ')}`,
    `img-src 'self' data: blob: ${CDN_ORIGINS.join(' ')}`.trim(),
    `font-src 'self' data: ${CDN_ORIGINS.join(' ')}`.trim(),
    `connect-src 'self' ${process.env.NEXT_PUBLIC_API_URL || ''} ${CDN_ORIGINS.join(' ')}`.trim(),
    "media-src 'self'",
    "object-src 'none'",
    "frame-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    'upgrade-insecure-requests',
    `report-uri ${CSP_REPORT_URI}`,
    `report-to ${CSP_REPORT_GROUP}`,
  ];

  return directives.join('; ');
}

// Baseline security headers applied to every response.
function securityHeaders(nonce) {
  return [
    { key: 'Content-Security-Policy', value: buildCsp(nonce) },
    {
      key: 'Reporting-Endpoints',
      value: `${CSP_REPORT_GROUP}="${CSP_REPORT_URI}"`,
    },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    {
      key: 'Strict-Transport-Security',
      value: 'max-age=63072000; includeSubDomains; preload',
    },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    {
      key: 'Permissions-Policy',
      value:
        'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()',
    },
    { key: 'X-DNS-Prefetch-Control', value: 'off' },
    { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
    { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
    { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  ];
}

const nextConfig = {
  // Emit Subresource Integrity (SRI) hashes for all scripts/styles so CDN
  // assets can be verified by the browser.
  experimental: {
    sri: {
      algorithm: 'sha384',
    },
  },
  // Enable SWC minification for better performance
  swcMinify: true,

  // Optimize images
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 60 * 60 * 24 * 365, // 1 year
  },

  // Code splitting configuration
  experimental: {
    // Enable optimized package imports for common libraries
    optimizePackageImports: [
      '@tanstack/react-query',
      'zustand',
      '@stellar/stellar-sdk',
    ],
    // Automatic preloading of dynamic imports
    preloadEntriesOnStart: true,
  },

  // Production source maps disabled by default for bundle size
  productionBrowserSourceMaps: process.env.ENABLE_SOURCE_MAPS === 'true',

  // Headers for caching static assets and correct SW delivery
  async headers() {
    return [
      // Global security headers for all routes.
      {
        source: '/:path*',
        headers: securityHeaders(),
      },
      // Service worker must NOT be cached so the browser picks up new versions immediately.
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        ],
      },
      // Web App Manifest
      {
        source: '/manifest.json',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=86400' },
          { key: 'Content-Type', value: 'application/manifest+json' },
        ],
      },
      {
        source: '/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
        ],
      },
      {
        source: '/_next/static/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
          {
            key: 'Access-Control-Allow-Origin',
            value: '*',
          },
        ],
      },
      // PWA icons — long cache with revalidation
      {
        source: '/icons/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' },
        ],
      },
    ];
  },

  // Redirects for backward compatibility
  async redirects() {
    return [];
  },

  // Rewrites for API
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: '/api/:path*',
          destination: `${process.env.NEXT_PUBLIC_API_URL}/api/:path*`,
        },
      ],
    };
  },

  // Webpack optimization
  webpack: (config, { isServer }) => {
    // Enable tree shaking
    config.optimization = {
      ...config.optimization,
      usedExports: true,
      sideEffects: false,
    };

    // Add bundle analysis plugin if enabled
    if (process.env.ANALYZE === 'true') {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { BundleAnalyzerPlugin } = require('webpack-bundle-analyzer');
      config.plugins.push(
        new BundleAnalyzerPlugin({
          analyzerMode: 'static',
          openAnalyzer: false,
          reportFilename: isServer
            ? '../analyze/server.html'
            : './analyze/client.html',
          logLevel: 'info',
        }),
      );
    }

    return config;
  },

  // Compression
  compress: true,

  // PoweredByHeader
  poweredByHeader: false,

  // Generate ETags
  generateEtags: true,

  // Environment variables
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000',
    NEXT_PUBLIC_CSP_REPORT_URI: CSP_REPORT_URI,
  },
};

// Export the CSP builder so middleware can generate a matching per-request
// nonce-based policy.
nextConfig.buildCsp = buildCsp;

module.exports = withBundleAnalyzer(nextConfig);
