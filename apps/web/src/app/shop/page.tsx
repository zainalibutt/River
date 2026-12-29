import type { Metadata } from 'next'
import { ShopPage } from './shop-page'

/** Clothes, gestures and things for the rail, for play chips. */
export const metadata: Metadata = {
  title: 'The shop — River',
  description:
    'Suits, gestures and things to keep by your chair on the Night Train, for play chips.',
}

export default function Page() {
  return <ShopPage />
}
