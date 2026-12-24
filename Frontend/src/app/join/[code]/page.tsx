'use client'

import { useParams, useRouter } from 'next/navigation'
import { useEffect } from 'react'

export default function JoinWorkspace() {
  const { code } = useParams<{ code: string }>()
  const router = useRouter()

  useEffect(() => {
    // Carry the invite through password or Google sign-in in this tab.
    sessionStorage.setItem('workspaceInvite', /^[a-f0-9]{64}$/i.test(code) ? code : 'invalid')
    router.replace(localStorage.getItem('accessToken') ? '/onboarding' : '/auth')
  }, [code, router])

  return <main role="status" className="relay-entry grid min-h-dvh place-items-center">Opening invitation…</main>
}
