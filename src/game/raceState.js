const raceState = {
  previous: -1,
  streak: 0,
  rolls: 0,
  finished: false,
  busy: false,
  automatic: false,
  autoTimer: 0,
}

const raceClock = { rollStarted: 0, deadline: 0, pausedDelay: null, preparing: false }

const throwState = { throwTimer: 0, pendingThrow: null, botDue: 0, botLeft: null }

export { raceClock, raceState, throwState }
