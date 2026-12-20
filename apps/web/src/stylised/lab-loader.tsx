'use client'

import dynamic from 'next/dynamic'

/** The lab reads its state from the address bar, so there is nothing for a server to draw. */
export const StylisedLab = dynamic(() => import('./lab').then((module) => module.StylisedLab), {
  ssr: false,
})
