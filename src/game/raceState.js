const raceState = {
  previous: -1,
  streak: 0,
  rolls: 0,
  finished: false,
}

const raceClock = { rollStarted: 0, deadline: 0, preparing: false, revealTimer: 0, quietTimer: 0 }

export { raceClock, raceState }
