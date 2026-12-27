import type { ReactNode } from 'react'

/** The front page's small marks: one line weight, on a 24 square, in the colour of the lettering. */
const MARKS = {
  sound: (
    <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4ZM15.4 9.3a4 4 0 0 1 0 5.4M18 6.7a7.6 7.6 0 0 1 0 10.6" />
  ),
  soundOff: <path d="M4 9.6h3.2L12 5.6v12.8l-4.8-4H4ZM15.8 9.7l4.6 4.6M20.4 9.7l-4.6 4.6" />,
  music: (
    <path d="M9.2 17.4V6.2l9.6-2v11.2M9.2 9.4l9.6-2M9.2 17.4a2.5 2.2 0 1 1-5 0 2.5 2.2 0 0 1 5 0ZM18.8 15.4a2.5 2.2 0 1 1-5 0 2.5 2.2 0 0 1 5 0Z" />
  ),
  musicOff: (
    <path d="M9.2 17.4V6.2l9.6-2v11.2M9.2 17.4a2.5 2.2 0 1 1-5 0 2.5 2.2 0 0 1 5 0ZM18.8 15.4a2.5 2.2 0 1 1-5 0 2.5 2.2 0 0 1 5 0ZM3.6 4l16.8 16.4" />
  ),
  sliders: (
    <path d="M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.2 5.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6ZM8.8 14.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z" />
  ),
  settings: (
    <path d="M12 9.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6ZM10.3 5.7L10.5 3.4L13.5 3.4L13.7 5.7L15.2 6.3L17.0 4.9L19.1 7.0L17.7 8.8L18.3 10.3L20.6 10.5L20.6 13.5L18.3 13.7L17.7 15.2L19.1 17.0L17.0 19.1L15.2 17.7L13.7 18.3L13.5 20.6L10.5 20.6L10.3 18.3L8.8 17.7L7.0 19.1L4.9 17.0L6.3 15.2L5.7 13.7L3.4 13.5L3.4 10.5L5.7 10.3L6.3 8.8L4.9 7.0L7.0 4.9L8.8 6.3Z" />
  ),
  onward: <path d="M9.5 5.5 16 12l-6.5 6.5" />,
  back: <path d="M19 12H5.5M11 5.8 4.8 12l6.2 6.2" />,
  close: <path d="M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8" />,
} satisfies Record<string, ReactNode>

export function MenuIcon({ name }: { name: keyof typeof MARKS }) {
  return (
    <svg className="menu-icon" viewBox="0 0 24 24" aria-hidden="true">
      {MARKS[name]}
    </svg>
  )
}
