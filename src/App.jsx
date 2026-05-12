import { useCallback, useEffect, useRef, useState } from 'react'
import { HabitTracker } from './HabitTracker'
import { PomodoroTimer, POMODORO_WORK_SEC } from './PomodoroTimer'
import { Target } from 'lucide-react'

const navItems = [
  'Dashboard',
  'Focus Mode',
  'Reflection Journal',
  'Daily Habits',
  'Settings',
]

const navSectionIds = [
  'section-dashboard', 
  'section-focus',
  'section-reflection', 
  'section-habits', 
  'section-settings']

function getSpeechRecognition() {
  if (typeof window === 'undefined') return null
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  return SR ? new SR() : null
}

const QUICK_RE = /\b(email|e-?mail|text|call|reply|message|schedule|book|pay|invoice|remind|order)\b/i
const DEEP_RE = /\b(build|implement|research|write|draft|design|proposal|report|project|presentation|study|learn)\b/i

const FAKE_PRIORITIES = ['High', 'Medium', 'Low']
const FAKE_DUE_SLOTS = ['Today, 9:30 AM', 'Today, 11:15 AM', 'Today, 2:00 PM', 'Today, 4:30 PM', 'Today, 7:00 PM']

function splitOnConjunctionAnd(text) {
  return text
    .split(/\s+and\s+/i)
    .map((s) => s.trim())
    .filter((s) => s.length > 2)
}

function extractTaskChunks(text) {
  const raw = text.trim()
  if (!raw) return []

  const byLine = raw
    .split(/\n+/)
    .flatMap((line) => line.split(/\s*(?:[-•*]|\d+(?:\.|\)))\s+/))
    .map((s) => s.replace(/^[-•*\d.)]+\s*/, '').trim())
    .filter((s) => s.length > 2)

  let chunks = byLine.length > 1 ? [...new Set(byLine)] : null

  if (!chunks) {
    const byComma = raw
      .split(/[,;](?=\s|$)/)
      .map((s) => s.trim())
      .filter((s) => s.length > 2)
    chunks = byComma.length > 1 ? [...new Set(byComma)] : null
  }

  if (!chunks) {
    const byAnd = splitOnConjunctionAnd(raw)
    chunks = byAnd.length > 1 ? [...new Set(byAnd)] : null
  }

  if (!chunks) {
    const sentences = raw
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 4)
    chunks = sentences.length > 1 ? [...new Set(sentences)] : null
  }

  if (!chunks) chunks = [raw]

  const expanded = chunks.flatMap((c) => {
    const parts = splitOnConjunctionAnd(c)
    return parts.length > 1 ? parts : [c]
  })

  return [...new Set(expanded.map((t) => t.trim()).filter(Boolean))]
}

function titleCaseTask(sentence) {
  const t = sentence.trim()
  if (!t) return ''
  return t.charAt(0).toUpperCase() + t.slice(1)
}

function effortFromText(t) {
  const lower = t.toLowerCase()
  if (QUICK_RE.test(lower) && t.length < 120) return '5–15 min'
  if (DEEP_RE.test(lower) || t.length > 140) return '45–90 min'
  return '20–40 min'
}

function focusTipForTask(t, priority) {
  const lower = t.toLowerCase()
  if (priority === 'High') {
    return 'Use a 15-minute “first step” timer: one tab, phone face-down, only the smallest opening move.'
  }
  if (/call|email|text|message|reply/.test(lower)) {
    return 'Batch communication: draft in notes first, then send in one 10-minute window so context-switching stays low.'
  }
  if (/read|review|study/.test(lower)) {
    return 'Try body doubling (call or silent video) or read aloud for one page—engagement beats passive scanning.'
  }
  if (/write|draft|report|proposal/.test(lower)) {
    return 'Brain-dump bullets for 5 minutes, then reorder—perfectionism waits until structure exists.'
  }
  return 'Pick one clear “done” signal before you start (e.g., “message sent” or “section saved”).'
}

function reminderForTask(t, priority) {
  if (priority === 'High') {
    return 'Set a loud reminder in 25 minutes to check you actually started—momentum matters more than duration.'
  }
  if (/med|pill|appointment|call|pay|bill/.test(t.toLowerCase())) {
    return 'Pin it to a meal or commute so the cue is automatic, not memory-only.'
  }
  return 'Calendar a soft block (not just a task list line) so your future self sees the time container.'
}

function microtaskFromChunk(chunk) {
  const t = chunk.trim()
  if (!t) return ''
  const stripped = t.replace(/^(i need to|need to|i should|should|i have to|have to|remember to|don't forget to|dont forget to)\s+/i, '')
  const base = stripped || t
  if (base.length <= 56) return titleCaseTask(base)
  const firstSentence = base.split(/[.!?]/)[0]?.trim()
  if (firstSentence && firstSentence.length <= 72) return titleCaseTask(firstSentence)
  const words = base.split(/\s+/).slice(0, 9).join(' ')
  return titleCaseTask(words) + (base.split(/\s+/).length > 9 ? '…' : '')
}

function fakePriorityAt(index) {
  return FAKE_PRIORITIES[index % FAKE_PRIORITIES.length]
}

function motivationForTask(priority, index) {
  const pool =
    priority === 'High'
      ? [
          'You do not have to finish—just open the loop. Starting is the whole win.',
          'Pressure is loud; progress can be quiet. One small move still counts.',
        ]
      : priority === 'Medium'
        ? [
            'Steady beats heroic. A medium task done beats a perfect plan unopened.',
            'Your brain likes closure—give it a tiny finish line you can actually cross.',
          ]
        : [
            'Low priority still deserves kindness: batch it or delete it, but do not guilt-spiral.',
            'Energy is information. If this keeps sliding, it may need a smaller slice or a later date.',
          ]
  return pool[index % pool.length]
}

function analyzeTranscriptToProductivityCards(transcript) {
  const chunks = extractTaskChunks(transcript)
  return chunks.slice(0, 12).map((chunk, i) => {
    const title = titleCaseTask(chunk.slice(0, 120) + (chunk.length > 120 ? '…' : ''))
    const priority = fakePriorityAt(i)
    const effort = effortFromText(chunk)
    const microtask = microtaskFromChunk(chunk)
    return {
      id: `card-${i}-${title.slice(0, 20).replace(/\s+/g, '-')}`,
      title,
      microtask,
      priority,
      effort,
      focus: focusTipForTask(chunk, priority),
      reminder: reminderForTask(chunk, priority),
      motivation: motivationForTask(priority, i),
    }
  })
}

function uniqueStrings(list, max) {
  const seen = new Set()
  const out = []
  for (const s of list) {
    const t = s?.trim()
    if (!t || seen.has(t)) continue
    seen.add(t)
    out.push(t)
    if (out.length >= max) break
  }
  return out
}

function formatFocusDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  return `${m}m`
}

function computeProductivityScore({ focusMinutes, tasksCount, distractionSessions, weeklyPct }) {
  const normFocus = Math.min(100, (focusMinutes / 180) * 100)
  const normTasks = Math.min(100, (tasksCount / 15) * 100)
  const normBlocks = Math.min(100, (distractionSessions / 12) * 100)
  const w = Math.min(100, Math.max(0, weeklyPct))
  return Math.round((normFocus + normTasks + normBlocks + w) / 4)
}

function App() {
  const [activeNav, setActiveNav] = useState(0)
  const [habitStreakSummary, setHabitStreakSummary] = useState({
    maxStreak: 0,
    completedToday: 0,
    total: 0,
    weeklyConsistencyPercent: 0,
  })
  const [brainDump, setBrainDump] = useState('')
  const [interimTranscript, setInterimTranscript] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [speechError, setSpeechError] = useState(null)
  const [speechSupported, setSpeechSupported] = useState(() =>
    typeof window !== 'undefined' ? !!(window.SpeechRecognition || window.webkitSpeechRecognition) : true,
  )
  const [productivityCards, setProductivityCards] = useState([])
  const [recentTasks, setRecentTasks] = useState([])
  const [reminderCards, setReminderCards] = useState([])
  const [aiSuggestions, setAiSuggestions] = useState([])
  const [isOrganizing, setIsOrganizing] = useState(false)
  const [organizeHint, setOrganizeHint] = useState(null)
  const recognitionRef = useRef(null)
  const brainDumpRef = useRef(null)
  const organizeTimerRef = useRef(null)
  const [deepFocusSeconds, setDeepFocusSeconds] = useState(45 * 60)
  const [deepFocusRunning, setDeepFocusRunning] = useState(false)
  const [cumulativeDeepFocusSeconds, setCumulativeDeepFocusSeconds] = useState(0)
  const [pomodoroCompletedWorkSessions, setPomodoroCompletedWorkSessions] = useState(0)
  const [ambientPlaying, setAmbientPlaying] = useState(false)

  useEffect(() => {
    if (!speechSupported) return

    const recognition = getSpeechRecognition()
    if (!recognition) return

    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = 'en-US'

    recognition.onresult = (event) => {
      let interim = ''
      let finalChunk = ''

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i]
        const text = result[0]?.transcript ?? ''
        if (result.isFinal) {
          finalChunk += text
        } else {
          interim += text
        }
      }

      if (finalChunk) {
        setBrainDump((prev) => {
          const spacer = prev && !/\s$/.test(prev) && !/^\s/.test(finalChunk) ? ' ' : ''
          return prev + spacer + finalChunk
        })
        setInterimTranscript(interim)
      } else {
        setInterimTranscript(interim)
      }
    }

    recognition.onerror = (event) => {
      if (event.error === 'aborted' || event.error === 'no-speech') return
      setSpeechError(event.error === 'not-allowed' ? 'Microphone access denied.' : `Speech error: ${event.error}`)
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
      setInterimTranscript((current) => {
        if (current) {
          setBrainDump((prev) => {
            const spacer = prev && !/\s$/.test(prev) ? ' ' : ''
            return prev + spacer + current
          })
        }
        
        return ''
      })
    }
    recognitionRef.current = recognition

    return () => {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      try {
        recognition.stop()
      } catch {
        /* ignore */
      }
      recognitionRef.current = null
    }
  }, [speechSupported])
  useEffect(() => {
    let timer

    if (deepFocusRunning && deepFocusSeconds > 0) {
      timer = setInterval(() => {
        setDeepFocusSeconds((prev) => prev - 1)
        setCumulativeDeepFocusSeconds((t) => t + 1)
      }, 1000)
    }

    return () => clearInterval(timer)
  }, [deepFocusRunning, deepFocusSeconds])

const formatDeepFocusTime = (secs) => {
  const mins = Math.floor(secs / 60)
  const remainingSecs = secs % 60

  return `${String(mins).padStart(2, '0')}:${String(
    remainingSecs,
  ).padStart(2, '0')}`
}

  const stopListening = useCallback(() => {
    const rec = recognitionRef.current
    if (!rec) return
    setIsListening(false)
    try {
      rec.stop()
    } catch {
      /* ignore */
    }
  }, [])

  const startListening = useCallback(() => {
    setSpeechError(null)
    const rec = recognitionRef.current
    if (!rec) {
      setSpeechSupported(false)
      return
    }
    try {
      rec.start()
      setIsListening(true)
    } catch (err) {
      if (err.name === 'InvalidStateError') {
        try {
          rec.stop()
        } catch {
          /* ignore */
        }
        setTimeout(() => {
          try {
            rec.start()
            setIsListening(true)
          } catch (e2) {
            setSpeechError(e2.message || 'Could not start microphone.')
          }
        }, 0)
      } else {
        setSpeechError(err.message || 'Could not start microphone.')
      }
    }
  }, [])

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening()
    } else {
      startListening()
    }
  }, [isListening, startListening, stopListening])

  useEffect(() => {
    return () => {
      if (organizeTimerRef.current) window.clearTimeout(organizeTimerRef.current)
    }
  }, [])

  const liveBrainDumpText = isListening
    ? brainDump + (interimTranscript ? (brainDump && !/\s$/.test(brainDump) ? ' ' : '') + interimTranscript : '')
    : brainDump

  const scrollToNavSection = useCallback((index) => {
    const id = navSectionIds[index]
    if (!id) return
    setActiveNav(index)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const runOrganizeTasks = useCallback(() => {
    const trimmed = liveBrainDumpText.trim()
    if (!trimmed) {
      setOrganizeHint('Add a few tasks or thoughts to your brain dump first—then organize.')
      setProductivityCards([])
      setRecentTasks([])
      setReminderCards([])
      setAiSuggestions([])
      return
    }
    setOrganizeHint(null)
    setIsOrganizing(true)
    if (organizeTimerRef.current) window.clearTimeout(organizeTimerRef.current)
    organizeTimerRef.current = window.setTimeout(() => {
      const cards = analyzeTranscriptToProductivityCards(trimmed)
      setProductivityCards(cards)
      setRecentTasks(
        cards.slice(0, 5).map((c, i) => ({
          id: c.id,
          title: c.microtask,
          subtitle: c.title !== c.microtask ? c.title : null,
          priority: c.priority,
          due: FAKE_DUE_SLOTS[i % FAKE_DUE_SLOTS.length],
        })),
      )
      setReminderCards(uniqueStrings(cards.map((c) => c.reminder), 4))
      setAiSuggestions(uniqueStrings(cards.map((c) => c.focus), 4))
      setIsOrganizing(false)
      organizeTimerRef.current = null
      if (!cards.length) {
        setOrganizeHint('Try splitting items with line breaks, bullets, or commas so each task is easier to spot.')
        setRecentTasks([])
        setReminderCards([])
        setAiSuggestions([])
      }
    }, 480)
  }, [liveBrainDumpText])

  const handlePomodoroWorkSessions = useCallback((n) => {
    setPomodoroCompletedWorkSessions(n)
  }, [])

  const pomodoroFocusSeconds = pomodoroCompletedWorkSessions * POMODORO_WORK_SEC
  const totalFocusSeconds = cumulativeDeepFocusSeconds + pomodoroFocusSeconds
  const deepFocusTimeLabel = formatFocusDuration(totalFocusSeconds)
  const tasksCompletedCount = productivityCards.length
  const distractionBlocksCount = pomodoroCompletedWorkSessions
  const weeklyConsistency = habitStreakSummary.weeklyConsistencyPercent ?? 0
  const productivityScore = computeProductivityScore({
    focusMinutes: totalFocusSeconds / 60,
    tasksCount: tasksCompletedCount,
    distractionSessions: distractionBlocksCount,
    weeklyPct: weeklyConsistency,
  })

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,_rgba(139,92,246,0.22),_transparent_45%),radial-gradient(circle_at_bottom_right,_rgba(59,130,246,0.2),_transparent_45%)]" />
      <div className="relative mx-auto grid min-h-screen max-w-7xl grid-cols-1 lg:grid-cols-[260px_1fr]">
        <aside className="border-b border-white/10 bg-slate-900/70 p-5 backdrop-blur-xl lg:border-b-0 lg:border-r">
          <div className="mb-8">
            <p className="text-sm text-indigo-300">NeuroPilot AI</p>
            <h1 className="mt-1 text-2xl font-semibold">Focus Dashboard</h1>
          </div>
          <nav className="space-y-2">
            {navItems.map((item, idx) => (
              <button
                key={item}
                type="button"
                onClick={() => scrollToNavSection(idx)}
                className={`w-full rounded-2xl px-4 py-3 text-left text-sm transition ${
                  idx === activeNav
                    ? 'bg-gradient-to-r from-violet-500/40 to-blue-500/40 text-white shadow-lg shadow-blue-500/20'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {item}
              </button>
            ))}
          </nav>
          <div className="mt-8 rounded-3xl border border-violet-300/20 bg-gradient-to-br from-violet-500/20 to-blue-500/20 p-4">
            <p className="text-xs uppercase tracking-wider text-violet-200">Streak counter</p>
            <p className="mt-2 text-3xl font-bold">
              {habitStreakSummary.maxStreak > 0 ? `${habitStreakSummary.maxStreak} days` : '—'}
            </p>
            <p className="mt-1 text-sm text-slate-300">
              {habitStreakSummary.total > 0
                ? `${habitStreakSummary.completedToday}/${habitStreakSummary.total} habits today · best streak`
                : 'Add habits to track your streak.'}
            </p>
          </div>
        </aside>

        <main className="p-4 sm:p-6 lg:p-8">
          <header
            id="section-dashboard"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 scroll-mt-6 rounded-3xl border border-white/10 bg-slate-900/60 p-4 backdrop-blur-xl"
          >
            <div>
              <p className="text-sm text-slate-400">Welcome back, Alex</p>
              <h2 className="text-xl font-semibold sm:text-2xl">Your ADHD productivity cockpit</h2>
            </div>
            <div className="rounded-2xl bg-white/5 px-4 py-2 text-sm">
              Productivity Score:{' '}
              <span className="font-semibold text-emerald-300">{productivityScore}</span>
            </div>
          </header>

          <section className="grid gap-4 lg:grid-cols-2">

  {/* LEFT — VOICE BRAIN DUMP */}
  <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset]">

    <div className="mb-4 flex items-center justify-between">
      <div>
        <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">
          🎤 Voice Brain Dump
        </p>

        <p className="mt-2 text-sm text-slate-300">
          Speak freely—your transcript streams here.
          <br />
          Tap the mic to start or stop listening.
        </p>
      </div>

      <div
        className={`rounded-full border px-3 py-1 text-xs ${
          isListening
            ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
            : 'border-white/10 bg-white/5 text-slate-400'
        }`}
      >
        {isListening ? 'Listening' : 'Ready'}
      </div>
    </div>

    <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
      <textarea
        ref={brainDumpRef}
        value={
          isListening
            ? brainDump +
              (interimTranscript
                ? (brainDump && !/\s$/.test(brainDump) ? ' ' : '') +
                  interimTranscript
                : '')
            : brainDump
        }
        onChange={(e) => !isListening && setBrainDump(e.target.value)}
        readOnly={isListening}
        rows={6}
        className="min-h-[170px] w-full resize-none rounded-xl border border-white/5 bg-slate-900/50 p-4 text-sm text-slate-100 outline-none placeholder:text-slate-500"
        placeholder="Your brain dump appears here—dictate with the mic or type when not recording..."
      />

      <p className="mt-3 text-xs text-slate-500">
        {brainDump.length} characters
      </p>
    </div>

    <div className="mt-5 flex items-center gap-4">

      {/* MIC BUTTON */}
      <button
        type="button"
        onClick={toggleListening}
        disabled={!speechSupported}
        className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl ${
          isListening
            ? 'bg-gradient-to-br from-violet-500 to-blue-600'
            : 'bg-gradient-to-br from-violet-600 to-blue-600'
        }`}
      >
        <svg
          className="h-6 w-6 text-white"
          fill="currentColor"
          viewBox="0 0 24 24"
        >
          <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
          <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
        </svg>
      </button>

      {/* TEXT */}
      <div className="flex-1">
        <p className="text-sm font-medium text-white">
          Microphone
        </p>

        <p className="mt-1 text-xs text-slate-400">
          Uses your browser’s built-in speech engine
          (on-device where supported).
        </p>
      </div>

      {/* KEYBOARD BUTTON */}
      <button
        type="button"
        onClick={() => brainDumpRef.current?.focus()}
        className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white"
      >
        Use keyboard
      </button>
    </div>

    {/* ORGANIZE BUTTON */}
    <button
      type="button"
      onClick={runOrganizeTasks}
      disabled={isOrganizing}
      className="mt-5 w-full rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 py-4 text-base font-semibold text-white"
    >
      {isOrganizing
        ? 'Building your action plan...'
        : 'Organize Tasks'}
    </button>

  </div>

  {/* RIGHT — AI ORGANIZED ACTIVITY */}
  <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5">

    <div className="mb-6">
      <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">
        ✨ AI Organized Activity
      </p>

      <p className="mt-2 text-sm text-slate-400">
        Pulled from your latest organize pass.
      </p>
    </div>

    <div className="space-y-4">

      {/* MICROTASKS */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5">

        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-2xl">
            📋
          </div>

          <div>
            <p className="font-semibold text-white">
              Microtasks
            </p>

            <p className="mt-1 text-sm text-slate-400">
              Bite-sized next steps extracted from your brain dump.
            </p>
          </div>
        </div>

        <div className="rounded-full bg-violet-500/20 px-3 py-1 text-sm text-violet-200">
          {productivityCards.length} items
        </div>
      </div>

      {/* REMINDERS */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5">

        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-2xl">
            🔔
          </div>

          <div>
            <p className="font-semibold text-white">
              Reminder Cards
            </p>

            <p className="mt-1 text-sm text-slate-400">
              Personalized nudges matched to each microtask.
            </p>
          </div>
        </div>

        <div className="rounded-full bg-violet-500/20 px-3 py-1 text-sm text-violet-200">
          {reminderCards.length} cards
        </div>
      </div>

      {/* AI SUGGESTIONS */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5">

        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-yellow-500/15 text-2xl">
            💡
          </div>

          <div>
            <p className="font-semibold  text-white">
              AI Suggestions
            </p>

            <p className="mt-1 text-sm text-slate-400">
              Focus ideas derived from the tasks you organized.
            </p>
          </div>
        </div>

        <div className="rounded-full bg-violet-500/20 px-3 py-1 text-sm text-violet-200">
          {aiSuggestions.length} ideas
        </div>
      </div>

      {/* RECENT TASKS */}
      <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] p-5">

        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-2xl">
            🗂️
          </div>

          <div>
            <p className="font-semibold text-white">
              Recent Tasks
            </p>

            <p className="mt-1 text-sm text-slate-400">
              Your latest microtasks with priority and due times.
            </p>
          </div>
        </div>

        <div className="rounded-full bg-violet-500/20 px-3 py-1 text-sm text-violet-200">
          {recentTasks.length} tasks
        </div>
      </div>

    </div>

  </div>

</section>
          <section
  id="section-focus"
  className="mt-4 space-y-4 scroll-mt-6"
>

  {/* ROW 1 */}
 <div className="grid items-stretch gap-4 xl:grid-cols-2">

    {/* LEFT */}
    <div className="space-y-4">

      <div className="flex h-full flex-col rounded-3xl border border-white/10 bg-slate-900/65 p-5">
      <PomodoroTimer onCompletedWorkSessionsChange={handlePomodoroWorkSessions} />
      </div>

    </div>

    {/* RIGHT */}
    <div className="space-y-4">

    <div className="flex h-full flex-col rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset]">

  <div className="flex items-center gap-2">
    <Target className="h-5 w-5 text-cyan-400" />

    <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">
      Deep Focus Mode
    </p>
  </div>
<div className="mt-3 flex min-h-[400px] flex-col rounded-2xl bg-slate-800/60 p-3">
          <h3 className="text-lg font-semibold text-white">
            Current Focus Task
          </h3>

          <p className="mt-2 text-slate-300">
            Complete your highest priority task without distractions.
          </p>

          <div className="mt-4 rounded-xl bg-slate-900/80 p-4">
            <p className="text-sm text-slate-400">Active Task</p>

            <input
              type="text"
              placeholder="Enter your main focus task..."
              className="mt-2 w-full rounded-xl bg-slate-800 p-3 text-white outline-none"
            />
          </div>

          <div className="mt-4 flex gap-3">
           <button
  type="button"
  onClick={() => setDeepFocusRunning((prev) => !prev)}
  className="flex-1 rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 py-2 text-sm font-medium"
>
  {deepFocusRunning
    ? `Pause • ${formatDeepFocusTime(deepFocusSeconds)}`
    : `Start • ${formatDeepFocusTime(deepFocusSeconds)}`}
</button>

            <button
  type="button"
  onClick={() => setAmbientPlaying((prev) => !prev)}
  className="rounded-2xl border border-white/10 px-4 py-2 text-sm text-slate-300"
>
  {ambientPlaying ? 'Sound On' : 'Ambient Sound'}
</button>
          </div>
        </div>
      </div>

     
    </div>

  </div>

</section>
<section className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Deep Focus Time</p>
              <p className="mt-2 text-2xl font-semibold">{deepFocusTimeLabel}</p>
              <p className="mt-1 text-xs text-slate-500">Deep focus timer + completed Pomodoro work</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Tasks Completed</p>
              <p className="mt-2 text-2xl font-semibold">{tasksCompletedCount}</p>
              <p className="mt-1 text-xs text-slate-500">Microtasks from your last organize pass</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Distraction Blocks</p>
              <p className="mt-2 text-2xl font-semibold">{distractionBlocksCount}</p>
              <p className="mt-1 text-xs text-slate-500">Completed Pomodoro focus rounds</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Weekly Consistency</p>
              <p className="mt-2 text-2xl font-semibold">{weeklyConsistency}%</p>
              <p className="mt-1 text-xs text-slate-500">Habit check-ins over the last 7 days</p>
            </div>
          </section>

          <section className="mt-4 grid gap-4 lg:grid-cols-2">
            <div
              id="section-reflection"
              className="scroll-mt-6 rounded-3xl border border-white/10 bg-slate-900/65 p-5"
            >
              <p className="text-sm text-slate-300">Reflection Journal</p>
              <textarea
                className="mt-3 h-32 w-full rounded-2xl border border-white/10 bg-white/5 p-3 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-violet-400"
                placeholder="How did focus feel today? What worked and what did not?"
              />
            </div>

            <HabitTracker onStreakSummary={setHabitStreakSummary} />
          </section>

          <section
            id="section-settings"
            className="mt-4 scroll-mt-6 rounded-3xl border border-white/10 bg-slate-900/65 p-5"
          >
            <p className="text-sm text-slate-300">Settings</p>
            <p className="mt-2 text-sm text-slate-400">
              Habits are saved in your browser (local storage) on this device only. Clearing site data will reset them.
            </p>
          </section>
          {ambientPlaying && (
  <iframe
    width="0"
    height="0"
    src="https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=1"
    title="Ambient Sound"
    allow="autoplay"
  />
)}
        </main>
        </div>
      </div>
  );
}
export default App
