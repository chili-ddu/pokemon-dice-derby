type Fields = Record<string, unknown>
type Group = 'roster' | 'race' | 'table'
type Game = Fields & { table: Fields & { round: number; stageUntil?: number } }
type Room = Fields & { gameId: string; revision: number; playing: boolean; game: Game | null }
type Frame = Record<Group, Map<string, string>> & {
  id: string
  round: number
  revision: number
}
type Patch = Record<Group, Fields> & {
  kind: 'patch'
  base?: number
  sentAt: number
}

// A Durable Object isolate may contain several rooms. Each owns its own delta baseline.
export function createPatchBuilder() {
  let previousFrame: Frame | null = null
  return function buildPatch(room: Room) {
    if (!room.playing || !room.game) {
      previousFrame = null
      return null
    }
    const { game, ...roster } = room,
      { table, ...race } = game
    const prev = previousFrame
    // Game arrays are mutated in place. Cache field values as strings, not references.
    const current: Frame = {
      roster: new Map(),
      race: new Map(),
      table: new Map(),
      id: room.gameId,
      round: table.round,
      revision: room.revision,
    }
    previousFrame = current
    function changes(group: Group, fields: Fields) {
      const seen = current[group],
        changed: Fields = {}
      for (const [key, value] of Object.entries(fields)) {
        const encoded = JSON.stringify(value)
        seen.set(key, encoded)
        if (encoded !== prev?.[group].get(key)) changed[key] = value
      }
      return changed
    }
    const patch: Patch = {
      kind: 'patch',
      base: prev?.revision,
      sentAt: Date.now(),
      roster: changes('roster', roster),
      race: changes('race', race),
      table: changes('table', table),
    }
    if (!prev || prev.id !== current.id || prev.round !== current.round) return null
    // Deadlines on the receiver are already translated to its local clock.
    if (table.stageUntil) patch.table.stageUntil = table.stageUntil
    return JSON.stringify(patch)
  }
}
export function applyPatch(base: Room | null, d: Patch) {
  if (!base?.game || base.revision !== d.base || d.roster?.revision !== d.base + 1) return null
  const game = { ...base.game, ...d.race, table: { ...base.game.table, ...d.table } }
  return { ...base, ...d.roster, game }
}
