import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HabitTracker } from './HabitTracker'
import { PomodoroTimer } from './PomodoroTimer'
import { Target } from 'lucide-react'
import { loadTaskStore, saveTaskStore } from './taskPersistence.js'

const navItems = ['Dashboard', 'Focus Mode', 'Reflection Journal', 'Daily Habits', 'Settings']

const navSectionIds = [
  'section-dashboard',
  'section-focus',
  'section-reflection',
  'section-habits',
  'section-settings',
]

function getSpeechRecognition() {
  if (typeof window === 'undefined') return null
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition
  return SR ? new SR() : null
}

const QUICK_RE = /\b(email|e-?mail|text|call|reply|message|schedule|book|pay|invoice|remind|order)\b/i
const DEEP_RE = /\b(build|implement|research|write|draft|design|proposal|report|project|presentation|study|learn)\b/i

const FAKE_PRIORITIES = ['High', 'Medium', 'Low']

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

/** @param {string} effort */
function effortToPomodoroSeconds(effort) {
  if (/5.?15/.test(effort)) return 10 * 60
  if (/45.?90/.test(effort)) return 45 * 60
  return 25 * 60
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
  const stripped = t.replace(
    /^(i need to|need to|i should|should|i have to|have to|remember to|don't forget to|dont forget to)\s+/i,
    '',
  )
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
      dueAt: null,
      completedAt: null,
    }
  })
}

function priorityRank(p) {
  if (p === 'High') return 0
  if (p === 'Medium') return 1
  return 2
}

function sortActiveCards(cards) {
  return [...cards]
    .filter((c) => !c.completedAt)
    .sort((a, b) => {
      const da = a.dueAt ? new Date(a.dueAt).getTime() : Infinity
      const db = b.dueAt ? new Date(b.dueAt).getTime() : Infinity
      if (da !== db) return da - db
      return priorityRank(a.priority) - priorityRank(b.priority)
    })
}

function formatDueShort(iso) {
  if (!iso) return 'No due time'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'No due time'
  const now = new Date()
  const isToday =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  if (isToday) return `Today, ${time}`
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function toDatetimeLocalValue(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromDatetimeLocalValue(s) {
  if (!s || !s.trim()) return null
  const t = new Date(s).getTime()
  if (Number.isNaN(t)) return null
  return new Date(t).toISOString()
}

function formatClockTime(d) {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

function todayStripCards(cards, horizonHours = 12) {
  const now = Date.now()
  const end = now + horizonHours * 60 * 60 * 1000
  return sortActiveCards(cards).filter((c) => {
    if (!c.dueAt) return false
    const t = new Date(c.dueAt).getTime()
    return !Number.isNaN(t) && t >= now && t <= end
  })
}

function ActivityAccordionRow({ icon, title, description, count, expanded, onToggle, children }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-3 p-5 text-left transition hover:bg-white/[0.06]"
      >
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-2xl">
            {icon}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-white">{title}</p>
            <p className="mt-1 text-sm text-slate-400">{description}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded-full bg-violet-500/20 px-3 py-1 text-sm text-violet-200">{count}</span>
          <span className="text-slate-500">{expanded ? '▾' : '▸'}</span>
        </div>
      </button>
      {expanded ? <div className="border-t border-white/10 px-3 pb-3 pt-1">{children}</div> : null}
    </div>
  )
}

function App() {
  const stored = typeof window !== 'undefined' ? loadTaskStore() : null
  const [activeNav, setActiveNav] = useState(0)
  const [habitStreakSummary, setHabitStreakSummary] = useState({ maxStreak: 0, completedToday: 0, total: 0 })
  const [brainDump, setBrainDump] = useState(stored?.brainDumpSnapshot ?? '')
  const [interimTranscript, setInterimTranscript] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [speechError, setSpeechError] = useState(null)
  const [speechSupported, setSpeechSupported] = useState(() =>
    typeof window !== 'undefined' ? !!(window.SpeechRecognition || window.webkitSpeechRecognition) : true,
  )
  const [productivityCards, setProductivityCards] = useState(() => stored?.cards ?? [])
  const [isOrganizing, setIsOrganizing] = useState(false)
  const [organizeHint, setOrganizeHint] = useState(null)
  const [expandedSection, setExpandedSection] = useState(null)
  const [detailCardId, setDetailCardId] = useState(null)
  const [activeFocusTask, setActiveFocusTask] = useState('')
  const [activeTaskId, setActiveTaskId] = useState(null)
  const [pomodoroSession, setPomodoroSession] = useState(null)
  const [tasksCompletedCount, setTasksCompletedCount] = useState(0)
  const [notificationPermission, setNotificationPermission] = useState(
    () => (typeof Notification !== 'undefined' ? Notification.permission : 'denied'),
  )

  const recognitionRef = useRef(null)
  const brainDumpRef = useRef(null)
  const organizeTimerRef = useRef(null)
  const dueAlarmIds = useRef([])

  const [deepFocusSeconds, setDeepFocusSeconds] = useState(45 * 60)
  const [deepFocusRunning, setDeepFocusRunning] = useState(false)
  const [ambientPlaying, setAmbientPlaying] = useState(false)
  const [wallClock, setWallClock] = useState(() => Date.now())
  const [deepFocusEndsAtLabel, setDeepFocusEndsAtLabel] = useState(null)

  const detailCard = useMemo(
    () => productivityCards.find((c) => c.id === detailCardId) ?? null,
    [productivityCards, detailCardId],
  )

  const sortedActive = useMemo(() => sortActiveCards(productivityCards), [productivityCards])
  const recentList = useMemo(() => sortedActive.slice(0, 5), [sortedActive])
  const stripItems = useMemo(() => todayStripCards(productivityCards, 12), [productivityCards])

  const updateCard = useCallback((id, patch) => {
    setProductivityCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }, [])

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
      }, 1000)
    }
    return () => clearInterval(timer)
  }, [deepFocusRunning, deepFocusSeconds])

  useEffect(() => {
    if (!deepFocusRunning || deepFocusSeconds <= 0) {
      setDeepFocusEndsAtLabel(null)
      return
    }
    setDeepFocusEndsAtLabel(formatClockTime(new Date(Date.now() + deepFocusSeconds * 1000)))
  }, [deepFocusRunning, deepFocusSeconds])

  useEffect(() => {
    const id = window.setInterval(() => setWallClock(Date.now()), 30000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    saveTaskStore({ cards: productivityCards, brainDumpSnapshot: brainDump })
  }, [productivityCards, brainDump])

  useEffect(() => {
    dueAlarmIds.current.forEach((id) => window.clearTimeout(id))
    dueAlarmIds.current = []
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return

    const now = Date.now()
    const maxMs = 24 * 60 * 60 * 1000
    let scheduled = 0
    for (const card of productivityCards) {
      if (card.completedAt || !card.dueAt || scheduled >= 32) continue
      const t = new Date(card.dueAt).getTime()
      if (Number.isNaN(t)) continue
      const delay = t - now
      if (delay <= 0 || delay > maxMs) continue
      const tid = window.setTimeout(() => {
        try {
          new Notification('Task due', { body: card.microtask, tag: card.id })
        } catch {
          /* ignore */
        }
      }, delay)
      dueAlarmIds.current.push(tid)
      scheduled += 1
    }
    return () => {
      dueAlarmIds.current.forEach((id) => window.clearTimeout(id))
      dueAlarmIds.current = []
    }
  }, [productivityCards])

  const formatDeepFocusTime = (secs) => {
    const mins = Math.floor(secs / 60)
    const remainingSecs = secs % 60
    return `${String(mins).padStart(2, '0')}:${String(remainingSecs).padStart(2, '0')}`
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

  const openDetail = useCallback((id) => {
    setDetailCardId(id)
  }, [])

  const closeDetail = useCallback(() => setDetailCardId(null), [])

  const setFocusFromCard = useCallback(
    (card) => {
      setActiveFocusTask(card.microtask)
      setActiveTaskId(card.id)
      const sec = effortToPomodoroSeconds(card.effort)
      setDeepFocusSeconds(Math.max(45 * 60, Math.min(90 * 60, sec)))
      scrollToNavSection(1)
    },
    [scrollToNavSection],
  )

  const startPomodoroForCard = useCallback(
    (card) => {
      setPomodoroSession({
        id: Date.now(),
        workSeconds: effortToPomodoroSeconds(card.effort),
        label: card.microtask,
      })
      scrollToNavSection(1)
    },
    [scrollToNavSection],
  )

  const handlePomodoroExternalApplied = useCallback(() => {
    setPomodoroSession(null)
  }, [])

  const runOrganizeTasks = useCallback(() => {
    const trimmed = liveBrainDumpText.trim()
    if (!trimmed) {
      setOrganizeHint('Add a few tasks or thoughts to your brain dump first—then organize.')
      setProductivityCards([])
      setDetailCardId(null)
      return
    }
    setOrganizeHint(null)
    setIsOrganizing(true)
    if (organizeTimerRef.current) window.clearTimeout(organizeTimerRef.current)
    organizeTimerRef.current = window.setTimeout(() => {
      const cards = analyzeTranscriptToProductivityCards(trimmed)
      setProductivityCards(cards)
      setDetailCardId((prev) => (prev && cards.some((c) => c.id === prev) ? prev : null))
      setIsOrganizing(false)
      organizeTimerRef.current = null
      if (!cards.length) {
        setOrganizeHint('Try splitting items with line breaks, bullets, or commas so each task is easier to spot.')
      }
    }, 480)
  }, [liveBrainDumpText])

  const requestNotificationPermission = useCallback(async () => {
    if (typeof Notification === 'undefined') return
    try {
      const p = await Notification.requestPermission()
      setNotificationPermission(p)
    } catch {
      setNotificationPermission('denied')
    }
  }, [])

  const toggleSection = (key) => {
    setExpandedSection((prev) => (prev === key ? null : key))
  }

  const microtasksCount = productivityCards.filter((c) => !c.completedAt).length
  const remindersCount = productivityCards.filter((c) => !c.completedAt).length
  const suggestionsCount = productivityCards.filter((c) => !c.completedAt).length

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
              Tasks done (session): <span className="font-semibold text-emerald-300">{tasksCompletedCount}</span>
            </div>
          </header>

          {stripItems.length > 0 ? (
            <section className="mb-4 rounded-2xl border border-cyan-500/20 bg-slate-900/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-cyan-300">Next on your calendar (12h)</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {stripItems.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openDetail(c.id)}
                    className="max-w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-xs text-slate-200 transition hover:border-violet-400/40 hover:bg-white/10"
                  >
                    <span className="font-medium text-white">{c.microtask}</span>
                    <span className="mt-0.5 block text-slate-400">{formatDueShort(c.dueAt)}</span>
                  </button>
                ))}
              </div>
            </section>
          ) : null}

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">🎤 Voice Brain Dump</p>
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

              {speechError ? <p className="mb-2 text-sm text-rose-300">{speechError}</p> : null}
              {organizeHint ? <p className="mb-2 text-sm text-amber-200">{organizeHint}</p> : null}

              <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-4">
                <textarea
                  ref={brainDumpRef}
                  value={
                    isListening
                      ? brainDump +
                        (interimTranscript
                          ? (brainDump && !/\s$/.test(brainDump) ? ' ' : '') + interimTranscript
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
                  {brainDump.length} characters · {sortedActive.length} active tasks after organize
                </p>
              </div>

              <div className="mt-5 flex items-center gap-4">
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
                  <svg className="h-6 w-6 text-white" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
                    <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
                  </svg>
                </button>
                <div className="flex-1">
                  <p className="text-sm font-medium text-white">Microphone</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Uses your browser’s built-in speech engine (on-device where supported).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => brainDumpRef.current?.focus()}
                  className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-medium text-white"
                >
                  Use keyboard
                </button>
              </div>

              <button
                type="button"
                onClick={runOrganizeTasks}
                disabled={isOrganizing}
                className="mt-5 w-full rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 py-4 text-base font-semibold text-white disabled:opacity-60"
              >
                {isOrganizing ? 'Building your action plan...' : 'Organize Tasks'}
              </button>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5">
              <div className="mb-6">
                <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">✨ AI Organized Activity</p>
                <p className="mt-2 text-sm text-slate-400">Tap a section to expand. Click a row for full detail and actions.</p>
              </div>

              <div className="space-y-3">
                <ActivityAccordionRow
                  icon="📋"
                  title="Microtasks"
                  description="Bite-sized next steps extracted from your brain dump."
                  count={microtasksCount}
                  expanded={expandedSection === 'microtasks'}
                  onToggle={() => toggleSection('microtasks')}
                >
                  {sortedActive.length === 0 ? (
                    <p className="px-2 py-2 text-sm text-slate-500">Organize your brain dump to see microtasks here.</p>
                  ) : (
                    <ul className="max-h-56 space-y-1 overflow-y-auto">
                      {sortedActive.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => openDetail(c.id)}
                            className="flex w-full items-start justify-between gap-2 rounded-xl px-2 py-2 text-left text-sm text-slate-200 hover:bg-white/10"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="font-medium text-white">{c.microtask}</span>
                              {c.title !== c.microtask ? (
                                <span className="mt-0.5 block truncate text-xs text-slate-500">{c.title}</span>
                              ) : null}
                            </span>
                            <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-xs text-violet-200">
                              {c.priority}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </ActivityAccordionRow>

                <ActivityAccordionRow
                  icon="🔔"
                  title="Reminder Cards"
                  description="Nudges paired with each microtask—open one to edit due time or start focus."
                  count={remindersCount}
                  expanded={expandedSection === 'reminders'}
                  onToggle={() => toggleSection('reminders')}
                >
                  {sortedActive.length === 0 ? (
                    <p className="px-2 py-2 text-sm text-slate-500">No reminders yet.</p>
                  ) : (
                    <ul className="max-h-56 space-y-1 overflow-y-auto">
                      {sortedActive.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => openDetail(c.id)}
                            className="w-full rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10"
                          >
                            <p className="font-medium text-white">{c.microtask}</p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-400">{c.reminder}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </ActivityAccordionRow>

                <ActivityAccordionRow
                  icon="💡"
                  title="AI Suggestions"
                  description="Focus ideas derived from each task."
                  count={suggestionsCount}
                  expanded={expandedSection === 'suggestions'}
                  onToggle={() => toggleSection('suggestions')}
                >
                  {sortedActive.length === 0 ? (
                    <p className="px-2 py-2 text-sm text-slate-500">No suggestions yet.</p>
                  ) : (
                    <ul className="max-h-56 space-y-1 overflow-y-auto">
                      {sortedActive.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => openDetail(c.id)}
                            className="w-full rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10"
                          >
                            <p className="font-medium text-white">{c.microtask}</p>
                            <p className="mt-1 text-xs leading-relaxed text-slate-400">{c.focus}</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </ActivityAccordionRow>

                <ActivityAccordionRow
                  icon="🗂️"
                  title="Recent Tasks"
                  description="Sorted by due time, then priority (incomplete only)."
                  count={recentList.length}
                  expanded={expandedSection === 'recent'}
                  onToggle={() => toggleSection('recent')}
                >
                  {recentList.length === 0 ? (
                    <p className="px-2 py-2 text-sm text-slate-500">No active tasks with ordering yet.</p>
                  ) : (
                    <ul className="max-h-56 space-y-1 overflow-y-auto">
                      {recentList.map((c) => (
                        <li key={c.id}>
                          <button
                            type="button"
                            onClick={() => openDetail(c.id)}
                            className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-white/10"
                          >
                            <span className="min-w-0 flex-1 font-medium text-white">{c.microtask}</span>
                            <span className="shrink-0 text-xs text-slate-400">{formatDueShort(c.dueAt)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </ActivityAccordionRow>
              </div>
            </div>
          </section>

          <section id="section-focus" className="mt-4 space-y-4 scroll-mt-6">
            <div className="grid items-stretch gap-4 xl:grid-cols-2">
              <div className="space-y-4">
                <div className="flex h-full flex-col rounded-3xl border border-white/10 bg-slate-900/65 p-5">
                  <PomodoroTimer
                    focusTaskLabel={activeFocusTask}
                    externalSession={pomodoroSession}
                    onExternalSessionApplied={handlePomodoroExternalApplied}
                  />
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex h-full flex-col rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset]">
                  <div className="flex items-center gap-2">
                    <Target className="h-5 w-5 text-cyan-400" />
                    <p className="text-sm font-semibold uppercase tracking-wide text-violet-300">Deep Focus Mode</p>
                  </div>
                  <div className="mt-3 flex min-h-[400px] flex-col rounded-2xl bg-slate-800/60 p-3">
                    <h3 className="text-lg font-semibold text-white">Current Focus Task</h3>
                    <p className="mt-2 text-slate-300">Complete your highest priority task without distractions.</p>
                    <div className="mt-4 rounded-xl bg-slate-900/80 p-4">
                      <p className="text-sm text-slate-400">Active Task</p>
                      <input
                        type="text"
                        value={activeFocusTask}
                        onChange={(e) => setActiveFocusTask(e.target.value)}
                        placeholder="Enter your main focus task or pick one from organized tasks…"
                        className="mt-2 w-full rounded-xl bg-slate-800 p-3 text-white outline-none ring-violet-500/30 focus:ring-2"
                      />
                      {activeTaskId ? (
                        <p className="mt-2 text-xs text-slate-500">Linked to organized task id: {activeTaskId}</p>
                      ) : null}
                    </div>
                    {deepFocusEndsAtLabel ? (
                      <p className="mt-3 text-xs text-slate-400">
                        Ends around <span className="font-medium text-slate-200">{deepFocusEndsAtLabel}</span> · now{' '}
                        {formatClockTime(new Date(wallClock))}
                      </p>
                    ) : (
                      <p className="mt-3 text-xs text-slate-500">Wall clock: {formatClockTime(new Date(wallClock))}</p>
                    )}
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
              <p className="text-xs uppercase tracking-wider text-slate-400">Active tasks</p>
              <p className="mt-2 text-2xl font-semibold">{sortedActive.length}</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Tasks completed (session)</p>
              <p className="mt-2 text-2xl font-semibold">{tasksCompletedCount}</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">With due time (12h)</p>
              <p className="mt-2 text-2xl font-semibold">{stripItems.length}</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Due reminders</p>
              <p className="mt-2 text-2xl font-semibold">
                {notificationPermission === 'granted' ? 'On' : 'Off'}
              </p>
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

            <div id="section-habits" className="scroll-mt-6">
              <HabitTracker onStreakSummary={setHabitStreakSummary} />
            </div>
          </section>

          <section id="section-settings" className="mt-4 scroll-mt-6 rounded-3xl border border-white/10 bg-slate-900/65 p-5">
            <p className="text-sm text-slate-300">Settings</p>
            <p className="mt-2 text-sm text-slate-400">
              Habits and organized tasks are saved in your browser (local storage) on this device only. Clearing site data
              will reset them.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="text-sm text-slate-400">
                Due-time notifications: <span className="text-slate-200">{notificationPermission}</span>
              </p>
              {notificationPermission !== 'granted' ? (
                <button
                  type="button"
                  onClick={requestNotificationPermission}
                  className="rounded-xl border border-violet-400/40 bg-violet-500/20 px-4 py-2 text-sm font-medium text-violet-100"
                >
                  Enable browser reminders
                </button>
              ) : null}
            </div>
          </section>

          {ambientPlaying ? (
            <iframe
              width="0"
              height="0"
              src="https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=1"
              title="Ambient Sound"
              allow="autoplay"
            />
          ) : null}
        </main>
      </div>

      {detailCard ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDetail()
          }}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/10 bg-slate-900 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id="task-detail-title" className="text-lg font-semibold text-white">
                {detailCard.microtask}
              </h2>
              <button
                type="button"
                onClick={closeDetail}
                className="rounded-xl border border-white/10 px-3 py-1 text-sm text-slate-300 hover:bg-white/10"
              >
                Close
              </button>
            </div>
            {detailCard.completedAt ? (
              <p className="mt-2 text-sm text-emerald-300">Completed</p>
            ) : null}
            {detailCard.title !== detailCard.microtask ? (
              <p className="mt-3 text-sm text-slate-400">{detailCard.title}</p>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <span className="rounded-lg bg-violet-500/20 px-2 py-1 text-violet-200">{detailCard.priority}</span>
              <span className="rounded-lg bg-white/10 px-2 py-1 text-slate-300">{detailCard.effort}</span>
            </div>
            <div className="mt-4 space-y-3 text-sm">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500">Reminder</p>
                <p className="mt-1 text-slate-300">{detailCard.reminder}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500">Focus suggestion</p>
                <p className="mt-1 text-slate-300">{detailCard.focus}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-500">Motivation</p>
                <p className="mt-1 text-slate-300">{detailCard.motivation}</p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-white/10 bg-slate-950/50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Due time</p>
              <label className="mt-2 block text-xs text-slate-500" htmlFor="due-input">
                Set a concrete time (helps time blindness)
              </label>
              <input
                id="due-input"
                type="datetime-local"
                value={toDatetimeLocalValue(detailCard.dueAt)}
                onChange={(e) => updateCard(detailCard.id, { dueAt: fromDatetimeLocalValue(e.target.value) })}
                className="mt-2 w-full rounded-xl border border-white/10 bg-slate-800 px-3 py-2 text-sm text-white"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  onClick={() => {
                    const d = new Date()
                    d.setHours(d.getHours() + 2, 0, 0, 0)
                    updateCard(detailCard.id, { dueAt: d.toISOString() })
                  }}
                >
                  +2 hours
                </button>
                <button
                  type="button"
                  className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  onClick={() => {
                    const d = new Date()
                    d.setDate(d.getDate() + 1)
                    d.setHours(9, 0, 0, 0)
                    updateCard(detailCard.id, { dueAt: d.toISOString() })
                  }}
                >
                  Tomorrow 9:00
                </button>
                <button
                  type="button"
                  className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  onClick={() => {
                    const d = new Date()
                    d.setHours(d.getHours() + 1, 0, 0, 0)
                    updateCard(detailCard.id, { dueAt: d.toISOString() })
                  }}
                >
                  Snooze +1h
                </button>
                <button
                  type="button"
                  className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/10"
                  onClick={() => updateCard(detailCard.id, { dueAt: null })}
                >
                  Clear due
                </button>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setFocusFromCard(detailCard)
                  closeDetail()
                }}
                className="rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 px-4 py-3 text-sm font-semibold text-white"
              >
                Set as focus task
              </button>
              <button
                type="button"
                onClick={() => {
                  startPomodoroForCard(detailCard)
                  closeDetail()
                }}
                className="rounded-2xl border border-cyan-400/40 bg-cyan-500/20 px-4 py-3 text-sm font-semibold text-cyan-100"
              >
                Start Pomodoro
              </button>
              {!detailCard.completedAt ? (
                <button
                  type="button"
                  onClick={() => {
                    updateCard(detailCard.id, { completedAt: new Date().toISOString() })
                    setTasksCompletedCount((n) => n + 1)
                    closeDetail()
                  }}
                  className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-3 text-sm font-medium text-emerald-200"
                >
                  Mark done
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => updateCard(detailCard.id, { completedAt: null })}
                  className="rounded-2xl border border-white/10 px-4 py-3 text-sm text-slate-300"
                >
                  Mark not done
                </button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default App
