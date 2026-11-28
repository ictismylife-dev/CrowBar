import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['crowbar.svg'],
      manifest: {
        name: 'CrowBar',
        short_name: 'CrowBar',
        description: 'Project tools together in one workspace.',
        theme_color: '#111827',
        background_color: '#f4f6fb',
        display: 'standalone',
        start_url: './',
        icons: [
          {
            src: './crowbar.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}']
      }
    })
  ]
});
