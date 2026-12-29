import type { Metadata } from 'next'
import '../../record/record.css'
import { SharedHandPage } from './shared-hand-page'

/**
 * One hand somebody made a link to, `/h/:id`.
 *
 * The title names nobody, and search engines are asked to leave it alone: it
 * is for whoever was given the link.
 */
export const metadata: Metadata = {
  title: 'A hand at River',
  description: 'A poker hand played at River, with what the solver would have done.',
  robots: { index: false, follow: false },
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <SharedHandPage id={id} />
}
