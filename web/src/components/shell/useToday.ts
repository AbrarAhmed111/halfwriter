import { useEffect, useState } from 'react'
import { dayOf, untilMidnight } from '@/utils/days'

/** Longest the date can be wrong after the computer slept or changed time zone. */
const LOOK = 60_000

/** The day it is here. Changes at midnight, also in a tab that stays open. */
export function useToday() {
  const [day, setDay] = useState(() => dayOf())
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const look = () => {
      clearTimeout(timer)
      setDay(dayOf())
      timer = setTimeout(look, Math.min(untilMidnight(), LOOK))
    }
    look()
    document.addEventListener('visibilitychange', look)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return day
}
