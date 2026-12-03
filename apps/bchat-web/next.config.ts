import type { NextConfig } from 'next';
const config: NextConfig = {
  transpilePackages: ['@bazaara/social-ui', '@bazaara/api-client'],
  async redirects() {
    return [
      { source: '/messages', destination: '/#tab=chats', permanent: false },
      { source: '/calls', destination: '/#tab=calls', permanent: false },
      { source: '/updates', destination: '/#tab=updates', permanent: false },
      { source: '/communities', destination: '/#tab=communities', permanent: false },
      { source: '/settings', destination: '/#tab=settings', permanent: false },
    ];
  },
};
export default config;
