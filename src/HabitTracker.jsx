import { useCallback, useEffect, useMemo, useState } from 'react'

const STORAGE_KEY = 'neuropilot-habits-v1'

const DEFAULT_HABITS = [
  { id: 'seed-morning', name: 'Morning planning', days: [] },
  { id: 'seed-hydration', name: 'Hydration check', days: [] },
  { id: 'seed-evening', name: 'Evening reflection', days: [] },
]

function pad2(n) {
  return String(n).padStart(2, '0')
}

function todayKey() {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function parseLocalDate(key) {
  const [y, m, day] = key.split('-').map(Number)
  return new Date(y, m - 1, day)
}

function addDaysKey(key, delta) {
  const d = parseLocalDate(key)
  d.setDate(d.getDate() + delta)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function currentStreak(dayList, today) {
  const set = new Set(dayList)
  let key = today
  if (!set.has(key)) {
    key = addDaysKey(today, -1)
  }
  if (!set.has(key)) return 0
  let n = 0
  while (set.has(key)) {
    n += 1
    key = addDaysKey(key, -1)
  }
  return n
}

function lastNDayKeys(n, fromKey) {
  const keys = []
  let k = fromKey
  for (let i = 0; i < n; i += 1) {
    keys.push(k)
    k = addDaysKey(k, -1)
  }
  return keys.reverse()
}

function loadHabits() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_HABITS.map((h) => ({ ...h, days: [...h.days] }))
    const data = JSON.parse(raw)
    if (!Array.isArray(data.habits)) return null
    return data.habits
      .filter((h) => h && typeof h.name === 'string' && Array.isArray(h.days))
      .map((h) => ({
        id: String(h.id || crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`),
        name: h.name.trim() || 'Habit',
        days: [...new Set(h.days.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))],
      }))
  } catch {
    return null
  }
}

function saveHabits(habits) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ habits }))
  } catch {
    /* ignore quota */
  }
}

function computeWeeklyConsistencyPercent(habits, today = todayKey()) {
  if (!habits.length) return 0
  const keys = lastNDayKeys(7, today)
  let hits = 0
  for (const k of keys) {
    for (const h of habits) {
      if (h.days.includes(k)) hits += 1
    }
  }
  const denom = habits.length * 7
  return denom === 0 ? 0 : Math.round((hits / denom) * 100)
}

function computeHabitStreakSummary(habits, today = todayKey()) {
  if (!habits.length) {
    return { maxStreak: 0, completedToday: 0, total: 0, weeklyConsistencyPercent: 0 }
  }
  const streaks = habits.map((h) => currentStreak(h.days, today))
  const maxStreak = Math.max(...streaks)
  const completedToday = habits.filter((h) => h.days.includes(today)).length
  return {
    maxStreak,
    completedToday,
    total: habits.length,
    weeklyConsistencyPercent: computeWeeklyConsistencyPercent(habits, today),
  }
}

export function HabitTracker({ onStreakSummary }) {
  const [habits, setHabits] = useState(() => loadHabits() ?? [])
  const [newName, setNewName] = useState('')
  const today = todayKey()
  const weekKeys = useMemo(() => lastNDayKeys(7, today), [today])

  useEffect(() => {
    saveHabits(habits)
  }, [habits])

  useEffect(() => {
    if (!onStreakSummary) return
    onStreakSummary(computeHabitStreakSummary(habits, today))
  }, [habits, today, onStreakSummary])

  const addHabit = useCallback(() => {
    const name = newName.trim()
    if (!name) return
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
    setHabits((prev) => [...prev, { id, name, days: [] }])
    setNewName('')
  }, [newName])

  const removeHabit = useCallback((id) => {
    setHabits((prev) => prev.filter((h) => h.id !== id))
  }, [])

  const toggleToday = useCallback((id) => {
    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== id) return h
        const done = h.days.includes(today)
        const days = done ? h.days.filter((d) => d !== today) : [...h.days, today].sort()
        return { ...h, days }
      }),
    )
  }, [today])

  return (
    <div className="scroll-mt-6 rounded-3xl border border-white/10 bg-slate-900/65 p-5" id="section-habits">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-300">Daily Habits</p>
          <p className="mt-1 max-w-md text-xs text-slate-500">
            Check off today&apos;s wins. Streaks and history stay on this device.
          </p>
        </div>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-400">
          {habits.filter((h) => h.days.includes(today)).length}/{habits.length || 0} today
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addHabit()}
          placeholder="New habit name…"
          className="min-w-[12rem] flex-1 rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-violet-400/50"
          aria-label="New habit name"
        />
        <button
          type="button"
          onClick={addHabit}
          className="rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 transition hover:brightness-110"
        >
          Add habit
        </button>
      </div>

      <div className="mt-4 space-y-3">
        {habits.length === 0 && (
          <p className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-4 text-sm text-slate-400">
            No habits yet—add one you can repeat daily. Small, concrete cues beat vague goals.
          </p>
        )}

        {habits.map((habit) => {
          const doneToday = habit.days.includes(today)
          const streak = currentStreak(habit.days, today)
          return (
            <div
              key={habit.id}
              className="rounded-2xl border border-white/10 bg-white/5 p-4 transition hover:border-violet-400/20"
            >
              <div className="flex flex-wrap items-start gap-3">
                <button
                  type="button"
                  onClick={() => toggleToday(habit.id)}
                  aria-pressed={doneToday}
                  className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 text-lg transition ${
                    doneToday
                      ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200 shadow-[0_0_16px_rgba(52,211,153,0.2)]'
                      : 'border-white/20 bg-slate-900/50 text-slate-500 hover:border-violet-400/40'
                  }`}
                  aria-label={doneToday ? `Mark ${habit.name} not done today` : `Mark ${habit.name} done today`}
                >
                  {doneToday ? '✓' : ''}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-slate-100">{habit.name}</p>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-violet-500/15 px-2.5 py-0.5 text-xs font-medium text-violet-200">
                        {streak} day{streak === 1 ? '' : 's'} streak
                      </span>
                      <button
                        type="button"
                        onClick={() => removeHabit(habit.id)}
                        className="rounded-lg px-2 py-1 text-xs text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-200"
                        aria-label={`Remove ${habit.name}`}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-1.5" title="Last 7 days (oldest → today)">
                    {weekKeys.map((k) => {
                      const hit = habit.days.includes(k)
                      const isToday = k === today
                      return (
                        <span
                          key={k}
                          className={`h-2.5 w-2.5 rounded-full ${
                            hit
                              ? 'bg-emerald-400/85 shadow-[0_0_8px_rgba(52,211,153,0.35)]'
                              : 'bg-slate-600/80'
                          } ${isToday ? 'ring-2 ring-violet-400/50 ring-offset-1 ring-offset-slate-900' : ''}`}
                        />
                      )
                    })}
                  </div>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
