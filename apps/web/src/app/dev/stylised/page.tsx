import { notFound } from 'next/navigation'
import { StylisedLab } from '@/stylised/lab-loader'

export const dynamic = 'force-dynamic'

export default function StylisedLabPage() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <StylisedLab />
}
