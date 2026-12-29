import { Copy, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { pickFile } from '../state/files.ts'
import {
  deleteProject,
  duplicateProject,
  exampleSprite,
  listProjects,
  openNew,
  openProject,
  type ProjectInfo,
} from '../state/projects.ts'
import { openDialog, toastError } from '../state/ui.ts'
import { close, Dialog } from './Dialogs.tsx'

function Thumbnail({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])
  return url ? <img src={url} alt="" /> : null
}

/** The sprites kept on this device, when Pixel Pal is an app of its own. */
export function Gallery() {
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
