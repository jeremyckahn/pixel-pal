import { ArrowLeftRight, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { fromHex, fromHsv, toHex, toHsv, type Color } from '../core/color.ts'
import { formatPalette, parsePalette, PRESET_PALETTES } from '../core/palettes.ts'
import { uniqueColors } from '../core/raster.ts'
import { useDoc } from '../state/doc.ts'
import { download } from '../state/files.ts'
import {
  addPalette,
  currentPalette,
  deletePalette,
  editPalette,
  swapColors,
  useSettings,
} from '../state/settings.ts'
import { toast } from '../state/ui.ts'

const MAX_EXTRACTED = 256
const swatch = (c: Color) => ({ '--swatch': toHex(c) }) as CSSProperties

function Picker({ color, onChange }: { color: Color; onChange: (c: Color) => void }) {
  // Hue is lost in grays and alpha 0, so remember it locally.
  const [hsv, setHsv] = useState(() => toHsv(color))
  const [alpha, setAlpha] = useState(color ? color >>> 24 : 255)
  const own = useRef(color)
  useEffect(() => {
    if (color === own.current) return
    own.current = color
    if (!color) return
    const next = toHsv(color)
    setHsv(old => ({ ...next, h: next.s ? next.h : old.h }))
    setAlpha(color >>> 24)
  }, [color])

  const update = (patch: Partial<typeof hsv>, a = alpha) => {
    const next = { ...hsv, ...patch }
    setHsv(next)
    setAlpha(a)
    own.current = fromHsv(next, a)
    onChange(own.current)
  }
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId)
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box = e.currentTarget.getBoundingClientRect()
    const unit = (n: number) => Math.max(0, Math.min(1, n))
    update({
      s: unit((e.clientX - box.left) / box.width),
      v: 1 - unit((e.clientY - box.top) / box.height),
    })
  }
  const style = {
    '--hue': hsv.h,
    '--solid': toHex(fromHsv(hsv)),
    '--s': hsv.s,
    '--v': hsv.v,
  } as CSSProperties

  return (
    <div className="picker" style={style}>
      <div className="sv" onPointerDown={drag} onPointerMove={drag}>
        <span className="thumb" />
      </div>
      <input className="hue" type="range" min="0" max="359" value={Math.round(hsv.h)} aria-label="Hue" onChange={e => update({ h: +e.target.value })} />
      <input className="alpha" type="range" min="0" max="255" value={alpha} aria-label="Opacity" onChange={e => update({}, +e.target.value)} />
      <div className="sr-only">
        <input type="range" min="0" max="100" value={Math.round(hsv.s * 100)} aria-label="Saturation" onChange={e => update({ s: +e.target.value / 100 })} />
        <input type="range" min="0" max="100" value={Math.round(hsv.v * 100)} aria-label="Brightness" onChange={e => update({ v: +e.target.value / 100 })} />
      </div>
    </div>
  )
}

function HexField({ color, onChange }: { color: Color; onChange: (c: Color) => void }) {
  const [text, setText] = useState<string | null>(null)
  const apply = () => {
    const parsed = text === null ? null : fromHex(text)
    if (parsed !== null) onChange(parsed)
    setText(null)
  }
  return (
    <input
      className="hex"
      aria-label="Hex color"
      spellCheck={false}
      autoCapitalize="off"
      value={text ?? (color ? toHex(color) : 'transparent')}
      onFocus={e => e.target.select()}
      onChange={e => setText(e.target.value)}
      onBlur={apply}
      onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()}
    />
  )
}

export function ColorPanel() {
  const settings = useSettings()
  const { primary, secondary, customPalettes } = settings
  const [slot, setSlot] = useState<'primary' | 'secondary'>('primary')
  const file = useRef<HTMLInputElement>(null)
  const palette = currentPalette(settings)
  const isCustom = customPalettes.some(p => p.id === palette.id)
  const color = settings[slot]
  const set = (c: Color, target = slot) => useSettings.setState({ [target]: c })

  const fromSprite = () => {
    const { sprite } = useDoc.getState()
    const colors = uniqueColors(sprite.layers.flatMap(l => l.cels), MAX_EXTRACTED)
    if (colors.length) addPalette(`${sprite.name} colors`, colors)
    else toast('Draw something first, then collect its colors.')
  }
  const menu: Record<string, () => void> = {
    sprite: fromSprite,
    import: () => file.current!.click(),
    export: () => download([new File([formatPalette(palette.colors)], `${palette.name}.hex`, { type: 'text/plain' })]),
    delete: () => deletePalette(palette.id),
  }

  return (
    <>
      <div className="slots">
        {(['primary', 'secondary'] as const).map(s => (
          <button key={s} type="button" className="slot" aria-pressed={slot === s} onClick={() => setSlot(s)}>
            <span className="swatch" style={swatch(s === 'primary' ? primary : secondary)} />
            {s === 'primary' ? 'Main' : 'Second'}
          </button>
        ))}
        <button type="button" className="icon" aria-label="Swap colors" title="Swap colors (X)" onClick={swapColors}>
          <ArrowLeftRight />
        </button>
      </div>
      <Picker key={slot} color={color} onChange={set} />
      <div className="row">
        <HexField color={color} onChange={set} />
        <button type="button" className="chip" aria-pressed={color === 0} onClick={() => set(0)}>
          Clear
        </button>
      </div>
      <div className="row">
        <select
          aria-label="Palette"
          value={palette.id}
          onChange={e => {
            const action = menu[e.target.value.replace('do:', '')]
            if (e.target.value.startsWith('do:')) action()
            else useSettings.setState({ paletteId: e.target.value })
          }}
        >
          <optgroup label="Built in">
            {PRESET_PALETTES.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </optgroup>
          {customPalettes.length > 0 && (
            <optgroup label="Yours">
              {customPalettes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </optgroup>
          )}
          <optgroup label="Actions">
            <option value="do:sprite">New from this sprite</option>
            <option value="do:import">Import .hex or .gpl…</option>
            <option value="do:export">Export as .hex</option>
            {isCustom && <option value="do:delete">Delete “{palette.name}”</option>}
          </optgroup>
        </select>
        <button
          type="button"
          className="icon"
          aria-label="Add color to palette"
          title="Add color to palette"
          disabled={!color || palette.colors.includes(color)}
          onClick={() => editPalette(colors => [...colors, color])}
        >
          <Plus />
        </button>
        <button
          type="button"
          className="icon"
          aria-label="Remove color from palette"
          title="Remove color from palette"
          disabled={!palette.colors.includes(color)}
          onClick={() => editPalette(colors => colors.filter(c => c !== color))}
        >
          <Trash2 />
        </button>
        <input
          ref={file}
          type="file"
          hidden
          onChange={async e => {
            const input = e.target
            const picked = input.files?.[0]
            if (!picked) return
            const colors = parsePalette(await picked.text())
            input.value = ''
            if (colors.length) addPalette(picked.name.replace(/\.[^.]+$/, ''), colors)
            else toast('No colors found. Try a .hex or .gpl palette.')
          }}
        />
      </div>
      <div className="palette">
        {palette.colors.map(c => (
          <button
            key={c}
            type="button"
            className="swatch"
            style={swatch(c)}
            aria-label={toHex(c)}
            title={toHex(c)}
            aria-pressed={c === color}
            onClick={() => set(c)}
            onContextMenu={e => {
              e.preventDefault()
              set(c, 'secondary')
            }}
          />
        ))}
      </div>
    </>
  )
}
