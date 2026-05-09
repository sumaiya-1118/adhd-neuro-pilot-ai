import { useCallback, useEffect, useRef, useState } from 'react'
import { HabitTracker } from './HabitTracker'
import { PomodoroTimer } from './PomodoroTimer'

const navItems = [
  'Dashboard',
  'Focus Mode',
  'Reflection Journal',
  'Daily Habits',
  'Settings',
]

const navSectionIds = ['section-dashboard', 'section-focus', 'section-reflection', 'section-habits', 'section-settings']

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

function App() {
  const [activeNav, setActiveNav] = useState(0)
  const [habitStreakSummary, setHabitStreakSummary] = useState({ maxStreak: 0, completedToday: 0, total: 0 })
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
              Productivity Score: <span className="font-semibold text-emerald-300">86</span>
            </div>
          </header>

          <section className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset] lg:col-span-2">
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-violet-200">Voice Brain Dump</p>
                  <p className="mt-1 max-w-xl text-sm text-slate-400">
                    Speak freely—your transcript streams here. Tap the mic to start or stop listening.
                  </p>
                </div>
                <div
                  className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${
                    isListening
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200 shadow-[0_0_20px_rgba(52,211,153,0.25)]'
                      : 'border-white/10 bg-white/5 text-slate-400'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${isListening ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'}`}
                  />
                  {isListening ? 'Listening' : 'Ready'}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-slate-950/40 p-4 backdrop-blur-sm">
                <textarea
                  ref={brainDumpRef}
                  value={isListening ? brainDump + (interimTranscript ? (brainDump && !/\s$/.test(brainDump) ? ' ' : '') + interimTranscript : '') : brainDump}
                  onChange={(e) => !isListening && setBrainDump(e.target.value)}
                  readOnly={isListening}
                  rows={5}
                  className="min-h-[140px] w-full resize-y rounded-xl border border-white/5 bg-slate-900/50 p-4 text-sm leading-relaxed text-slate-100 outline-none ring-0 placeholder:text-slate-500 focus:border-violet-500/40 focus:ring-2 focus:ring-violet-500/20 read-only:cursor-default read-only:focus:border-white/5 read-only:focus:ring-0"
                  placeholder="Your brain dump appears here—dictate with the mic or type when not recording…"
                />

                {!speechSupported && (
                  <p className="mt-3 text-xs text-amber-200/90">
                    Speech recognition is not available in this browser. Try Chrome or Edge, or type below.
                  </p>
                )}
                {speechError && (
                  <p className="mt-3 text-xs text-rose-300">{speechError}</p>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <div className="relative flex items-center justify-center">
                    {isListening && (
                      <>
                        <span
                          className="mic-listen-ring pointer-events-none absolute h-16 w-16 rounded-2xl border-2 border-violet-400/60"
                          aria-hidden
                        />
                        <span
                          className="mic-listen-aura pointer-events-none absolute h-[4.5rem] w-[4.5rem] rounded-2xl bg-gradient-to-br from-violet-500/35 to-blue-500/35 blur-lg"
                          aria-hidden
                        />
                        <span
                          className="mic-listen-ring pointer-events-none absolute h-16 w-16 rounded-2xl border border-blue-400/40"
                          style={{ animationDelay: '0.65s' }}
                          aria-hidden
                        />
                      </>
                    )}
                    <button
                      type="button"
                      onClick={toggleListening}
                      disabled={!speechSupported}
                      aria-pressed={isListening}
                      aria-label={isListening ? 'Stop listening' : 'Start voice input'}
                      className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl transition-all duration-300 ${
                        isListening
                          ? 'scale-105 bg-gradient-to-br from-violet-500 to-blue-600 text-white shadow-[0_0_32px_rgba(139,92,246,0.55),0_0_48px_rgba(59,130,246,0.35)]'
                          : 'bg-gradient-to-br from-violet-600/90 to-blue-600/90 text-white shadow-lg shadow-violet-500/25 hover:scale-[1.03] hover:shadow-violet-500/40 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100'
                      }`}
                    >
                      {isListening ? (
                        <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                          <rect x="6" y="6" width="12" height="12" rx="2" />
                        </svg>
                      ) : (
                        <svg className="h-6 w-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                          <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3z" />
                          <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
                        </svg>
                      )}
                    </button>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <p className="text-sm font-medium text-slate-200">
                      {isListening ? 'Listening… speak naturally' : 'Microphone'}
                    </p>
                    <p className="text-xs text-slate-500">
                      {isListening
                        ? 'Tap again to stop and save the last words to your dump.'
                        : 'Uses your browser’s built-in speech engine (on-device where supported).'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => brainDumpRef.current?.focus()}
                    className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:border-violet-400/30 hover:bg-white/10"
                  >
                    Use keyboard
                  </button>

                  <button
                    type="button"
                    onClick={runOrganizeTasks}
                    disabled={isOrganizing}
                    className="rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-500/25 transition hover:brightness-110 disabled:cursor-wait disabled:opacity-80"
                  >
                    {isOrganizing ? 'Organizing…' : 'Organize Tasks'}
                  </button>
                </div>
                {organizeHint && (
                  <p className="mt-3 text-xs text-amber-200/90">{organizeHint}</p>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5">
                <p className="text-sm text-blue-200">Reminder Cards</p>
                <p className="mt-1 text-xs text-slate-500">Pulled from your latest organize pass—nudges matched to each microtask.</p>
                <div className="mt-3 space-y-3 text-sm">
                  {reminderCards.length === 0 ? (
                    <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-3 text-slate-500">
                      Organize your brain dump to generate reminder cards tailored to what you said.
                    </div>
                  ) : (
                    reminderCards.map((line, idx) => (
                      <div key={`${idx}-${line.slice(0, 24)}`} className="rounded-2xl bg-white/5 p-3 text-slate-200 leading-relaxed">
                        {line}
                      </div>
                    ))
                  )}
                </div>
              </div>
              <PomodoroTimer />
            </div>
          </section>

          {productivityCards.length > 0 && (
            <section className="mt-4">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-violet-200">AI productivity cards</p>
                  <p className="text-xs text-slate-500">
                    ADHD-friendly breakdown from your transcript—priority, effort, focus, reminders, and a lift when you
                    need it.
                  </p>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-400">
                  {productivityCards.length} {productivityCards.length === 1 ? 'card' : 'cards'}
                </span>
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {productivityCards.map((card, i) => (
                  <article
                    key={card.id}
                    className="task-card-animate group relative overflow-hidden rounded-3xl border border-white/10 bg-slate-900/80 p-5 shadow-[0_0_0_1px_rgba(255,255,255,0.04)_inset] transition duration-300 hover:border-violet-400/35"
                    style={{ animationDelay: `${i * 70}ms` }}
                  >
                    <div
                      className="task-card-accent-line absolute inset-x-0 top-0 h-0.5 opacity-90"
                      aria-hidden
                    />
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="min-w-0 flex-1 text-base font-semibold leading-snug text-slate-50">{card.title}</h3>
                      <span
                        className={`shrink-0 rounded-xl px-2.5 py-1 text-xs font-medium ${
                          card.priority === 'High'
                            ? 'bg-rose-500/20 text-rose-200'
                            : card.priority === 'Medium'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-emerald-500/20 text-emerald-200'
                        }`}
                      >
                        {card.priority} priority
                      </span>
                    </div>
                    <div className="mt-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-200/90">Micro-action</p>
                      <p className="mt-1 text-sm font-medium text-emerald-50 leading-snug">
                        {card.microtask === card.title
                          ? `${card.microtask} — one tiny opening move, then pause.`
                          : card.microtask}
                      </p>
                    </div>
                    <p className="mt-2 text-xs uppercase tracking-wider text-slate-500">Estimated effort</p>
                    <p className="mt-1 inline-flex rounded-xl border border-blue-400/25 bg-blue-500/10 px-3 py-1 text-sm font-medium text-blue-100">
                      {card.effort}
                    </p>
                    <div className="mt-4 space-y-3 text-sm">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-violet-300/90">Focus</p>
                        <p className="mt-1 text-slate-300 leading-relaxed">{card.focus}</p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-sky-300/90">Reminder</p>
                        <p className="mt-1 text-slate-300 leading-relaxed">{card.reminder}</p>
                      </div>
                      <div className="rounded-2xl border border-violet-400/20 bg-violet-500/10 px-3 py-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-violet-200/90">You&apos;ve got this</p>
                        <p className="mt-1 text-slate-100 leading-relaxed">{card.motivation}</p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          <section className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Deep Focus Time</p>
              <p className="mt-2 text-2xl font-semibold">3h 45m</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Tasks Completed</p>
              <p className="mt-2 text-2xl font-semibold">12</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Distraction Blocks</p>
              <p className="mt-2 text-2xl font-semibold">9</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Weekly Consistency</p>
              <p className="mt-2 text-2xl font-semibold">92%</p>
            </div>
          </section>

          <section className="mt-4 grid gap-4 xl:grid-cols-[1.2fr_1fr]">
            <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5">
              <p className="text-sm text-slate-300">Recent Tasks</p>
              <p className="mt-1 text-xs text-slate-500">Microtasks from your last organize—bite-sized openings, not the whole project.</p>
              <div className="mt-3 space-y-3">
                {recentTasks.length === 0 ? (
                  <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-4 text-sm text-slate-500">
                    Nothing here yet. Add a brain dump and tap <span className="text-slate-300">Organize Tasks</span> to
                    fill this list.
                  </div>
                ) : (
                  recentTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/5 p-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-medium leading-snug">{task.title}</p>
                        {task.subtitle && (
                          <p className="mt-0.5 text-xs text-slate-500 line-clamp-2">{task.subtitle}</p>
                        )}
                        <p className="mt-1 text-xs text-slate-400">{task.due}</p>
                      </div>
                      <span
                        className={`shrink-0 rounded-xl px-3 py-1 text-xs ${
                          task.priority === 'High'
                            ? 'bg-rose-500/20 text-rose-200'
                            : task.priority === 'Medium'
                              ? 'bg-amber-500/20 text-amber-200'
                              : 'bg-emerald-500/20 text-emerald-200'
                        }`}
                      >
                        {task.priority}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-3xl border border-white/10 bg-slate-900/65 p-5">
                <p className="text-sm text-slate-300">AI Suggestions</p>
                <p className="mt-1 text-xs text-slate-500">Focus ideas derived from the tasks you just organized.</p>
                <div className="mt-3 space-y-3 text-sm text-slate-200">
                  {aiSuggestions.length === 0 ? (
                    <div className="rounded-2xl border border-white/5 bg-white/[0.03] p-3 text-slate-500">
                      Organize tasks to see focus suggestions tuned to your transcript.
                    </div>
                  ) : (
                    aiSuggestions.map((line, idx) => (
                      <div key={`${idx}-${line.slice(0, 20)}`} className="rounded-2xl bg-white/5 p-3 leading-relaxed">
                        {line}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div
                id="section-focus"
                className="scroll-mt-6 rounded-3xl border border-white/10 bg-slate-900/65 p-5"
              >
                <p className="text-sm text-slate-300">Focus Mode</p>
                <p className="mt-2 text-sm text-slate-400">
                  Start a 45-minute distraction-free session with calming ambient sounds.
                </p>
                <button
                  type="button"
                  className="mt-4 w-full rounded-2xl bg-gradient-to-r from-violet-500 to-blue-500 py-2 text-sm font-medium"
                >
                  Enter Focus Mode
                </button>
              </div>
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
        </main>
      </div>
    </div>
  )
}

export default App

