import { serialize } from '../p21/session'
import type { Session } from '../p21/session'

export type HistoryEntry = { key: string; saved: string; imported?: boolean }
let database: Promise<IDBDatabase> | undefined

function historyDatabase() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('fullscale.p21.history', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('matches', { keyPath: 'key' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Match history is blocked by another tab'))
  }).catch(error => {
    database = undefined
    throw error
  })
  return database
}

export async function writeHistory(session: Session, imported = false) {
  const db = await historyDatabase()
  const entry: HistoryEntry = { key: (imported ? 'import:' : '') + session.match.id,
    saved: serialize(session), imported }
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('matches', 'readwrite')
    tx.objectStore('matches').put(entry)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}

export async function readHistory() {
  const db = await historyDatabase()
  return new Promise<HistoryEntry[]>((resolve, reject) => {
    const request = db.transaction('matches').objectStore('matches').getAll()
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
