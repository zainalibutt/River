import type { CSSProperties } from 'react'

const POSES = ['rest', 'left', 'right', 'centre'] as const

/**
 * The conductor, dealing at the head of the table.
 *
 * He is the one who deals in the 3D carriage, photographed there: the same coat, the same pack in the
 * same hand, in the poses he works in. His body is cut off along the far rail and his hands are not, so
 * he sits behind the table and works on top of it.
 *
 * `pitch` names where the last card went, and he turns to that side of the table to send it; he keeps
 * the pack up a moment after the last one, and lays his hands down again.
 */
export function Dealer({
  pitch,
  style,
}: {
  pitch: 'left' | 'right' | 'centre' | null
  style?: CSSProperties
}) {
  return (
    <div className={`t2d-dealer${pitch === null ? '' : ` pitch-${pitch}`}`} style={style}>
      {POSES.map((pose) => (
        <img
          key={pose}
          className={`t2d-dealer-${pose}`}
          src={`/flat/dealer-${pose}.webp`}
          width={420}
          height={577}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      ))}
    </div>
  )
}
