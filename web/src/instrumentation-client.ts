import { report } from '@/utils/report'

// Next runs this before the app, so nothing that breaks early is missed.
window.addEventListener('error', e => report('error', e.error))
window.addEventListener('unhandledrejection', e => report('rejection', e.reason))
