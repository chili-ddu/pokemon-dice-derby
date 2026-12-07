type Fields = Record<string, unknown>
type Group = 'roster' | 'race' | 'table'
type Pose = { x: number; y: number; z: number; q: { x: number; y: number; z: number; w: number } }
type Motion = { x: number; y: number; z: number; turn: number; power: number }
type Cast = { duration: number; shakeMs: number; paths: Pose[][]; motion: Motion[]; elapsed?: number }
type Game = Fields & {
  table: Fields & { round: number; stageUntil?: number }
  throwing: Cast | null
  dice: Pose[]
}
type Room = Fields & { gameId: string; revision: number; playing: boolean; game: Game | null }
type Frame = Record<Group, Map<string, string>> & {
  id: string
  round: number
  revision: number
  paths?: Pose[][]
}
type Patch = Record<Group, Fields> & {
  kind: 'patch'
  base?: number
  sentAt: number
  cast?: ReturnType<typeof packThrow>
  elapsed?: number
}

let previousFrame: Frame | null = null
function resetPatches() {
  previousFrame = null
}
// Only intermediate animation samples are rounded. Preserve the exact last
// poses for the dice result and a mid-throw change of host.
function packThrow(t: Cast | null) {
  if (!t) return null
  const sample = (x: number) => Math.round(x * 10000)
  return {
    duration: t.duration,
    shakeMs: t.shakeMs,
    paths: t.paths.map((path) =>
      path.slice(0, -1).map(({ x, y, z, q }) => [x, y, z, q.x, q.y, q.z, q.w].map(sample)),
    ),
    motion: t.motion.map(({ x, y, z, turn, power }) => [x, y, z, turn, power].map(sample)),
  }
}
function unpackThrow(t: ReturnType<typeof packThrow> | undefined, dice: Pose[]) {
  if (!t) return null
  const unit = (n: number) => n / 10000
  return {
    ...t,
    paths: t.paths.map((path, i) =>
      path
        .map((row) => {
          const [x, y, z, a, b, c, w] = row.map(unit)
          return { x, y, z, q: { x: a, y: b, z: c, w } }
        })
        .concat(dice[i]),
    ),
    motion: t.motion.map((row) => {
      const [x, y, z, turn, power] = row.map(unit)
      return { x, y, z, turn, power }
    }),
  }
}
function buildPatch(room: Room) {
  if (!room.playing || !room.game) {
    previousFrame = null
    return null
  }
  const { game, ...roster } = room,
    { table, throwing, ...race } = game
  const prev = previousFrame
  // Game arrays are mutated in place. Cache field values as strings, not references.
  const current: Frame = {
    roster: new Map(),
    race: new Map(),
    table: new Map(),
    id: room.gameId,
    round: table.round,
    revision: room.revision,
    paths: throwing?.paths,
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
  if (prev.paths !== current.paths) patch.cast = packThrow(throwing)
  if (throwing) patch.elapsed = throwing.elapsed
  // Deadlines on the receiver are already translated to its local clock.
  if (table.stageUntil) patch.table.stageUntil = table.stageUntil
  return JSON.stringify(patch)
}
function applyPatch(base: Room | null, d: Patch) {
  if (!base?.game || base.revision !== d.base || d.roster?.revision !== d.base + 1) return null
  const game = { ...base.game, ...d.race, table: { ...base.game.table, ...d.table } }
  if ('cast' in d) game.throwing = unpackThrow(d.cast, game.dice)
  if (game.throwing) game.throwing = { ...game.throwing, elapsed: d.elapsed }
  return { ...base, ...d.roster, game }
}

export { applyPatch, buildPatch, resetPatches }
