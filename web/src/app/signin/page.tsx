import type { Metadata } from 'next'
import { AuthPage } from '@/components/shell/auth'

export const metadata: Metadata = { title: 'Sign in' }

export default function SignInPage() {
  return <AuthPage kind="in" />
}
