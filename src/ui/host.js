import { locale, ui } from '../locales/language.js'
import { session } from '../network/session.js'
import { control, element } from './dom.js'
import { hostCrown, lobbyOwner, seatChip } from './lobby.js'
import { opponentDialog, recordsDialog } from './records.js'

function rosterChip(p, i) {
  const chip = seatChip(i),
    lead = p.id === (session.room.playing ? session.room.owner : lobbyOwner())
  if (lead) {
    chip.append(hostCrown())
    chip.setAttribute('aria-label', ui('방장') + ' · ' + chip.getAttribute('aria-label'))
  }
  return p.bot ? chip : rosterRecordButton(p, chip, 'record-chip')
}
function rosterRecordButton(p, content, cls) {
  const button = control(
    undefined,
    () => (p.id === session.me ? recordsDialog() : opponentDialog(p.id)),
    cls,
  )
  const label = content.getAttribute('aria-label')
  button.title = locale.english
    ? p.id === session.me
      ? 'My stats'
      : p.name + ' · Stats'
    : (label ? label + ' · ' : '') + (p.id === session.me ? '내' : p.name) + ' 전적 보기'
  button.setAttribute('aria-label', button.title)
  button.setAttribute('aria-haspopup', 'dialog')
  button.append(content)
  return button
}
function crownOutline() {
  const outline = element('span', undefined, 'host-crown')
  outline.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 26 19"><path d="M5 16.8 2 3.6 8.5 8 13 1.8 17.5 8 24 3.6 21 16.8Z" stroke="#fff3c9" stroke-width="1.45" stroke-dasharray="2 2.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
  return outline
}
function crownPassPreview(from, to) {
  const preview = element('span', undefined, 'crown-pass')
  from.append(crownOutline())
  const path = element('span', undefined, 'crown-path')
  path.setAttribute('aria-hidden', 'true')
  path.innerHTML =
    '<svg class="pass-arrow" viewBox="0 0 36 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h29m-7-7 7 7-7 7"/></svg>'
  path.append(hostCrown())
  preview.append(from, to, path)
  return preview
}

export { crownPassPreview, rosterChip, rosterRecordButton }
