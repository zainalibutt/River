import type { Metadata } from 'next'
import Link from 'next/link'
import { CarriagePicture } from '@/components/carriage-picture'
import { RiverWordmark } from '@/components/river-wordmark'
import '../record/record.css'
import '../privacy/privacy.css'

export const metadata: Metadata = {
  title: 'Removed — River',
  robots: { index: false, follow: false },
}

/** Where somebody who has been removed is sent from a table, with why and how to appeal. */
export default function RemovedPage() {
  return (
    <div className="club">
      <nav className="club-rail" aria-label="River">
        <RiverWordmark />
      </nav>
      <div className="club-stage">
        <CarriagePicture />
        <article className="club-folio club-scene record-folio privacy-folio">
          <header className="club-folio-head">
            <h1 className="club-folio-title">You have been removed from River</h1>
          </header>
          <p>
            A person looked at this account and decided it broke the{' '}
            <Link href="/rules">rules</Link>. You can no longer sit at a table.
          </p>
          <p>
            If you think that was a mistake, write to{' '}
            <a href="mailto:play@playriver.uk">play@playriver.uk</a>. A person will look at it again
            and reply.
          </p>
        </article>
      </div>
    </div>
  )
}
