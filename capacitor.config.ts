import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.masareefy.app',
  appName: 'مصاريفي',
  webDir: 'public/native',
  server: {
    url: 'https://masroofi-lac.vercel.app',
    cleartext: false,
  },
};

export default config;
