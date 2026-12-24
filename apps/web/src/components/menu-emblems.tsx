import type { ReactNode } from 'react'

/**
 * The front page's marks: fine brass line on a 32 square, one weight throughout and nothing filled.
 * They say what a thing is and then keep still.
 */
const LINES = {
  /** The table from straight above. */
  flat: <path d="M10 8.500h12a7.5 7.5 0 0 1 0 15H10a7.5 7.5 0 0 1 0-15ZM10.5 12h11a4 4 0 0 1 0 8h-11a4 4 0 0 1 0-8Z" />,
  /** The same table from a chair at it, under its lamp. */
  deep: (
    <path d="M16 3v3.500M11.5 10.500c.3-2.6 2-4 4.5-4s4.2 1.4 4.5 4ZM3.5 20.500c0-2.8 5.6-5 12.5-5s12.5 2.2 12.5 5-5.6 5-12.5 5-12.5-2.2-12.5-5ZM3.5 20.500v2.200c0 2.8 5.6 5 12.5 5s12.5-2.2 12.5-5v-2.2" />
  ),
  /** Midas: a crown, and no more of him than that. */
  crown: <path d="M6 22.5 4.5 10l6.5 5.500L16 7l5 8.5 6.5-5.500L26 22.500ZM6.5 26h19" />,
  /** Nyx: the night. */
  moon: <path d="M20.5 5.200A11.5 11.5 0 1 0 27 20.6 9.5 9.5 0 0 1 20.5 5.200ZM25.5 8v4M23.5 10h4" />,
  /** The key to a private room. */
  key: <path d="M11 6a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11ZM15 15.3 26.5 26.500M22 22.200l3-3M18.8 19l2.2-2.200M11 9.800a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.400Z" />,
  profile: <path d="M16 6a5 5 0 1 1 0 10 5 5 0 0 1 0-10ZM6.5 27c.8-5.2 4.5-8 9.5-8s8.7 2.8 9.5 8" />,
  record: <path d="M6.5 7.500c3.3-1.6 6.7-1.3 9.5.7 2.8-2 6.2-2.3 9.5-.7v17.700c-3.3-1.6-6.7-1.3-9.5.7-2.8-2-6.2-2.3-9.5-.7ZM16 8.200v17.7" />,
  friends: <path d="M6 6h8l-.9 7.300a3.1 3.1 0 0 1-6.2 0ZM10 16.500V25M7 25.500h6M18 6h8l-.9 7.300a3.1 3.1 0 0 1-6.2 0ZM22 16.500V25M19 25.500h6" />,
  privacy: <path d="M16 5l9.5 3.300v6.900c0 5.7-3.8 9.7-9.5 11.9-5.7-2.2-9.5-6.2-9.5-11.900V8.300Z" />,
} satisfies Record<string, ReactNode> // biome-ignore format: a mark a line

export function Emblem({ name }: { name: keyof typeof LINES }) {
  return (
    <svg className="emblem" viewBox="0 0 32 32" aria-hidden="true">
      {LINES[name]}
    </svg>
  )
}
