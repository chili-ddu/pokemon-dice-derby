import { entrants } from '../data/entrants.js'

const board = document.querySelector('.arena')
const statusText = document.querySelector('#status'),
  detail = document.querySelector('#detail')
const byId = (id) => document.getElementById(id)
const panel = byId('betBody'),
  raceRound = byId('raceRound')
const spotList = byId('spotList'),
  rankList = byId('rankRows')
const modal = byId('matchDialog'),
  body = byId('dialogBody'),
  actions = byId('dialogActions')
const picker = byId('tokenPicker'),
  choices = byId('tokenChoices')
const hall = byId('lobby'),
  nick = byId('nickname'),
  play = byId('hallAction')
const avatars = entrants.map((e) => e[2][0][1])

export {
  actions,
  avatars,
  board,
  body,
  byId,
  choices,
  detail,
  modal,
  nick,
  panel,
  picker,
  play,
  raceRound,
  rankList,
  spotList,
  statusText,
}
