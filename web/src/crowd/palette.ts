import { INK } from './formation.ts'

export type Theme = 'light' | 'dark'
type Rgb = [number, number, number]

/** The four inks of colour printing, one per check. The product is paint; here every colour is a problem, except the green of an item that is back in line. */
const INKS: Record<Theme, { calm: Rgb; checks: [Rgb, Rgb, Rgb, Rgb]; strong: Rgb; soft: Rgb; faint: Rgb; mark: Rgb; back: Rgb; pale: Rgb; paper: Rgb }> = {
  light: {
    calm: [178, 185, 196],
    checks: [
      [230, 0, 118],
      [245, 145, 0],
      [0, 152, 222],
      [18, 20, 26],
    ],
    strong: [18, 20, 26],
    soft: [120, 128, 142],
    faint: [222, 226, 232],
    mark: [18, 20, 26],
    back: [0, 122, 51],
    pale: [242, 145, 195],
    paper: [255, 255, 255],
  },
  dark: {
    calm: [98, 107, 124],
    checks: [
      [255, 66, 152],
      [255, 200, 52],
      [64, 194, 255],
      [250, 250, 252],
    ],
    strong: [244, 246, 250],
    soft: [150, 158, 174],
    faint: [54, 60, 72],
    mark: [255, 255, 255],
    back: [31, 181, 31],
    pale: [138, 52, 92],
    paper: [24, 27, 35],
  },
}

export interface Palette {
  /** 32 colours, RGBA. */
  rgba: Uint8Array
  paper: Rgb
}

export function palette(theme: Theme): Palette {
  const p = INKS[theme]
  const rgba = new Uint8Array(32 * 4).fill(255)
  const set = (i: number, c: Rgb) => rgba.set(c.map(Math.round), 4 * i)
  set(INK.calm, p.calm)
  for (let k = 1; k < 16; k++) {
    const used = p.checks.filter((_, b) => (k >> b) & 1)
    // On paper inks darken each other; light on a dark screen averages.
    const mixed = [0, 1, 2].map((c) =>
      theme === 'light' ? used.reduce((x, ink) => (x * ink[c]) / 255, 255) : used.reduce((x, ink) => x + ink[c], 0) / used.length,
    ) as Rgb
    set(k, mixed)
  }
  set(INK.strong, p.strong)
  set(INK.soft, p.soft)
  set(INK.faint, p.faint)
  set(INK.mark, p.mark)
  set(INK.back, p.back)
  set(INK.pale, p.pale)
  return { rgba, paper: p.paper }
}
