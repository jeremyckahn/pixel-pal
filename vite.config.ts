import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fontLicense } from './scripts/font-license.ts'

export default defineConfig({
  // Relative URLs let one build run at a domain root (Vercel, Netlify,
  // `vite preview`) and in a subfolder (GitHub Pages) alike.
  base: './',
  build: {
    target: 'es2023',
    // The bundle contains other people's code, so ship their notices with it.
    license: { fileName: 'licenses.md' },
  },
  plugins: [
    react(),
    fontLicense(),
    VitePWA({
      // Ask before updating: a surprise reload would lose undo history.
      registerType: 'prompt',
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'Pixel Pal',
        short_name: 'Pixel Pal',
        description: 'Draw pixel art and animate sprites, online or off.',
        id: './',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#1c1a20',
        theme_color: '#1c1a20',
        categories: ['graphics', 'productivity'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        file_handlers: [{ action: './', accept: { 'application/json': ['.piskel'] } }],
        launch_handler: { client_mode: 'focus-existing' },
      },
    }),
  ],
})
