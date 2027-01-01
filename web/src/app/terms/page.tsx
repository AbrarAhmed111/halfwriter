import type { Metadata } from 'next'
import { PlainPage } from '@/components/shell/plain-page'

export const metadata: Metadata = { title: 'Terms', description: 'What you can expect from HalfWriter, and what it expects from you.' }

export default function TermsPage() {
  return (
    <PlainPage title="Terms" changed="1 January 2027">
      <p>By using HalfWriter you agree to this page. It is short on purpose.</p>
      <h2>Your work stays yours</h2>
      <p>You keep every right to what you write. You only allow HalfWriter to store it and send it where you ask, so that the app can work.</p>
      <h2>What an AI writes</h2>
      <p>An AI can be wrong, repeat itself, or write something close to existing work. Check what you keep. What you may do with its words also depends on the terms of the AI you connected and the law where you live.</p>
      <h2>Your keys and their costs</h2>
      <p>HalfWriter is free. The AI you connect may not be, and its company charges you directly. Set a spending limit there if you want one.</p>
      <h2>Please don’t</h2>
      <ul>
        <li>Use it for anything illegal, or to harm someone.</li>
        <li>Try to get into other people’s accounts, or overload the service.</li>
        <li>Put in writing that you have no right to use.</li>
      </ul>
      <h2>No promises</h2>
      <p>HalfWriter is offered as it is. It may have mistakes, be away for a while, or stop. Download a copy of your stories now and then. As far as the law allows, whoever runs it isn’t liable for loss that comes from using it.</p>
      <h2>Changes</h2>
      <p>If this page changes, the date at the top changes too.</p>
    </PlainPage>
  )
}
