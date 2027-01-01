import type { Metadata } from 'next'
import { ForgotPage } from '@/components/shell/reset'

export const metadata: Metadata = { title: 'Reset your password' }

export default function ForgotPasswordPage() {
  return <ForgotPage />
}
