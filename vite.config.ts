import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// En GitHub Pages la app vive en /biblioteca-personal/
const base = process.env.GITHUB_PAGES ? '/biblioteca-personal/' : './';

export default defineConfig({
  base,
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Biblioteca Personal',
        short_name: 'Biblioteca',
        description: 'Gestión de una biblioteca particular, sin conexión.',
        lang: 'es',
        display: 'standalone',
        background_color: '#f7f5f0',
        theme_color: '#2f4a3a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,wasm,svg,png}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024
      }
    })
  ],
  test: { environment: 'node' }
});
