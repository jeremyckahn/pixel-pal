import { create } from 'zustand'

/** `unsaved` only occurs when embedded, where saving is up to the user. */
export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'failed'
export const useSaveStatus = create<{ status: SaveStatus }>()(() => ({ status: 'saved' }))
