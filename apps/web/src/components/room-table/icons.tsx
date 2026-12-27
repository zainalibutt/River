import type { ReactNode } from 'react'

/** One chip lying on its back edge, its top at `y`: the rim, and the wall under it. */
const chip = (y: number) => `M4 ${y}v3.6c0 2.7 4.5 4.8 10 4.8s10-2.1 10-4.8V${y}`

/**
 * What each action is, drawn as the thing itself: cards crossed and given up, one chip to
 * stay in, a stack of them to raise. Drawn on a 28 square, in the colour of the lettering.
 */
export const ACTION_ICON: Record<
  'check' | 'call' | 'raise' | 'fold' | 'allIn' | 'checkFold' | 'less' | 'more',
  ReactNode
> = {
  check: <path d="M6 14.8 11.6 20.4 22 8.6" />,
  call: (
    <>
      <path d={chip(12.2)} />
      <ellipse cx="14" cy="12.2" rx="10" ry="4.8" />
      <ellipse cx="14" cy="12.2" rx="5" ry="2.2" />
    </>
  ),
  raise: (
    <>
      <path d={`${chip(7.4)}${chip(11.6)}${chip(15.8)}`} />
      <ellipse cx="14" cy="7.4" rx="10" ry="4.8" />
      <ellipse cx="14" cy="7.4" rx="5" ry="2.2" />
    </>
  ),
  fold: (
    <>
      <rect x="9.4" y="3.6" width="10.6" height="16" rx="1.6" transform="rotate(26 14 24)" />
      <path
        className="over"
        d="M9.6 3.6h7.4a1.6 1.6 0 0 1 1.6 1.6V18a1.6 1.6 0 0 1-1.6 1.6H9.6A1.6 1.6 0 0 1 8 18V5.2a1.6 1.6 0 0 1 1.6-1.6ZM13.3 9l2 2.6-2 2.6-2-2.6Z"
        transform="rotate(-26 14 24)"
      />
    </>
  ),
  allIn: (
    <>
      <path d={`${chip(5.6)}${chip(9.2)}${chip(12.8)}${chip(16.4)}`} />
      <ellipse cx="14" cy="5.6" rx="10" ry="4.8" />
    </>
  ),
  checkFold: (
    <>
      <rect x="15.4" y="7" width="9" height="13.6" rx="1.5" transform="rotate(14 20 14)" />
      <path d="M2.8 14.6 6.6 18.6 12.6 10.6" />
    </>
  ),
  less: <path d="M7 14h14" />,
  more: <path d="M7 14h14M14 7v14" />,
}

/** The small marks on the strips, each on a 24 square. */
const STRIP_ICON = {
  settings: (
    <path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.2 5.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6ZM8.8 14.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z" />
  ),
  invite: (
    <path d="M10 11.4a3.7 3.7 0 1 0 0-7.4 3.7 3.7 0 0 0 0 7.4ZM3.4 19.6c.5-3.4 3.1-5.4 6.6-5.4s6.1 2 6.6 5.4M18.6 7.6v6M15.6 10.6h6" />
  ),
  chat: (
    <path d="M5.6 4.8h12.8a1.6 1.6 0 0 1 1.6 1.6v8.4a1.6 1.6 0 0 1-1.6 1.6h-6.6l-4.2 3.4v-3.4H5.6A1.6 1.6 0 0 1 4 14.8V6.4a1.6 1.6 0 0 1 1.6-1.6ZM8 9h8M8 12.4h5" />
  ),
  shield: <path d="M12 3.6 19 6v5.4c0 4.3-2.8 7.3-7 9-4.2-1.7-7-4.7-7-9V6Z" />,
  shieldOk: (
    <path d="M12 3.6 19 6v5.4c0 4.3-2.8 7.3-7 9-4.2-1.7-7-4.7-7-9V6ZM8.9 11.9l2.3 2.3 4.1-4.5" />
  ),
  shieldBad: (
    <path d="M12 3.6 19 6v5.4c0 4.3-2.8 7.3-7 9-4.2-1.7-7-4.7-7-9V6ZM12 8.2v4.6M12 15.6v.2" />
  ),
  speaker: (
    <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4ZM15.4 9.3a4 4 0 0 1 0 5.4M18 6.7a7.6 7.6 0 0 1 0 10.6" />
  ),
  speakerOff: <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4ZM15.6 9.7l4.8 4.8M20.4 9.7l-4.8 4.8" />,
}

export function StripIcon({ name }: { name: keyof typeof STRIP_ICON }) {
  return (
    <svg className="strip-icon" viewBox="0 0 24 24" aria-hidden="true">
      {STRIP_ICON[name]}
    </svg>
  )
}
