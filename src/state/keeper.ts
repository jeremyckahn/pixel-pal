import type { Sprite } from '../core/sprite.ts'

/** Who keeps the user's files: this device, or the app Pixel Pal is part of. */
export interface Keeper {
  /** What Ctrl S does, in words. */
  saveLabel: string
  /** The status once there is nothing left to save. */
  savedLabel: string
  save(): void
  /** Show a sprite that isn't a stored file yet. `store` it straight away if asked. */
  openNew(sprite: Sprite, store?: boolean): Promise<void>
}

let current: Keeper | null = null

/** Chosen once, before anything renders. */
export const setKeeper = (keeper: Keeper) => {
  current = keeper
}

export function keeper(): Keeper {
  if (!current) throw new Error('Nothing keeps the files yet.')
  return current
}
