import type { Metadata } from 'next'
import '../record/record.css'
import './board.css'
import { BoardPage } from './board-page'

/** Who is up against Midas and Nyx, and who is down. Anybody may look. */
export const metadata: Metadata = {
  title: 'The leaderboard — River',
  description: 'Who has beaten Midas and Nyx, River’s two bots, heads-up, and who has not.',
}

export default function Page() {
  return <BoardPage />
}
