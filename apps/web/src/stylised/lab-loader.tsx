'use client'

import dynamic from 'next/dynamic'

/**
 * The lab reads its state from the address bar, so there is nothing for a server to draw.
 * Chosen when the app is built, so a public build does not carry the lab's code at all.
 */
export const StylisedLab =
  process.env.NODE_ENV === 'production'
    ? () => null
    : dynamic(() => import('./lab').then((module) => module.StylisedLab), { ssr: false })
