type StorageArea = 'localStorage' | 'sessionStorage'

// Browsers can deny storage or exhaust their quota. Play can continue in memory.
export function readStore(area: StorageArea, key: string): unknown {
  try {
    const raw = window[area].getItem(key)
    return raw === null ? null : JSON.parse(raw)
  } catch {
    return null
  }
}

export function putStore(area: StorageArea, key: string, data: unknown): void {
  try {
    window[area].setItem(key, JSON.stringify(data))
  } catch {
    /* best effort */
  }
}

export function removeStored(area: StorageArea, key: string): void {
  try {
    window[area].removeItem(key)
  } catch {
    /* best effort */
  }
}
