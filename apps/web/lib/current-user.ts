import { cache } from 'react'
import type { Tables } from '@jemma/profiling/db'
import { createSupabaseServer } from './supabase/server'

// Who is signed in, and their profile, asked once for each request. The layout, `requireRole`, `findLearner` and the data loaders of one render all
// need the same two answers, and each one used to go to Supabase for them (the login three times, the profile twice). React's `cache` keeps the first
// answer for the rest of the request and nothing from one request to the next.
//
// This is not in `auth.ts`: that file is `'use server'`, where every export is a server action a browser can call, and these are for server code only.

/** The signed-in user of this request, or null when nobody is signed in. One trip to Supabase Auth for the whole request. */
export const currentUser = cache(async () => {
  const supabase = await createSupabaseServer()
  const { data } = await supabase.auth.getUser()
  return data.user
})

/** The profile row of a user (`select('*')`), or null when they have none yet. One trip for each user for the whole request. */
export const currentProfile = cache(async (userId: string): Promise<Tables<'profiles'> | null> => {
  const supabase = await createSupabaseServer()
  const { data } = await supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle()
  return data
})
