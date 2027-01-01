import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { headersFor } from './src/utils/policy.mjs'

/** @type {import('next').NextConfig} */
const nextConfig = {
  // The repository has a lock file of its own, one folder up.
  outputFileTracingRoot: path.dirname(fileURLToPath(import.meta.url)),
  headers: async () => [
    {
      source: '/:path*',
      headers: headersFor({
        server: process.env.NEXT_PUBLIC_BASE_URL,
        account: process.env.NEXT_PUBLIC_SUPABASE_URL,
        live: process.env.NODE_ENV === 'production',
      }),
    },
  ],
  // Pages carry no story data, so one loaded early stays good for the whole visit.
  experimental: { staleTimes: { static: 24 * 60 * 60 } },
  // The dev badge sits on top of the editor's status bar.
  devIndicators: { position: 'top-right' },
  images: {
    // This allows Next.js to serve images from the local 'public' folder
    // You can also specify external domains if needed
    // domains: ['your-external-domain.com'],
    unoptimized: false, // Set to true if you want to skip image optimization
  },
}

export default nextConfig
