'use client'

import { useState } from 'react'
import { Which, type Side } from '@/components/story/which'
import { Button } from '@/components/ui/button'
import { Tick } from '@/components/ui/done'
import { Caret } from '@/components/write/cowriter-bar'

const fix = 'once told Daniel she would learn to swim off this harbour wall'

/** What the Check page does, with one mistake from the example story. */
export function TwoTruths() {
  const [right, setRight] = useState<Side | null>(null)
  const [settled, setSettled] = useState(false)
  const changed = settled && right === 'earlier'
  const pick = (side: Side) => {
    setRight(side)
    setSettled(false)
  }

  return (
    <div className="mt-10 sm:mt-12">
      <Which
        className="gap-4"
        card="bg-desk p-6 sm:p-8"
        value={right}
        onPick={pick}
        passages={{
          earlier: {
            label: 'Chapter 3 is right: Emily had never seen the sea.',
            head: <Chapter n={3} />,
            body: (
              <Words>
                Emily had <Mark on={!settled}>never seen the sea</Mark>. She had drawn it eleven
                times, and been praised for it.
              </Words>
            ),
          },
          now: {
            label: 'Chapter 17 is right: She had learned to swim off this harbour wall.',
            head: <Chapter n={17} />,
            body: (
              <Words>
                She had{' '}
                {changed ? (
                  <span className="animate-[dry_1600ms_cubic-bezier(0.22,1,0.36,1)_both]">
                    {fix}
                  </span>
                ) : (
                  <Mark on={!settled}>learned to swim off this harbour wall</Mark>
                )}
                , the summer she was nine.
              </Words>
            ),
          },
        }}
      />

      <div className="mt-4 flex min-h-[5.5rem] flex-wrap items-center gap-x-6 gap-y-3 rounded-xl bg-pencil-wash px-6 py-4 sm:px-8">
        <Caret className={settled ? 'hidden' : undefined} />
        {settled && <Tick className="h-5 w-5 text-good" />}
        <p className="min-w-0 flex-1 basis-60 text-md font-medium sm:text-lg" aria-live="polite">
          {!right ? (
            'Which one is right?'
          ) : settled ? (
            right === 'earlier' ? (
              'Chapter 17 is changed. Your story matches again.'
            ) : (
              'I’ll remember that from now on.'
            )
          ) : (
            <>
              {right === 'earlier'
                ? 'Then I can change chapter 17 to say: '
                : 'Then I’ll remember this from now on: '}
              <span className="in-pencil font-semibold">
                {right === 'earlier'
                  ? `She had ${fix}`
                  : 'Emily spent one childhood summer in Saltmere.'}
              </span>
            </>
          )}
        </p>
        {right &&
          (settled ? (
            <Button
              onClick={() => {
                setRight(null)
                setSettled(false)
              }}
            >
              Start again
            </Button>
          ) : (
            <Button look="cowriter" onClick={() => setSettled(true)}>
              {right === 'earlier' ? 'Change it' : 'Remember it'}
            </Button>
          ))}
      </div>
    </div>
  )
}

const Chapter = ({ n }: { n: number }) => (
  <p className="font-semibold text-ink-3">Chapter {n}</p>
)

const Words = ({ children }: { children: React.ReactNode }) => (
  <blockquote className="text-xl leading-[1.6] sm:text-2xl sm:leading-[1.5]">{children}</blockquote>
)

const Mark = ({ on, children }: { on: boolean; children: React.ReactNode }) => (
  <mark
    className={`box-decoration-clone rounded-[4px] px-1 font-semibold text-inherit transition-colors duration-500 ${
      on ? 'bg-draft-wash' : 'bg-transparent'
    }`}
  >
    {children}
  </mark>
)
