import { createClient } from '@supabase/supabase-js'

// Next only copies these into the browser bundle when they are named in full.
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
)
