import { useEffect, useState, useCallback } from 'react'
import { Timer, Brain, Mic, Bell, NotebookPen } from 'lucide-react'

export const POMODORO_WORK_SEC = 25 * 60
const SHORT_BREAK_SEC = 5 * 60
const LONG_BREAK_SEC = 15 * 60

const WORK_SEC = POMODORO_WORK_SEC

function formatMmSs(totalSeconds) {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function PomodoroTimer({ onCompletedWorkSessionsChange }) {
  const [phase, setPhase] = useState('work')
  const [secondsLeft, setSecondsLeft] = useState(WORK_SEC)
  const [isRunning, setIsRunning] = useState(false)
  const [completedWorkSessions, setCompletedWorkSessions] = useState(0)

  useEffect(() => {
    onCompletedWorkSessionsChange?.(completedWorkSessions)
  }, [completedWorkSessions, onCompletedWorkSessionsChange])

  const durationForPhase = useCallback((p) => {
    if (p === 'work') return WORK_SEC
    if (p === 'shortBreak') return SHORT_BREAK_SEC
    return LONG_BREAK_SEC
  }, [])

  useEffect(() => {
    if (!isRunning) return
    const id = window.setInterval(() => {
      setSecondsLeft((s) => (s <= 1 ? 0 : s - 1))
    }, 1000)
    return () => window.clearInterval(id)
  }, [isRunning])

  useEffect(() => {
    if (secondsLeft !== 0 || !isRunning) return

    if (phase === 'work') {
      setCompletedWorkSessions((c) => {
        const next = c + 1
        if (next % 4 === 0) {
          setPhase('longBreak')
          setSecondsLeft(LONG_BREAK_SEC)
        } else {
          setPhase('shortBreak')
          setSecondsLeft(SHORT_BREAK_SEC)
        }
        return next
      })
    } else {
      setPhase('work')
      setSecondsLeft(WORK_SEC)
    }
  }, [secondsLeft, isRunning, phase])

  const resetRound = useCallback(() => {
    setSecondsLeft(durationForPhase(phase))
    setIsRunning(false)
  }, [phase, durationForPhase])

  const skipPhase = useCallback(() => {
    if (phase === 'work') {
      setCompletedWorkSessions((c) => {
        const next = c + 1
        if (next % 4 === 0) {
          setPhase('longBreak')
          setSecondsLeft(LONG_BREAK_SEC)
        } else {
          setPhase('shortBreak')
          setSecondsLeft(SHORT_BREAK_SEC)
        }
        return next
      })
    } else {
      setPhase('work')
      setSecondsLeft(WORK_SEC)
    }
    setIsRunning(false)
  }, [phase])

  const fullReset = useCallback(() => {
    setPhase('work')
    setSecondsLeft(WORK_SEC)
    setIsRunning(false)
    setCompletedWorkSessions(0)
  }, [])

  const total = durationForPhase(phase)
  const progress = total > 0 ? (total - secondsLeft) / total : 0
  const circumference = 2 * Math.PI * 52
  const strokeDashoffset = circumference * (1 - progress)

  const phaseLabel =
    phase === 'work' ? 'Focus' : phase === 'shortBreak' ? 'Short break' : 'Long break'
  const phaseHint =
    phase === 'work'
      ? 'One bounded sprint—phone away, single tab if you can.'
      : phase === 'shortBreak'
        ? 'Step away, water, or look out a window.'
        : 'Recover properly before the next round.'

  const phaseBadgeClass =
    phase === 'work'
      ? 'bg-violet-500/20 text-violet-200 border-violet-400/30'
      : phase === 'shortBreak'
        ? 'bg-sky-500/20 text-sky-200 border-sky-400/30'
        : 'bg-amber-500/20 text-amber-200 border-amber-400/30'

  return (
    
    <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset]">
      <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">
         🍅POMODORO
      </p>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="mt-1 text-xs text-slate-500">25 / 5 / 15 — long break every 4 focus rounds</p>
        </div>
        <span className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${phaseBadgeClass}`}>{phaseLabel}</span>
      </div>

      <div className="mt-5 flex flex-col items-center">
        <div className="relative flex h-36 w-36 items-center justify-center">
          <svg className="absolute h-full w-full -rotate-90" viewBox="0 0 120 120" aria-hidden>
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth="8"
            />
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="url(#pomodoroRing)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-1000 ease-linear"
            />
            <defs>
              <linearGradient id="pomodoroRing" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="rgb(139, 92, 246)" />
                <stop offset="100%" stopColor="rgb(59, 130, 246)" />
              </linearGradient>
            </defs>
          </svg>
          <div className="relative text-center">
            <p className="font-mono text-3xl font-semibold tabular-nums tracking-tight text-white">
              {formatMmSs(secondsLeft)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {completedWorkSessions} focus {completedWorkSessions === 1 ? 'round' : 'rounds'} done
            </p>
          </div>
        </div>
        <p className="mt-4 max-w-[240px] text-center text-xs leading-relaxed text-slate-400">{phaseHint}</p>
      </div>

      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setIsRunning((r) => !r)}
          className="min-w-0 flex-1 rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 transition hover:brightness-110"
        >
          {isRunning ? 'Pause' : secondsLeft === total ? 'Start' : 'Resume'}
        </button>
        <button
          type="button"
          onClick={resetRound}
          className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-violet-400/30 hover:bg-white/10"
        >
          Reset round
        </button>
        <button
          type="button"
          onClick={skipPhase}
          className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-violet-400/30 hover:bg-white/10"
        >
          Skip
        </button>
      </div>
      <button
        type="button"
        onClick={fullReset}
        className="mt-2 w-full rounded-2xl py-2 text-xs text-slate-500 transition hover:text-slate-300"
      >
        Reset all (focus count)
      </button>
    </div>
  )
}
