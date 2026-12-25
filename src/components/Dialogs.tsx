import { Copy, Share2, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createSprite, MAX_SIZE, playableFrames, spriteFromCels } from '../core/sprite.ts'
import { scale } from '../core/transform.ts'
import { decodeImage } from '../io/image.ts'
import type { Image } from '../io/png.ts'
import { sliceSheet } from '../io/sheet.ts'
import { resize, useDoc } from '../state/doc.ts'
import { buildExport, download, pickFile, type ExportFormat, type ExportOptions } from '../state/files.ts'
import {
  deleteProject,
  duplicateProject,
  exampleSprite,
  listProjects,
  openNew,
  openProject,
  type ProjectInfo,
} from '../state/projects.ts'
import { openDialog, toastError, useUi } from '../state/ui.ts'
import { SHORTCUTS } from './shortcuts.ts'
import { TOOLS } from './tools.ts'

const close = () => useUi.setState({ dialog: null, pendingImage: null })

function Dialog({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : undefined}
      aria-label={title}
      onCancel={close}
      onClick={e => e.target === e.currentTarget && close()}
    >
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

function SizeInput({ label, value, max = MAX_SIZE, onChange }: { label: string; value: number; max?: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      {label}
      <input
        type="number"
        inputMode="numeric"
        required
        min={1}
        max={max}
        value={value || ''}
        onChange={e => onChange(Math.floor(+e.target.value))}
      />
    </label>
  )
}

const submit = (action: () => void | Promise<void>) => (e: FormEvent) => {
  e.preventDefault()
  Promise.resolve()
    .then(action)
    .then(close)
    .catch(toastError)
}

function NewDialog() {
  const [name, setName] = useState('')
  const [width, setWidth] = useState(32)
  const [height, setHeight] = useState(32)
  return (
    <Dialog title="New sprite">
      <form onSubmit={submit(() => openNew(createSprite(name.trim() || 'Untitled', width, height), name.trim() !== ''))}>
        <label className="field">
          Name
          <input value={name} placeholder="Untitled" onChange={e => setName(e.target.value)} />
        </label>
        <div className="presets" role="group" aria-label="Size presets">
          {[8, 16, 32, 48, 64, 128].map(n => (
            <button
              key={n}
              type="button"
              className="chip"
              aria-pressed={width === n && height === n}
              onClick={() => {
                setWidth(n)
                setHeight(n)
              }}
            >
              {n}
            </button>
          ))}
        </div>
        <div className="row">
          <SizeInput label="Width" value={width} onChange={setWidth} />
          <SizeInput label="Height" value={height} onChange={setHeight} />
        </div>
        <button type="submit" className="button primary">Create sprite</button>
      </form>
    </Dialog>
  )
}

function Thumbnail({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url ? <img src={url} alt="" /> : null
}

function ProjectsDialog() {
  const [projects, setProjects] = useState<ProjectInfo[] | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const refresh = () => listProjects().then(setProjects).catch(toastError)
  useEffect(() => void refresh(), [])
  const open = (action: () => Promise<void>) => () => void action().then(close).catch(toastError)
  return (
    <Dialog title="My sprites" wide>
      <div className="row wrap">
        <button type="button" className="button primary" onClick={() => openDialog('new')}>New sprite</button>
        <button type="button" className="button" onClick={pickFile}>Open file…</button>
        <button type="button" className="button" onClick={open(() => openNew(exampleSprite()))}>Open the example</button>
      </div>
      {projects?.length === 0 && (
        <p className="hint">Nothing here yet. Sprites save to this device as you draw.</p>
      )}
      <ul className="gallery">
        {projects?.map(p => (
          <li key={p.id}>
            <button type="button" className="project" onClick={open(() => openProject(p.id))}>
              <Thumbnail blob={p.thumbnail} />
              <strong>{p.name}</strong>
              <span className="hint">
                {p.width} × {p.height}, {p.frames} {p.frames === 1 ? 'frame' : 'frames'}
              </span>
            </button>
            <div className="row">
              <button type="button" className="icon" aria-label={`Duplicate ${p.name}`} onClick={() => void duplicateProject(p.id).then(refresh).catch(toastError)}>
                <Copy />
              </button>
              {confirming === p.id ? (
                <button type="button" className="chip danger" onBlur={() => setConfirming(null)} autoFocus onClick={() => void deleteProject(p.id).then(refresh).catch(toastError)}>
                  Delete forever
                </button>
              ) : (
                <button type="button" className="icon" aria-label={`Delete ${p.name}`} onClick={() => setConfirming(p.id)}>
                  <Trash2 />
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

const FORMATS: { id: ExportFormat; name: string; about: string }[] = [
  { id: 'gif', name: 'GIF', about: 'Animated, ready to post' },
  { id: 'sheet', name: 'Sprite sheet', about: 'All frames in one PNG' },
  { id: 'png', name: 'PNG', about: 'Just the current frame' },
  { id: 'zip', name: 'ZIP', about: 'One PNG per frame' },
  { id: 'piskel', name: '.piskel', about: 'Editable, opens in Piskel' },
]
/** Beyond this, encoding can exhaust memory on phones. */
const MAX_EXPORT_PIXELS = 64_000_000

function ExportDialog() {
  const sprite = useDoc(d => d.sprite)
  const frames = playableFrames(sprite).length
  const largest = Math.max(sprite.width, sprite.height)
  const [options, setOptions] = useState<ExportOptions>({
    format: frames > 1 ? 'gif' : 'png',
    scale: Math.max(1, Math.min(10, Math.floor(320 / largest))),
    columns: Math.ceil(Math.sqrt(frames)),
    loop: true,
    json: false,
  })
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<ExportOptions>) => setOptions(o => ({ ...o, ...patch }))
  const { format } = options
  const isImage = format !== 'piskel'
  const width = sprite.width * options.scale
  const height = sprite.height * options.scale
  const columns = Math.max(1, Math.min(frames, options.columns))
  const output = format === 'sheet' ? [width * columns, height * Math.ceil(frames / columns)] : [width, height]
  const tooBig =
    isImage && (Math.max(...output) > 16384 || width * height * (format === 'png' ? 1 : frames) > MAX_EXPORT_PIXELS)
  const canShare = useMemo(
    () => !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] }) && matchMedia('(pointer: coarse)').matches,
    [],
  )

  const run = async (send: (files: File[]) => void | Promise<void>) => {
    setBusy(true)
    // Let the busy state paint before encoding blocks the thread.
    await new Promise(resolve => setTimeout(resolve, 30))
    try {
      await send(buildExport(options))
      close()
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toastError(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="Export">
      <fieldset className="formats">
        <legend className="sr-only">Format</legend>
        {FORMATS.map(f => (
          <label key={f.id}>
            <input type="radio" name="format" checked={format === f.id} onChange={() => set({ format: f.id })} />
            <strong>{f.name}</strong>
            <span className="hint">{f.about}</span>
          </label>
        ))}
      </fieldset>
      {isImage && (
        <label className="row">
          Scale
          <input type="range" min="1" max="20" value={options.scale} onChange={e => set({ scale: +e.target.value })} />
          <output className="fps">{options.scale}×</output>
        </label>
      )}
      {format === 'sheet' && (
        <>
          <SizeInput label="Columns" value={options.columns} max={frames} onChange={n => set({ columns: n })} />
          <label className="check">
            <input type="checkbox" checked={options.json} onChange={e => set({ json: e.target.checked })} />
            Include JSON with frame positions
          </label>
        </>
      )}
      {format === 'gif' && (
        <label className="check">
          <input type="checkbox" checked={options.loop} onChange={e => set({ loop: e.target.checked })} />
          Loop forever
        </label>
      )}
      <p className="hint">
        {tooBig
          ? 'That is too large to export. Lower the scale.'
          : isImage
            ? `${output[0]} × ${output[1]} pixels${format !== 'png' && frames > 1 ? `, ${frames} frames` : ''}`
            : 'Keeps every layer and frame.'}
      </p>
      <div className="row">
        <button type="button" className="button primary" disabled={busy || tooBig} onClick={() => void run(download)}>
          {busy ? 'Exporting…' : 'Download'}
        </button>
        {canShare && (
          <button type="button" className="button" disabled={busy || tooBig || format === 'piskel'} onClick={() => void run(files => navigator.share({ files }))}>
            <Share2 />
            Share
          </button>
        )}
      </div>
    </Dialog>
  )
}

function ResizeDialog() {
  const { width: w, height: h } = useDoc.getState().sprite
  const [width, setWidth] = useState(w)
  const [height, setHeight] = useState(h)
  const [locked, setLocked] = useState(w === h)
  const [stretch, setStretch] = useState(false)
  const [anchor, setAnchor] = useState<[number, number]>([0.5, 0.5])
  const fit = (n: number) => Math.max(1, Math.min(MAX_SIZE, Math.round(n)))
  return (
    <Dialog title="Resize canvas">
      <form onSubmit={submit(() => resize(width, height, stretch ? null : anchor))}>
        <div className="row">
          <SizeInput
            label="Width"
            value={width}
            onChange={n => {
              setWidth(n)
              if (locked && n) setHeight(fit((n * h) / w))
            }}
          />
          <SizeInput
            label="Height"
            value={height}
            onChange={n => {
              setHeight(n)
              if (locked && n) setWidth(fit((n * w) / h))
            }}
          />
        </div>
        <label className="check">
          <input type="checkbox" checked={locked} onChange={e => setLocked(e.target.checked)} />
          Keep proportions
        </label>
        <label className="check">
          <input type="checkbox" checked={stretch} onChange={e => setStretch(e.target.checked)} />
          Scale the artwork too
        </label>
        {!stretch && (
          <div className="row">
            <span id="anchor-label">Artwork position</span>
            <div className="anchor" role="group" aria-labelledby="anchor-label">
              {[0, 0.5, 1].flatMap((y, r) =>
                [0, 0.5, 1].map((x, c) => (
                  <button
                    key={`${x},${y}`}
                    type="button"
                    aria-label={`${['Top', 'Middle', 'Bottom'][r]} ${['left', 'center', 'right'][c]}`}
                    aria-pressed={anchor[0] === x && anchor[1] === y}
                    onClick={() => setAnchor([x, y])}
                  />
                )),
              )}
            </div>
          </div>
        )}
        <button type="submit" className="button primary">Resize</button>
      </form>
    </Dialog>
  )
}

function ImageDialog({ file }: { file: File }) {
  const [image, setImage] = useState<Image | null>(null)
  const [sliced, setSliced] = useState(false)
  const [width, setWidth] = useState(16)
  const [height, setHeight] = useState(16)
  useEffect(() => {
    decodeImage(file)
      .then(img => {
        setImage(img)
        // Strips of square frames are the most common sheet.
        const side = Math.min(img.width, img.height, MAX_SIZE)
        setWidth(side)
        setHeight(side)
        setSliced(img.width !== img.height && Math.max(img.width, img.height) % side === 0)
      })
      .catch(error => {
        close()
        toastError(error)
      })
  }, [file])
  if (!image) return null
  const count = width && height ? Math.floor(image.width / width) * Math.floor(image.height / height) : 0
  const shrink = Math.min(1, MAX_SIZE / Math.max(image.width, image.height))

  const open = () => {
    const name = file.name.replace(/\.[^.]+$/, '')
    if (sliced) return openNew(spriteFromCels(name, width, height, sliceSheet(image, width, height)))
    const w = Math.max(1, Math.round(image.width * shrink))
    const h = Math.max(1, Math.round(image.height * shrink))
    const pixels = shrink < 1 ? scale(image.pixels, image.width, image.height, w, h) : image.pixels
    return openNew(spriteFromCels(name, w, h, [pixels]))
  }
  return (
    <Dialog title="Open image">
      <form onSubmit={submit(open)}>
        <p className="hint">{file.name}, {image.width} × {image.height}</p>
        <div className="segmented" role="group" aria-label="Open as">
          <button type="button" aria-pressed={!sliced} onClick={() => setSliced(false)}>Single image</button>
          <button type="button" aria-pressed={sliced} onClick={() => setSliced(true)}>Sprite sheet</button>
        </div>
        {sliced ? (
          <>
            <div className="row">
              <SizeInput label="Frame width" value={width} max={Math.min(MAX_SIZE, image.width)} onChange={setWidth} />
              <SizeInput label="Frame height" value={height} max={Math.min(MAX_SIZE, image.height)} onChange={setHeight} />
            </div>
            <p className="hint">Makes {count} {count === 1 ? 'frame' : 'frames'}</p>
          </>
        ) : (
          shrink < 1 && <p className="hint">Too large to edit as is, so it will be scaled down to fit {MAX_SIZE} pixels.</p>
        )}
        <button type="submit" className="button primary" disabled={sliced && !count}>Open</button>
      </form>
    </Dialog>
  )
}

function ShortcutsDialog() {
  const gestures: [string, string][] = [
    ['Pinch or two-finger drag', 'Zoom and pan'],
    ['Two-finger tap', 'Undo'],
    ['Three-finger tap', 'Redo'],
    ['Right click', 'Draw with the second color'],
  ]
  const list = (rows: [string, string][]) => (
    <dl>
      {rows.map(([keys, action]) => (
        <div key={keys}>
          <dt><kbd>{keys}</kbd></dt>
          <dd>{action}</dd>
        </div>
      ))}
    </dl>
  )
  return (
    <Dialog title="Keyboard and gestures" wide>
      <h3>Gestures</h3>
      {list(gestures)}
      <h3>Tools</h3>
      {list(TOOLS.map(t => [t.key, t.name]))}
      <h3>Everything else</h3>
      {list(SHORTCUTS)}
    </Dialog>
  )
}

export function Dialogs() {
  const { dialog, pendingImage } = useUi()
  if (pendingImage) return <ImageDialog key={pendingImage.name} file={pendingImage} />
  if (dialog === 'new') return <NewDialog />
  if (dialog === 'projects') return <ProjectsDialog />
  if (dialog === 'export') return <ExportDialog />
  if (dialog === 'resize') return <ResizeDialog />
  if (dialog === 'shortcuts') return <ShortcutsDialog />
  return null
}
