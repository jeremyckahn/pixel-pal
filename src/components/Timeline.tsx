import { ChevronLeft, ChevronRight, CopyPlus, Eye, EyeOff, Ghost, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isFrameHidden } from '../core/sprite.ts'
import * as doc from '../state/doc.ts'
import { useDoc } from '../state/doc.ts'
import { useSettings } from '../state/settings.ts'
import { togglePanel, useUi } from '../state/ui.ts'
import { Picture } from './Picture.tsx'

export function Timeline() {
  const sprite = useDoc(d => d.sprite)
  const frame = useDoc(d => d.frame)
  const onionSkin = useSettings(s => s.onionSkin)
  const previewOpen = useUi(s => s.panel === 'preview')
  const current = useRef<HTMLButtonElement>(null)
  const frames = useRef<HTMLDivElement>(null)
  const [dragged, setDragged] = useState<number | null>(null)
  const count = sprite.frameIds.length
  const hidden = isFrameHidden(sprite, frame)

  useEffect(() => {
    // Not scrollIntoView, which would also scroll a page around us.
    const strip = frames.current!
    const view = strip.getBoundingClientRect()
    const box = current.current!.getBoundingClientRect()
    if (box.left < view.left) strip.scrollLeft -= view.left - box.left
    else if (box.right > view.right) strip.scrollLeft += box.right - view.right
  }, [frame, count])

  return (
    <section className="timeline" aria-label="Frames">
      <div className="frame-actions">
        <button
          type="button"
          className="icon compact-only"
          aria-label="Preview animation"
          aria-expanded={previewOpen}
          onClick={() => togglePanel('preview')}
        >
          <Play />
        </button>
        <button type="button" className="icon" aria-label="Move frame left" title="Move frame left" disabled={frame === 0} onClick={() => doc.moveFrame(frame, frame - 1)}>
          <ChevronLeft />
        </button>
        <button type="button" className="icon" aria-label="Move frame right" title="Move frame right" disabled={frame === count - 1} onClick={() => doc.moveFrame(frame, frame + 1)}>
          <ChevronRight />
        </button>
        <button type="button" className="icon" aria-label="Duplicate frame" title="Duplicate frame (Shift N)" onClick={() => doc.addFrame(true)}>
          <CopyPlus />
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Skip this frame in playback and export"
          title="Skip this frame in playback and export"
          aria-pressed={hidden}
          onClick={() => doc.toggleFrameHidden(frame)}
        >
          {hidden ? <EyeOff /> : <Eye />}
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Onion skin"
          title="Onion skin: show neighboring frames"
          aria-pressed={onionSkin}
          onClick={() => useSettings.setState({ onionSkin: !onionSkin })}
        >
          <Ghost />
        </button>
        <button type="button" className="icon" aria-label="Delete frame" title="Delete frame" disabled={count === 1} onClick={doc.deleteFrame}>
          <Trash2 />
        </button>
      </div>
      <div className="strip">
        <div ref={frames} className="frames">
          {sprite.frameIds.map((id, i) => (
            <button
              key={id}
              ref={i === frame ? current : undefined}
              type="button"
              className="frame"
              aria-label={`Frame ${i + 1}${isFrameHidden(sprite, i) ? ', skipped' : ''}`}
              aria-current={i === frame}
              data-hidden={isFrameHidden(sprite, i) || undefined}
              draggable
              onClick={() => doc.goToFrame(i)}
              onDragStart={e => {
                e.dataTransfer.effectAllowed = 'move'
                setDragged(i)
              }}
              onDragOver={e => dragged !== null && e.preventDefault()}
              onDrop={e => {
                if (dragged === null) return
                e.preventDefault()
                e.stopPropagation()
                doc.moveFrame(dragged, i)
              }}
              onDragEnd={() => setDragged(null)}
            >
              <Picture sprite={sprite} frame={i} />
              <span className="number">{i + 1}</span>
            </button>
          ))}
        </div>
        <button type="button" className="frame add" aria-label="Add frame" title="Add frame (N)" onClick={() => doc.addFrame()}>
          <Plus />
        </button>
      </div>
    </section>
  )
}
