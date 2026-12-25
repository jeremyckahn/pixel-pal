import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { pack, type Color } from '../core/color.ts'
import { PRESET_PALETTES, type Palette } from '../core/palettes.ts'
import { newId } from '../core/sprite.ts'
import type { PaintTool } from '../core/stroke.ts'

export type ToolId = PaintTool | 'picker' | 'move' | 'select' | 'lasso' | 'wand' | 'pan'

export interface ToolOptions {
  size: number
  filled: boolean
  contiguous: boolean
  pixelPerfect: boolean
  constrain: boolean
  darken: boolean
  mirrorX: boolean
  mirrorY: boolean
  wrap: boolean
}

export const MAX_BRUSH = 32

interface Settings {
  tool: ToolId
  options: ToolOptions
  primary: Color
  secondary: Color
  paletteId: string
  customPalettes: Palette[]
  grid: boolean
  onionSkin: boolean
  tiled: boolean
  /** Off: one finger pans, only a stylus or mouse draws. */
  fingerDraws: boolean
}

export const useSettings = create<Settings>()(
  persist(
    (): Settings => ({
      tool: 'pen',
      options: {
        size: 1,
        filled: false,
        contiguous: true,
        pixelPerfect: false,
        constrain: false,
        darken: false,
        mirrorX: false,
        mirrorY: false,
        wrap: false,
      },
      primary: pack(0x1a, 0x1c, 0x2c),
      secondary: 0,
      paletteId: PRESET_PALETTES[0].id,
      customPalettes: [],
      grid: true,
      onionSkin: false,
      tiled: false,
      fingerDraws: true,
    }),
    {
      name: 'pixel-pal:settings',
      merge: (saved, defaults) => {
        const s = (saved ?? {}) as Partial<Settings>
        return { ...defaults, ...s, options: { ...defaults.options, ...s.options } }
      },
    },
  ),
)

const { setState: set, getState: get } = useSettings

export const setOption = <K extends keyof ToolOptions>(key: K, value: ToolOptions[K]) =>
  set(s => ({ options: { ...s.options, [key]: value } }))

export const swapColors = () => set(s => ({ primary: s.secondary, secondary: s.primary }))

export const allPalettes = (s: Settings) => [...PRESET_PALETTES, ...s.customPalettes]

export const currentPalette = (s: Settings): Palette =>
  allPalettes(s).find(p => p.id === s.paletteId) ?? PRESET_PALETTES[0]

export function addPalette(name: string, colors: Color[]) {
  const palette = { id: newId(), name, colors }
  set(s => ({ customPalettes: [...s.customPalettes, palette], paletteId: palette.id }))
}

/** Edit the current palette. Presets are copied first, never changed. */
export function editPalette(change: (colors: Color[]) => Color[]) {
  const current = currentPalette(get())
  const isCustom = get().customPalettes.some(p => p.id === current.id)
  if (!isCustom) return addPalette(`${current.name} (edited)`, change(current.colors))
  set(s => ({
    customPalettes: s.customPalettes.map(p =>
      p.id === current.id ? { ...p, colors: change(p.colors) } : p,
    ),
  }))
}

export const deletePalette = (id: string) =>
  set(s => ({
    customPalettes: s.customPalettes.filter(p => p.id !== id),
    paletteId: PRESET_PALETTES[0].id,
  }))
