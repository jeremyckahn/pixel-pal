/** The public types of the npm package. This file must not import anything. */

/** A sprite to edit: an editable document, or a flat picture. */
export type SpriteFile =
  | {
      /** Used if the document has no name of its own. */
      name: string
      /** The text of a `.piskel` file. */
      piskel: string
    }
  | {
      name: string
      /** The bytes of a PNG, or any other image the browser can read. */
      image: Uint8Array
    }

/** A sprite as saved: the editable document and the finished picture. */
export interface SavedSprite {
  /** The text of a `.piskel` file, with every layer and frame. */
  piskel: string
  /** The frames side by side in one row, layers flattened, as PNG bytes. */
  png: Uint8Array<ArrayBuffer>
  /** Size of one frame. */
  width: number
  height: number
  /** How many frames are in `png`; skipped frames are left out. */
  frames: number
}

/** Must not wait for another `open` or `save`: those wait for this one. */
export type SaveHandler = (sprite: SavedSprite) => void | Promise<void>
