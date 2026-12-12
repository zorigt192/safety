import type {NextConfig} from 'next';
import {PHASE_DEVELOPMENT_SERVER} from 'next/constants';

export default function nextConfig(phase: string): NextConfig {
  return {
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
    reactStrictMode: true,
    eslint: {
      ignoreDuringBuilds: true,
    },
    typescript: {
      ignoreBuildErrors: false,
    },
    // Allow access to remote image placeholder.
    images: {
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
      ],
    },
    output: 'standalone',
    outputFileTracingExcludes: {
      '*': [
        '.next-dev/**',
        'design/**',
        'api/**',
        'node_modules/eslint/**',
        'node_modules/eslint-config-next/**',
        'node_modules/@eslint/**',
        'node_modules/typescript/**',
        'node_modules/@typescript-eslint/**',
        'node_modules/@tailwindcss/**',
        'node_modules/lightningcss*/**',
        'node_modules/@swc/**',
        'node_modules/caniuse-lite/**',
        'node_modules/source-map-js/**',
        'node_modules/next/dist/build/webpack/**',
        'node_modules/next/dist/build/swc/**',
        'node_modules/next/dist/build/babel/**',
        'node_modules/next/dist/build/turbopack-build/**',
        'node_modules/next/dist/build/analysis/**',
        'node_modules/next/dist/compiled/webpack/**',
        'node_modules/next/dist/compiled/babel/**',
        'node_modules/next/dist/compiled/terser/**',
        'node_modules/next/dist/compiled/cssnano-simple/**',
        'node_modules/next/dist/compiled/postcss*/**',
        'node_modules/next/node_modules/postcss/**',
      ],
    },
    experimental: {
      optimizePackageImports: ['lucide-react', 'motion'],
    },
    transpilePackages: ['motion'],
    webpack: (config, {dev}) => {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      if (dev && process.env.DISABLE_HMR === 'true') {
        config.watchOptions = {
          ignored: /.*/,
        };
      }
      return config;
    },
  };
}
