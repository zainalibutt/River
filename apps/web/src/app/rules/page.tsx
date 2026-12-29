import type { Metadata } from 'next'
import Link from 'next/link'
import { CarriagePicture } from '@/components/carriage-picture'
import { RiverWordmark } from '@/components/river-wordmark'
import '../record/record.css'
import '../privacy/privacy.css'

export const metadata: Metadata = {
  title: 'Rules — River',
  description: 'What is not allowed at River, how to report it, and how to appeal.',
}

const CONTACT = 'play@playriver.uk'

/**
 * The rules, `/rules`: what nobody may say or do here, what happens when they do,
 * and how to complain or appeal. It describes what the code and the people who run
 * River do, so when either changes this page changes with it.
 */
export default function RulesPage() {
  return (
    <div className="club">
      <nav className="club-rail" aria-label="Rules">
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
            <h1 className="club-folio-title">Rules</h1>
            <p className="club-folio-sub">Last updated 30 December 2026</p>
          </header>
          <p>
            By playing at River you agree to these rules. They cover what you say at a table, player
            names and how you play. Zain Butt runs River and is responsible for keeping it safe.
          </p>
          <p>
            Anybody can play, so children may be at your table. If you are under 13, ask a parent or
            guardian first. Chips have no value: they cannot be bought, sold or cashed out.
          </p>

          <h2 className="record-heading">Staying safe</h2>
          <ul className="privacy-list">
            <li>
              You do not know who you are playing with. Keep your real name, school, address, phone
              number and other accounts to yourself.
            </li>
            <li>
              If somebody makes you uncomfortable, press their name, then Mute or Report. If you are
              signed in you can Block them too. They are not told.
            </li>
            <li>
              If you are in danger now, call 999. Children can talk to Childline free on 0800 1111,
              and anybody can call Samaritans free on 116 123.
            </li>
          </ul>

          <h2 className="record-heading">What is not allowed</h2>
          <ul className="privacy-list">
            <li>Bullying, abuse, threats or stalking.</li>
            <li>
              Hatred of people for their race, religion, sex, sexuality, gender or disability.
            </li>
            <li>
              Anything sexual about a child, or trying to meet or get close to a child. Do not ask
              how old somebody is or where they live.
            </li>
            <li>Anything sexual, or links to pornography.</li>
            <li>Encouraging suicide, self-harm or eating disorders, or saying how.</li>
            <li>Supporting terrorism, or speaking for a banned organisation.</li>
            <li>Encouraging violence against people or animals, or describing it to shock.</li>
            <li>Encouraging drugs or other harmful substances, or dangerous stunts.</li>
            <li>Making people feel bad about their body, or making low moods worse.</li>
            <li>
              Scams, offering chips for money, and selling drugs, weapons or anything illegal.
            </li>
            <li>Spam.</li>
            <li>Telling another player your cards, or playing as a team.</li>
          </ul>

          <h2 className="record-heading">Reporting somebody</h2>
          <p>
            Press a player&rsquo;s name at the table, then Report. The last things they said there
            are sent with it. The player is not told that you reported them.
          </p>
          <p>
            To report a name, a shared hand or anything else, or if you do not play here, write to{' '}
            <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
          </p>

          <h2 className="record-heading">What we do about it</h2>
          <p>
            A person reads every report, within a week, and reports about a child first. When
            something breaks these rules we can take away a player&rsquo;s name, take down a shared
            hand, or remove the player from River, which puts them out of their table at once.
          </p>
          <ul className="privacy-list">
            <li>
              <strong>Terrorism.</strong> We remove the player as soon as we know, along with any
              account that belongs to a banned organisation.
            </li>
            <li>
              <strong>Sexual abuse of children.</strong> We remove the player as soon as we know,
              and report it to the National Crime Agency.
            </li>
            <li>
              <strong>Anything else illegal.</strong> We take it down and, where it is serious,
              remove the player as soon as we know.
            </li>
            <li>
              <strong>Pornography, suicide, self-harm and eating disorders.</strong> We do not allow
              these for anybody of any age. We remove the player as soon as we know.
            </li>
            <li>
              <strong>
                Abuse, hatred, bullying, violence, harmful substances, dangerous stunts, body
                shaming and content about depression.
              </strong>{' '}
              We do not allow these to be used to harm anybody, of any age. We remove players who do
              it, and you can mute or block them straight away.
            </li>
          </ul>
          <p>
            At open tables, a message with a link, an email address or a phone number in it is
            stopped before anybody sees it. This is done by software that looks for those patterns
            each time a message is sent. Nothing else checks chat before you see it. Chat is not
            kept after its table closes, except the lines sent with a report. The{' '}
            <Link href="/privacy">privacy page</Link> says what is kept.
          </p>

          <h2 className="record-heading">Appeals and complaints</h2>
          <p>
            If you were removed, lost your name or had a message stopped, and think we got it wrong,
            write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. Say what happened and, if you can,
            your player name. A person looks at it again and replies. If it was a mistake we put it
            right. Write to the same address if you think River is not dealing with harmful or
            illegal content properly, or is not respecting your privacy or your freedom to speak.
          </p>
          <p>
            If we remove you or something you said in a way these rules do not allow, you have the
            right to bring a claim against us in court for breaking our agreement with you.
          </p>
        </article>
      </div>
    </div>
  )
}
