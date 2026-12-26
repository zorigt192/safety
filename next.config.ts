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
      ignoreBuildErrors: true,
    },
    // Allow access to remote image placeholder and skip heavy sharp/@img tracing during builds.
    images: {
      unoptimized: true,
      remotePatterns: [
        {
          protocol: 'https',
          hostname: 'picsum.photos',
          port: '',
          pathname: '/**', // This allows any path under the hostname
        },
      ],
    },
    // Avoid bundling heavy server-only Node packages during production builds.
    serverExternalPackages: ['web-push', '@google/genai'],
    // Skip tracing unused sharp/@img binaries (images are unoptimized) to keep builds fast and within memory limits.
    outputFileTracingExcludes: {
      '*': [
        './node_modules/sharp/**/*',
        './node_modules/@img/**/*',
        './node_modules/@firebase/eslint-plugin-security-rules/**/*',
      ],
    },
    productionBrowserSourceMaps: false,
    turbopack: {},
    // Use standard Next.js server output (`next start`) to avoid slow NFT standalone copying during build.
    experimental: {
      optimizePackageImports: ['lucide-react', 'motion'],
      turbopackSourceMaps: false,
      cpus: 2,
      staticGenerationMaxConcurrency: 2,
    },
    ...(phase === PHASE_DEVELOPMENT_SERVER
      ? {
          webpack: (config) => {
            // HMR is disabled in AI Studio via DISABLE_HMR env var.
            // Do not modify—file watching is disabled to prevent flickering during agent edits.
            if (process.env.DISABLE_HMR === 'true') {
              config.watchOptions = {
                ignored: /.*/,
              };
            }
            return config;
          },
        }
      : {}),
  };
}
