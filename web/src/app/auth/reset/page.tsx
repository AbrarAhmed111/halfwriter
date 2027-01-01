import type { Metadata } from 'next'
import { ResetPage } from '@/components/shell/reset'

export const metadata: Metadata = { title: 'Choose a new password' }

export default function ResetPasswordPage() {
  return <ResetPage />
}
