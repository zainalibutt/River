import type { Card } from '@river/engine'

/**
 * The Night Train's own pack, drawn in code. Big indices, because on the felt a card is a few
 * dozen pixels tall; real pips and a full court, because in a close-up it is not. Every face reads
 * the same whichever way up it lands. The court are the people of the line: the porter, the
 * singer and the stationmaster, one set for each suit.
 */

export const FACE = { w: 500, h: 700 }
type G = CanvasRenderingContext2D
type Suit = Card['suit']

const INK: Readonly<Record<Suit, string>> = {
  s: '#15161c',
  h: '#b3202c',
  d: '#1f5a9c',
  c: '#14643c',
}
const GOLD = '#c1924a'
const PAPER = '#fbf6ec'

/** A suit's mark, `size` tall and centred. Paths, not type, so it is the same on every machine. */
export function mark(g: G, suit: Suit, x: number, y: number, size: number, turned = false) {
  g.save()
  g.translate(x, y)
  if (turned) g.rotate(Math.PI)
  g.scale(size / 100, size / 100)
  g.beginPath()
  if (suit === 'h') {
    g.moveTo(0, 48)
    g.bezierCurveTo(-12, 26, -46, 8, -46, -20)
    g.bezierCurveTo(-46, -44, -12, -54, 0, -24)
    g.bezierCurveTo(12, -54, 46, -44, 46, -20)
    g.bezierCurveTo(46, 8, 12, 26, 0, 48)
  } else if (suit === 'd') {
    g.moveTo(0, -50)
    g.quadraticCurveTo(16, -20, 37, 0)
    g.quadraticCurveTo(16, 20, 0, 50)
    g.quadraticCurveTo(-16, 20, -37, 0)
    g.quadraticCurveTo(-16, -20, 0, -50)
  } else if (suit === 's') {
    g.moveTo(0, -50)
    g.bezierCurveTo(10, -26, 45, -8, 45, 16)
    g.bezierCurveTo(45, 38, 16, 42, 5, 20)
    g.quadraticCurveTo(7, 40, 19, 49)
    g.lineTo(-19, 49)
    g.quadraticCurveTo(-7, 40, -5, 20)
    g.bezierCurveTo(-16, 42, -45, 38, -45, 16)
    g.bezierCurveTo(-45, -8, -10, -26, 0, -50)
  } else {
    g.arc(0, -25, 23, 0, Math.PI * 2)
    g.moveTo(1, 11)
    g.arc(-23, 11, 23, 0, Math.PI * 2)
    g.moveTo(46, 11)
    g.arc(23, 11, 23, 0, Math.PI * 2)
    g.moveTo(6, 8)
    g.quadraticCurveTo(6, 40, 19, 49)
    g.lineTo(-19, 49)
    g.quadraticCurveTo(-6, 40, -6, 8)
    g.lineTo(0, -20)
  }
  g.fill('nonzero')
  g.restore()
}

/** Where the pips of a number stand, in columns and rows of the middle of the card. */
const [L, C, R] = [178, 250, 322]
export const PIPS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  '2': [
    [C, 0],
    [C, 1],
  ],
  '3': [
    [C, 0],
    [C, 0.5],
    [C, 1],
  ],
  '4': [
    [L, 0],
    [R, 0],
    [L, 1],
    [R, 1],
  ],
  '5': [
    [L, 0],
    [R, 0],
    [C, 0.5],
    [L, 1],
    [R, 1],
  ],
  '6': [
    [L, 0],
    [R, 0],
    [L, 0.5],
    [R, 0.5],
    [L, 1],
    [R, 1],
  ],
  '7': [
    [L, 0],
    [R, 0],
    [C, 0.25],
    [L, 0.5],
    [R, 0.5],
    [L, 1],
    [R, 1],
  ],
  '8': [
    [L, 0],
    [R, 0],
    [C, 0.25],
    [L, 0.5],
    [R, 0.5],
    [C, 0.75],
    [L, 1],
    [R, 1],
  ],
  '9': [
    [L, 0],
    [R, 0],
    [L, 1 / 3],
    [R, 1 / 3],
    [C, 0.5],
    [L, 2 / 3],
    [R, 2 / 3],
    [L, 1],
    [R, 1],
  ],
  T: [
    [L, 0],
    [R, 0],
    [C, 1 / 6],
    [L, 1 / 3],
    [R, 1 / 3],
    [L, 2 / 3],
    [R, 2 / 3],
    [C, 5 / 6],
    [L, 1],
    [R, 1],
  ],
}

/** Draw it, then draw it again the other way up. */
function twice(g: G, draw: () => void) {
  draw()
  g.save()
  g.translate(FACE.w, FACE.h)
  g.rotate(Math.PI)
  draw()
  g.restore()
}

function poly(g: G, colour: string, ...points: readonly (readonly [number, number])[]) {
  g.fillStyle = colour
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.closePath()
  g.fill()
}

const CLOTH: Readonly<
  Record<Suit, readonly [coat: string, trim: string, skin: string, hair: string]>
> = {
  s: ['#1b2036', '#8f9bb8', '#7a4a30', '#17120f'],
  h: ['#7d1524', '#e7b9a4', '#e8b691', '#5b2414'],
  d: ['#1d4c80', '#b9cfe2', '#c98f63', '#241712'],
  c: ['#12492f', '#a9c7a4', '#a4693f', '#cfc6ba'],
}

/** Head and shoulders, down to the middle of the card where the other one begins. */
function figure(g: G, rank: string, suit: Suit) {
  const [coat, trim, skin, hair] = CLOTH[suit]
  g.save()
  g.beginPath()
  g.rect(118, 74, 264, 276)
  g.clip()
  // Lamplight behind them.
  for (let i = 0; i < 24; i++) {
    const a = Math.PI + (i * Math.PI) / 24
    poly(
      g,
      i % 2 ? '#f3e2bd' : '#f8edd4',
      [250, 214],
      [250 + Math.cos(a) * 420, 214 + Math.sin(a) * 420],
      [250 + Math.cos(a + Math.PI / 24) * 420, 214 + Math.sin(a + Math.PI / 24) * 420],
    )
  }
  poly(g, '#f3e2bd', [118, 214], [382, 214], [382, 350], [118, 350])
  const queen = rank === 'Q'
  const king = rank === 'K'
  if (queen) {
    // A long bob behind the neck.
    g.fillStyle = hair
    g.beginPath()
    g.moveTo(196, 176)
    g.bezierCurveTo(180, 96, 320, 96, 304, 176)
    g.bezierCurveTo(322, 226, 312, 258, 292, 262)
    g.lineTo(208, 262)
    g.bezierCurveTo(188, 258, 178, 226, 196, 176)
    g.fill()
  }
  // Shoulders in panels, neck, and what is worn at the throat.
  poly(g, coat, [104, 350], [128, 292], [204, 262], [250, 256], [296, 262], [372, 292], [396, 350])
  poly(g, 'rgba(0,0,0,0.22)', [250, 256], [296, 262], [372, 292], [396, 350], [250, 350])
  poly(g, skin, [226, 220], [274, 220], [280, 268], [250, queen ? 318 : 286], [220, 268])
  poly(g, 'rgba(40,10,0,0.2)', [226, 236], [274, 236], [277, 252], [250, 264], [223, 252])
  if (queen) {
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.12 + (i * 0.76) / 8)
      g.fillStyle = GOLD
      g.beginPath()
      g.arc(250 + Math.cos(a) * 34, 258 + Math.sin(a) * 34, i === 4 ? 8 : 5, 0, Math.PI * 2)
      g.fill()
    }
    poly(g, trim, [128, 292], [204, 262], [250, 350], [190, 350])
    poly(g, trim, [372, 292], [296, 262], [250, 350], [310, 350])
    poly(g, 'rgba(0,0,0,0.16)', [372, 292], [296, 262], [250, 350], [310, 350])
  } else {
    poly(g, '#fbf6ec', [218, 262], [282, 262], [250, 350])
    poly(g, trim, [206, 260], [222, 254], [250, 350], [214, 326])
    poly(g, trim, [294, 260], [278, 254], [250, 350], [286, 326])
    poly(g, coat, [250, 280], [228, 268], [228, 294])
    poly(g, coat, [250, 280], [272, 268], [272, 294])
    // Braid on the shoulders, more of it the further up the line.
    for (let i = 0; i < (king ? 4 : 2); i++)
      for (const s of [-1, 1]) {
        g.strokeStyle = GOLD
        g.lineWidth = 5
        g.beginPath()
        g.moveTo(250 + s * (78 + i * 13), 276 + i * 5)
        g.lineTo(250 + s * (92 + i * 13), 318 + i * 5)
        g.stroke()
      }
  }
  // The face: one side lit, one side not.
  g.fillStyle = skin
  g.beginPath()
  g.moveTo(208, 168)
  g.bezierCurveTo(208, 118, 292, 118, 292, 168)
  g.bezierCurveTo(292, 206, 272, 242, 250, 244)
  g.bezierCurveTo(228, 242, 208, 206, 208, 168)
  g.fill()
  g.fillStyle = 'rgba(40,10,0,0.17)'
  g.beginPath()
  g.moveTo(250, 128)
  g.bezierCurveTo(278, 130, 292, 146, 292, 168)
  g.bezierCurveTo(292, 206, 272, 242, 250, 244)
  g.lineTo(250, 212)
  g.lineTo(260, 202)
  g.lineTo(250, 172)
  g.fill()
  for (const s of [-1, 1]) {
    // Heavy lids, a long lash and a brow like a pen stroke.
    g.strokeStyle = '#1c1210'
    g.lineWidth = queen ? 5 : 4
    g.beginPath()
    g.moveTo(250 + s * 12, 178)
    g.quadraticCurveTo(250 + s * 22, 170, 250 + s * (queen ? 36 : 32), 174)
    g.stroke()
    g.fillStyle = '#1c1210'
    g.beginPath()
    g.arc(250 + s * 22, 178, 4.4, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = king && suit === 'c' ? hair : '#241612'
    g.lineWidth = king ? 7 : 5
    g.beginPath()
    g.moveTo(250 + s * 9, 164)
    g.quadraticCurveTo(250 + s * 24, 153, 250 + s * 38, 163)
    g.stroke()
  }
  poly(
    g,
    queen ? '#b3202c' : 'rgba(110,30,20,0.75)',
    [236, 219],
    [245, 215],
    [250, 218],
    [255, 215],
    [264, 219],
    [250, queen ? 229 : 224],
  )
  if (queen) {
    g.fillStyle = hair
    g.beginPath()
    g.moveTo(200, 186)
    g.bezierCurveTo(188, 104, 312, 104, 300, 186)
    g.bezierCurveTo(296, 150, 276, 142, 236, 134)
    g.bezierCurveTo(218, 142, 206, 158, 200, 186)
    g.fill()
    // A fan of a headpiece.
    for (let i = -3; i <= 3; i++) {
      const a = -Math.PI / 2 + i * 0.27
      const long = 62 - Math.abs(i) * 7
      poly(
        g,
        i % 2 ? GOLD : coat,
        [250 + Math.cos(a - 0.11) * 14, 138 + Math.sin(a - 0.11) * 14],
        [250 + Math.cos(a) * long, 138 + Math.sin(a) * long],
        [250 + Math.cos(a + 0.11) * 14, 138 + Math.sin(a + 0.11) * 14],
      )
    }
    g.fillStyle = '#fbf6ec'
    for (const s of [-1, 1]) {
      g.beginPath()
      g.arc(250 + s * 46, 206, 6, 0, Math.PI * 2)
      g.fill()
    }
  } else {
    // A cap: flat for the porter, tall and braided for the man in charge.
    const top = king ? 92 : 112
    poly(g, hair, [205, 176], [205, 142], [220, 142], [214, 176])
    poly(g, hair, [295, 176], [295, 142], [280, 142], [286, 176])
    poly(g, coat, [200, 146], [king ? 188 : 206, top], [king ? 312 : 294, top], [300, 146])
    poly(g, 'rgba(0,0,0,0.22)', [250, 146], [250, top], [king ? 312 : 294, top], [300, 146])
    poly(g, king ? GOLD : trim, [200, 146], [199, 130], [301, 130], [300, 146])
    poly(g, '#14100f', [196, 146], [304, 146], [286, 157], [214, 157])
    g.fillStyle = king ? '#fbf6ec' : GOLD
    mark(g, suit, 250, king ? 111 : 122, king ? 26 : 18)
    if (king) {
      g.fillStyle = hair
      g.beginPath()
      g.moveTo(208, 184)
      g.quadraticCurveTo(216, 212, 250, 206)
      g.quadraticCurveTo(284, 212, 292, 184)
      g.quadraticCurveTo(296, 246, 250, 272)
      g.quadraticCurveTo(204, 246, 208, 184)
      g.fill()
      poly(g, 'rgba(110,30,20,0.85)', [238, 221], [262, 221], [250, 228])
    }
  }
  g.restore()
}

/** Rank letters as they are printed: a ten is written out. */
const written = (rank: string) => (rank === 'T' ? '10' : rank)

export function drawFace(g: G, card: Card) {
  const { rank, suit } = card
  const ink = INK[suit]
  const stock = g.createLinearGradient(0, 0, FACE.w, FACE.h)
  stock.addColorStop(0, '#fffbf3')
  stock.addColorStop(1, PAPER)
  g.fillStyle = stock
  g.fillRect(0, 0, FACE.w, FACE.h)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  const court = rank === 'J' || rank === 'Q' || rank === 'K'
  if (court) {
    twice(g, () => figure(g, rank, suit))
    g.strokeStyle = GOLD
    g.lineWidth = 7
    g.beginPath()
    g.moveTo(118, 350)
    g.lineTo(382, 350)
    g.stroke()
    g.fillStyle = PAPER
    g.beginPath()
    g.arc(250, 350, 27, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    g.fillStyle = ink
    mark(g, suit, 250, 350, 32)
    g.strokeStyle = ink
    g.lineWidth = 4
    g.strokeRect(118, 74, 264, 552)
    g.strokeStyle = GOLD
    g.lineWidth = 3
    g.strokeRect(109, 65, 282, 570)
  } else if (rank === 'A') {
    // One great mark on a compass of fine lines.
    g.strokeStyle = GOLD
    for (let i = 0; i < 72; i++) {
      const a = (i * Math.PI) / 36
      const [near, far] = [118, i % 6 === 0 ? 168 : i % 3 === 0 ? 152 : 142]
      g.lineWidth = i % 6 === 0 ? 5 : 2.5
      g.beginPath()
      g.moveTo(250 + Math.cos(a) * near, 350 + Math.sin(a) * near)
      g.lineTo(250 + Math.cos(a) * far, 350 + Math.sin(a) * far)
      g.stroke()
    }
    g.lineWidth = 4
    g.beginPath()
    g.arc(250, 350, 110, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = ink
    mark(g, suit, 250, 350, 164)
  } else {
    g.fillStyle = ink
    for (const [x, y] of PIPS[rank] ?? []) mark(g, suit, x, 118 + y * 464, 92, y > 0.5)
  }
  // The index: heavy, narrow, and on paper of its own where the picture comes up to it.
  twice(g, () => {
    g.fillStyle = PAPER
    if (court) g.fillRect(16, 24, 98, 232)
    g.fillStyle = ink
    g.textAlign = 'center'
    g.textBaseline = 'alphabetic'
    g.save()
    g.translate(66, 128)
    g.scale(rank === 'T' ? 0.62 : 0.88, 1)
    g.font = '800 132px "Segoe UI", "Helvetica Neue", Arial, sans-serif'
    g.fillText(written(rank), 0, 0)
    g.restore()
    mark(g, suit, 66, 186, 84)
  })
}

/** The backs: an engraved rose of lines, the way a bank prints a note, on the line's own claret. */
export function drawBack(g: G) {
  g.fillStyle = PAPER
  g.fillRect(0, 0, FACE.w, FACE.h)
  const cloth = g.createLinearGradient(0, 0, 0, FACE.h)
  cloth.addColorStop(0, '#6a1626')
  cloth.addColorStop(0.5, '#4d0f1c')
  cloth.addColorStop(1, '#6a1626')
  g.fillStyle = cloth
  g.fillRect(28, 28, FACE.w - 56, FACE.h - 56)
  g.save()
  g.beginPath()
  g.rect(46, 46, FACE.w - 92, FACE.h - 92)
  g.clip()
  g.strokeStyle = 'rgba(217,170,98,0.55)'
  g.lineWidth = 1.7
  for (let k = 0; k < 13; k++) {
    g.beginPath()
    for (let i = 0; i <= 720; i++) {
      const a = (i * Math.PI) / 360
      const r = 170 + k * 24 + (26 + k * 2) * Math.sin(12 * a + k * 0.52)
      g.lineTo(250 + Math.cos(a) * r, 350 + Math.sin(a) * r)
    }
    g.stroke()
  }
  g.restore()
  g.strokeStyle = '#d9aa62'
  g.lineWidth = 5
  g.strokeRect(46, 46, FACE.w - 92, FACE.h - 92)
  g.lineWidth = 2
  g.strokeRect(56, 56, FACE.w - 112, FACE.h - 112)
  // The line's own badge: a wheel with a star for its spokes.
  g.fillStyle = '#3d0b16'
  g.beginPath()
  g.arc(250, 350, 132, 0, Math.PI * 2)
  g.fill()
  g.lineWidth = 7
  g.stroke()
  g.lineWidth = 2.5
  g.beginPath()
  g.arc(250, 350, 116, 0, Math.PI * 2)
  g.stroke()
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8 - Math.PI / 2
    const long = i % 4 === 0 ? 108 : i % 2 === 0 ? 78 : 46
    for (const [s, colour] of [
      [-1, '#e9c583'],
      [1, '#a8763a'],
    ] as const)
      poly(
        g,
        colour,
        [250, 350],
        [250 + Math.cos(a + s * 0.2) * 24, 350 + Math.sin(a + s * 0.2) * 24],
        [250 + Math.cos(a) * long, 350 + Math.sin(a) * long],
      )
  }
}

/** Card stock with nothing printed on it: what the table sees under a card it has not been shown. */
export function drawBlank(g: G) {
  const stock = g.createLinearGradient(0, 0, FACE.w, FACE.h)
  stock.addColorStop(0, '#fffbf3')
  stock.addColorStop(1, '#efe6d6')
  g.fillStyle = stock
  g.fillRect(0, 0, FACE.w, FACE.h)
}
