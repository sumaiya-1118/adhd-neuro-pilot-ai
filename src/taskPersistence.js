const STORAGE_KEY = 'neuropilot-tasks-v1'

function normalizeCard(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = String(raw.id || `card-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`)
  const title = typeof raw.title === 'string' ? raw.title : ''
  const microtask = typeof raw.microtask === 'string' ? raw.microtask : title
  return {
    id,
    title,
    microtask,
    priority: ['High', 'Medium', 'Low'].includes(raw.priority) ? raw.priority : 'Medium',
    effort: typeof raw.effort === 'string' ? raw.effort : '20–40 min',
    focus: typeof raw.focus === 'string' ? raw.focus : '',
    reminder: typeof raw.reminder === 'string' ? raw.reminder : '',
    motivation: typeof raw.motivation === 'string' ? raw.motivation : '',
    dueAt: typeof raw.dueAt === 'string' || raw.dueAt === null ? raw.dueAt : null,
    completedAt: typeof raw.completedAt === 'string' || raw.completedAt === null ? raw.completedAt : null,
  }
}

export function loadTaskStore() {
  if (typeof localStorage === 'undefined') return null
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') return null
    const cards = Array.isArray(data.cards)
      ? data.cards.map(normalizeCard).filter(Boolean)
      : []
    const brainDumpSnapshot = typeof data.brainDumpSnapshot === 'string' ? data.brainDumpSnapshot : ''
    return { cards, brainDumpSnapshot, updatedAt: data.updatedAt }
  } catch {
    return null
  }
}

export function saveTaskStore({ cards, brainDumpSnapshot }) {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        cards,
        brainDumpSnapshot: brainDumpSnapshot ?? '',
        updatedAt: new Date().toISOString(),
      }),
    )
  } catch {
    /* ignore quota */
  }
}
