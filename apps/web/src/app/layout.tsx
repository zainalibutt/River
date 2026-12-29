import type { Metadata, Viewport } from 'next'
import { Fraunces, Inter, Newsreader, Source_Sans_3 } from 'next/font/google'
import type { ReactNode } from 'react'
import { homeDisplay } from '@/lib/home-font'
import { SITE_SUMMARY, SITE_URL } from '@/lib/site'
import './globals.css'
import './styles/table-hud.css'
import './styles/table-panels.css'
import './styles/table-overlays.css'
import './styles/seat-markers.css'
import './styles/action-menu.css'
import './styles/lit-brass.css'
import './styles/cards-and-social.css'
import './club.css'
import './control-language.css'
import './carriage-language.css'
import './styles/table-company.css'
import './styles/table-quiet.css'

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })
const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', display: 'swap' })
const newsreader = Newsreader({
  subsets: ['latin'],
  variable: '--font-newsreader',
  display: 'swap',
})
const sourceSans = Source_Sans_3({
  subsets: ['latin'],
  variable: '--font-source-sans',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'River — Premium poker',
  description: SITE_SUMMARY,
  metadataBase: new URL(SITE_URL),
  openGraph: {
    siteName: 'River',
    title: 'River — Premium poker',
    description: SITE_SUMMARY,
    type: 'website',
    locale: 'en_GB',
  },
  twitter: { card: 'summary_large_image' },
}

/**
 * Every screen is laid out to fit the device as it is, so none is ever zoomed:
 * on a phone or a tablet a pinch only took the controls out of reach, and a
 * double tap on a button zoomed rather than pressed. Browsers that ignore this
 * for the sake of accessibility are held by touch-action on the menu and the
 * table instead.
 */
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} ${homeDisplay.variable} ${newsreader.variable} ${sourceSans.variable}`}
    >
      <body>{children}</body>
    </html>
  )
}
