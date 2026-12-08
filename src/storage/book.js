import { readStore, removeStored } from './store.ts'
import { gamePath, memKey } from './keys.ts'
import { transport } from '../network/transport.js'
import { detailLimit } from './limits.js'

// Write the summary and the bounded detail window atomically for each local profile.
function bookKey() {
  return recordsPrefix().replace('results:v1:', 'results:v2:') + 'book'
}
function validResult(v) {
  return (
    v &&
    Number.isFinite(v.at) &&
    Number.isInteger(v.rank) &&
    Number.isInteger(v.total) &&
    Number.isInteger(v.count) &&
    Array.isArray(v.rounds) &&
    v.rounds.every((r) => r && Number.isInteger(r.bets) && Number.isInteger(r.hits))
  )
}
function readBook() {
  const key = bookKey(),
    raw = localStorage.getItem(key)
  if (raw !== null) {
    const book = JSON.parse(raw)
    if (!validSummary(book.summary) || !Array.isArray(book.recent) || !book.recent.every(validResult))
      throw Error('record book')
    return book
  }
  const prefix = recordsPrefix(),
    list = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (!k?.startsWith(prefix)) continue
    const v = readStore('localStorage', k)
    if (validResult(v)) list.push({ ...v, key: k })
  }
  list.sort((a, b) => b.at - a.at)
  const book = { summary: recordSummary(list), recent: list.slice(0, detailLimit) }
  const json = JSON.stringify(book)
  // Keep legacy entries intact if storage is unavailable or full.
  if (!validSummary(book.summary)) throw Error('record totals')
  try {
    localStorage.setItem(key, json)
  } catch {
    return book
  }
  if (localStorage.getItem(key) === json) for (const item of list) removeStored('localStorage', item.key)
  return book
}
function appendResult(key, item) {
  const book = readBook()
  if (book.recent.some((v) => v.key === key)) return
  const totals = book.summary,
    delta = recordSummary([item])
  for (const field of ['completed', 'wins', 'bets', 'hits']) totals[field] += delta[field]
  totals.high = Math.max(totals.high, delta.high)
  book.recent.unshift({ ...item, key })
  book.recent.sort((a, b) => b.at - a.at)
  book.recent = book.recent.slice(0, detailLimit)
  localStorage.setItem(bookKey(), JSON.stringify(book))
}
function recordSummary(list) {
  const wins = list.filter((v) => v.count > 1 && v.rank === 1).length
  let hits = 0,
    bets = 0,
    high = 0
  for (const item of list) {
    high = Math.max(high, item.total)
    for (const r of item.rounds) {
      hits += r.hits
      bets += r.bets
    }
  }
  return { completed: list.length, wins, bets, hits, high }
}

function publicSummary() {
  try {
    return readBook().summary
  } catch {
    return null
  }
}
function validSummary(s) {
  return (
    s &&
    [s.completed, s.wins, s.bets, s.hits, s.high].every((n) => Number.isSafeInteger(n) && n >= 0) &&
    s.wins <= s.completed &&
    s.hits <= s.bets
  )
}

function recordsPrefix() {
  // Keep the original history namespace when opening another tab.
  const profile =
    (transport.identity ?? readStore('localStorage', memKey) ?? readStore('sessionStorage', memKey))
      ?.bookId || 'main'
  return 'poke-race-results:v1:' + gamePath + ':online:' + profile + ':'
}

export { appendResult, publicSummary, readBook, recordsPrefix, validSummary }
