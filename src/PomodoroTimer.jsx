import { useEffect, useState, useCallback, useId, useRef } from 'react'

const DEFAULT_WORK_SEC = 25 * 60
const SHORT_BREAK_SEC = 5 * 60
const LONG_BREAK_SEC = 15 * 60

function formatMmSs(totalSeconds) {
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function formatClockTime(d) {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

/**
 * @param {object} props
 * @param {string} [props.focusTaskLabel] — shown under the timer during work phase
 * @param {{ id: number; workSeconds: number; label?: string } | null} [props.externalSession] — when `id` changes, jump to work phase with that length and start
 * @param {(info: { workSeconds: number; label?: string }) => void} [props.onExternalSessionApplied]
 * @param {() => void} [props.onWorkPhaseComplete]
 */
export function PomodoroTimer({
  focusTaskLabel = '',
  externalSession = null,
  onExternalSessionApplied,
  onWorkPhaseComplete,
}) {
  const ringId = useId().replace(/:/g, '')
  const appliedExternalId = useRef(null)
  const secondsRef = useRef(0)
  const [workLabel, setWorkLabel] = useState('')
  const [phase, setPhase] = useState('work')
  const [workDurationSec, setWorkDurationSec] = useState(DEFAULT_WORK_SEC)
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_WORK_SEC)
  const [isRunning, setIsRunning] = useState(false)
  const [completedWorkSessions, setCompletedWorkSessions] = useState(0)
  const [pomodoroEndPreview, setPomodoroEndPreview] = useState(null)

  secondsRef.current = secondsLeft

  const durationForPhase = useCallback(
    (p) => {
      if (p === 'work') return workDurationSec
      if (p === 'shortBreak') return SHORT_BREAK_SEC
      return LONG_BREAK_SEC
    },
    [workDurationSec],
  )

  useEffect(() => {
    if (!externalSession) return
    if (appliedExternalId.current === externalSession.id) return
    appliedExternalId.current = externalSession.id
    const sec = Math.max(60, Math.min(120 * 60, Math.floor(externalSession.workSeconds || DEFAULT_WORK_SEC)))
    setWorkDurationSec(sec)
    setWorkLabel((externalSession.label || focusTaskLabel || '').trim())
    setPhase('work')
    setSecondsLeft(sec)
    setIsRunning(true)
    onExternalSessionApplied?.()
  }, [externalSession, onExternalSessionApplied, focusTaskLabel])

  useEffect(() => {
    if (!isRunning) {
      setPomodoroEndPreview(null)
      return
    }
    const tickPreview = () => {
      setPomodoroEndPreview(new Date(Date.now() + secondsRef.current * 1000))
    }
    tickPreview()
    const id = window.setInterval(() => {
      tickPreview()
      setSecondsLeft((s) => (s <= 1 ? 0 : s - 1))
    }, 1000)
    return () => window.clearInterval(id)
  }, [isRunning])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- advance Pomodoro phase when interval drives secondsLeft to 0
  useEffect(() => {
    if (secondsLeft !== 0 || !isRunning) return

    if (phase === 'work') {
      onWorkPhaseComplete?.()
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
      setSecondsLeft(workDurationSec)
    }
  }, [secondsLeft, isRunning, phase, workDurationSec, onWorkPhaseComplete])

  const resetRound = useCallback(() => {
    setSecondsLeft(durationForPhase(phase))
    setIsRunning(false)
  }, [phase, durationForPhase])

  const skipPhase = useCallback(() => {
    if (phase === 'work') {
      onWorkPhaseComplete?.()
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
      setSecondsLeft(workDurationSec)
    }
    setIsRunning(false)
  }, [phase, workDurationSec, onWorkPhaseComplete])

  const fullReset = useCallback(() => {
    setPhase('work')
    setWorkDurationSec(DEFAULT_WORK_SEC)
    setSecondsLeft(DEFAULT_WORK_SEC)
    setIsRunning(false)
    setCompletedWorkSessions(0)
    setWorkLabel('')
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

  const showEndHint = isRunning && secondsLeft > 0 && pomodoroEndPreview
  const displayLabel = phase === 'work' ? (workLabel || focusTaskLabel || '').trim() : ''

  return (
    <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset]">
      <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">🍅POMODORO</p>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="mt-1 text-xs text-slate-500">
            {workDurationSec / 60} / 5 / 15 min — long break every 4 focus rounds
          </p>
        </div>
        <span className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${phaseBadgeClass}`}>{phaseLabel}</span>
      </div>

      {displayLabel ? (
        <p className="mt-3 line-clamp-2 text-center text-sm text-slate-200" title={displayLabel}>
          {displayLabel}
        </p>
      ) : null}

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
              stroke={`url(#pomodoroRing-${ringId})`}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className="transition-[stroke-dashoffset] duration-1000 ease-linear"
            />
            <defs>
              <linearGradient id={`pomodoroRing-${ringId}`} x1="0%" y1="0%" x2="100%" y2="100%">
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
        {showEndHint ? (
          <p className="mt-2 text-xs text-slate-400">
            Ends around <span className="font-medium text-slate-200">{formatClockTime(pomodoroEndPreview)}</span>
          </p>
        ) : null}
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
