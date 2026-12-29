import type { Metadata } from 'next'
import Link from 'next/link'
import { CarriagePicture } from '@/components/carriage-picture'
import { RiverWordmark } from '@/components/river-wordmark'
import '../record/record.css'
import '../privacy/privacy.css'
import './how.css'

export const metadata: Metadata = {
  title: 'How River works',
  description: 'What River is, how a hand is played, who the bots are and how the deal is checked.',
}

const HANDS = [
  ['Straight flush', 'five in a row of one suit'],
  ['Four of a kind', 'four of one rank'],
  ['Full house', 'three of one rank and two of another'],
  ['Flush', 'five of one suit'],
  ['Straight', 'five in a row'],
  ['Three of a kind', 'three of one rank'],
  ['Two pair', 'two of one rank and two of another'],
  ['Pair', 'two of one rank'],
  ['High card', 'none of these: the highest card counts'],
] as const

export default function HowPage() {
  return (
    <div className="club">
      <nav className="club-rail" aria-label="How River works">
        <RiverWordmark />
        <div className="club-nav">
          <Link href="/" className="club-nav-item privacy-nav-link">
            <span className="club-nav-mark" aria-hidden="true">
              &diams;
            </span>
            <span className="club-nav-label">Back</span>
          </Link>
        </div>
      </nav>

      <div className="club-stage">
        <CarriagePicture />
        <article className="club-folio club-scene record-folio privacy-folio">
          <header className="club-folio-head">
            <h1 className="club-folio-title">How River works</h1>
          </header>

          <p>
            River is a free poker table in your browser. You play No-Limit Texas Hold&rsquo;em
            against other people and against bots, with play chips. There is no real money in it:
            chips cannot be bought, sold or cashed out. You can sit down without an account.
          </p>

          <h2 className="record-heading">Where to start</h2>
          <ul className="privacy-list">
            <li>
              <strong>Quick Play</strong> takes you to an open table. Anybody else who presses it is
              led to the same one, and bots fill the other seats until people want them.
            </li>
            <li>
              <strong>Midas and Nyx</strong> are River&rsquo;s two strongest bots. You play them one
              to one, and the <Link href="/board">leaderboard</Link> keeps the score.
            </li>
            <li>
              <strong>A private room</strong> is for people you know. Create one and send them the
              link.
            </li>
          </ul>

          <h2 className="record-heading">A hand of Hold&rsquo;em</h2>
          <p>
            Two players put in forced bets, the blinds, and everyone gets two cards of their own.
            Five more are laid face up for all to use: three at once, then one, then one. There is a
            round of betting before the first three and after each deal. On your turn you can fold,
            call the bet or raise it, and if nobody has bet you can check. If two or more players
            are left at the end, the best five cards out of seven win. If everybody else folds, you
            win without showing yours.
          </p>
          <p>From the best hand to the worst:</p>
          <ol className="how-hands">
            {HANDS.map(([name, what]) => (
              <li key={name}>
                <strong>{name}</strong>
                <span>{what}</span>
              </li>
            ))}
          </ol>

          <h2 className="record-heading">Who is a bot</h2>
          <p>
            Every bot has a <span className="bot-tag how-tag">Bot</span> mark by its name wherever
            it is named. Bots are never shown anybody&rsquo;s hidden cards. They decide from their
            own two cards and what the whole table can see.
          </p>
          <p>
            Midas is the stronger of the two. Tested over 130,000 hands against Slumbot, a strong
            bot built by somebody else, Midas lost by 12.3 big blinds per 100 hands. The likely
            range is 4.1 to 20.5. That is a losing result, and it is the one we go by until there is
            a better one.
          </p>

          <h2 className="record-heading">Checking the deal</h2>
          <p>
            Before each hand the server fixes its half of the shuffle and publishes a fingerprint of
            it. Every player&rsquo;s browser then adds a secret of its own, so neither side can
            choose the deck alone. When the hand is over the server shows its half, and your browser
            can shuffle again and check every card that was shown. Press Verify at the table.
          </p>

          <h2 className="record-heading">After a hand</h2>
          <p>
            Your hands are kept in <Link href="/record">your record</Link>, which only you can see.
            From there you can ask River&rsquo;s solver what it would have done in your place, and
            make a link to a hand if you want to show somebody.
          </p>

          <h2 className="record-heading">Playing with strangers</h2>
          <p>
            Anybody can talk at an open table. Select a name to mute, block or report them. The{' '}
            <Link href="/rules">rules</Link> say what is not allowed, and the{' '}
            <Link href="/privacy">privacy page</Link> says what River keeps.
          </p>

          <h2 className="record-heading">Who made it</h2>
          <p>
            Zain Butt designed, built and runs River. The{' '}
            <a href="https://github.com/zainalibutt/River">code is public</a>.
          </p>
        </article>
      </div>
    </div>
  )
}
