import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ru.lifegalaxy.app',
  appName: 'Life Galaxy',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
