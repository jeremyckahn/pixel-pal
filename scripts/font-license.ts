import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

/** Adds the font's notice to `licenses.md`, which only covers code that is bundled. */
export const fontLicense = (): Plugin => ({
  name: 'font-license',
  enforce: 'post',
  generateBundle: {
    order: 'post',
    handler(_options, bundle) {
      const notices = bundle['licenses.md']
      if (notices?.type !== 'asset') throw new Error('licenses.md is missing')
      const font = readFileSync(
        new URL('../node_modules/@fontsource/pixelify-sans/LICENSE', import.meta.url),
        'utf8',
      )
      notices.source = `${String(notices.source).trimEnd()}\n\n---\n\n## Pixelify Sans (OFL-1.1)\n\n${font}`
    },
  },
})
