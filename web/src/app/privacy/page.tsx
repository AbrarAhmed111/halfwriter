import type { Metadata } from 'next'
import { PlainPage } from '@/components/shell/plain-page'
import { aiList } from '@/utils/ais'

export const metadata: Metadata = { title: 'Privacy', description: 'Where your stories are kept, and what is sent to an AI.' }

export default function PrivacyPage() {
  const online = aiList.filter(a => a.account).map(a => a.account)
  return (
    <PlainPage title="Privacy" changed="1 January 2027">
      <p>Your stories are yours. HalfWriter doesn’t sell them, show them to other people or train an AI with them.</p>

      <h2>Where your stories are</h2>
      <ul>
        <li>Without an account, they are only in this browser. Clearing its data deletes them.</li>
        <li>With an account, they are also saved in our database at Supabase, with your conversations, older versions, notes and imports. Only your account can open them in the app. Whoever runs this service could technically read the database, as with any service that isn’t end-to-end encrypted.</li>
        <li>Locked copies may be made as a backup. Something you deleted can stay in them for up to 30 days.</li>
      </ul>

      <h2>What an AI gets to read</h2>
      <p>Nothing, until you connect one. Then, each time you ask for something, the parts of your story it needs go through our server to the AI you chose: pages, notes, what is planned, and the conversation. “What your co-writer read” on the Memory page shows what was sent.</p>
      <ul>
        <li>Checking your story, reviewing it and reading it closely send all of it, or all that changed.</li>
        <li>Some things run by themselves, and only if you turned them on: reading along while you write, chapter summaries, reading each scene for who knows what, and searching by meaning.</li>
        <li>The AI company handles that text by its own rules. The ones you can connect are {online.slice(0, -1).join(', ')} and {online[online.length - 1]}. Some of them may use what is sent with a free key to improve their products. Look at their terms before you send something private.</li>
        <li>If one AI can’t answer, the next one in your list gets the same text. Take an AI out of your list if it may never see your story.</li>
        <li>With an AI on your own computer, and “Keep my writing away from online AIs” turned on, your story isn’t sent to any AI company.</li>
      </ul>
      <p>Our server passes this text on and doesn’t keep it.</p>

      <h2>What else is kept</h2>
      <ul>
        <li>Your email address, and your name and picture if you add them.</li>
        <li>Your AI keys, encrypted. They are only opened to make a request you asked for.</li>
        <li>How many tokens each request used and with which AI, but not what it said.</li>
        <li>Short technical logs, without your story.</li>
      </ul>
      <p>There are no ads and no tracking cookies. Cookies and browser storage keep you signed in and hold your stories and settings.</p>

      <h2>Taking it with you, or deleting it</h2>
      <p>In Settings you can download all your stories, and delete your account with everything in it. Deleting can’t be undone. A single story you delete waits for 30 days under “Deleted stories”, where you can also delete it for good at once.</p>

      <h2>Questions</h2>
      <p>HalfWriter is open source, so you can read how all of this works. Ask on <a className="font-semibold text-pencil hover:underline" href="https://github.com/AbrarAhmed111/halfwriter/issues" rel="noreferrer">GitHub</a>, where everyone can read along, so leave private things out.</p>
    </PlainPage>
  )
}
