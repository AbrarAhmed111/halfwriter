import type { Project } from './types'
import { chaptersOf, toParagraphs } from './text'

export type Format = 'md' | 'txt' | 'json' | 'docx' | 'epub'

export interface Choice {
  from: number
  to: number
  sceneTitles: boolean
}

const pick = (project: Project, { from, to }: Choice) =>
  chaptersOf(project)
    .map((chapter, i) => ({ chapter, no: i + 1 }))
    .filter(({ no }) => no >= from && no <= to)

export function toMarkdown(project: Project, choice: Choice) {
  const body = pick(project, choice).map(({ chapter, no }) => {
    const scenes = chapter.scenes
      .map(s => {
        const text = toParagraphs(s.html).join('\n\n')
        return choice.sceneTitles ? `### ${s.title}\n\n${text}` : text
      })
      .filter(Boolean)
      .join(choice.sceneTitles ? '\n\n' : '\n\n* * *\n\n')
    return `## ${no}. ${chapter.title}\n\n${scenes}`
  })
  const by = project.author ? `by ${project.author}\n\n` : ''
  return `# ${project.title}\n\n${by}${body.join('\n\n')}\n`
}

export const toText = (project: Project, choice: Choice) =>
  toMarkdown(project, choice)
    .replace(/^#+ /gm, '')
    .replace(/^\* \* \*$/gm, '#')

/** Everything needed to rebuild the project elsewhere. */
export const toBackup = (project: Project) => JSON.stringify(project, null, 2)

export const storyBible = (project: Project) =>
  JSON.stringify(
    {
      project: project.title,
      entries: project.entities,
      facts: project.facts,
      threads: project.threads,
      timeline: project.events,
      overview: project.overview,
      plans: project.plans,
      decisions: project.decisions,
      secrets: project.intents,
    },
    null,
    2,
  )

export function download(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
