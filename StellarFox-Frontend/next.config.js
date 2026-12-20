/** @type {import('next').NextConfig} */
const nextConfig = {
  // Enable SWCMinify for faster builds
  swcMinify: true,

  // Optimize compression
  compress: true,

  // Image optimization
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },

  async headers() {
    // CSP violation reporting endpoint (same-origin collector route)
    const cspReportUri = '/api/csp-report';

    // Nonce is generated per-request by middleware (see middleware.js) and
    // forwarded via the x-nonce request header. When headers() runs outside a
    // request context (e.g. static export) we fall back to a build-time nonce.
    const nonce = process.env.CSP_NONCE || '';

    // Subresource integrity hashes for third-party CDN assets. Populate these
    // when adding CDN-hosted scripts/styles; entries are emitted as
    // `integrity` attributes by the asset loader and enforced via CSP.
    const cdnSources = [
      'https://cdn.jsdelivr.net',
      'https://unpkg.com',
    ];

    const cspDirectives = [
      "default-src 'self'",
      `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' ${cdnSources.join(' ')}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://horizon-testnet.stellar.org https://horizon.stellar.org https://soroban-testnet.stellar.org https://soroban-rpc.stellar.org",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "upgrade-insecure-requests",
      `report-uri ${cspReportUri}`,
      'report-to csp-endpoint',
    ];

    const cspHeader = cspDirectives.join('; ');

    const reportToHeader = JSON.stringify({
      group: 'csp-endpoint',
      max_age: 10886400,
      endpoints: [{ url: cspReportUri }],
      include_subdomains: true,
    });

    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: cspHeader,
          },
          {
            key: 'Report-To',
            value: reportToHeader,
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value:
              'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()',
          },
          {
            key: 'X-XSS-Protection',
            value: '0',
          },
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin',
          },
          {
            key: 'Cross-Origin-Resource-Policy',
            value: 'same-origin',
          },
        ],
      },
    ];
  },

  // Webpack configuration for code splitting
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.optimization.splitChunks.cacheGroups = {
        default: false,
        vendors: false,
        // React vendor chunk
        react: {
          name: 'react',
          test: /[\\/]node_modules[\\/](react|react-dom)[\\/]/,
          priority: 10,
          reuseExistingChunk: true,
        },
        // Stellar SDK chunk
        stellar: {
          name: 'stellar',
          test: /[\\/]node_modules[\\/]@stellar[\\/]/,
          priority: 10,
          reuseExistingChunk: true,
        },
        // Animation libraries chunk
        animation: {
          name: 'animation',
          test: /[\\/]node_modules[\\/](framer-motion|react-spring)[\\/]/,
          priority: 10,
          reuseExistingChunk: true,
        },
        // Common vendor chunk
        common: {
          minChunks: 2,
          priority: 5,
          reuseExistingChunk: true,
        },
      };
    }
    return config;
  },

  // Experimental features for performance
  experimental: {
    optimizePackageImports: [
      '@stellar/stellar-sdk',
      '@tanstack/react-query',
      'zustand',
      'framer-motion',
    ],
  },

  output: 'standalone',
};

const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
});

module.exports = withBundleAnalyzer(nextConfig);
