import { initSound } from './audio/sound.js'
import { initSnapshot } from './game/snapshot.js'
import { openStadium } from './network/relay.js'
import { initCamera } from './stadium/camera.js'
import { initIntro } from './stadium/intro.js'
import { initPark } from './stadium/park.js'
import { initRunners } from './stadium/runners.js'
import { initChat } from './ui/chat.js'
import { initCommon } from './ui/common.js'
import { initDialog } from './ui/dialog.js'
import { initHand } from './ui/hand.js'
import { initLayout } from './ui/layout.js'
import { initLoading } from './ui/loading.js'
import { initLobby } from './ui/lobby.js'
import { initPicker } from './ui/picker.js'
import { initSettings } from './ui/settings.js'

initRunners()
initPark()
initCamera()
initIntro()
initSound()
initCommon()
initPicker()
initLayout()
initHand()
initDialog()
initSnapshot()
initLoading()
initChat()
initLobby()
initSettings()
openStadium()
