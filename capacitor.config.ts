import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.apexmidnight.racing',
  appName: 'Apex Midnight',
  webDir: 'dist',
  server: {
    androidScheme: 'https'
  }
};

export default config;
