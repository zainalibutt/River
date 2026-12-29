import type { MetadataRoute } from 'next'
import { SITE_SUMMARY } from '@/lib/site'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'River',
    short_name: 'River',
    description: SITE_SUMMARY,
    start_url: '/',
    display: 'standalone',
    background_color: '#0a0d0c',
    theme_color: '#0a0d0c',
    icons: [{ src: '/brand/river-mark.svg', sizes: 'any', type: 'image/svg+xml' }],
  }
}
