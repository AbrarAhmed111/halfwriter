'use client'

import { ChevronDown, MessageCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Origins } from '@/components/story/origins'
import { AddLine, Block, Item, Standings } from '@/components/story/parts'
import { AddPlan, PlanItem } from '@/components/story/plan-item'
import { StoryPage } from '@/components/story/story-page'
import { LinkButton } from '@/components/ui/button'
import { today } from '@/memory/notes'
import { useApp, useProject } from '@/store/hooks'
import { library } from '@/store/librarySlice'
import { cn, plansOf, uid } from '@/utils/text'
import type { Intent, Overview, Plan } from '@/utils/types'

const about: { id: keyof Overview; label: string; hint: string; secret?: boolean }[] = [
  { id: 'premise', label: 'What is it about?', hint: 'The story in a sentence or two' },
  { id: 'themes', label: 'What is it really about?', hint: 'Loyalty, grief, what people owe each other' },
  { id: 'conflicts', label: 'Who wants what, and what is in the way?', hint: 'The main conflicts' },
  { id: 'direction', label: 'Where is it going?', hint: 'How things build from here' },
  { id: 'ending', label: 'How does it end?', hint: 'Your co-writer keeps this to itself', secret: true },
]

export default function PlanPage() {
  const app = useApp()
  const project = useProject()!
  const at = { project: project.id }
  const [picked, setPicked] = useState('')
  useEffect(() => setPicked(decodeURIComponent(window.location.hash.slice(1))), [])

  const plans = plansOf(project)
  const secrets = plans.filter(p => p.kind === 'secret')
  const add = (plan: Omit<Plan, 'id'>) => app(library.planPut({ ...at, plan: { id: uid('plan'), ...plan } }))

  /** A secret from before plans could say who knows. It becomes one that can, and opens. */
  const open = ({ id, text, until, about }: Intent) => {
    const who = project.entities.some(e => e.id === about) ? [about] : undefined
    app(library.planPut({ ...at, plan: { id, text, kind: 'secret', reveal: until, who } }))
    app(library.intentRemoved({ ...at, id }))
    setPicked(id)
  }

  return (
    <StoryPage
      project={project}
      tab="plan"
      actions={
        <LinkButton look="pencil" href={`/projects/${project.id}/talk`}>
          <MessageCircle className="h-[18px] w-[18px]" /> Talk it through
        </LinkButton>
      }
    >
      <Block title="The whole story" hint="Your co-writer reads this every time, so you never have to explain it again.">
        <div className="space-y-5">
          {about.map(a => (
            <div key={a.id}>
              <label className="block">
                <span className="font-semibold">{a.label}</span>
                <textarea
                  rows={2}
                  className="field mt-1.5 text-md leading-relaxed"
                  placeholder={a.hint}
                  value={project.overview?.[a.id] ?? ''}
                  onChange={e =>
                    app(library.projectEdited({ ...at, change: { overview: { ...project.overview, [a.id]: e.target.value } } }))
                  }
                />
              </label>
              <Origins project={project} id={`overview:${a.id}`} className="mt-1.5" />
            </div>
          ))}
        </div>
      </Block>

      <Block
        title="What’s to come"
        hint="Your co-writer writes toward these, and never gives one away before its chapter."
      >
        <ul>
          {plans
            .filter(p => p.kind !== 'secret')
            .map(p => (
              <PlanItem key={`${p.id}${p.id === picked}`} project={project} plan={p} start={p.id === picked} />
            ))}
        </ul>
        <AddPlan onAdd={add} />
      </Block>

      <Block title="Secrets" hint="Things you know and your reader doesn’t yet. Say who in the story knows, and from when.">
        <ul>
          {project.intents.map(i => (
            <Item key={i.id} label={i.text} onRemove={() => app(library.intentRemoved({ ...at, id: i.id }))}>
              <span className="flex-1" id={i.id}>
                <span className="block text-md">{i.text}</span>
                <span className="tnum block text-sm text-ink-3">
                  {i.until ? `Until chapter ${i.until}` : 'For the whole story'}
                </span>
              </span>
              <button
                type="button"
                aria-label={`More about ${i.text}`}
                onClick={() => open(i)}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-ink/[0.06] hover:text-ink"
              >
                <ChevronDown className="h-[18px] w-[18px]" />
              </button>
            </Item>
          ))}
          {secrets.map(p => (
            <PlanItem key={`${p.id}${p.id === picked}`} project={project} plan={p} start={p.id === picked} />
          ))}
        </ul>
        <AddPlan onAdd={add} secret />
      </Block>

      <Block title="Decisions" hint="What is settled, what is only an idea, and what you said no to.">
        <ul>
          {project.decisions.map(d => (
            <Item key={d.id} label={d.text} onRemove={() => app(library.decisionRemoved({ ...at, id: d.id }))}>
              <span className="flex-1" id={d.id}>
                <span className={cn('block text-md', d.status === 'rejected' && 'text-ink-3 line-through')}>{d.text}</span>
                {d.reason && <span className="block text-ink-2">{d.reason}</span>}
                <Origins project={project} id={d.id} className="mt-1" />
              </span>
              <Standings
                label={d.text}
                value={d.status}
                onChange={status => app(library.decisionPut({ ...at, decision: { ...d, status } }))}
              />
            </Item>
          ))}
        </ul>
        <AddLine
          placeholder="What have you decided?"
          onAdd={text =>
            app(library.decisionPut({ ...at, decision: { id: uid('decision'), text, reason: '', date: today() } }))
          }
        />
      </Block>
    </StoryPage>
  )
}
