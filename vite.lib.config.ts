import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fontLicense } from './scripts/font-license.ts'

/** The React component for the npm package. `vite.config.ts` builds the app. */
export default defineConfig({
  plugins: [react(), fontLicense()],
  publicDir: false,
  build: {
    outDir: 'lib',
    target: 'es2023',
    minify: false,
    sourcemap: true,
    // The bundle contains other people's code, so ship their notices with it.
    license: { fileName: 'licenses.md' },
    lib: { entry: 'src/index.tsx', formats: ['es'], fileName: 'index', cssFileName: 'styles' },
    // The app around it has to share its copy of React.
    rolldownOptions: { external: [/^react(-dom)?(\/|$)/] },
  },
})
