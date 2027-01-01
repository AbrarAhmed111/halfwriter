import type { Project } from '@/utils/types'

/** Days that a deleted story can still be taken back. */
export const BIN_DAYS = 30
const DAY = 24 * 60 * 60 * 1000

/** Stories the author has, without those in the bin. */
export const onShelf = (projects: Record<string, Project>) => Object.values(projects).filter(p => !p.binned)

/** Stories in the bin, the last one deleted first. */
export const inBin = (projects: Record<string, Project>) =>
  Object.values(projects).filter(p => p.binned).sort((a, b) => b.binned! - a.binned!)

export const daysLeft = (p: Project, now = Date.now()) => Math.max(0, Math.ceil((p.binned! + BIN_DAYS * DAY - now) / DAY))

/** Stories that have been in the bin for long enough. A clock that is wrong by years empties nothing early. */
export const outdated = (projects: Record<string, Project>, now = Date.now()) =>
  inBin(projects).filter(p => p.binned! <= now && daysLeft(p, now) === 0)
