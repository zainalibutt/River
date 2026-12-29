import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

/** Tables, invites and shared hands are for whoever was given the link, not for a search page. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/', '/dev/', '/table', '/t/', '/h/', '/reports'],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  }
}
