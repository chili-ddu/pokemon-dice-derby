// Keep the original Pages identity for profiles, checkpoints and peers still on the old URL.
const gamePath = location.pathname.replace(/^\/pokemon-dice-derby\//, '/pokemon-dice-race/')
const roomKey = 'stadium-200-v1:' + gamePath,
  memKey = roomKey + ':member'

export { gamePath, memKey, roomKey }
