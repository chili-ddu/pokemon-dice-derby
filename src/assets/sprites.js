import energyData from '../data/energy.json'
import { sprites } from './load.ts'

const directions = sprites.directions
const teamWalks = sprites.teamWalks
const energyImages = energyData
const portraits = sprites.portraits
const introAssets = sprites.introAssets
// SpriteCollab Pose/Hop, cropped to the front and two inward directions.
// CHUNSOFT, baronessfaron, bwappi, Grimlin, Emboarger, 199989579682414592.
// https://github.com/PMDCollab/SpriteCollab/tree/master/sprite
const podiumArt = sprites.podiumArt

export { directions, energyImages, introAssets, podiumArt, portraits, teamWalks }
