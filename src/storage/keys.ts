// Keep the original Pages identity for nicknames and historical records.
const gamePath = location.pathname.replace(/^\/pokemon-dice-derby\//, '/pokemon-dice-race/')
const roomKey = 'stadium-200-v1:' + gamePath,
  memKey = roomKey + ':member'

export { gamePath, memKey, roomKey }

// Profile keys remain stable across rooms. Chat and snapshots are room-local.
export let roomStorageKey = ''
export function setRoomScope(address: string) {
  roomStorageKey = roomKey + ':' + address
}
