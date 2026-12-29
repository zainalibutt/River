import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = { title: 'Not found — River' }

export default function NotFound() {
  return (
    <main className="route-error">
      <h1>There is nothing at this address.</h1>
      <p>The link may be old, or the table or hand it led to may have gone.</p>
      <Link href="/">Go to the front page</Link>
    </main>
  )
}
