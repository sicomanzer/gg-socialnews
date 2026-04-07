import type {NextConfig} from 'next';
import path from 'path';

const nextConfig: NextConfig = {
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
  transpilePackages: ['motion'],
  webpack: (config, {dev, isServer}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }

    if (!isServer) {
      const fetchShim = path.resolve(process.cwd(), 'lib/fetch-shim.js');
      config.resolve.alias = {
        ...config.resolve.alias,
        'isomorphic-fetch': fetchShim,
        'whatwg-fetch': fetchShim,
        'node-fetch': fetchShim,
        'cross-fetch': fetchShim,
        'unfetch': fetchShim,
        'fetch-polyfill': fetchShim,
        'global-fetch': fetchShim,
        'isomorphic-fetch/fetch-npm-browserify': fetchShim,
        'isomorphic-fetch/fetch-npm-node': fetchShim,
        'whatwg-fetch/fetch': fetchShim,
        'whatwg-fetch/fetch.js': fetchShim,
        'node-fetch/browser': fetchShim,
        'node-fetch/browser.js': fetchShim,
      };
    }

    return config;
  },
};

export default nextConfig;
