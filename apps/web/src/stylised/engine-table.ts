import { type BotSkill, type Card, type SessionStep, SoloSession } from '@river/engine'
import type { LiveTable } from './live'
import { HERO, SEATS } from './stage'

/**
 * River's own engine playing at the lab's table: real rules, real side pots, bots in every
 * place, and no server. It is told to the scene one step at a time, as a real table would be.
 */

const SKILLS: readonly BotSkill[] = ['rookie', 'novice', 'og']
const code = (card: Card) => `${card.rank}${card.suit}`

export class EngineTable {
  private session: SoloSession
  private steps: SessionStep[] = []
  private next = 1
  private bets = new Map<number, number>()
  private behind: number[] = []
  private hands = 0
  private fresh = true
  /** How many times everybody has bought in again. */
  sittings = 0

  constructor(
    private readonly live: LiveTable,
    private readonly seed: string,
  ) {
    this.session = this.sitDown()
  }

  private sitDown(): SoloSession {
    this.fresh = true
    this.sittings++
    return new SoloSession({
      rngSeed: `${this.seed}:${this.hands}`,
      seats: [...SEATS.map((seat) => seat.index), HERO].map((place) => ({
        id: String(place),
        name: String(place),
        botSkill: SKILLS[place % SKILLS.length] as BotSkill,
      })),
    })
  }

  /** What the engine says every place has, for anybody checking the picture against it. */
  truth(): number[] {
    const by = new Array<number>(HERO + 1).fill(0)
    for (const seat of this.session.view().seats) by[Number(seat.id)] = seat.stack
    return by
  }

  get idle(): boolean {
    return this.steps.length === 0
  }

  deal(now: number): void {
    if (this.session.view().seats.filter((seat) => seat.stack > 0).length < 2)
      this.session = this.sitDown()
    let before = this.truth()
    this.hands++
    for (;;) {
      try {
        this.steps = [...(this.fresh ? this.session.start() : this.session.startHand())]
        break
      } catch {
        // The solo session throws when one of its bots picks an all-in its rules refuse.
        // That is the engine's to settle; the lab only needs a table that is still playing.
        this.hands++
        this.session = this.sitDown()
        before = this.truth()
      }
    }
    this.fresh = false
    this.behind = before
    this.bets.clear()
    const playing = before.flatMap((stack, place) => (stack > 0 ? [place] : []))
    this.live.begin(now, playing, before)
    this.next = now + 2.6
  }

  private put(now: number, place: number, amount: number): void {
    const behind = this.behind[place] ?? 0
    const paid = Math.min(amount, behind)
    this.behind[place] = behind - paid
    this.bets.set(place, (this.bets.get(place) ?? 0) + paid)
    this.live.commit(now, place, paid, paid > 0 && paid === behind)
  }

  /** Tell the scene whatever is due. Returns whether anything was said. */
  play(now: number): boolean {
    if (now < this.next) return false
    const step = this.steps.shift()
    if (step === undefined) {
      this.deal(now)
      return true
    }
    this.next = now + this.tell(now, step)
    return true
  }

  private tell(now: number, step: SessionStep): number {
    const { live } = this
    switch (step.kind) {
      case 'blind':
        this.put(now, Number(step.seatId), step.amount)
        return 0.4
      case 'action': {
        const place = Number(step.seatId)
        const action = step.decision
        const on = this.bets.get(place) ?? 0
        const top = Math.max(0, ...this.bets.values())
        if (action.kind === 'fold') live.fold(now, place)
        else if (action.kind === 'check') live.check(now, place)
        else if (action.kind === 'call') this.put(now, place, top - on)
        else if (action.kind === 'raiseTo') this.put(now, place, action.to - on)
        else this.put(now, place, this.behind[place] ?? 0)
        // Nobody at a table keeps time, so neither do these.
        return 1.1 + ((place * 7 + this.steps.length * 3) % 5) * 0.28
      }
      case 'board': {
        const all = this.session.view().board.map(code)
        const count = { preflop: 0, flop: 3, turn: 4, river: 5 }[step.street]
        if ([...this.bets.values()].some((bet) => bet > 0)) live.sweep(now)
        this.bets.clear()
        live.board(now, all.slice(0, count))
        return 3
      }
      case 'uncontested':
      case 'showdown': {
        if ([...this.bets.values()].some((bet) => bet > 0)) live.sweep(now)
        this.bets.clear()
        if (step.kind === 'uncontested') {
          live.award(now, [{ seat: Number(step.seatId), amount: step.amount }])
          return 6
        }
        const folded = new Set(
          live.state.hand.flatMap((act) => (act.kind === 'fold' ? [act.seat] : [])),
        )
        const won = new Set(step.potAwards.map((award) => Number(award.seatId)))
        let at = now
        for (const seat of this.session.view().seats) {
          const place = Number(seat.id)
          if (folded.has(place) || seat.hole === null || seat.hole.length < 2) continue
          live.reveal(at, place, [code(seat.hole[0] as Card), code(seat.hole[1] as Card)])
          at += 1.1
        }
        live.award(
          at + 1.4,
          step.potAwards.map((award) => ({ seat: Number(award.seatId), amount: award.amount })),
        )
        for (const place of Object.keys(live.state.faces.shown).map(Number))
          if (!won.has(place))
            live.mood(at + 2.4, place, (this.behind[place] ?? 0) === 0 ? 'bust' : 'lose')
        return at - now + 8
      }
      default:
        return 0
    }
  }
}
