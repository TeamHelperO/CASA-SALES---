import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        pathname: '/**', 
      },
    ],
  },
  webpack: (config, {isServer}) => {
    if (!isServer) {
        config.resolve.alias = {
            ...config.resolve.alias,
            'whatwg-fetch': false,
            'isomorphic-fetch': false
        };
    }
    return config;
  },
};

export default nextConfig;
