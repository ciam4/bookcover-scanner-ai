import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ciam4.bookcoverscanner',
  appName: 'BookCover Scanner',
  webDir: 'dist',
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
      style: 'DARK', // icônes claires sur l'en-tête bleu nuit
    },
  },
};

export default config;
