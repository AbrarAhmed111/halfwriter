/** @type {import('next').NextConfig} */
const nextConfig = {
  // The dev badge sits on top of the editor's status bar.
  // Pages carry no story data, so one loaded early stays good for the whole visit.
  experimental: { staleTimes: { static: 24 * 60 * 60 } },
  devIndicators: { appIsrStatus: false, buildActivityPosition: 'top-right' },
  images: {
    // This allows Next.js to serve images from the local 'public' folder
    // You can also specify external domains if needed
    // domains: ['your-external-domain.com'],
    unoptimized: false, // Set to true if you want to skip image optimization
  },
}

export default nextConfig
