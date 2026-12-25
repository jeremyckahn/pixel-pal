import { create } from 'zustand'

export type PanelId = 'color' | 'layers' | 'transform' | 'preview'
export type DialogId = 'new' | 'projects' | 'export' | 'resize' | 'shortcuts'

interface Ui {
  /** Which panel is open as a drawer on small screens. */
  panel: PanelId | null
  dialog: DialogId | null
  /** An image awaiting a decision on how to slice it. */
  pendingImage: File | null
  toast: { id: number; text: string } | null
  playing: boolean
}

export const useUi = create<Ui>()(() => ({
  panel: null,
  dialog: null,
  pendingImage: null,
  toast: null,
  playing: true,
}))

const { setState: set } = useUi

export const openDialog = (dialog: DialogId | null) => set({ dialog, panel: null })
export const togglePanel = (panel: PanelId) =>
  set(s => ({ panel: s.panel === panel ? null : panel }))

let toastId = 0
export function toast(text: string) {
  const id = ++toastId
  set({ toast: { id, text } })
  setTimeout(() => set(s => (s.toast?.id === id ? { toast: null } : s)), 4000)
}

export const toastError = (error: unknown) =>
  toast(error instanceof Error ? error.message : 'Something went wrong.')
