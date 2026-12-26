# Pixel Pal

A pixel art and sprite animation editor for phones, tablets and desktops. It is
a modern take on [Piskel](https://www.piskelapp.com/), uses the same `.piskel`
files, and works offline once loaded. Nothing you draw leaves your device.

## Features

- **Drawing:** pen, eraser, fill, line, rectangle, ellipse, shading, dithering,
  symmetry, pixel-perfect strokes, and right-click for a second color
- **Selections:** rectangle, lasso and magic wand; move, flip, rotate, copy and
  paste, including images from other apps
- **Animation:** frames, layers with opacity, onion skin, live preview, tile view
- **Color:** picker with opacity, six built-in palettes, your own palettes, and
  `.hex` and `.gpl` import
- **Files:** opens `.piskel`, GIF, PNG and other images, and sprite sheets;
  exports `.piskel`, GIF, PNG, ZIP, and sprite sheets with JSON frame data
- **Touch:** pinch to zoom and pan, two-finger tap to undo, three-finger tap to
  redo; turn off "Draw with finger" to draw only with a stylus
- **Safety:** autosaves to the device, with up to 200 undo steps

Tool shortcuts follow Piskel's where they overlap. Press `?` for the full list.

## Piskel compatibility

`.piskel` (model version 2) is the native project format, so files go back and
forth between the two apps. Versions 0 and 1 can also be opened.

- Piskel rounds translucent *pixels* to solid or clear when it opens a file.
  Layer opacity is unaffected.
- A layer's visibility is stored in an extra field that Piskel ignores, so
  hidden layers show up there.

## Development

Needs Node 22.18 or newer.

```sh
npm install
npm run dev      # start the dev server
npm test         # unit tests
npm run lint
npm run build    # type-check and build to dist/
npm run preview  # serve the build, service worker included
npm run icons    # regenerate app icons from the mascot art
```

| Folder           | Contents                                              |
| ---------------- | ----------------------------------------------------- |
| `src/core`       | Pixel algorithms and the immutable sprite model       |
| `src/io`         | File formats: `.piskel`, PNG, GIF, sprite sheets      |
| `src/state`      | Document and undo history, settings, autosave, files  |
| `src/components` | The interface; `Stage.tsx` handles input and painting |

## The npm package

`pixel-pal` on npm is the built app, ready to host. It has no JavaScript API and
no dependencies. Install it, then copy or serve `node_modules/pixel-pal/dist`:

```sh
npm install pixel-pal
```

## Releasing

Run **Actions → Release New Version → Run workflow** on `main` and choose
`patch`, `minor` or `major`. The workflow tests and builds, pushes the version
commit and tag, publishes to npm, and creates a GitHub release with the build
attached. If publishing fails after the push, fix the cause and run it again;
that version number is skipped.

npm verifies the workflow through
[trusted publishing](https://docs.npmjs.com/trusted-publishers), so there is no
token to store. It needs setting up once:

1. The package has to exist first, so publish the initial version from an
   up-to-date `main`: `npm ci`, `npm login`, `npm publish`.
2. On npmjs.com, open the package's **Settings → Trusted publishing**, choose
   **GitHub Actions**, and enter user `jeremyckahn`, repository `pixel-pal` and
   workflow `release.yml`. Leave the environment empty, and allow `npm publish`.
3. Run the workflow within two days, or the unused setup expires.

## Deployment

The build uses relative URLs, so the same `dist/` works at a domain root or in
a subfolder.

- **GitHub Pages:** `.github/workflows/ci.yml` publishes every push to `main`.
  Turn it on once under **Settings → Pages → Source → GitHub Actions**.
- **Any static host (Vercel, Netlify, Cloudflare Pages):** choose the Vite
  preset, or set the build command to `npm run build` and the output folder to
  `dist`. Serve over HTTPS, which offline support requires.

## License

[GPL-2.0](LICENSE)
