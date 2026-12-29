import { describe, expect, it, vi } from 'vitest'
import { phoneGeometry, phoneKeyboardInset, phoneViewport, phoneWindow } from './phone-layout'
import { LANDSCAPE, overlaps, tableLayout } from './table-2d-geometry'

describe('phone table composition', () => {
  it('uses upright phones without changing desktop or sideways layouts', () => {
    expect(phoneViewport(390, 844)).toBe(true)
    expect(phoneViewport(360, 800)).toBe(true)
    expect(phoneViewport(844, 390)).toBe(false)
    expect(phoneViewport(1920, 1080)).toBe(false)
  })

  it.each([
    ['a tablet held upright', 768, 1024, true],
    ['a large tablet held upright', 1024, 1366, false],
    ['a tablet on its side', 1024, 768, false],
    ['a desktop window taller than it is wide', 900, 1000, true],
    ['a desktop window wider than it is tall', 900, 700, false],
  ])('answers for %s', (_, innerWidth, innerHeight, phone) => {
    vi.stubGlobal('window', { innerWidth, innerHeight })
    expect(phoneWindow()).toBe(phone)
    vi.unstubAllGlobals()
  })

  it('keeps sheets above the keyboard', () => {
    expect(phoneKeyboardInset(844, 544, 0)).toBe(300)
    expect(phoneKeyboardInset(844, 544, 20)).toBe(280)
    expect(phoneKeyboardInset(844, 844, 0)).toBe(0)
    expect(phoneKeyboardInset(844, 900, 0)).toBe(0)
  })

  it('anchors every possible hero seat at the foot', () => {
    for (let hero = 0; hero < 9; hero += 1) {
      const seat = tableLayout(phoneGeometry(390, 844), 9, hero).seats[hero]
      expect(seat).toBeDefined()
      if (seat === undefined) continue
      expect(seat.foot).toBe(true)
      expect(seat.placard.x).toBeCloseTo(seat.placardBox.x + seat.placardBox.width / 2)
    }
  })

  it('puts the heads-up opponent directly opposite either hero seat', () => {
    for (const hero of [0, 1]) {
      const geometry = phoneGeometry(390, 844)
      const layout = tableLayout(geometry, 2, hero)
      expect(layout.headsUp).toBe(true)
      for (const seat of layout.seats) {
        expect(seat.placard.x).toBeCloseTo(geometry.centre.x)
        expect(seat.foot).toBe(seat.seat === hero)
        if (!seat.foot) expect(seat.placard.y).toBeLessThan(geometry.centre.y)
      }
    }
    expect(tableLayout(phoneGeometry(390, 844), 9, 0).headsUp).toBe(false)
  })

  it('keeps portrait discards beside the board, away from either private hand', () => {
    for (const [width, height] of [
      [320, 568],
      [390, 667],
      [390, 844],
      [430, 932],
    ] as const) {
      for (const hero of [0, 1]) {
        const layout = tableLayout(phoneGeometry(width, height), 2, hero)
        const burn = {
          x: layout.muck.u - layout.holeCard.width / 2 - 12,
          y: layout.muck.v - layout.holeCard.height / 2 - 12,
          width: layout.holeCard.width + 24,
          height: layout.holeCard.height + 24,
        }
        expect(Math.abs(layout.muck.v)).toBeLessThan(layout.geometry.b / 2)
        for (const point of layout.board) {
          expect(
            overlaps(burn, {
              x: point.u - layout.boardCard.width / 2,
              y: point.v - layout.boardCard.height / 2,
              ...layout.boardCard,
            }),
          ).toBe(false)
        }
        for (const seat of layout.seats) {
          for (const point of seat.cards) {
            expect(
              overlaps(burn, {
                x: point.u - layout.holeCard.width / 2,
                y: point.v - layout.holeCard.height / 2,
                ...layout.holeCard,
              }),
            ).toBe(false)
          }
        }
      }
    }
    const desktop = tableLayout(LANDSCAPE, 2, 0)
    expect(desktop.muck.u).toBe(-LANDSCAPE.a * 0.2)
    expect(desktop.muck.v).toBe(-(LANDSCAPE.b - LANDSCAPE.rail) * 0.8)
  })

  for (const [width, height] of [
    [360, 800],
    [390, 844],
    [430, 932],
    [360, 800 - 81],
    [390, 844 - 81],
    [390, 664],
    [375, 667],
  ] as const) {
    for (const count of [2, 6, 9]) {
      it(`keeps ${count} seats' bets off the board and apart at ${width} by ${height}`, () => {
        const layout = tableLayout(phoneGeometry(width, height), count, 0)
        // A bet's chips as the phone draws them, about two chips across and a short stack.
        const chips = (point: { u: number; v: number }) => ({
          x: point.u - 12,
          y: point.v - 8,
          width: 24,
          height: 16,
        })
        const first = layout.board[0]
        const last = layout.board[4]
        if (first === undefined || last === undefined) throw new Error('board')
        const board = {
          x: first.u - layout.boardCard.width / 2,
          y: first.v - layout.boardCard.height / 2,
          width: last.u - first.u + layout.boardCard.width,
          height: layout.boardCard.height,
        }
        const bets = layout.seats.map((seat) => chips(seat.bet))
        for (const [one, bet] of bets.entries()) {
          expect(overlaps(bet, board)).toBe(false)
          for (const other of bets.slice(one + 1)) expect(overlaps(bet, other)).toBe(false)
        }
      })

      it(`keeps ${count} seats readable and separate at ${width} by ${height}`, () => {
        const geometry = phoneGeometry(width, height)
        const seats = tableLayout(geometry, count, 0).seats.filter((seat) => seat.seat !== 0)
        for (const seat of seats) {
          expect(seat.placardBox.width).toBeGreaterThanOrEqual(44)
          expect(seat.placardBox.height).toBeGreaterThanOrEqual(44)
          expect(seat.placardBox.x).toBeGreaterThanOrEqual(0)
          expect(seat.placardBox.x + seat.placardBox.width).toBeLessThanOrEqual(width)
          expect(seat.placardBox.y).toBeGreaterThanOrEqual(0)
          expect(seat.placardBox.y + seat.placardBox.height).toBeLessThanOrEqual(
            geometry.stage.height,
          )
          for (const other of seats) {
            if (seat.seat !== other.seat)
              expect(overlaps(seat.placardBox, other.placardBox)).toBe(false)
          }
        }
      })
    }
  }
})
