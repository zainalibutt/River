import type { Metadata } from 'next'
import '../record/record.css'
import { ReportsPage } from './reports-page'

/** `/reports`: what players have reported, for whoever runs River. Anybody else finds nothing. */
export const metadata: Metadata = {
  title: 'Reports — River',
  robots: { index: false, follow: false },
}

export default function Page() {
  return <ReportsPage />
}
