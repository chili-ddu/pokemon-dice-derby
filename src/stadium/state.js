import { timing } from '../game/rules.ts'

const cameraState = {
  motionFrame: 0,
  camera: undefined,
  follow: [],
  label: '출발선',
  wide: false,
  pan: null,
}

const mapState = { mapMove: null, mapFrame: 0 }

const motion = {
  finishTimer: 0,
  chase: null,
  runMs: 0,
  runSince: null,
  cruiseMs: timing.curve,
  botTimer: 0,
}

export { cameraState, mapState, motion }
