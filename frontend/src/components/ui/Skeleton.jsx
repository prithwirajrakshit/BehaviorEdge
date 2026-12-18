export function Skeleton({ className = '', style = {} }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-lg bg-violet-500/10 border border-violet-500/10 ${className}`}
      style={style}
    />
  )
}

export function BehaviorDashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid-metrics">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-5 space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-2.5 w-16" />
          </div>
        ))}
      </div>
      <div className="grid-charts">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-5 space-y-4">
            <div className="flex justify-between items-center">
              <Skeleton className="h-3.5 w-40" />
              <Skeleton className="h-5 w-12 rounded-full" />
            </div>
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-52 w-full" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-5 space-y-4">
        <Skeleton className="h-3.5 w-32" />
        <div className="grid-summary">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  )
}

export function PerformanceDashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-[#0e0b18] border-[1.5px] border-[#1f1535] p-5 space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-2.5 w-28" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-[#0e0b18] border-[1.5px] border-[#1f1535] p-5 space-y-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-2.5 w-24" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-[#0e0b18] border-[1.5px] border-[#1f1535] p-5 space-y-4">
            <div className="flex justify-between">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-3 w-full" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-[#0e0b18] border-[1.5px] border-[#1f1535] p-5 space-y-4">
            <div className="flex justify-between">
              <Skeleton className="h-3 w-36" />
              <Skeleton className="h-5 w-12 rounded-full" />
            </div>
            <Skeleton className="h-60 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function TradesTableSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center py-2">
        <Skeleton className="h-7 w-44" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>
      <div className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-5 space-y-4">
        <Skeleton className="h-4 w-48" />
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      </div>
      <div className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-4 space-y-3">
        <Skeleton className="h-9 w-full" />
        {Array.from({ length: 7 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    </div>
  )
}

export function CalendarGridSkeleton() {
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {Array.from({ length: 35 }).map((_, i) => (
        <Skeleton key={i} className="h-[72px] w-full rounded-xl" />
      ))}
    </div>
  )
}

export function ForexCalendarSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-4 space-y-2.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-7 w-14" />
            <Skeleton className="h-2.5 w-36" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-5 space-y-4">
        <Skeleton className="h-9 w-full max-w-md" />
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-16" />
          ))}
        </div>
      </div>
      <div className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-4 space-y-3">
        <Skeleton className="h-10 w-full" />
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </div>
  )
}

export function ProfileSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-9 w-48" />
      <div className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-7 flex items-center gap-6">
        <Skeleton className="h-22 w-22 rounded-full shrink-0" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-72" />
        </div>
      </div>
      <Skeleton className="h-11 w-full rounded-xl" />
      <div className="rounded-2xl bg-[#0e0b18]/65 border border-violet-500/15 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  )
}

export function RulesListSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-xl" />
      ))}
    </div>
  )
}
