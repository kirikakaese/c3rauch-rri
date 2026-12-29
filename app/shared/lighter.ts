// The lighter that stands for a person. Drawn as an SVG string so the app and the site script share it.
// It contains only fixed shapes and numbers, never text from users.
// The order of COLORS is part of saved drawings (a digit per pixel): never reorder, only change shades.
export const COLORS = {
  red: '#d93a26', blue: '#2f7fd0', yellow: '#f0b429', green: '#2f9a5f', white: '#e6e3db',
  black: '#33363c', pink: '#ea7ba2', teal: '#1b9494', orange: '#ee7420', violet: '#7f62c4',
}
export type Color = keyof typeof COLORS
export const CAPS = { steel: '#a5a9b0', gold: '#d3a53a', copper: '#c0714a', black: '#3a3d44' }
export type Cap = keyof typeof CAPS
/** Foot, lower part, middle, tip. */
export const FLAMES = {
  fire: ['#4d8dff', '#ffb347', '#ffd879', '#ff8a2b'], blue: ['#2b4bd6', '#3f9bff', '#a5dcff', '#4d6dff'], green: ['#1b9494', '#4fd06a', '#c6f59a', '#2f9a5f'],
  pink: ['#7f62c4', '#ff7eb0', '#ffc4dc', '#ea4c93'], violet: ['#2f4fd0', '#a47cff', '#d9c4ff', '#7f4fe0'], white: ['#7fa4d8', '#dfe8f5', '#ffffff', '#b9c6da'],
}
export type Flame = keyof typeof FLAMES
export const PATTERNS = {
  plain: '',
  stripes: '<path fill="#fff" opacity=".85" d="M20 150l60-34v14l-60 34zM20 174l60-34v7l-60 34z"/>',
  dot: '<circle cx="50" cy="160" r="19" fill="#f4f1e8"/><circle cx="50" cy="160" r="13" fill="none" stroke="#1c1d20" stroke-width="3"/><path d="M50 151v9l6 5" stroke="#1c1d20" stroke-width="3" fill="none" stroke-linecap="round"/>',
  check: '<path fill="#17181a" d="' + [0, 1, 2, 3].flatMap(y => [0, 1, 2, 3, 4].filter(x => (x + y) % 2).map(x => `M${20 + x * 12} ${140 + y * 12}h12v12h-12z`)).join('') + '"/>',
  label: '<path fill="#f4f1e8" d="M20 138h60v44H20z"/><path d="M28 150h30M28 159h42M28 168h22" stroke="#1c1d20" stroke-width="3"/>',
  bolt: '<path d="M56 128l-22 34h14l-6 28 24-37H51z" fill="#fff4cf"/>',
  heart: '<path d="M50 178c-24-15-22-34-10-34 6 0 9 4 10 8 1-4 4-8 10-8 12 0 14 19-10 34z" fill="#fff"/>',
  wave: '<path d="M20 160q10-12 20 0t20 0 20 0M20 174q10-12 20 0t20 0 20 0" stroke="#fff" stroke-width="5" fill="none"/>',
}
export type Pattern = keyof typeof PATTERNS
/** The five 40C3 colours as rows of blocks, thick at both ends of the body and thinning out towards the logo. */
const BLOCKS = ['#75b54b', '#13aea3', '#f28931', '#eb5d9d', '#999fcd']
const blocks = [[0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4], [0, 1, 3, 4], [0, 4]].flatMap((row, y) => row.map(x =>
  `<path fill="${BLOCKS[(x + y) % 5]}" d="M${20 + x * 12} ${92 + y * 8}h12v8h-12zM${68 - x * 12} ${226 - y * 8}h12v8h-12z"/>`)).join('')
/** Comes with the Wrapped, for people who were there. Not in PATTERNS: one more there would change the lighter everyone got from their nickname. */
export const SPECIAL = {
  '40c3': '<path fill="#031202" d="M20 92h60v142H20z"/>' + blocks
    + '<path fill="#dfeed5" transform="translate(27.6 130.6) scale(.663)" d="M52,18.2l6.3-6.3-3.2-3.2-7.2,7.2q-5.9-3.5-11.8-6.9V0h-4.5v9q-5.9,3.5-11.8,6.9l-7.2-7.2-3.3,3.2,6.4,6.4Q7.8,22.8,0,27.4q16.9,9.8,33.8,19.6,16.9-9.8,33.8-19.6-7.8-4.6-15.6-9.2h0ZM33.8,37.5c-5.6,0-10.1-4.5-10.1-10.1s4.5-10.2,10.1-10.2,10.2,4.6,10.2,10.2S39.4,37.5,33.8,37.5ZM31.1,51.8l-14.6-8.5v36.7l14.6,8.4S31.1,51.8,31.1,51.8ZM26.9,68.3v9.2c-1.1-.5-2.2-1.1-3.3-1.7-1.2-.6-2.3-1.2-3.3-1.9v-17.5c1.1.6,2.2,1.2,3.3,1.8,1.1.6,2.2,1.2,3.3,1.8v8.3h0ZM53.1,47.2v6.4c1.7-1.2,3.5-2.5,5.4-3.8q2.7-2.1,5.2-4.1c0,2.3,0,3.4,0,5.7q-4.4,2.7-8.7,5.4c0,2.4,0,4.8.1,7.1,2.9-1.8,5.8-3.5,8.7-5.3,0,2.3,0,3.4.1,5.6q-2.1.9-4.3,1.8c-2.2.9-4.4,1.8-6.6,2.7v10l14.6-8.5c0-12.2,0-24.4,0-36.6l-14.5,8.4v5.2h0ZM12.6,53.6c-.8.3-1.7.6-2.6.9-.8.3-1.7.6-2.5.8,0,1.8-.1,3.7-.2,5.5-1.8-1-2.7-1.5-4.5-2.6q1.7-6.3,3.5-12.7,1-3.4,2-6.9L0,33.8v33c1.4.8,2.8,1.5,4.1,2.3.9.5,1.9,1,2.8,1.5-.1,1.5-.2,2.5-.2,3.7l5.9,3.5v-24.2h0ZM40.5,77.6q0-9.2,0-18.3c3-1.4,5.9-2.8,8.8-4.2v-11l-13.1,7.6v36.7l13.1-7.6v-10.8c-2.9,2.6-5.8,5.1-8.8,7.6h0Z"/>',
}

/** `art` is a sticker name or a drawing: one character per pixel, a digit for a colour, "-" for empty. */
export type Design = { color: Color; cap: Cap; art: string; round?: boolean; flame?: Flame }
// The body is 60 wide, so the pixels are a little under 6. The drawing sits around the middle of the body, like the stickers.
export const COLS = 11, ROWS = 12, PIXEL = 60 / COLS, TOP = 162 - ROWS * PIXEL / 2, BLANK = '-'.repeat(COLS * ROWS)
/** Drawings were 10 wide at first. This adds the empty column on the right; anything else comes back unchanged. */
export const widened = (design: string) => design.replace(/(?<=\.)[-\d]{120}(?=\.|$)/, art => art.replace(/.{10}/g, '$&-'))
export const isDrawing = (art: string) => /^[-\d]+$/.test(art) && art.length === BLANK.length
export const designText = (d: Design) => `${d.color}.${d.cap}.${d.art}${d.round ? '.round' : ''}${d.flame && d.flame !== 'fire' ? '.' + d.flame : ''}`
/** Reads a saved design. Anything unknown gives null, so nothing a user sends reaches the SVG as text. */
export function parseDesign(s: string): Design | null {
  const [color = '', cap = '', art = '', ...more] = s.split('.'), round = more[0] === 'round' && more.shift(), [flame, ...rest] = more
  return !rest.length && (flame === undefined || Object.hasOwn(FLAMES, flame)) && Object.hasOwn(COLORS, color) && Object.hasOwn(CAPS, cap) && (Object.hasOwn(PATTERNS, art) || Object.hasOwn(SPECIAL, art) || isDrawing(art))
    ? { color: color as Color, cap: cap as Cap, art, ...(round && { round: true }), ...(flame && { flame: flame as Flame }) } : null
}
const px = (n: number) => Math.round(n * 100) / 100
const drawing = (art: string) => Object.values(COLORS).map((c, i) => {
  let d = ''
  for (const m of art.matchAll(new RegExp(`${i}+`, 'g')))
    // A run may wrap into the next row, so cut it at row ends.
    for (let at = m.index, end = at + m[0].length; at < end;) {
      const n = Math.min(end - at, COLS - at % COLS)
      // A hair larger than its cell: pixels that do not sit on whole numbers would otherwise show seams.
      d += `M${px(20 + at % COLS * PIXEL)} ${px(TOP + Math.floor(at / COLS) * PIXEL)}h${px(n * PIXEL + .1)}v${px(PIXEL + .1)}h-${px(n * PIXEL + .1)}z`
      at += n
    }
  return d && `<path fill="${c}" d="${d}"/>`
}).join('')

export function lighterFor(handle: string): Design {
  let h = 2166136261
  for (const c of handle.toLowerCase()) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = (h ^ (h >>> 15)) >>> 0
  const colors = Object.keys(COLORS) as Color[], patterns = Object.keys(PATTERNS) as Pattern[]
  return { color: colors[h % colors.length]!, cap: 'steel', art: patterns[Math.floor(h / 97) % patterns.length]! }
}

const mix = (hex: string, to: number, a: number) =>
  '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - a) + to * a).toString(16).padStart(2, '0')).join('')
const gradient = (id: string, attrs: string, stops: [number, string, number?][]) =>
  `<linearGradient id="${id}" ${attrs}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`

/** Gradients shared by all lighters on a page. */
export const lighterDefs = (colors = Object.keys(COLORS) as Color[]) => colors.map(n => {
  const c = COLORS[n]
  return gradient(`l-${n}`, 'x2="1"', [[0, mix(c, 0, .5)], [.12, mix(c, 0, .12)], [.5, c], [.82, mix(c, 0, .1)], [1, mix(c, 0, .58)]])
    + gradient(`e-${n}`, 'x2="1"', [[0, mix(c, 0, .45)], [.2, mix(c, 255, .34)], [.6, mix(c, 255, .22)], [1, mix(c, 0, .45)]])
}).join('')
  + Object.entries(CAPS).map(([n, c]) => gradient(`m-${n}`, 'x2="1"', [[0, mix(c, 0, .45)], [.18, mix(c, 255, .75)], [.34, c], [.62, mix(c, 255, .5)], [1, mix(c, 0, .55)]])).join('')
  + Object.entries(FLAMES).map(([n, [foot, low, mid, tip]]) => gradient(`f-${n}`, 'x1="0" y1="1" x2="0" y2="0"', [[0, foot, .85], [.16, low], [.55, mid], [1, tip, .9]])
    + `<radialGradient id="g-${n}"><stop offset="0" stop-color="${low}" stop-opacity=".55"/><stop offset="1" stop-color="${low}" stop-opacity="0"/></radialGradient>`).join('')
  + '<clipPath id="l-body"><rect x="20" y="92" width="60" height="142" rx="13"/></clipPath><clipPath id="l-round"><path d="M20 92h60v134q0 8-30 8t-30-8z"/></clipPath>'

// Two tops: a flat lighter with a hood, and a round one with a slim chimney, a big wheel and a coloured thumb lever.
const flatTop = (cap: Cap) => '<path d="M34 38h12v14H34z" fill="#8b8f96"/><circle cx="64" cy="42" r="14" fill="#2b2d31"/><circle cx="64" cy="42" r="12.5" fill="none" stroke="#9a9ea5" stroke-width="3" stroke-dasharray="2 2" class="wheel"/><circle cx="64" cy="42" r="5" fill="#74787f"/>'
  + `<path d="M74 54h11q3 0 3 3v8q0 3-3 3H74z" fill="#1d1e21"/><path d="M26 60q0-10 9-11l26 6q13 3 13 9v32H26z" fill="url(#m-${cap})"/><path d="M34 62h10M34 69h10" stroke="#3b3e44" stroke-width="2.6" stroke-linecap="round"/>`
const roundTop = (cap: Cap, color: Color) => `<path d="M62 76V62q10-10 25-8 5 1 4 6-3 10-13 16z" fill="${mix(COLORS[color], 0, .3)}"/><path d="M67 62q8-6 19-5" stroke="#fff" stroke-opacity=".35" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
  + '<circle cx="61" cy="50" r="16" fill="#2b2d31"/><circle cx="61" cy="50" r="14.2" fill="none" stroke="#9a9ea5" stroke-width="3.4" stroke-dasharray="1.6 1.6" class="wheel"/><circle cx="61" cy="50" r="8.5" fill="#8b8f96"/><circle cx="61" cy="50" r="3" fill="#3b3e44"/>'
  + `<path d="M31 78V41q0-4 4-4h10q4 0 4 4v37z" fill="url(#m-${cap})"/><circle cx="40" cy="49" r="2.4" fill="#3b3e44"/><circle cx="40" cy="58" r="2.4" fill="#3b3e44"/>`
  + `<path d="M22 80q0-6 6-6h44q6 0 6 6v14H22z" fill="url(#m-${cap})"/><path d="M22 86h56" stroke="#000" stroke-opacity=".28" stroke-width="2"/>`

export const LIGHTER_BOX = '0 -50 100 290'
/** Fly off the wheel when a lighter is lit. */
export const SPARKS = '<path class="sparks" fill="#ffd879" d="M20 6h7v7h-7zM36-8h5v5h-5zM58-2h7v7h-7zM78 8h5v5h-5zM88 24h6v6h-6zM12 24h5v5h-5z"/>'
/** `fuel` runs from 0 to 1, the flame shrinks with it. A lit lighter means "here now". */
export function lighterShapes({ color, cap, art, round, flame = 'fire' }: Design, fuel: number, lit: boolean) {
  const top = Math.round(100 + (1 - Math.max(0, Math.min(1, fuel))) * 122)
  return (lit ? `<g class="flame"><g transform="translate(40 34) scale(${px(.55 + .45 * Math.max(0, Math.min(1, fuel)))}) translate(-40 -34)"><ellipse cx="40" cy="0" rx="58" ry="50" fill="url(#g-${flame})"/><path d="M40 34C24 28 25 8 33-8 38-18 40-28 40-42c9 14 18 26 18 46 0 16-7 27-18 30z" fill="url(#f-${flame})"/><path d="M41 32c-7-3-8-14-3-24 5 6 9 12 9 18 0 3-2 5-6 6z" fill="#fff6dc" opacity=".85"/></g></g>` : '')
    + (round ? roundTop(cap, color) : flatTop(cap))
    + `<g clip-path="url(#${round ? 'l-round' : 'l-body'})"><path d="M20 92h60v142H20z" fill="url(#e-${color})"/><path d="M20 ${top}h60v140H20z" fill="url(#l-${color})"/><ellipse cx="50" cy="${top}" rx="30" ry="2.6" fill="${mix(COLORS[color], 255, .45)}"/>${isDrawing(art) ? drawing(art) : { ...PATTERNS, ...SPECIAL }[art as Pattern]}`
    // It covers the fuel, so the empty part gets lighter instead.
    + (Object.hasOwn(SPECIAL, art) ? `<path d="M20 92h60v${top - 92}H20z" fill="#fff" opacity=".22"/>` : '')
    + '<rect x="27" y="98" width="6" height="128" rx="3" fill="#fff" opacity=".34"/><path d="M72 98h2v128h-2z" fill="#fff" opacity=".14"/><path d="M20 224h60v10H20z" opacity=".28"/><path d="M20 92h60v5H20z" opacity=".25"/></g>'
}
