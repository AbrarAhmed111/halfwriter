import type { Metadata } from 'next'
import { AuthPage } from '@/components/shell/auth'

export const metadata: Metadata = { title: 'Create account' }

export default function SignUpPage() {
  return <AuthPage kind="up" />
}
