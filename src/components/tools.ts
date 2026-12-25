import {
  Blend,
  Circle,
  Eraser,
  Hand,
  Lasso,
  Move,
  PaintBucket,
  Pencil,
  Pipette,
  Slash,
  Square,
  SquareDashed,
  SunMedium,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react'
import type { ToolId } from '../state/settings.ts'

/** Shortcut letters follow Piskel's so muscle memory carries over. */
export const TOOLS: { id: ToolId; name: string; key: string; icon: LucideIcon }[] = [
  { id: 'pen', name: 'Pen', key: 'P', icon: Pencil },
  { id: 'eraser', name: 'Eraser', key: 'E', icon: Eraser },
  { id: 'fill', name: 'Fill', key: 'B', icon: PaintBucket },
  { id: 'picker', name: 'Pick color', key: 'O', icon: Pipette },
  { id: 'line', name: 'Line', key: 'L', icon: Slash },
  { id: 'rect', name: 'Rectangle', key: 'R', icon: Square },
  { id: 'ellipse', name: 'Ellipse', key: 'C', icon: Circle },
  { id: 'shade', name: 'Lighten and darken', key: 'U', icon: SunMedium },
  { id: 'dither', name: 'Dither', key: 'T', icon: Blend },
  { id: 'move', name: 'Move', key: 'M', icon: Move },
  { id: 'select', name: 'Select rectangle', key: 'S', icon: SquareDashed },
  { id: 'lasso', name: 'Lasso', key: 'H', icon: Lasso },
  { id: 'wand', name: 'Magic wand', key: 'Z', icon: WandSparkles },
  { id: 'pan', name: 'Pan', key: 'G', icon: Hand },
]
