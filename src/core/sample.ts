/** Pal, the mascot: the example project, the logo and the app icons. */
export const PAL_COLORS: Record<string, string> = {
  o: '2b2233',
  c: 'ff7a59',
  l: 'ffb08a',
  d: 'd1495b',
  w: 'ffffff',
  p: 'ffd6c2',
}

export const PAL: string[] = [
  '................',
  '...oo......oo...',
  '..olco....occo..',
  '..occcooooccco..',
  '..olccccccccco..',
  '.olccccccccccco.',
  '.occcccccccccdo.',
  '.occwoccccwocdo.',
  '.occooccccoocdo.',
  '.opccccooccccpo.',
  '.occcccccccccdo.',
  '.occcccccccccdo.',
  '..odcccccccddo..',
  '...oddddddddo...',
  '...oo.oooo.oo...',
  '................',
]

type Rows = string[]
const EMPTY = '................'
const bob = (rows: Rows): Rows => [EMPTY, ...rows.slice(0, 12), ...rows.slice(13)]
const blink = (rows: Rows): Rows =>
  rows.map((r, y) => (y === 7 ? r.replaceAll('wo', 'cc') : r))

/** A short idle loop: breathe, breathe, blink. */
export const PAL_FRAMES: Rows[] = [PAL, PAL, bob(PAL), bob(PAL), PAL, blink(PAL), bob(PAL), bob(PAL)]
