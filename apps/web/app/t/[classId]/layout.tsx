import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { Sidebar, SpaceHeader, TabBar } from '@/components/blocks'
import { requireRole } from '@/lib/auth'
import { initialsOf } from '@/lib/initials'
import { activeTab } from '@/lib/space'
import { createSupabaseServer } from '@/lib/supabase/server'
import { demoOn } from '@/lib/demo-switch'

/** Teacher class space: header and tab bar on the phone, sidebar on the laptop. */
export default async function TeacherClassLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ classId: string }>
}) {
  const { classId } = await params
  const { userId, profile } = await requireRole('teacher')
  const supabase = await createSupabaseServer()
  const { count: unread } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
  const { data: cls } = await supabase
    .from('classes')
    .select('name, grade, schools(name, sandbox_id)')
    .eq('id', classId)
    .maybeSingle()
  if (!cls) notFound()

  const base = `/t/${classId}`
  const active = await activeTab('teacher', base)
  const subtitle = `Grade ${cls.grade} · ${cls.schools?.name ?? ''}`
  const settingsHref = `${base}/settings`
  const initials = initialsOf(profile.display_name)

  return (
    <div className="flex min-h-dvh flex-col bg-ground lg:flex-row">
      <Sidebar
        role="teacher"
        active={active}
        label={cls.name}
        name={cls.name}
        subtitle={subtitle}
        switchHref="/t"
        user={{ name: profile.display_name, initials }}
        settingsHref={settingsHref}
        base={base}
        notificationsHref={`${base}/notifications`}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <SpaceHeader
          name={cls.name}
          subtitle={subtitle}
          switchHref="/t"
          settingsHref={settingsHref}
          demo={demoOn() && Boolean(cls.schools?.sandbox_id)}
          notificationsHref={`${base}/notifications`}
          unread={unread ?? 0}
        />
        <main className="flex-1">{children}</main>
        <TabBar role="teacher" active={active} label={cls.name} base={base} />
      </div>
    </div>
  )
}
