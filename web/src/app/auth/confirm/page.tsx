import type { Metadata } from 'next'
import { ConfirmPage } from '@/components/shell/confirm'

export const metadata: Metadata = { title: 'Confirm your email' }

export default function ConfirmEmailPage() {
  return <ConfirmPage />
}
