import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['crowbar-192.png', 'crowbar-512.png'],
      manifest: {
        name: 'CrowBar',
        short_name: 'CrowBar',
        description: 'Project tools together in one workspace.',
        theme_color: '#171718',
        background_color: '#171718',
        display: 'standalone',
        start_url: './',
        icons: [
          {
            src: './crowbar-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: './crowbar-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}']
      }
    })
  ]
});
