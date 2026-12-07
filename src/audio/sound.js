import { timing } from '../game/rules.ts'
import { putStore, readStore } from '../storage/store.ts'
import { raceClock, raceState } from '../game/raceState.js'
import { gameState } from '../game/state.js'
import { GAP, H, IN, OUT } from '../stadium/geometry.ts'
import { quietWindow } from '../stadium/intro.js'
import { cameraState } from '../stadium/state.js'

// Sports Crowd by GoGo, CC BY 3.0, 5-second excerpt with adjusted volume and fades.
// https://soundbible.com/1881-Sports-Crowd.html — https://creativecommons.org/licenses/by/3.0/
// MintoDog's Joyful Jungle / Sky Blue Street Climax (CC0).
// https://opengameart.org/content/joyful-jungle
// https://opengameart.org/content/sky-blue-street
const raceClips = {
  finish: new URL('../assets/audio/finish.mp3', import.meta.url).href,
  stands: new URL('../assets/audio/stands.mp3', import.meta.url).href,
  race: new URL('../assets/audio/race.mp3', import.meta.url).href,
}
// Starting Pistol by Stephan Schutze, CC BY 3.0. Level adjusted and re-encoded.
// https://soundbible.com/1768-Starting-Pistol.html — https://creativecommons.org/licenses/by/3.0/
// Sunny City + race jingles by MintoDog and board/interface sounds by Kenney (CC0).
// Cutoff bell: PWL, Bell dings/chimes (CC0), bell_ding1.wav.
const extraClips = {
  chat: new URL('../assets/audio/chat.mp3', import.meta.url).href,
  lobby: new URL('../assets/audio/lobby.mp3', import.meta.url).href,
  start: new URL('../assets/audio/start.mp3', import.meta.url).href,
  card: new URL('../assets/audio/card.mp3', import.meta.url).href,
  chip: new URL('../assets/audio/chip.mp3', import.meta.url).href,
  other: new URL('../assets/audio/other.mp3', import.meta.url).href,
  dice: new URL('../assets/audio/dice.mp3', import.meta.url).href,
  trainer: new URL('../assets/audio/trainer.mp3', import.meta.url).href,
  cutoff: new URL('../assets/audio/cutoff.mp3', import.meta.url).href,
  podium: new URL('../assets/audio/podium.mp3', import.meta.url).href,
  finale: new URL('../assets/audio/finale.mp3', import.meta.url).href,
  enter: new URL('../assets/audio/enter.mp3', import.meta.url).href,
  ready: new URL('../assets/audio/ready.mp3', import.meta.url).href,
  star: new URL('../assets/audio/star.mp3', import.meta.url).href,
  tick: new URL('../assets/audio/tick.mp3', import.meta.url).href,
  evolve: new URL('../assets/audio/evolve.mp3', import.meta.url).href,
}
const audioKey = 'pokemon-dice-race:audio'
const savedAudio = readStore('localStorage', audioKey)
const audioEnabled = { music: savedAudio?.music !== false, effects: savedAudio?.effects !== false }
let bellContext,
  voice = null,
  cue = null
function cueChannel() {
  return cue.name === 'stands' ? 'effects' : 'music'
}
function setAudioEnabled(channel, enabled) {
  audioEnabled[channel] = enabled
  putStore('localStorage', audioKey, audioEnabled)
  if (channel === 'effects' && !enabled) clearEffects()
  // The opening crowd is a sound effect, but shares the race cue clock.
  if (!cue || channel !== cueChannel()) return
  if (enabled) playCue()
  else fadeVoice()
}
// Decode short cues once. Keep only the music needed by the current screen.
const loadingAudio = new Set(),
  effects = new Set()
async function decodeClip(name) {
  if (!bellContext || soundBuffers[name] || loadingAudio.has(name)) return
  const data = extraClips[name] ?? raceClips[name]

  loadingAudio.add(name)
  try {
    const response = await fetch(data)
    if (!response.ok) throw new Error(response.statusText)
    const buffer = await bellContext.decodeAudioData(await response.arrayBuffer())
    if (name === 'lobby' && cue && cue.name !== 'lobby') return
    if (cue?.name === 'lobby' && (name === 'race' || name === 'finish')) return
    soundBuffers[name] = buffer
    if (cue?.name === name) playCue()
  } catch (error) {
    console.warn('Audio unavailable', name, error)
  } finally {
    loadingAudio.delete(name)
  }
}
function prepareAudio() {
  if (!cue || !bellContext) return
  if (cue.name === 'lobby') {
    delete soundBuffers.race
    delete soundBuffers.finish
  } else delete soundBuffers.lobby
  decodeClip(cue.name)
  if (cue.name === 'stands') decodeClip('race')
  if (cue.name === 'race') decodeClip('finish')
}
function playEffect(name, volume = 1, delay = 0, offset = 0) {
  const ctx = bellContext,
    buffer = soundBuffers[name]
  if (
    !audioEnabled.effects ||
    !buffer ||
    ctx?.state !== 'running' ||
    document.hidden ||
    offset >= buffer.duration
  )
    return
  if (
    name !== 'chat' &&
    raceClock.preparing &&
    cue?.name !== 'race' &&
    (!raceClock.deadline || raceClock.deadline - performance.now() <= quietWindow + delay * 1000)
  )
    return
  const source = ctx.createBufferSource(),
    gain = ctx.createGain()
  source.buffer = buffer
  gain.gain.value = volume
  source.connect(gain).connect(ctx.destination)
  effects.add(source)
  source.onended = () => effects.delete(source)
  source.start(ctx.currentTime + delay, offset)
  return source
}
function clearEffects() {
  for (const source of effects) source.stop()
  effects.clear()
}
function diceSound(ms) {
  if (ms > 0) playEffect('dice', 0.34, Math.max(0.04, ms / 1000 - 0.4))
}
function finishInFrame(view) {
  // The chequered stripe starts at H and spans the nine lanes from IN to OUT.
  const { width, h } = cameraState.camera,
    { x, y, z, cy, pitch } = view
  const left = cameraState.camera.cx + (H - x) * z
  return (
    left < width &&
    left + (3 * GAP * z) / 4 > 0 &&
    cy + (IN - y) * pitch * z < h &&
    cy + (OUT - y) * pitch * z > 0
  )
}
const betBellTimes = { warning: [0, 0.32], closed: [0, 0.18, 0.36, 0.54, 0.72, 0.9] }
function ringBetBell(stage) {
  const times = betBellTimes[stage]
  // Only the live transition rings. Dip whichever track is already playing.
  if (!playEffect('cutoff', 0.95)) return
  for (let i = 1; i < times.length; i++) playEffect('cutoff', 0.85, times[i])
  if (!voice) return
  const t = bellContext.currentTime,
    gain = voice.gain
  gain.cancelScheduledValues(t)
  gain.setValueAtTime(gain.value, t)
  gain.linearRampToValueAtTime(0.24, t + 0.04)
  const hold = times.at(-1) + 0.33
  gain.setValueAtTime(0.24, t + hold)
  gain.linearRampToValueAtTime(0.74, t + hold + 0.45)
}
const soundBuffers = {}
function armBell(unlock = true) {
  try {
    const Context = window.AudioContext || window.webkitAudioContext
    if (!Context) return
    if (!bellContext) {
      const ctx = (bellContext = new Context())
      ctx.onstatechange = () => {
        if (ctx.state === 'running') playCue()
      }
      for (const key of Object.keys(extraClips)) if (key !== 'lobby') decodeClip(key)
      prepareAudio()
    }
    if (unlock && bellContext.state !== 'running')
      bellContext
        .resume()
        .then(() => playCue())
        .catch(() => {})
  } catch {}
}
function fadeVoice(seconds = 0.05) {
  if (!voice) return
  const { source, gain } = voice,
    t = source.context.currentTime
  voice = null
  gain.cancelScheduledValues(t)
  gain.setValueAtTime(gain.value, t)
  gain.linearRampToValueAtTime(0, t + seconds)
  source.stop(t + seconds)
}
function stopRaceAudio(seconds) {
  cue = null
  fadeVoice(seconds)
}
function playCue(at) {
  const ctx = bellContext
  if (!cue || voice || document.hidden || ctx?.state !== 'running') return
  if (!audioEnabled[cueChannel()]) return
  // A delayed decode or browser audio unlock must never replay the crowd mid-race.
  if (
    cue.name === 'stands' &&
    (!raceClock.preparing || raceState.rolls || gameState.match.phase !== 'running')
  )
    return
  const buffer = soundBuffers[cue.name]
  if (!buffer) return
  // Start Sunny City at its first beat, even when autoplay had to wait for a tap.
  if (cue.name === 'lobby' && !cue.started) {
    cue.epoch = performance.now()
    cue.started = true
  }
  const loop = cue.name !== 'stands',
    elapsed = Math.max(0, (performance.now() - cue.epoch) / 1000)
  const end = loop ? buffer.duration : Math.min(buffer.duration, (timing.opening - quietWindow) / 1000)
  if (!loop && elapsed >= end) return
  const source = ctx.createBufferSource(),
    env = ctx.createGain(),
    gain = env.gain
  const t = at ?? ctx.currentTime
  source.buffer = buffer
  source.loop = loop
  source.loopEnd = end
  source.connect(env).connect(ctx.destination)
  gain.setValueAtTime(0, t)
  if (cue.name === 'lobby') {
    gain.linearRampToValueAtTime(0.5, t + 0.035)
  } else if (cue.name === 'finish') {
    gain.linearRampToValueAtTime(0.46, t + 0.012)
    gain.linearRampToValueAtTime(0.74, t + 0.18)
  } else if (loop) {
    gain.linearRampToValueAtTime(0.57, t + 0.012)
    gain.linearRampToValueAtTime(0.74, t + Math.max(0.05, 0.412 - elapsed))
  } else gain.linearRampToValueAtTime(0.75, t + 0.012)
  voice = { source, gain }
  source.onended = () => {
    if (voice?.source === source) voice = null
  }
  source.start(t, elapsed % end)
  if (!loop) source.stop(t + end - elapsed)
}
function cueRaceAudio(name, elapsed = 0, at) {
  if (cue?.name === name) return
  stopRaceAudio(name === 'finish' ? 0.18 : 0.05)
  cue = { name, epoch: performance.now() - elapsed }
  prepareAudio()
  playCue(at)
}
function syncOpeningSound(left) {
  // The last five seconds are a separate, silent phase, including on reload.
  if (
    !raceClock.preparing ||
    raceState.rolls ||
    gameState.match.phase !== 'running' ||
    !(left > quietWindow)
  ) {
    if (cue?.name === 'stands') stopRaceAudio(0)
    return
  }
  cueRaceAudio('stands', Math.max(0, timing.opening - left))
}
function startBell() {
  cueRaceAudio('race')
  playEffect('start', 0.88)
}
function initSound() {
  // A spectator may not have pressed Ready. Unlock on their first interaction.
  for (const event of ['pointerdown', 'keydown', 'click']) {
    document.addEventListener(
      event,
      () => {
        if (bellContext?.state !== 'running') armBell()
      },
      { capture: true, passive: true },
    )
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      fadeVoice()
      clearEffects()
    } else playCue()
  })
}

export {
  armBell,
  audioEnabled,
  bellContext,
  betBellTimes,
  clearEffects,
  cue,
  cueRaceAudio,
  decodeClip,
  diceSound,
  effects,
  finishInFrame,
  initSound,
  playEffect,
  ringBetBell,
  setAudioEnabled,
  soundBuffers,
  startBell,
  stopRaceAudio,
  syncOpeningSound,
}
